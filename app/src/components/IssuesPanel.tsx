import { useEffect, useRef, useState } from "react";
import {
  Check,
  CircleDot,
  ExternalLink,
  FolderGit2,
  FolderOpen,
  GitFork,
  ListChecks,
  LoaderCircle,
  MessageSquarePlus,
  PenLine,
  RefreshCw,
  Search,
  SearchCheck,
  Wrench,
} from "lucide-react";
import { store } from "../lib/agents/store";
import { ensureProjectTrusted } from "../lib/agents/trust";
import type {
  AgentProject,
  GithubRepo,
  IssueChatSeed,
} from "../lib/agents/types";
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
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  IconButton,
  Input,
  Select,
} from "../ui";
import "./IssuesPanel.css";

const PAGE_SIZE = 30;
const CACHE_TTL = 60_000;

type ChatAction = IssueQuickAction | "write";
type ChatLocation = "clone" | "workspace" | "folder";

const CHAT_ACTIONS: {
  value: ChatAction;
  label: string;
  hint: string;
  icon: typeof PenLine;
}[] = [
  {
    value: "write",
    label: "Write my own prompt",
    hint: "Puts the issue in the composer. Nothing is sent until you send it.",
    icon: PenLine,
  },
  {
    value: "plan",
    label: "Plan a fix",
    hint: "Lists the affected files, steps, and risks. No file changes.",
    icon: ListChecks,
  },
  {
    value: "review",
    label: "Review the issue",
    hint: "Explains the likely cause and how to fix it. No file changes.",
    icon: SearchCheck,
  },
  {
    value: "fix",
    label: "Fix the issue",
    hint: "Makes the smallest change that resolves it and runs the checks.",
    icon: Wrench,
  },
];

type CacheEntry = {
  items: GithubIssue[];
  totalCount: number;
  nextPage: number | null;
  hasMore: boolean;
  fetchedAt: number;
};

const issuesCache = new Map<string, CacheEntry>();
let reposCache: GithubRepo[] | null = null;

// Mobile has no shared AgentsHost module; RemoteApp passes these host actions.
// pickProjectFolder stays unset because the remote has no native folder picker.
export type IssuesHost = {
  openExternalUrl: (url: string) => void | Promise<void>;
  cloneProject: (slug: string) => Promise<AgentProject | null>;
  // True when store.addProject() can open a native folder picker.
  pickProjectFolder?: boolean;
};

function needsGithubSetup(message: string) {
  return /not installed|not signed in|not authenticated|gh auth|github cli/i.test(
    message,
  );
}

export default function IssuesPanel({
  workspace,
  onStartChat,
  host,
}: {
  workspace: string;
  onStartChat: (seed: IssueChatSeed) => void;
  host: IssuesHost;
}) {
  const [repos, setRepos] = useState<GithubRepo[]>(() => reposCache ?? []);
  const [repoFilter, setRepoFilter] = useState("");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<GithubIssue[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [startingIssue, setStartingIssue] = useState<string | null>(null);
  const [chatDraft, setChatDraft] = useState<{
    issue: GithubIssue;
    project: AgentProject | null;
  } | null>(null);
  const [chatAction, setChatAction] = useState<ChatAction>("write");
  const [chatLocation, setChatLocation] = useState<ChatLocation>("clone");
  const requestRef = useRef(0);
  const pendingRef = useRef(new Set<string>());
  const activeFilterRef = useRef(repoFilter);

  const loadPage = async (filter: string, page: number, replace: boolean) => {
    const pendingKey = `${filter}:${page}`;
    if (pendingRef.current.has(pendingKey)) return;
    pendingRef.current.add(pendingKey);
    const requestId = ++requestRef.current;
    if (replace) setLoading(true);
    setLoadError("");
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
      if (requestId === requestRef.current) setLoadError(errorMessage(error_));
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
    setLoadError("");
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

  const refresh = () => {
    issuesCache.delete(repoFilter);
    setActionError("");
    void loadPage(repoFilter, 1, true);
  };

  const openLink = (url: string) => void host.openExternalUrl(url);

  const locationOptions = [
    {
      value: "clone" as const,
      label: "Clone repository",
      hint: "Clones it and adds it as an Agents project.",
      icon: GitFork,
    },
    ...(workspace
      ? [
          {
            value: "workspace" as const,
            label: "Use current workspace",
            hint: workspace,
            icon: FolderGit2,
          },
        ]
      : []),
    ...(host.pickProjectFolder
      ? [
          {
            value: "folder" as const,
            label: "Choose a folder",
            hint: "Use a local copy you already have.",
            icon: FolderOpen,
          },
        ]
      : []),
  ];

  const openChatDialog = async (issue: GithubIssue) => {
    setActionError("");
    await store.ensureLoaded();
    const match = matchProjectForRepo(
      store.getSnapshot().projects,
      issue.repo,
      workspace,
    );
    setChatAction("write");
    setChatLocation("clone");
    setChatDraft({ issue, project: match ?? null });
  };

  const resolveLocation = async (
    repo: string,
    location: ChatLocation,
  ): Promise<AgentProject | null> => {
    if (location === "clone") return host.cloneProject(repo);
    if (location === "folder") return store.addProject();
    if (!workspace) return null;
    return (
      store
        .getSnapshot()
        .projects.find((project) => project.path === workspace) ??
      store.addProject(workspace)
    );
  };

  const startChat = async () => {
    if (!chatDraft) return;
    const { issue, project: matched } = chatDraft;
    const action = chatAction;
    const location = chatLocation;
    setChatDraft(null);
    const key = issueKey(issue);
    setStartingIssue(key);
    try {
      const project = matched ?? (await resolveLocation(issue.repo, location));
      if (!project) return;
      if (!(await ensureProjectTrusted(project))) return;
      const detail = await invoke<GithubIssueDetail>("github_issue_detail", {
        repo: issue.repo,
        number: issue.number,
      });
      const context = buildIssueContext(issue, detail);
      onStartChat({
        projectId: project.id,
        prompt:
          action === "write"
            ? context
            : buildQuickActionPrompt(action, context),
        autoSend: action !== "write",
      });
    } catch (error_) {
      setActionError(`Could not start the chat. ${errorMessage(error_)}`);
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
  const setupRequired = needsGithubSetup(loadError);
  const feedback = actionError || (loadError && items.length ? loadError : "");
  const countLabel =
    loading && !items.length
      ? "Loading issues…"
      : loadError && !items.length
        ? "Unavailable"
        : `${items.length}${totalCount > items.length ? ` of ${totalCount}` : ""}`;
  const repositoryOptions = [
    { value: "", label: "All repositories" },
    ...repos.map((repo) => ({
      value: repo.nameWithOwner,
      label: repo.nameWithOwner,
    })),
  ];

  return (
    <div className="issues-panel">
      <header className="issues-header">
        <div className="issues-heading">
          <CircleDot size={15} />
          <strong>Issues</strong>
        </div>
        <IconButton
          label="Refresh issues"
          disabled={loading}
          aria-busy={loading}
          onClick={refresh}
        >
          {loading ? (
            <LoaderCircle className="issues-spin" size={15} />
          ) : (
            <RefreshCw size={15} />
          )}
        </IconButton>
      </header>

      <section className="issues-content">
        <div className="issues-section-heading">
          <h2>Open issues</h2>
          <span className="issues-count" role="status">
            {countLabel}
          </span>
        </div>
        <div className="issues-toolbar">
          <div className="issues-repo-filter">
            <Select
              value={repoFilter}
              options={repositoryOptions}
              onChange={setRepoFilter}
              ariaLabel="Filter by repository"
              menuMaxHeight={320}
            />
          </div>
          <Input
            type="search"
            value={query}
            placeholder="Filter loaded issues"
            aria-label="Filter loaded issues"
            leading={<Search size={14} />}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <div className="issues-scroll" aria-busy={loading}>
          {feedback ? (
            <div className="issues-feedback" role="alert">
              <span>{feedback}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setActionError("");
                  if (items.length) setLoadError("");
                }}
              >
                Dismiss
              </Button>
            </div>
          ) : null}

          {loadError && !items.length ? (
            <EmptyState
              error
              icon={<CircleDot size={20} />}
              title={
                setupRequired ? "GitHub setup needed" : "Could not load issues"
              }
              description={
                setupRequired
                  ? `${loadError} Install or sign in to the GitHub CLI on the host machine, then try again.`
                  : loadError
              }
              action={<Button onClick={refresh}>Try again</Button>}
            />
          ) : loading && !items.length ? (
            <div className="issues-loading">
              <LoaderCircle className="issues-spin" size={20} />
              <span>Loading issues…</span>
            </div>
          ) : !items.length ? (
            repoFilter ? (
              <EmptyState
                icon={<CircleDot size={20} />}
                title={`No open issues in ${repoFilter}`}
                description="This repository has no open issues."
                action={
                  <Button onClick={() => setRepoFilter("")}>
                    Show all repositories
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<CircleDot size={20} />}
                title="No open issues"
                description="Open issues from your repositories appear here."
                action={<Button onClick={refresh}>Refresh</Button>}
              />
            )
          ) : !visibleItems.length ? (
            <EmptyState
              compact
              icon={<Search size={20} />}
              title={`No matches for “${query.trim()}”`}
              description="Clear the text filter to see all loaded issues."
              action={
                <Button onClick={() => setQuery("")}>Clear filter</Button>
              }
            />
          ) : (
            <>
              <ul className="issues-list">
                {visibleItems.map((issue) => {
                  const key = issueKey(issue);
                  return (
                    <li key={issue.id} className="issues-row">
                      <CircleDot className="issues-row-icon" size={14} />
                      <div className="issues-row-details">
                        <strong className="issues-title" title={issue.title}>
                          {issue.title}
                        </strong>
                        <div className="issues-meta">
                          <span className="issues-repo" title={issue.repo}>
                            {issue.repo}
                          </span>
                          <span className="issues-number">#{issue.number}</span>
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
                      </div>
                      <div className="issues-row-actions">
                        <IconButton
                          size="sm"
                          label={`Open ${key} on GitHub`}
                          onClick={() => openLink(issue.url)}
                        >
                          <ExternalLink size={14} />
                        </IconButton>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={startingIssue === key}
                          disabled={
                            startingIssue !== null && startingIssue !== key
                          }
                          onClick={() => void openChatDialog(issue)}
                        >
                          <MessageSquarePlus size={14} />
                          Start chat
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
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
        </div>
      </section>

      <Dialog
        open={chatDraft !== null}
        title={chatDraft ? `Start chat from ${issueKey(chatDraft.issue)}` : ""}
        description={chatDraft?.issue.title}
        onClose={() => setChatDraft(null)}
        closeButton
        className="issues-chat-dialog"
        footer={
          <>
            <Button variant="ghost" onClick={() => setChatDraft(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void startChat()}>
              Start chat
            </Button>
          </>
        }
      >
        {chatDraft ? (
          <div className="issues-chat-form">
            <section className="issues-chat-group">
              <h3 id="issues-chat-action">How to start</h3>
              <div
                className="issues-choices"
                role="radiogroup"
                aria-labelledby="issues-chat-action"
              >
                {CHAT_ACTIONS.map(({ value, label, hint, icon: Icon }) => (
                  <Button
                    key={value}
                    variant="ghost"
                    role="radio"
                    aria-checked={chatAction === value}
                    className={`issues-choice${chatAction === value ? " is-selected" : ""}`}
                    onClick={() => setChatAction(value)}
                  >
                    <Icon size={16} />
                    <span className="issues-choice-text">
                      <strong>{label}</strong>
                      <span>{hint}</span>
                    </span>
                    <Check className="issues-choice-check" size={14} />
                  </Button>
                ))}
              </div>
            </section>

            <section className="issues-chat-group">
              <h3 id="issues-chat-project">Project</h3>
              {chatDraft.project ? (
                <div className="issues-chat-project">
                  <FolderGit2 size={16} />
                  <span className="issues-choice-text">
                    <strong>{chatDraft.project.name}</strong>
                    <span title={chatDraft.project.path}>
                      {chatDraft.project.path}
                    </span>
                  </span>
                </div>
              ) : (
                <>
                  <p className="issues-chat-note">
                    No Agents project matches {chatDraft.issue.repo}. Choose
                    where the chat runs.
                  </p>
                  <div
                    className="issues-choices"
                    role="radiogroup"
                    aria-labelledby="issues-chat-project"
                  >
                    {locationOptions.map(
                      ({ value, label, hint, icon: Icon }) => (
                        <Button
                          key={value}
                          variant="ghost"
                          role="radio"
                          aria-checked={chatLocation === value}
                          className={`issues-choice${chatLocation === value ? " is-selected" : ""}`}
                          onClick={() => setChatLocation(value)}
                        >
                          <Icon size={16} />
                          <span className="issues-choice-text">
                            <strong>{label}</strong>
                            <span title={hint}>{hint}</span>
                          </span>
                          <Check className="issues-choice-check" size={14} />
                        </Button>
                      ),
                    )}
                  </div>
                </>
              )}
            </section>

            <p className="issues-chat-note">
              {chatAction === "write"
                ? "The issue text goes to your AI provider only when you send the message."
                : "The issue text is sent to your selected AI provider as soon as the chat starts."}
            </p>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
