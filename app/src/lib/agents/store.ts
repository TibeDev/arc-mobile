import { agentsApi, subscribeAgents } from "./api";
import { errorMessage } from "../errors";
import { lastFolderFor } from "./folders";
import type {
  AgentApproval,
  AgentFolder,
  AgentItem,
  AgentModel,
  AgentModelRef,
  AgentOption,
  AgentPermissionMode,
  AgentProject,
  AgentProviderInstance,
  AgentQuestion,
  AgentRun,
  AgentSidebarEntry,
  AgentSubagent,
  AgentSubagentDetail,
  AgentSubagentSummary,
  AgentThread,
  AgentThreadDetail,
  AgentThreadSummary,
  ComposerSeed,
  IssueChatSeed,
  ProviderCommand,
  ProviderSkill,
  ProviderStatus,
} from "./types";

export type AgentsState = {
  loaded: boolean;
  loading: boolean;
  error: string;
  projects: AgentProject[];
  folders: AgentFolder[];
  providers: AgentProviderInstance[];
  threads: AgentThreadSummary[];
  activeProjectId: string | null;
  activeThreadId: string | null;
  activeSubagentId: string | null;
  detail: AgentThreadDetail | null;
  subagentDetail: AgentSubagentDetail | null;
  status: ProviderStatus | null;
  models: AgentModel[];
  modelsByProvider: Record<string, AgentModel[]>;
  agentOptions: AgentOption[];
  commands: ProviderCommand[];
  skills: ProviderSkill[];
  chatSeed: IssueChatSeed | null;
  composerSeed: ComposerSeed | null;
};

const initialState: AgentsState = {
  loaded: false,
  loading: false,
  error: "",
  projects: [],
  folders: [],
  providers: [],
  threads: [],
  activeProjectId: null,
  activeThreadId: null,
  activeSubagentId: null,
  detail: null,
  subagentDetail: null,
  status: null,
  models: [],
  modelsByProvider: {},
  agentOptions: [],
  commands: [],
  skills: [],
  chatSeed: null,
  composerSeed: null,
};

let state: AgentsState = initialState;
let composerSeedId = 0;

const subscribers = new Set<() => void>();
let listenersStarted: Promise<void> | null = null;
let ensureLoadedRequest: Promise<void> | null = null;
let refreshThreadsRequest: Promise<void> | null = null;
let refreshProjectsRequest: Promise<void> | null = null;
const threadOpenRequests = new Map<string, Promise<AgentThreadDetail>>();
const catalogRequests = new Map<string, Promise<void>>();

function setState(patch: Partial<AgentsState>) {
  state = { ...state, ...patch };
  for (const subscriber of subscribers) subscriber();
}

function upsertById<T extends { id: string }>(list: T[], value: T): T[] {
  return list.some((entry) => entry.id === value.id)
    ? list.map((entry) => (entry.id === value.id ? value : entry))
    : [...list, value];
}

function setIdle(threadId: string) {
  setState({
    threads: state.threads.map((thread) =>
      thread.id === threadId ? { ...thread, uiStatus: "idle" } : thread,
    ),
    detail:
      state.detail?.thread.id === threadId
        ? {
            ...state.detail,
            thread: { ...state.detail.thread, uiStatus: "idle" },
          }
        : state.detail,
  });
}

function fail(error: unknown) {
  const message = errorMessage(error);
  if (/provider disconnected/i.test(message)) return;
  setState({ error: message });
}

function upsertThread(thread: AgentThread) {
  const existing = state.threads.find((entry) => entry.id === thread.id);
  const summary: AgentThreadSummary = {
    id: thread.id,
    projectId: thread.projectId,
    providerInstanceId: thread.providerInstanceId,
    title: thread.title,
    model: thread.model,
    uiStatus: thread.uiStatus,
    worktreePath: thread.worktreePath,
    updatedAt: thread.updatedAt,
    archivedAt: thread.archivedAt,
    lastVisitedAt: thread.lastVisitedAt,
    folderId: thread.folderId,
    sortOrder: thread.sortOrder ?? 0,
    hasMessages:
      existing?.hasMessages ||
      (state.detail?.thread.id === thread.id &&
        state.detail.items.some((item) => item.kind === "user")),
    subagents: existing?.subagents ?? [],
    pendingApprovals: existing?.pendingApprovals ?? [],
    pendingQuestions: existing?.pendingQuestions ?? [],
  };
  const exists = state.threads.some((entry) => entry.id === thread.id);
  const threads = exists
    ? state.threads.map((entry) => (entry.id === thread.id ? summary : entry))
    : [summary, ...state.threads];
  const detail =
    state.detail && state.detail.thread.id === thread.id
      ? { ...state.detail, thread }
      : state.detail;
  setState({ threads, detail });
}

function upsertRun(run: AgentRun) {
  if (!state.detail || state.detail.thread.id !== run.threadId) return;
  setState({ detail: { ...state.detail, runs: upsertById(state.detail.runs, run) } });
}

function markHasMessages(threadId: string): AgentThreadSummary[] {
  return state.threads.some((thread) => thread.id === threadId && !thread.hasMessages)
    ? state.threads.map((thread) =>
        thread.id === threadId ? { ...thread, hasMessages: true } : thread,
      )
    : state.threads;
}

function upsertItem(item: AgentItem) {
  // Older hosts send items without a thread id; treat those as the open chat.
  const threadId = item.threadId ?? state.detail?.thread.id;
  if (!threadId) return;
  if (item.subagentId) {
    if (
      state.subagentDetail?.subagent.id !== item.subagentId
    ) {
      return;
    }
    setState({
      subagentDetail: {
        ...state.subagentDetail,
        items: upsertById(state.subagentDetail.items, item),
      },
    });
    return;
  }
  const threads = item.kind === "user" ? markHasMessages(threadId) : state.threads;
  if (state.detail?.thread.id !== threadId) {
    if (threads !== state.threads) setState({ threads });
    return;
  }
  setState({
    detail: { ...state.detail, items: upsertById(state.detail.items, item) },
    threads,
  });
}

function upsertSubagent(subagent: AgentSubagent) {
  const summary: AgentSubagentSummary = {
    id: subagent.id,
    threadId: subagent.threadId,
    parentSubagentId: subagent.parentSubagentId,
    title: subagent.title,
    agent: subagent.agent,
    status: subagent.status,
    lastActivity: subagent.lastActivity,
    updatedAt: subagent.updatedAt,
  };
  const merge = (list: AgentSubagentSummary[]) => upsertById(list, summary);
  setState({
    threads: state.threads.map((thread) =>
      thread.id === subagent.threadId
        ? { ...thread, subagents: merge(thread.subagents) }
        : thread,
    ),
    detail:
      state.detail?.thread.id === subagent.threadId
        ? { ...state.detail, subagents: merge(state.detail.subagents) }
        : state.detail,
    subagentDetail:
      state.subagentDetail?.subagent.id === subagent.id
        ? { ...state.subagentDetail, subagent }
        : state.subagentDetail,
  });
}

function upsertApproval(approval: AgentApproval) {
  const threads = state.threads.map((thread) =>
    thread.id === approval.threadId
      ? {
          ...thread,
          pendingApprovals: approval.decision
            ? thread.pendingApprovals.filter((entry) => entry.id !== approval.id)
            : upsertById(thread.pendingApprovals, approval),
        }
      : thread,
  );
  setState({
    threads,
    detail:
      state.detail?.thread.id === approval.threadId
        ? {
            ...state.detail,
            approvals: upsertById(state.detail.approvals, approval),
          }
        : state.detail,
  });
}

function upsertQuestion(question: AgentQuestion) {
  const threads = state.threads.map((thread) =>
    thread.id === question.threadId
      ? {
          ...thread,
          pendingQuestions:
            question.status === "pending"
              ? upsertById(thread.pendingQuestions, question)
              : thread.pendingQuestions.filter((entry) => entry.id !== question.id),
        }
      : thread,
  );
  setState({
    threads,
    detail:
      state.detail?.thread.id === question.threadId
        ? {
            ...state.detail,
            questions: upsertById(state.detail.questions, question),
          }
        : state.detail,
  });
}

const DELETED_ELSEWHERE = "This chat was deleted on another device.";
const pendingDeletes = new Set<string>();

function latestThreadIn(
  threads: AgentThreadSummary[],
  projectId: string | null,
): AgentThreadSummary | undefined {
  return threads
    .filter((thread) => thread.projectId === projectId && !thread.archivedAt)
    .sort((a, b) =>
      (b.lastVisitedAt ?? b.updatedAt).localeCompare(a.lastVisitedAt ?? a.updatedAt),
    )[0];
}

// The open chat no longer exists. Clear it so the screen and activeThreadId
// agree, then open the project's latest chat.
function leaveMissingThread(threadId: string, next: string | null) {
  const notice = pendingDeletes.has(threadId) ? null : DELETED_ELSEWHERE;
  const patch: Partial<AgentsState> = {
    activeThreadId: next,
    activeSubagentId: null,
    detail: null,
    subagentDetail: null,
  };
  if (notice) patch.error = notice;
  setState(patch);
  if (!next) return;
  // openThread clears the error on success, so show the notice again after it.
  void store.openThread(next).then(() => {
    if (notice && state.activeThreadId === next && !state.error) {
      setState({ error: notice });
    }
  });
}

function removeThread({ threadId }: { threadId: string }) {
  const threads = state.threads.filter((thread) => thread.id !== threadId);
  const wasOpen =
    state.activeThreadId === threadId || state.detail?.thread.id === threadId;
  setState({ threads });
  if (wasOpen) {
    leaveMissingThread(threadId, latestThreadIn(threads, state.activeProjectId)?.id ?? null);
  }
}

async function startListeners() {
  if (listenersStarted) return listenersStarted;
  listenersStarted = (async () => {
    const unsubscribe = await subscribeAgents({
      onThread: upsertThread,
      onThreadDeleted: removeThread,
      onRun: upsertRun,
      onItem: upsertItem,
      onApprovalRequested: upsertApproval,
      onApprovalResolved: upsertApproval,
      onQuestionRequested: upsertQuestion,
      onQuestionResolved: upsertQuestion,
      onSubagent: upsertSubagent,
      onProviderStatus: (status) => setState({ status }),
      onNotice: () => {
        void store.refreshProjects();
        void store.refreshThreads();
      },
      onModelsUpdated: ({ providerInstanceId, models }) => {
        const modelsByProvider = {
          ...state.modelsByProvider,
          [providerInstanceId]: models,
        };
        setState({
          modelsByProvider,
          ...(state.status?.instanceId === providerInstanceId ? { models } : {}),
        });
      },
      onSidebarChanged: ({ projectId }) => {
        void store.refreshThreads();
        void store.refreshFolders(projectId);
      },
    });
    // Intentionally keep the subscription for the lifetime of the module.
    void unsubscribe;
  })();
  return listenersStarted;
}

async function loadCatalog(providerId?: string) {
  const provider = providerId
    ? state.providers.find((entry) => entry.id === providerId)
    : (state.providers.find((entry) => entry.id === state.status?.instanceId) ??
      state.providers[0]);
  if (!provider || !state.status?.running) return;
  if (state.status.instanceId !== provider.id) return;
  const pending = catalogRequests.get(provider.id);
  if (pending) return pending;
  const request = (async () => {
    try {
      const [models, agentOptions, commands, skills] = await Promise.all([
        agentsApi.models(provider.id),
        agentsApi.agents(provider.id),
        agentsApi.commands(provider.id),
        agentsApi.skills(provider.id),
      ]);
      setState({
        models,
        modelsByProvider: { ...state.modelsByProvider, [provider.id]: models },
        agentOptions,
        commands,
        skills,
      });
    } catch {
      setState({
        models: [],
        modelsByProvider: { ...state.modelsByProvider, [provider.id]: [] },
        agentOptions: [],
        commands: [],
        skills: [],
      });
    }
  })();
  catalogRequests.set(provider.id, request);
  try {
    await request;
  } finally {
    catalogRequests.delete(provider.id);
  }
}

async function loadProjectsAndProviders() {
  const [projects, providers] = await Promise.all([
    agentsApi.listProjects(),
    agentsApi.listProviders(),
  ]);
  setState({
    projects,
    providers,
    activeProjectId:
      state.activeProjectId && projects.some((p) => p.id === state.activeProjectId)
        ? state.activeProjectId
        : (projects[0]?.id ?? null),
  });
}

export const store = {
  subscribe(subscriber: () => void) {
    subscribers.add(subscriber);
    return () => subscribers.delete(subscriber);
  },
  getSnapshot() {
    return state;
  },
  reset() {
    listenersStarted = null;
    ensureLoadedRequest = null;
    refreshThreadsRequest = null;
    refreshProjectsRequest = null;
    threadOpenRequests.clear();
    catalogRequests.clear();
    state = initialState;
    for (const subscriber of subscribers) subscriber();
  },
  ensureLoaded() {
    if (state.loaded) return Promise.resolve();
    if (ensureLoadedRequest) return ensureLoadedRequest;
    ensureLoadedRequest = (async () => {
      setState({ loading: true, error: "" });
      try {
        await startListeners();
        await Promise.all([
          loadProjectsAndProviders(),
          store.refreshStatus(),
        ]);
        await store.refreshFolders();
        if (state.activeProjectId) {
          await store.refreshThreads();
          if (state.activeThreadId) await store.openThread(state.activeThreadId);
        }
        setState({ loaded: true, loading: false });
        if (state.status?.running) void loadCatalog(state.status.instanceId);
      } catch (error) {
        setState({ loading: false, loaded: true });
        fail(error);
      } finally {
        ensureLoadedRequest = null;
      }
    })();
    return ensureLoadedRequest;
  },
  async refreshStatus() {
    try {
      setState({ status: await agentsApi.providerStatus() });
    } catch {
      // Keep the previous status.
    }
  },
  async resync() {
    try {
      await agentsApi.reconcile();
    } catch (error) {
      fail(error);
      return;
    }
    await store.refreshStatus();
    await store.refreshProjects();
    await store.refreshFolders();
    if (state.activeThreadId) await store.openThread(state.activeThreadId);
  },
  refreshProjects() {
    if (refreshProjectsRequest) return refreshProjectsRequest;
    refreshProjectsRequest = (async () => {
      try {
        await loadProjectsAndProviders();
        await store.refreshFolders();
        if (state.activeProjectId) await store.refreshThreads();
      } catch (error) {
        fail(error);
      } finally {
        refreshProjectsRequest = null;
      }
    })();
    return refreshProjectsRequest;
  },
  refreshThreads() {
    if (refreshThreadsRequest) return refreshThreadsRequest;
    refreshThreadsRequest = (async () => {
      try {
        const threads = await agentsApi.listThreads();
        const activeThreadId = state.activeThreadId;
        const latest = latestThreadIn(threads, state.activeProjectId);
        const activeMissing =
          activeThreadId !== null &&
          !threads.some((thread) => thread.id === activeThreadId);
        const normalized = threads.map((thread) => {
          const previous = state.threads.find((entry) => entry.id === thread.id);
          const next: AgentThreadSummary = {
            ...thread,
            sortOrder: thread.sortOrder ?? 0,
            pendingApprovals:
              thread.pendingApprovals ?? previous?.pendingApprovals ?? [],
            pendingQuestions:
              thread.pendingQuestions ?? previous?.pendingQuestions ?? [],
            subagents: thread.subagents ?? [],
          };
          if (!previous) return next;
          const merged = new Map(
            previous.subagents.map((subagent) => [subagent.id, subagent]),
          );
          for (const subagent of next.subagents) {
            merged.set(subagent.id, subagent);
          }
          return { ...next, subagents: [...merged.values()] };
        });
        setState({
          threads: normalized,
          activeThreadId:
            activeThreadId && !activeMissing ? activeThreadId : (latest?.id ?? null),
        });
        if (activeMissing) leaveMissingThread(activeThreadId, latest?.id ?? null);
        const activeProject = state.projects.find(
          (project) => project.id === state.activeProjectId,
        );
        if (!state.activeThreadId && activeProject?.trusted) {
          await store.createThreadFor(activeProject.id);
        }
      } catch (error) {
        fail(error);
      } finally {
        refreshThreadsRequest = null;
      }
    })();
    return refreshThreadsRequest;
  },
  async refreshFolders(projectId?: string) {
    const projectIds = projectId
      ? [projectId]
      : state.projects.map((project) => project.id);
    if (!projectIds.length) {
      if (!projectId) setState({ folders: [] });
      return;
    }
    const results = await Promise.allSettled(
      projectIds.map((id) => agentsApi.listFolders(id)),
    );
    const replacements = new Map<string, AgentFolder[]>();
    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        replacements.set(projectIds[index], result.value);
      }
    });
    if (!replacements.size) return;
    setState({
      folders: [
        ...state.folders.filter((folder) => !replacements.has(folder.projectId)),
        ...[...replacements.values()].flat(),
      ],
    });
  },
  async createFolder(projectId: string, name = "New folder") {
    try {
      const folder = await agentsApi.createFolder(projectId, name);
      setState({ folders: upsertById(state.folders, folder), error: "" });
      return folder;
    } catch (error) {
      fail(error);
      return null;
    }
  },
  async renameFolder(folderId: string, name: string) {
    try {
      const folder = await agentsApi.renameFolder(folderId, name);
      setState({ folders: upsertById(state.folders, folder), error: "" });
    } catch (error) {
      fail(error);
    }
  },
  async deleteFolder(folderId: string) {
    try {
      await agentsApi.deleteFolder(folderId);
      setState({
        folders: state.folders.filter((folder) => folder.id !== folderId),
        threads: state.threads.map((thread) =>
          thread.folderId === folderId
            ? { ...thread, folderId: undefined }
            : thread,
        ),
        detail:
          state.detail?.thread.folderId === folderId
            ? {
                ...state.detail,
                thread: { ...state.detail.thread, folderId: undefined },
              }
            : state.detail,
        error: "",
      });
    } catch (error) {
      fail(error);
    }
  },
  async applySidebarOrder(projectId: string, entries: AgentSidebarEntry[]) {
    const previousThreads = state.threads;
    const previousFolders = state.folders;
    const threadOrders = new Map<
      string,
      { folderId?: string; sortOrder: number }
    >();
    const folderOrders = new Map<string, number>();
    let root = 0;
    const folderCounters = new Map<string, number>();
    for (const entry of entries) {
      if (entry.kind === "folder") {
        folderOrders.set(entry.id, root * 1024);
        root += 1;
      } else if (entry.folderId) {
        const count = folderCounters.get(entry.folderId) ?? 0;
        threadOrders.set(entry.id, {
          folderId: entry.folderId,
          sortOrder: count * 1024,
        });
        folderCounters.set(entry.folderId, count + 1);
      } else {
        threadOrders.set(entry.id, { folderId: undefined, sortOrder: root * 1024 });
        root += 1;
      }
    }
    setState({
      threads: state.threads.map((thread) => {
        const order = threadOrders.get(thread.id);
        return order ? { ...thread, ...order } : thread;
      }),
      folders: state.folders.map((folder) => {
        const order = folderOrders.get(folder.id);
        return order === undefined ? folder : { ...folder, sortOrder: order };
      }),
    });
    try {
      await agentsApi.applySidebarOrder(projectId, entries);
    } catch (error) {
      setState({ threads: previousThreads, folders: previousFolders });
      fail(error);
    }
  },
  async selectProject(projectId: string) {
    if (state.activeProjectId === projectId) return;
    setState({
      activeProjectId: projectId,
      activeThreadId: null,
      activeSubagentId: null,
      detail: null,
      subagentDetail: null,
    });
    await store.refreshThreads();
    if (state.activeThreadId) await store.openThread(state.activeThreadId);
  },
  async addProject(path?: string): Promise<AgentProject | null> {
    try {
      const selected = path ?? (await agentsApi.pickProject());
      if (!selected) return null;
      const project = await agentsApi.addProject(selected);
      await store.refreshProjects();
      await store.selectProject(project.id);
      setState({ error: "" });
      return project;
    } catch (error) {
      fail(error);
      return null;
    }
  },
  async removeProject(projectId: string) {
    try {
      await agentsApi.removeProject(projectId);
      await store.refreshProjects();
      setState({
        folders: state.folders.filter((folder) => folder.projectId !== projectId),
      });
      if (state.activeProjectId === projectId) {
        setState({
          activeProjectId: null,
          activeThreadId: null,
          activeSubagentId: null,
          detail: null,
          subagentDetail: null,
        });
      }
      setState({ error: "" });
    } catch (error) {
      fail(error);
    }
  },
  async setTrust(projectId: string, trusted: boolean): Promise<boolean> {
    try {
      const project = await agentsApi.setProjectTrust(projectId, trusted);
      setState({
        projects: state.projects.map((entry) =>
          entry.id === project.id ? project : entry,
        ),
        error: "",
      });
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  },
  async createThreadFor(
    projectId: string,
    providerId?: string,
    model?: AgentModelRef,
  ): Promise<string | null> {
    const provider = providerId
      ? state.providers.find((entry) => entry.id === providerId)
      : (state.providers.find((entry) => entry.id === state.status?.instanceId) ??
        state.providers[0]);
    if (!projectId || !provider) return null;
    try {
      const remembered = lastFolderFor(projectId);
      const folder = remembered
        ? state.folders.find(
            (entry) => entry.id === remembered && entry.projectId === projectId,
          )
        : undefined;
      const thread = await agentsApi.createThread(
        projectId,
        provider.id,
        model,
        folder?.id,
      );
      upsertThread(thread);
      setState({ activeProjectId: projectId, activeThreadId: thread.id });
      await store.openThread(thread.id);
      setState({ error: "" });
      return thread.id;
    } catch (error) {
      fail(error);
      return null;
    }
  },
  async createThread(providerId?: string, model?: AgentModelRef) {
    if (!state.activeProjectId) return;
    await store.createThreadFor(state.activeProjectId, providerId, model);
  },
  async openThreadForProject(projectId: string, threadId: string) {
    setState({
      activeProjectId: projectId,
      activeThreadId: threadId,
      activeSubagentId: null,
      detail: null,
      subagentDetail: null,
    });
    await store.openThread(threadId);
  },
  async openThread(threadId: string) {
    setState({
      activeThreadId: threadId,
      activeSubagentId: null,
      subagentDetail: null,
    });
    try {
      let request = threadOpenRequests.get(threadId);
      if (!request) {
        request = agentsApi.openThread(threadId);
        threadOpenRequests.set(threadId, request);
        void request.finally(() => {
          if (threadOpenRequests.get(threadId) === request) {
            threadOpenRequests.delete(threadId);
          }
        }).catch(() => undefined);
      }
      const detail = await request;
      // A newer open, delete, or switch won the race; drop this response.
      if (state.activeThreadId !== threadId) return;
      setState({
        activeProjectId: detail.thread.projectId,
        detail,
        error: "",
        threads: state.threads.map((thread) =>
          thread.id === threadId
            ? {
                ...thread,
                folderId: detail.thread.folderId ?? thread.folderId,
                sortOrder: detail.thread.sortOrder ?? thread.sortOrder,
                hasMessages: detail.items.some((item) => item.kind === "user"),
                pendingApprovals: detail.approvals.filter(
                  (approval) => !approval.decision,
                ),
                pendingQuestions: detail.questions.filter(
                  (question) => question.status === "pending",
                ),
              }
            : thread,
        ),
      });
      void store.ensureModels(detail.thread.providerInstanceId);
    } catch (error) {
      if (state.activeThreadId === threadId) fail(error);
    }
  },
  async openSubagent(subagentId: string) {
    try {
      const subagentDetail = await agentsApi.openSubagent(subagentId);
      const threadId = subagentDetail.subagent.threadId;
      if (state.activeThreadId !== threadId) {
        const thread = state.threads.find((entry) => entry.id === threadId);
        if (thread) setState({ activeProjectId: thread.projectId });
        await store.openThread(threadId);
      }
      setState({ activeSubagentId: subagentId, subagentDetail, error: "" });
    } catch (error) {
      fail(error);
    }
  },
  closeSubagent() {
    setState({ activeSubagentId: null, subagentDetail: null });
  },
  async setThreadModel(threadId: string, model: AgentModelRef | null) {
    try {
      const thread = await agentsApi.setThreadModel(threadId, model);
      upsertThread(thread);
    } catch (error) {
      fail(error);
    }
  },
  async setThreadPermissionMode(threadId: string, mode: AgentPermissionMode) {
    try {
      const thread = await agentsApi.setThreadPermissionMode(threadId, mode);
      upsertThread(thread);
    } catch (error) {
      fail(error);
    }
  },
  async setThreadProvider(threadId: string, providerId: string) {
    try {
      const thread = await agentsApi.setThreadProvider(threadId, providerId);
      upsertThread(thread);
      setState({ models: state.modelsByProvider[providerId] ?? [] });
    } catch (error) {
      fail(error);
      throw error;
    }
  },
  async ensureModels(providerId: string) {
    if (!providerId || state.modelsByProvider[providerId]) return;
    if (!state.status?.running || state.status.instanceId !== providerId) {
      await store.startProvider(providerId);
      return;
    }
    await loadCatalog(providerId);
  },
  async loadProviderModels(providerId: string) {
    if (!providerId || state.modelsByProvider[providerId]) return;
    try {
      const models = await agentsApi.models(providerId);
      setState({
        modelsByProvider: { ...state.modelsByProvider, [providerId]: models },
      });
    } catch (error) {
      fail(error);
    }
  },
  async renameThread(threadId: string, title: string) {
    try {
      await agentsApi.renameThread(threadId, title);
      await store.refreshThreads();
    } catch (error) {
      fail(error);
    }
  },
  async archiveThread(threadId: string, archived: boolean) {
    try {
      await agentsApi.archiveThread(threadId, archived);
      await store.refreshThreads();
      if (archived && state.activeThreadId === threadId) {
        setState({
          activeThreadId: null,
          activeSubagentId: null,
          detail: null,
          subagentDetail: null,
        });
      }
    } catch (error) {
      fail(error);
    }
  },
  async deleteThread(threadId: string) {
    pendingDeletes.add(threadId);
    try {
      await agentsApi.deleteThread(threadId);
      removeThread({ threadId });
      await store.refreshThreads();
    } catch (error) {
      fail(error);
    } finally {
      pendingDeletes.delete(threadId);
    }
  },
  async startProvider(providerId?: string) {
    try {
      const status = await agentsApi.providerStart(providerId);
      setState({ status, error: "" });
      await loadCatalog(status.instanceId);
    } catch (error) {
      fail(error);
      try {
        setState({ status: await agentsApi.providerStatus() });
      } catch {
        // Keep the previous status.
      }
    }
  },
  async stopProvider() {
    try {
      setState({ status: await agentsApi.providerStop(), error: "" });
    } catch (error) {
      fail(error);
    }
  },
  async restartProvider(providerId?: string) {
    try {
      const status = await agentsApi.providerRestart(providerId);
      setState({ status, error: "" });
      await loadCatalog(status.instanceId);
    } catch (error) {
      fail(error);
    }
  },
  async send(threadId: string, text: string, model?: AgentModelRef) {
    setState({
      threads: state.threads.map((thread) =>
        thread.id === threadId ? { ...thread, uiStatus: "working" } : thread,
      ),
      detail:
        state.detail?.thread.id === threadId
          ? {
              ...state.detail,
              thread: { ...state.detail.thread, uiStatus: "working" },
            }
          : state.detail,
    });
    const providerId = state.threads.find((thread) => thread.id === threadId)
      ?.providerInstanceId;
    if (!state.status?.running || state.status.instanceId !== providerId) {
      await store.startProvider(providerId);
    }
    try {
      await agentsApi.send(threadId, text, model);
      setState({ error: "" });
    } catch (error) {
      const message = errorMessage(error);
      const providerFailure =
        /not running|unavailable|connection refused|health check|disconnected/i.test(
          message,
        );
      if (!providerFailure) {
        setIdle(threadId);
        fail(error);
        throw error;
      }
      try {
        const status = await agentsApi.providerRestart(providerId);
        setState({ status });
        await loadCatalog(status.instanceId);
        await agentsApi.send(threadId, text, model);
        setState({ error: "" });
      } catch (retryError) {
        setIdle(threadId);
        fail(retryError);
        throw retryError;
      }
    }
  },
  async interrupt(threadId: string) {
    try {
      await agentsApi.interrupt(threadId);
    } catch (error) {
      fail(error);
    }
  },
  async respondApproval(
    approvalId: string,
    decision: "once" | "always" | "reject",
  ) {
    try {
      await agentsApi.respondApproval(approvalId, decision);
    } catch (error) {
      fail(error);
    }
  },
  async respondQuestion(questionId: string, answers: unknown) {
    try {
      await agentsApi.respondQuestion(questionId, answers);
    } catch (error) {
      fail(error);
    }
  },
  async rejectQuestion(questionId: string) {
    try {
      await agentsApi.rejectQuestion(questionId);
    } catch (error) {
      fail(error);
    }
  },
  setError(error: string) {
    setState({ error });
  },
  // Queues a chat request from outside Agents (the Issues panel). The workspace
  // takes it once, creates the chat, then hands the text to that thread's
  // conversation through composerSeed.
  queueChatSeed(seed: IssueChatSeed) {
    setState({ chatSeed: seed });
  },
  takeChatSeed(): IssueChatSeed | null {
    const seed = state.chatSeed;
    if (seed) setState({ chatSeed: null });
    return seed;
  },
  setComposerSeed(seed: Omit<ComposerSeed, "id">) {
    composerSeedId += 1;
    setState({ composerSeed: { ...seed, id: composerSeedId } });
  },
  takeComposerSeed(threadId: string): ComposerSeed | null {
    const seed = state.composerSeed;
    if (seed?.threadId !== threadId) return null;
    setState({ composerSeed: null });
    return seed;
  },
  clearError() {
    setState({ error: "" });
  },
};
