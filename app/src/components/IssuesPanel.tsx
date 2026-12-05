import { useEffect, useRef, useState } from "react";
import {
  CircleDot,
  ExternalLink,
  LayoutGrid,
  List,
  LoaderCircle,
  MessageSquarePlus,
  RefreshCw,
  Search,
} from "lucide-react";
import { store } from "../lib/agents/store";
import { ensureProjectTrusted } from "../lib/agents/trust";
import type { AgentProject, GithubRepo, IssueChatSeed } from "../lib/agents/types";
import { showArcDialog } from "../lib/dialog";
import { errorMessage } from "../lib/errors";
import { invoke } from "../lib/transport";
import {
  buildIssueContext,
  buildQuickActionPrompt,
  formatIssueLabels,
  formatRelativeTime,
  issueKey,
  matchProjectForRepo,
} from "../lib/githubIssues";
import type {
  GithubIssue,
  GithubIssueDetail,
  GithubIssuePage,
  IssueQuickAction,
} from "../lib/githubIssues";
import { Badge, Button, Card, EmptyState, IconButton, Input } from "../ui";
import Select from "../ui/Select";
import "./IssuesPanel.css";

const PAGE_SIZE = 30;
const CACHE_TTL = 60_000;
const VIEW_KEY = "arc.issues-view";

type CacheEntry = {
  items: GithubIssue[];
  totalCount: number;
  nextPage: number | null;
  hasMore: boolean;
  fetchedAt: number;
};

const issuesCache = new Map<string, CacheEntry>();
let reposCache: GithubRepo[] | null = null;

function needsGithubSetup(message: string) {
  return /not installed|not signed in|not authenticated|gh auth|github cli/i.test(
    message,
  );
}

export default function IssuesPanel({
  workspace,
  onStartChat,
  openExternal,
  pickFolder,
  cloneProject,
}: {
  workspace: string;
  onStartChat: (seed: IssueChatSeed) => void;
  openExternal: (url: string) => void | Promise<void>;
  pickFolder?: () => Promise<string | null>;
  cloneProject?: (repo: string) => Promise<AgentProject | null>;
}) {
  const [repos, setRepos] = useState<GithubRepo[]>(() => reposCache ?? []);
  const [repoFilter, setRepoFilter] = useState("");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"list" | "grid">(() =>
    localStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "list",
  );
  const [items, setItems] = useState<GithubIssue[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [startingIssue, setStartingIssue] = useState<string | null>(null);
  const requestRef = useRef(0);
  const pendingRef = useRef(new Set<string>());
  const activeFilterRef = useRef(repoFilter);

  const loadPage = async (filter: string, page: number, replace: boolean) => {
    const pendingKey = `${filter}:${page}`;
    if (pendingRef.current.has(pendingKey)) return;
    pendingRef.current.add(pendingKey);
    const requestId = ++requestRef.current;
    if (replace) setLoading(true);
    setError("");
    try {
      const result = await invoke<GithubIssuePage>("github_list_issues", {
        repo: filter || null,
        page,
        perPage: PAGE_SIZE,
      });
      if (
        requestId !== requestRef.current ||
        activeFilterRef.current !== filter
      )
        return;
      const base = replace ? [] : (issuesCache.get(filter)?.items ?? []);
      const seen = new Set(base.map((issue) => issue.id));
      const merged = [
        ...base,
        ...result.items.filter((issue) => !seen.has(issue.id)),
      ];
      const entry: CacheEntry = {
        items: merged,
        totalCount: result.totalCount,
        nextPage: result.nextPage,
        hasMore: result.hasMore,
        fetchedAt: Date.now(),
      };
      issuesCache.set(filter, entry);
      setItems(entry.items);
      setTotalCount(entry.totalCount);
      setNextPage(entry.nextPage);
      setHasMore(entry.hasMore);
    } catch (error_) {
      if (requestId === requestRef.current) setError(errorMessage(error_));
    } finally {
      pendingRef.current.delete(pendingKey);
      if (requestId === requestRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    void store.ensureLoaded();
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (reposCache) return;
    void (async () => {
      try {
        const list = await invoke<GithubRepo[]>("github_list_repos");
        if (cancelled) return;
        reposCache = list;
        setRepos(list);
      } catch {
        // The repository filter is optional; the issue list still works.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const applyEntry = (entry: CacheEntry | null, fetching: boolean) => {
    setItems(entry?.items ?? []);
    setTotalCount(entry?.totalCount ?? 0);
    setNextPage(entry?.nextPage ?? null);
    setHasMore(entry?.hasMore ?? false);
    setError("");
    setLoading(fetching);
  };

  useEffect(() => {
    activeFilterRef.current = repoFilter;
    const cached = issuesCache.get(repoFilter);
    // eslint-disable-next-line react/set-state-in-effect -- Restores the cached page for the selected filter.
    applyEntry(cached ?? null, !cached);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL) return;
    void loadPage(repoFilter, 1, true);
  }, [repoFilter]);

  const changeView = (next: "list" | "grid") => {
    setView(next);
    localStorage.setItem(VIEW_KEY, next);
  };

  const refresh = () => {
    issuesCache.delete(repoFilter);
    void loadPage(repoFilter, 1, true);
  };

  const openLink = async (url: string) => {
    try {
      await openExternal(url);
    } catch (error_) {
      setError(`Could not open browser: ${errorMessage(error_)}`);
    }
  };

  const resolveProject = async (repo: string): Promise<AgentProject | null> => {
    await store.ensureLoaded();
    const snapshot = store.getSnapshot();
    const match = matchProjectForRepo(snapshot.projects, repo, workspace);
    if (match) return match;
    const buttons: { label: string; value: string; primary?: boolean }[] = [
      { label: "Cancel", value: "cancel" },
    ];
    if (workspace) {
      buttons.push({ label: "Use current workspace", value: "workspace" });
    }
    if (pickFolder) {
      buttons.push({ label: "Use existing folder", value: "folder" });
    }
    if (cloneProject) {
      buttons.push({ label: "Clone repository", value: "clone", primary: true });
    }
    const choice = await showArcDialog({
      title: `Open ${repo}`,
      message: `No Agents project matches ${repo}. Choose where the chat should run.`,
      buttons,
    });
    if (choice === "clone" && cloneProject) {
      return cloneProject(repo);
    }
    if (choice === "folder" && pickFolder) {
      const path = await pickFolder();
      if (!path) return null;
      return store.addProject(path);
    }
    if (choice === "workspace") {
      if (!workspace) return null;
      return (
        snapshot.projects.find((project) => project.path === workspace) ??
        store.addProject(workspace)
      );
    }
    return null;
  };

  const startChat = async (issue: GithubIssue) => {
    const choice = await showArcDialog({
      title: `Start chat from ${issueKey(issue)}`,
      message: `The issue text is sent to your selected AI provider only after you choose an action. Pick how the chat should start.`,
      buttons: [
        { label: "Cancel", value: "cancel" },
        { label: "Write prompt in chat", value: "write", primary: true },
        { label: "Plan fix", value: "plan" },
        { label: "Review issue", value: "review" },
        { label: "Fix issue", value: "fix" },
      ],
    });
    if (
      choice !== "write" &&
      choice !== "plan" &&
      choice !== "review" &&
      choice !== "fix"
    )
      return;
    const key = issueKey(issue);
    setStartingIssue(key);
    setError("");
    try {
      const project = await resolveProject(issue.repo);
      if (!project) return;
      if (!(await ensureProjectTrusted(project))) return;
      const detail = await invoke<GithubIssueDetail>("github_issue_detail", {
        repo: issue.repo,
        number: issue.number,
      });
      const context = buildIssueContext(issue, detail);
      const action: IssueQuickAction | "write" = choice;
      onStartChat({
        projectId: project.id,
        prompt:
          action === "write"
            ? context
            : buildQuickActionPrompt(action, context),
        autoSend: action !== "write",
      });
    } catch (error_) {
      setError(errorMessage(error_));
    } finally {
      setStartingIssue(null);
    }
  };

  const normalizedQuery = query.trim().toLowerCase();
  const visibleItems = normalizedQuery
    ? items.filter(
        (issue) =>
          issue.title.toLowerCase().includes(normalizedQuery) ||
          issue.repo.toLowerCase().includes(normalizedQuery),
      )
    : items;
  const setupRequired = needsGithubSetup(error);
  const repositoryOptions = [
    { value: "", label: "All repositories" },
    ...repos.map((repo) => ({
      value: repo.nameWithOwner,
      label: repo.nameWithOwner,
    })),
  ];

  const viewSwitch = (
    <IconButton
      className="issues-view-switch"
      label={
        view === "list" ? "Switch to grid view" : "Switch to list view"
      }
      active={view === "grid"}
      onClick={() => changeView(view === "list" ? "grid" : "list")}
    >
      <span className={view === "list" ? "active" : ""}>
        <List size={14} />
      </span>
      <span className={view === "grid" ? "active" : ""}>
        <LayoutGrid size={14} />
      </span>
    </IconButton>
  );

  return (
    <div className="issues-panel">
      <header className="issues-header">
        <div className="issues-heading">
          <CircleDot size={20} />
          <div>
            <strong>Issues</strong>
            <span>
              {items.length}
              {totalCount > items.length ? ` of ${totalCount}` : ""} open
            </span>
          </div>
        </div>
        <div className="issues-header-actions">
          <div className="issues-search">
            <Search size={15} />
            <Input
              value={query}
              placeholder="Filter loaded issues"
              aria-label="Filter loaded issues"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <Select
            value={repoFilter}
            options={repositoryOptions}
            onChange={setRepoFilter}
            ariaLabel="Filter by repository"
            size="sm"
            menuMaxHeight={320}
          />
          <Button
            variant="secondary"
            iconOnly
            title="Refresh issues"
            aria-label="Refresh issues"
            loading={loading}
            onClick={refresh}
          >
            <RefreshCw size={15} />
          </Button>
          {viewSwitch}
        </div>
      </header>

      <section className={`issues-content issues-view-${view}`}>
        {error ? (
          <EmptyState
            error
            icon={<CircleDot size={20} />}
            title={setupRequired ? "GitHub setup needed" : "Could not load issues"}
            description={
              setupRequired
                ? `${error} Open the GitHub panel to install or sign in to the GitHub CLI.`
                : error
            }
            action={<Button onClick={refresh}>Try again</Button>}
          />
        ) : loading && !items.length ? (
          <div className="issues-loading">
            <LoaderCircle className="issues-spin" size={20} />
            <span>Loading issues...</span>
          </div>
        ) : !items.length ? (
          <EmptyState
            icon={<CircleDot size={20} />}
            title="No open issues"
            description="Open issues from your repositories appear here."
          />
        ) : (
          <>
            <div className="issues-list">
              {visibleItems.map((issue) => (
                <Card
                  key={issue.id}
                  className="issues-card"
                  header={
                    <div className="issues-card-heading">
                      <span className="issues-repo">{issue.repo}</span>
                      <span className="issues-number">#{issue.number}</span>
                    </div>
                  }
                  footer={
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void openLink(issue.url)}
                      >
                        Open on GitHub
                        <ExternalLink size={14} />
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        loading={startingIssue === issueKey(issue)}
                        onClick={() => void startChat(issue)}
                      >
                        <MessageSquarePlus size={14} />
                        Start chat
                      </Button>
                    </>
                  }
                >
                  <Button
                    variant="ghost"
                    className="issues-title"
                    onClick={() => void openLink(issue.url)}
                  >
                    {issue.title}
                  </Button>
                  <div className="issues-meta">
                    <span>{issue.author}</span>
                    <span>
                      {issue.comments} comment
                      {issue.comments === 1 ? "" : "s"}
                    </span>
                    <span>{formatRelativeTime(issue.updatedAt)}</span>
                  </div>
                  {issue.labels.length ? (
                    <div
                      className="issues-labels"
                      title={formatIssueLabels(issue.labels)}
                    >
                      {issue.labels.map((label) => (
                        <Badge key={label.name}>{label.name}</Badge>
                      ))}
                    </div>
                  ) : null}
                </Card>
              ))}
              {!visibleItems.length ? (
                <EmptyState
                  compact
                  icon={<Search size={20} />}
                  title="No matches"
                  description="No loaded issue matches the text filter."
                />
              ) : null}
            </div>
            {hasMore ? (
              <div className="issues-load-more">
                <Button
                  variant="secondary"
                  loading={loading}
                  onClick={() => {
                    if (nextPage) void loadPage(repoFilter, nextPage, false);
                  }}
                >
                  Load more
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
