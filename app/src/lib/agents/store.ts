import { agentsApi, subscribeAgents } from "./api";
import { onTransportChange } from "../transport";
import { errorMessage } from "../errors";
import type {
  AgentApproval,
  AgentItem,
  AgentModel,
  AgentModelRef,
  AgentOption,
  AgentPermissionMode,
  AgentProject,
  AgentProviderInstance,
  AgentQuestion,
  AgentRun,
  AgentSubagent,
  AgentSubagentDetail,
  AgentSubagentSummary,
  AgentThreadDetail,
  AgentThreadSummary,
  AgentThreadUpdate,
  ComposerSeed,
  IssueChatSeed,
  ProviderCommand,
  ProviderSkill,
  ProviderStatus,
} from "./types";

export type AgentCatalog = {
  agentOptions: AgentOption[];
  commands: ProviderCommand[];
  skills: ProviderSkill[];
};

export type AgentsState = {
  loaded: boolean;
  loading: boolean;
  error: string;
  projects: AgentProject[];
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
  catalogs: Record<string, AgentCatalog>;
  chatSeed: IssueChatSeed | null;
  composerSeed: ComposerSeed | null;
};

const initialState: AgentsState = {
  loaded: false,
  loading: false,
  error: "",
  projects: [],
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
  catalogs: {},
  chatSeed: null,
  composerSeed: null,
};

let state: AgentsState = initialState;
let composerSeedId = 0;
let syncGeneration = 0;
let resyncPromise: Promise<void> | null = null;
const pendingApprovalActions = new Set<string>();
const pendingQuestionActions = new Set<string>();
const approvalEventState = new Map<string, "pending" | "resolved">();
const questionEventState = new Map<string, "pending" | "resolved">();

const subscribers = new Set<() => void>();
let listenersStarted: Promise<void> | null = null;
let unsubscribeListeners: (() => void) | null = null;
let listenerGeneration = 0;
let wantListeners = false;
let transportBound = false;

function bindTransportChanges() {
  if (transportBound) return;
  transportBound = true;
  onTransportChange(() => {
    syncGeneration += 1;
    resyncPromise = null;
    if (!wantListeners) return;
    detachListeners();
    void startListeners().catch(() => undefined);
  });
}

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

function isMissingThreadError(error: unknown) {
  return /(chat|thread) not found/i.test(errorMessage(error));
}

function pendingCounts(detail: AgentThreadDetail) {
  return {
    approvals: detail.approvals.filter((approval) => !approval.decision).length,
    questions: detail.questions.filter((question) => question.status === "pending").length,
  };
}

function detailPendingCounts(
  threadId: string,
  change?: (detail: AgentThreadDetail) => AgentThreadDetail,
) {
  const detail = state.detail?.thread.id === threadId ? state.detail : null;
  return detail ? pendingCounts(change ? change(detail) : detail) : null;
}

function patchThreadCounts(
  threadId: string,
  patch: Partial<Pick<AgentThreadSummary, "pendingApprovals" | "pendingQuestions">>,
): Partial<AgentsState> {
  if (!state.threads.some((thread) => thread.id === threadId)) return {};
  return {
    threads: state.threads.map((thread) =>
      thread.id === threadId ? { ...thread, ...patch } : thread,
    ),
  };
}

function adjustThreadPendingCount(
  threadId: string,
  key: "pendingApprovals" | "pendingQuestions",
  delta: number,
) {
  const thread = state.threads.find((entry) => entry.id === threadId);
  if (!thread) return {};
  const value = Math.max(0, (thread[key] ?? 0) + delta);
  return patchThreadCounts(
    threadId,
    key === "pendingApprovals"
      ? { pendingApprovals: value }
      : { pendingQuestions: value },
  );
}

function upsertThread(thread: AgentThreadUpdate) {
  const existing = state.threads.find((entry) => entry.id === thread.id);
  const loaded = detailPendingCounts(thread.id);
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
    hasMessages:
      existing?.hasMessages ||
      (state.detail?.thread.id === thread.id &&
        state.detail.items.some((item) => item.kind === "user")),
    subagents: existing?.subagents ?? [],
    pendingApprovals:
      thread.pendingApprovals ??
      loaded?.approvals ??
      existing?.pendingApprovals ??
      0,
    pendingQuestions:
      thread.pendingQuestions ??
      loaded?.questions ??
      existing?.pendingQuestions ??
      0,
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

function upsertApproval(approval: AgentApproval, requested: boolean) {
  const previous = approvalEventState.get(approval.id);
  let delta = 0;
  if (requested) {
    if (previous === undefined) {
      approvalEventState.set(approval.id, "pending");
      delta = 1;
    }
  } else if (previous !== "resolved") {
    approvalEventState.set(approval.id, "resolved");
    delta = -1;
  }
  const change = (detail: AgentThreadDetail) => ({
    ...detail,
    approvals: upsertById(detail.approvals, approval),
  });
  const detail =
    state.detail?.thread.id === approval.threadId ? change(state.detail) : state.detail;
  const counts = detailPendingCounts(approval.threadId, change);
  const threadPatch = counts
    ? patchThreadCounts(approval.threadId, {
        pendingApprovals: counts.approvals,
        pendingQuestions: counts.questions,
      })
    : delta !== 0
      ? adjustThreadPendingCount(approval.threadId, "pendingApprovals", delta)
      : {};
  if (detail !== state.detail || Object.keys(threadPatch).length) {
    setState({ detail, ...threadPatch });
  }
}

function upsertQuestion(question: AgentQuestion, requested: boolean) {
  const previous = questionEventState.get(question.id);
  let delta = 0;
  if (requested) {
    if (previous === undefined) {
      questionEventState.set(question.id, "pending");
      delta = 1;
    }
  } else if (previous !== "resolved") {
    questionEventState.set(question.id, "resolved");
    delta = -1;
  }
  const change = (detail: AgentThreadDetail) => ({
    ...detail,
    questions: upsertById(detail.questions, question),
  });
  const detail =
    state.detail?.thread.id === question.threadId ? change(state.detail) : state.detail;
  const counts = detailPendingCounts(question.threadId, change);
  const threadPatch = counts
    ? patchThreadCounts(question.threadId, {
        pendingApprovals: counts.approvals,
        pendingQuestions: counts.questions,
      })
    : delta !== 0
      ? adjustThreadPendingCount(question.threadId, "pendingQuestions", delta)
      : {};
  if (detail !== state.detail || Object.keys(threadPatch).length) {
    setState({ detail, ...threadPatch });
  }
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
  if (!next) return Promise.resolve();
  // openThread clears the error on success, so show the notice again after it.
  return store.openThread(next).then(() => {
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
    void leaveMissingThread(
      threadId,
      latestThreadIn(threads, state.activeProjectId)?.id ?? null,
    );
  }
}

function detachListeners() {
  listenerGeneration += 1;
  listenersStarted = null;
  const unsubscribe = unsubscribeListeners;
  unsubscribeListeners = null;
  unsubscribe?.();
}

function stopListeners() {
  wantListeners = false;
  detachListeners();
}

async function startListeners() {
  bindTransportChanges();
  wantListeners = true;
  if (listenersStarted) return listenersStarted;
  const generation = listenerGeneration;
  const started = (async () => {
    const unsubscribe = await subscribeAgents({
      onThread: upsertThread,
      onThreadDeleted: removeThread,
      onRun: upsertRun,
      onItem: upsertItem,
      onApprovalRequested: (approval) => upsertApproval(approval, true),
      onApprovalResolved: (approval) => upsertApproval(approval, false),
      onQuestionRequested: (question) => upsertQuestion(question, true),
      onQuestionResolved: (question) => upsertQuestion(question, false),
      onSubagent: upsertSubagent,
      onProviderStatus: (status) => setState({ status }),
      onNotice: () => {
        void store.refreshProjects();
        void store.refreshThreads();
      },
    });
    if (generation !== listenerGeneration) {
      unsubscribe();
      return;
    }
    unsubscribeListeners = unsubscribe;
  })();
  listenersStarted = started;
  try {
    await started;
  } catch (error) {
    if (listenersStarted === started) listenersStarted = null;
    throw error;
  }
  if (generation !== listenerGeneration && listenersStarted === started) {
    listenersStarted = null;
  }
}

async function loadCatalog(providerId?: string, generation = syncGeneration) {
  const provider = providerId
    ? state.providers.find((entry) => entry.id === providerId)
    : (state.providers.find((entry) => entry.id === state.status?.instanceId) ??
      state.providers[0]);
  if (!provider || !state.status?.running) return;
  const cached = state.modelsByProvider[provider.id];
  const models = agentsApi.models(provider.id).then(
    (loaded) => {
      if (generation !== syncGeneration) return;
      const keep = loaded.length === 0 && cached?.length ? cached : loaded;
      setState({
        models: state.detail?.thread.providerInstanceId === provider.id || state.status?.instanceId === provider.id ? keep : state.models,
        modelsByProvider: { ...state.modelsByProvider, [provider.id]: keep },
      });
    },
    (error: unknown) => {
      if (generation !== syncGeneration) return;
      if (!cached?.length) {
        setState({
          modelsByProvider: { ...state.modelsByProvider, [provider.id]: [] },
        });
      }
      fail(error);
    },
  );
  const catalog: AgentCatalog = state.catalogs[provider.id] ?? {
    agentOptions: [],
    commands: [],
    skills: [],
  };
  const optional = <K extends keyof AgentCatalog>(
    load: Promise<AgentCatalog[K]>,
    key: K,
  ) =>
    load.then(
      (value) => {
        if (generation !== syncGeneration) return;
        catalog[key] = value;
        setState({
          [key]: value,
          catalogs: { ...state.catalogs, [provider.id]: { ...catalog } },
        });
      },
      () => {
        if (generation !== syncGeneration) return;
        catalog[key] = state.catalogs[provider.id]?.[key] ?? ([] as AgentCatalog[K]);
        setState({
          [key]: catalog[key],
          catalogs: { ...state.catalogs, [provider.id]: { ...catalog } },
        });
      },
    );
  await Promise.all([
    models,
    optional(agentsApi.agents(provider.id), "agentOptions"),
    optional(agentsApi.commands(provider.id), "commands"),
    optional(agentsApi.skills(provider.id), "skills"),
  ]);
}

async function loadProjectsAndProviders(generation = syncGeneration) {
  const [projects, providers] = await Promise.all([
    agentsApi.listProjects(),
    agentsApi.listProviders(),
  ]);
  if (generation !== syncGeneration) return;
  setState({
    projects,
    providers,
    activeProjectId:
      state.activeProjectId && projects.some((p) => p.id === state.activeProjectId)
        ? state.activeProjectId
        : (projects[0]?.id ?? null),
  });
}

function mergeThreadSummaries(threads: AgentThreadSummary[]): AgentThreadSummary[] {
  return threads.map((thread) => {
    const previous = state.threads.find((entry) => entry.id === thread.id);
    if (!previous) return thread;
    const merged = new Map(
      previous.subagents.map((subagent) => [subagent.id, subagent]),
    );
    for (const subagent of thread.subagents) {
      merged.set(subagent.id, subagent);
    }
    return { ...thread, subagents: [...merged.values()] };
  });
}

async function applyThreadSummaries(
  rawThreads: AgentThreadSummary[],
  generation: number,
): Promise<"kept" | "replaced" | "created" | "none"> {
  const threads = mergeThreadSummaries(rawThreads);
  const existingIds = new Set(threads.map((thread) => thread.id));
  const activeThreadId = state.activeThreadId;
  const latest = latestThreadIn(threads, state.activeProjectId);
  const activeMissing =
    activeThreadId !== null && !existingIds.has(activeThreadId);
  const detailMissing = Boolean(
    state.detail && !existingIds.has(state.detail.thread.id),
  );
  const nextActive = activeThreadId && !activeMissing ? activeThreadId : (latest?.id ?? null);
  const nextState: Partial<AgentsState> = {
    threads,
    activeThreadId: nextActive,
  };
  if (detailMissing) {
    nextState.detail = null;
    nextState.activeSubagentId = null;
    nextState.subagentDetail = null;
  }
  setState(nextState);
  let outcome: "kept" | "replaced" | "created" | "none" = "kept";
  if (activeMissing) {
    await leaveMissingThread(activeThreadId, latest?.id ?? null);
    if (generation !== syncGeneration) return "none";
    outcome = state.activeThreadId ? "replaced" : "none";
  }
  const activeProject = state.projects.find(
    (project) => project.id === state.activeProjectId,
  );
  if (!state.activeThreadId && activeProject?.trusted) {
    await store.createThreadFor(activeProject.id);
    return state.activeThreadId ? "created" : "none";
  }
  return outcome;
}

async function refreshThreadsFor(generation = syncGeneration) {
  try {
    const threads = await agentsApi.listThreads();
    if (generation !== syncGeneration) return;
    await applyThreadSummaries(threads, generation);
  } catch (error) {
    if (generation === syncGeneration) fail(error);
  }
}

async function refreshProjectsFor(generation = syncGeneration) {
  try {
    await loadProjectsAndProviders(generation);
    if (generation !== syncGeneration) return;
    if (state.activeProjectId) await refreshThreadsFor(generation);
  } catch (error) {
    if (generation === syncGeneration) fail(error);
  }
}

async function runResync(generation: number) {
  void agentsApi.detectProviders().catch(() => undefined);
  try {
    await agentsApi.reconcile();
    if (generation !== syncGeneration) return;
    const [projects, providers, threads, status] = await Promise.all([
      agentsApi.listProjects(),
      agentsApi.listProviders(),
      agentsApi.listThreads(),
      agentsApi.providerStatus().catch(() => state.status),
    ]);
    if (generation !== syncGeneration) return;
    setState({
      projects,
      providers,
      status,
      activeProjectId:
        state.activeProjectId && projects.some((p) => p.id === state.activeProjectId)
          ? state.activeProjectId
          : (projects[0]?.id ?? null),
    });
    const outcome = await applyThreadSummaries(threads, generation);
    if (generation !== syncGeneration) return;
    if (outcome === "kept" && state.activeThreadId) {
      await store.openThread(state.activeThreadId);
    }
    if (generation !== syncGeneration) return;
    const providerId = state.detail?.thread.providerInstanceId ?? status?.instanceId;
    if (status?.running && providerId) {
      await loadCatalog(providerId, generation);
    }
  } catch (error) {
    if (generation === syncGeneration) fail(error);
  }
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
    stopListeners();
    syncGeneration += 1;
    resyncPromise = null;
    approvalEventState.clear();
    questionEventState.clear();
    pendingApprovalActions.clear();
    pendingQuestionActions.clear();
    state = initialState;
    for (const subscriber of subscribers) subscriber();
  },
  async ensureLoaded() {
    if (state.loaded || state.loading) return;
    setState({ loading: true, error: "" });
    try {
      await startListeners();
      await Promise.all([
        loadProjectsAndProviders(),
        store.refreshStatus(),
      ]);
      if (state.activeProjectId) {
        await store.refreshThreads();
        if (state.activeThreadId) await store.openThread(state.activeThreadId);
      }
      setState({ loaded: true, loading: false });
      if (state.status?.running) void loadCatalog(state.status.instanceId);
    } catch (error) {
      setState({ loading: false, loaded: true });
      fail(error);
    }
  },
  async refreshStatus() {
    const generation = syncGeneration;
    try {
      const status = await agentsApi.providerStatus();
      if (generation === syncGeneration) setState({ status });
    } catch {
      // Keep the previous status.
    }
  },
  async resync(force = false) {
    if (resyncPromise && !force) return resyncPromise;
    const generation = ++syncGeneration;
    const task = runResync(generation).finally(() => {
      if (resyncPromise === task) resyncPromise = null;
    });
    resyncPromise = task;
    return task;
  },
  async refreshProjects() {
    await refreshProjectsFor();
  },
  async refreshThreads() {
    await refreshThreadsFor();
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
      const thread = await agentsApi.createThread(projectId, provider.id, model);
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
    const generation = syncGeneration;
    setState({
      activeThreadId: threadId,
      activeSubagentId: null,
      subagentDetail: null,
    });
    try {
      const detail = await agentsApi.openThread(threadId);
      // A newer open, delete, resync, or switch won the race; drop this response.
      if (generation !== syncGeneration || state.activeThreadId !== threadId) return;
      const counts = pendingCounts(detail);
      setState({
        detail,
        error: "",
        threads: state.threads.map((thread) =>
          thread.id === threadId
            ? {
                ...thread,
                hasMessages: detail.items.some((item) => item.kind === "user"),
                pendingApprovals: counts.approvals,
                pendingQuestions: counts.questions,
              }
            : thread,
        ),
      });
      void store.ensureModels(detail.thread.providerInstanceId);
    } catch (error) {
      if (generation !== syncGeneration || state.activeThreadId !== threadId) return;
      if (isMissingThreadError(error)) {
        removeThread({ threadId });
        return;
      }
      fail(error);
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
    if (!providerId || (state.modelsByProvider[providerId] && state.catalogs[providerId])) return;
    if (!state.status?.running || state.status.instanceId !== providerId) {
      await store.startProvider(providerId);
      return;
    }
    await loadCatalog(providerId);
  },
  async loadProviderModels(providerId: string) {
    if (!providerId) return;
    if (state.providers.find((entry) => entry.id === providerId)?.kind === "terminal") return;
    if (state.status?.running) {
      await loadCatalog(providerId);
      return;
    }
    if (state.modelsByProvider[providerId]) return;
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
      if (isMissingThreadError(error)) {
        setIdle(threadId);
        removeThread({ threadId });
        return;
      }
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
    if (pendingApprovalActions.has(approvalId)) return;
    pendingApprovalActions.add(approvalId);
    try {
      await agentsApi.respondApproval(approvalId, decision);
    } catch (error) {
      fail(error);
    } finally {
      pendingApprovalActions.delete(approvalId);
    }
  },
  async respondQuestion(questionId: string, answers: unknown) {
    if (pendingQuestionActions.has(questionId)) return;
    pendingQuestionActions.add(questionId);
    try {
      await agentsApi.respondQuestion(questionId, answers);
    } catch (error) {
      fail(error);
    } finally {
      pendingQuestionActions.delete(questionId);
    }
  },
  async rejectQuestion(questionId: string) {
    if (pendingQuestionActions.has(questionId)) return;
    pendingQuestionActions.add(questionId);
    try {
      await agentsApi.rejectQuestion(questionId);
    } catch (error) {
      fail(error);
    } finally {
      pendingQuestionActions.delete(questionId);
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
