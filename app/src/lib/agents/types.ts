export type AgentProject = {
  id: string;
  path: string;
  name: string;
  trusted: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AgentProviderKind = "protocol" | "terminal";

export type AgentProviderInstance = {
  id: string;
  driver: string;
  kind: AgentProviderKind;
  label: string;
  binaryPath?: string;
  configDir?: string;
  createdAt: string;
};

export type AgentModelRef = {
  providerID: string;
  modelID: string;
};

export type AgentUiStatus = "idle" | "working" | "needs-input" | "done" | "error";

export type AgentPermissionMode = "supervised" | "smart" | "yolo";

export type AgentContextUsage = {
  used: number;
  size?: number;
};

export type AgentThread = {
  id: string;
  projectId: string;
  providerInstanceId: string;
  title: string;
  model?: AgentModelRef;
  permissionMode: AgentPermissionMode;
  nativeSessionId?: string;
  worktreePath?: string;
  handoffPending: boolean;
  uiStatus: AgentUiStatus;
  createdAt: string;
  updatedAt: string;
  lastVisitedAt?: string;
  archivedAt?: string;
  contextUsage?: AgentContextUsage;
};

export type AgentThreadSummary = Pick<
  AgentThread,
  | "id"
  | "projectId"
  | "providerInstanceId"
  | "title"
  | "model"
  | "uiStatus"
  | "worktreePath"
  | "updatedAt"
  | "archivedAt"
  | "lastVisitedAt"
> & {
  hasMessages: boolean;
  subagents: AgentSubagentSummary[];
  pendingApprovals: number;
  pendingQuestions: number;
};

export type AgentThreadUpdate = AgentThread & {
  pendingApprovals?: number;
  pendingQuestions?: number;
};

export type AgentSubagent = {
  id: string;
  threadId: string;
  parentSubagentId?: string;
  title: string;
  agent?: string;
  status: "starting" | "running" | "waiting" | "idle" | "completed" | "failed" | "unknown";
  lastActivity?: string;
  startedAt: string;
  updatedAt: string;
};

export type AgentSubagentSummary = Omit<AgentSubagent, "startedAt">;

export type AgentSubagentDetail = {
  subagent: AgentSubagent;
  items: AgentItem[];
};

export type OpenInEditor = "arc" | "vscode" | "cursor" | "zed";

export type GithubCliStatus = {
  gitInstalled: boolean;
  ghInstalled: boolean;
  authenticated: boolean;
};

export type GithubRepo = {
  nameWithOwner: string;
  description?: string;
  isPrivate: boolean;
  updatedAt: string;
};

export type AgentRun = {
  id: string;
  threadId: string;
  status: "starting" | "running" | "waiting" | "completed" | "failed" | "stopped";
  startedAt: string;
  endedAt?: string;
  error?: string;
};

export type AgentItem = {
  id: string;
  runId: string;
  kind: "user" | "assistant" | "tool" | "info" | "error";
  text?: string;
  reasoning?: string;
  name?: string;
  input?: unknown;
  output?: unknown;
  status?: "running" | "success" | "failed";
  message?: string;
  subagentId?: string;
  createdAt: string;
  // Set on live item events only, so clients can route them to their chat.
  threadId?: string;
};

export type AgentApproval = {
  id: string;
  threadId: string;
  runId: string;
  providerRequestId: string;
  title: string;
  detail: string;
  action?: string;
  resources?: string[];
  decision?: "once" | "always" | "reject" | "expired";
  subagentId?: string;
  providerSessionId?: string;
  sourceTitle?: string;
  createdAt: string;
  resolvedAt?: string;
};

export type AgentQuestionOption = {
  label: string;
  description?: string;
  value?: string;
};

export type AgentQuestionKind =
  | "text"
  | "number"
  | "boolean"
  | "select"
  | "multiselect";

export type AgentQuestionPrompt = {
  id: string;
  header: string;
  question: string;
  options?: AgentQuestionOption[];
  multiple?: boolean;
  kind?: AgentQuestionKind;
  required?: boolean;
  allowCustom?: boolean;
  secret?: boolean;
  defaultValue?: unknown;
  min?: number;
  max?: number;
};

export type AgentQuestion = {
  id: string;
  threadId: string;
  runId: string;
  providerRequestId: string;
  questions: AgentQuestionPrompt[];
  answers?: unknown;
  status: "pending" | "answered" | "rejected" | "expired";
  sourceSubagentId?: string;
  sourceTitle?: string;
  driver?: string;
  createdAt: string;
};

export type AgentThreadDetail = {
  thread: AgentThread;
  runs: AgentRun[];
  items: AgentItem[];
  approvals: AgentApproval[];
  questions: AgentQuestion[];
  subagents: AgentSubagentSummary[];
};

export type AgentTerminalSnapshot = {
  threadId: string;
  sessionId: string;
  status: "not-running" | "starting" | "running" | "stopped" | "error";
  cwd: string;
  command: string;
  rows: number;
  cols: number;
  content: string;
  error?: string;
};

export type AgentModel = {
  providerID: string;
  modelID: string;
  name: string;
  providerName: string;
  contextWindow?: number;
};

export type AgentOption = {
  id: string;
  name: string;
  description?: string;
};

export type ProviderCommand = {
  name: string;
  description?: string;
};

export type ProviderSkill = {
  name: string;
  description?: string;
};

export type ProviderStatus = {
  instanceId: string;
  driver: string;
  running: boolean;
  version?: string;
  binaryPath?: string;
  error?: string;
  activeRuns: number;
  startedAt?: string;
};

export type IssueChatSeed = {
  projectId: string;
  prompt: string;
  autoSend: boolean;
};

export type ComposerSeed = {
  id: number;
  threadId: string;
  text: string;
  autoSend: boolean;
};
