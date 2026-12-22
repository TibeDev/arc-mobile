import { invoke, listen } from "../transport";
import type {
  AgentApproval,
  AgentComputer,
  AgentItem,
  AgentModel,
  AgentModelRef,
  AgentOption,
  AgentProject,
  AgentPermissionMode,
  AgentProviderInstance,
  AgentQuestion,
  AgentRun,
  AgentSubagent,
  AgentSubagentDetail,
  AgentTerminalLaunch,
  AgentThread,
  AgentThreadDetail,
  AgentThreadSummary,
  GithubCliStatus,
  GithubRepo,
  McpServerConfig,
  OpenInEditor,
  ProviderAvailability,
  ProviderCommand,
  ProviderSkill,
  ProviderStatus,
  PushStatus,
} from "./types";

const sourceArg = (source?: string) => (source ? { source } : {});

export const agentsApi = {
  computers: (includeHidden = false) =>
    invoke<AgentComputer[]>("agent_computers", { includeHidden }),
  listProjects: () => invoke<AgentProject[]>("agent_project_list"),
  pickProject: () => invoke<string | null>("agent_project_pick"),
  addProject: (path: string) => invoke<AgentProject>("agent_project_add", { path }),
  removeProject: (projectId: string) =>
    invoke<void>("agent_project_remove", { projectId }),
  setProjectTrust: (projectId: string, trusted: boolean) =>
    invoke<AgentProject>("agent_project_set_trust", { projectId, trusted }),
  listProviders: (source?: string) =>
    invoke<AgentProviderInstance[]>("agent_provider_list", sourceArg(source)),
  providerStatus: (source?: string) =>
    invoke<ProviderStatus>("agent_provider_status", sourceArg(source)),
  providerStart: (providerInstanceId?: string, source?: string) =>
    invoke<ProviderStatus>("agent_provider_start", {
      providerInstanceId: providerInstanceId ?? null,
      ...sourceArg(source),
    }),
  providerStop: (source?: string) =>
    invoke<ProviderStatus>("agent_provider_stop", sourceArg(source)),
  providerRestart: (providerInstanceId?: string, source?: string) =>
    invoke<ProviderStatus>("agent_provider_restart", {
      providerInstanceId: providerInstanceId ?? null,
      ...sourceArg(source),
    }),
  detectProviders: (refresh = false, source?: string) =>
    invoke<ProviderAvailability[]>("agent_provider_detect", {
      refresh,
      ...sourceArg(source),
    }),
  listThreads: (projectId?: string) =>
    invoke<AgentThreadSummary[]>("agent_thread_list", {
      projectId: projectId ?? null,
    }),
  createThread: (
    projectId: string,
    providerInstanceId: string,
    model?: AgentModelRef,
  ) =>
    invoke<AgentThread>("agent_thread_create", {
      projectId,
      providerInstanceId,
      model: model ?? null,
    }),
  createOwnedThread: (
    projectId: string,
    providerInstanceId: string,
    owner: string,
    model?: AgentModelRef,
    instructions?: string,
  ) =>
    invoke<AgentThread>("agent_thread_create_owned", {
      projectId,
      providerInstanceId,
      owner,
      model: model ?? null,
      instructions: instructions ?? null,
    }),
  setThreadInstructions: (threadId: string, instructions: string | null) =>
    invoke<AgentThread>("agent_thread_set_instructions", { threadId, instructions }),
  setThreadMcp: (threadId: string, servers: McpServerConfig[]) =>
    invoke<void>("agent_thread_mcp_set", { threadId, servers }),
  clearThreadMcp: (threadId: string) =>
    invoke<void>("agent_thread_mcp_clear", { threadId }),
  openThread: (threadId: string) =>
    invoke<AgentThreadDetail>("agent_thread_open", { threadId }),
  openSubagent: (subagentId: string) =>
    invoke<AgentSubagentDetail>("agent_subagent_open", { subagentId }),
  renameThread: (threadId: string, title: string) =>
    invoke<void>("agent_thread_rename", { threadId, title }),
  setThreadModel: (threadId: string, model: AgentModelRef | null) =>
    invoke<AgentThread>("agent_thread_set_model", { threadId, model }),
  setThreadPermissionMode: (threadId: string, mode: AgentPermissionMode) =>
    invoke<AgentThread>("agent_thread_set_permission_mode", { threadId, mode }),
  setThreadProvider: (threadId: string, providerInstanceId: string) =>
    invoke<AgentThread>("agent_thread_set_provider", {
      threadId,
      providerInstanceId,
    }),
  archiveThread: (threadId: string, archived: boolean) =>
    invoke<void>("agent_thread_archive", { threadId, archived }),
  deleteThread: (threadId: string) =>
    invoke<void>("agent_thread_delete", { threadId }),
  send: (threadId: string, text: string, model?: AgentModelRef) =>
    invoke<string>("agent_thread_send", {
      threadId,
      text,
      model: model ?? null,
    }),
  terminalLaunch: (threadId: string, fresh = false) =>
    invoke<AgentTerminalLaunch>("agent_terminal_launch", { threadId, fresh }),
  terminalSession: (threadId: string, advance = false) =>
    invoke<string>("agent_terminal_session", { threadId, advance }),
  terminalClose: (id: string) => invoke<void>("terminal_close", { id }),
  interrupt: (threadId: string) =>
    invoke<void>("agent_thread_interrupt", { threadId }),
  models: (providerInstanceId: string, source?: string) =>
    invoke<AgentModel[]>("agent_model_list", {
      providerInstanceId,
      ...sourceArg(source),
    }),
  modelCache: (source?: string) =>
    invoke<Record<string, AgentModel[]>>("agent_model_cache", sourceArg(source)),
  agents: (providerInstanceId: string, source?: string) =>
    invoke<AgentOption[]>("agent_agent_list", {
      providerInstanceId,
      ...sourceArg(source),
    }),
  commands: (providerInstanceId: string, source?: string) =>
    invoke<ProviderCommand[]>("agent_command_list", {
      providerInstanceId,
      ...sourceArg(source),
    }),
  skills: (providerInstanceId: string, source?: string) =>
    invoke<ProviderSkill[]>("agent_skill_list", {
      providerInstanceId,
      ...sourceArg(source),
    }),
  respondApproval: (
    approvalId: string,
    decision: "once" | "always" | "reject",
    feedback?: string,
  ) =>
    invoke<void>("agent_approval_respond", {
      approvalId,
      decision,
      feedback: feedback ?? null,
    }),
  respondQuestion: (questionId: string, answers: unknown) =>
    invoke<void>("agent_question_respond", { questionId, answers }),
  rejectQuestion: (questionId: string) =>
    invoke<void>("agent_question_reject", { questionId }),
  reconcile: () => invoke<void>("agent_reconcile"),
  setNotificationPrefs: (enabled: boolean) =>
    invoke<void>("agent_notification_prefs_set", { enabled }),
  setActiveThread: (threadId: string | null) =>
    invoke<void>("agent_active_thread_set", { threadId }),
  testNotification: () => invoke<void>("agent_notification_test"),
  pushStatus: () => invoke<PushStatus>("push_status"),
  testPush: () => invoke<string>("push_test"),
  githubCliStatus: () => invoke<GithubCliStatus>("github_cli_status"),
  githubListRepos: () => invoke<GithubRepo[]>("github_list_repos"),
  githubCloneRepo: (slug: string, parent?: string | null) =>
    invoke<string>("github_clone_repo", { slug, parent: parent ?? null }),
  githubCloneProject: (slug: string) =>
    invoke<AgentProject>("github_clone_repo", { slug }),
  openProjectInEditor: (path: string, editor: OpenInEditor) =>
    invoke<void>("open_project_in_editor", { path, editor }),
};

export type AgentsEventHandlers = {
  onThread?: (thread: AgentThread) => void;
  onThreadDeleted?: (deleted: { threadId: string; projectId: string }) => void;
  onRun?: (run: AgentRun) => void;
  onItem?: (item: AgentItem) => void;
  onApprovalRequested?: (approval: AgentApproval) => void;
  onApprovalResolved?: (approval: AgentApproval) => void;
  onQuestionRequested?: (question: AgentQuestion) => void;
  onQuestionResolved?: (question: AgentQuestion) => void;
  onSubagent?: (subagent: AgentSubagent) => void;
  onProviderStatus?: (status: ProviderStatus) => void;
  onNotice?: (notice: { kind?: string }) => void;
  onModelsUpdated?: (update: {
    providerInstanceId: string;
    models: AgentModel[];
  }) => void;
  onComputers?: (update: { computers?: AgentComputer[] }) => void;
};

export async function subscribeAgents(
  handlers: AgentsEventHandlers,
): Promise<() => void> {
  const unlisteners: (() => void)[] = [];
  const add = async <T,>(
    name: string,
    callback: (payload: T) => void,
  ): Promise<void> => {
    unlisteners.push(await listen<T>(name, callback));
  };
  if (handlers.onThread) await add("agent://thread-updated", handlers.onThread);
  if (handlers.onThreadDeleted)
    await add("agent://thread-deleted", handlers.onThreadDeleted);
  if (handlers.onRun) await add("agent://run-updated", handlers.onRun);
  if (handlers.onItem) await add("agent://item-updated", handlers.onItem);
  if (handlers.onApprovalRequested)
    await add("agent://approval-requested", handlers.onApprovalRequested);
  if (handlers.onApprovalResolved)
    await add("agent://approval-resolved", handlers.onApprovalResolved);
  if (handlers.onQuestionRequested)
    await add("agent://question-requested", handlers.onQuestionRequested);
  if (handlers.onQuestionResolved)
    await add("agent://question-resolved", handlers.onQuestionResolved);
  if (handlers.onSubagent)
    await add("agent://subagent-updated", handlers.onSubagent);
  if (handlers.onProviderStatus)
    await add("agent://provider-status", handlers.onProviderStatus);
  if (handlers.onNotice) await add("agent://notice", handlers.onNotice);
  if (handlers.onModelsUpdated)
    await add("agent://models-updated", handlers.onModelsUpdated);
  if (handlers.onComputers)
    await add("agent://computers-changed", handlers.onComputers);
  return () => {
    for (const unlisten of unlisteners) unlisten();
  };
}
