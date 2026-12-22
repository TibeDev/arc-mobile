export type AgentProject = {
  id: string;
  path: string;
  name: string;
  trusted: boolean;
  createdAt: string;
  updatedAt: string;
  sourceId?: string;
};

type AgentProviderKind = "protocol" | "terminal";

export type AgentProviderInstance = {
  id: string;
  driver: string;
  kind: AgentProviderKind;
  label: string;
  binaryPath?: string;
  configDir?: string;
  createdAt: string;
  sourceId?: string;
};

export type AgentModelRef = {
  providerID: string;
  modelID: string;
  variant?: string;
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
  /** Plugin id when a plugin created the chat. */
  owner?: string;
  /** Role text sent to the provider ahead of each message, never shown in the transcript. */
  instructions?: string;
  sourceId?: string;
};

/** Per-chat MCP server. Desktop memory only; never persisted. */
export type McpServerConfig = {
  name: string;
  type: "http";
  url: string;
  headers?: Record<string, string>;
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
> & { hasMessages: boolean; subagents: AgentSubagentSummary[]; sourceId?: string };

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
  sourceId?: string;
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
  sourceId?: string;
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
  threadId?: string;
  sourceId?: string;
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
  sourceId?: string;
};

type AgentQuestionOption = {
  label: string;
  description?: string;
  value?: string;
};

type AgentQuestionKind =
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
  sourceId?: string;
};

export type AgentThreadDetail = {
  sourceId?: string;
  thread: AgentThread;
  runs: AgentRun[];
  items: AgentItem[];
  approvals: AgentApproval[];
  questions: AgentQuestion[];
  subagents: AgentSubagentSummary[];
};

export type AgentModel = {
  providerID: string;
  modelID: string;
  name: string;
  providerName: string;
  contextWindow?: number;
  variants?: string[];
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
  sourceId?: string;
};

export type PushStatus = {
  webSubscriptions: number;
};

export type ProviderInstallStep = {
  command: string;
  shell: "sh" | "powershell" | "cmd";
  needsNpm: boolean;
};

type ProviderAvailabilityStatus =
  | "installed"
  | "npx"
  | "missing"
  | "missingDependency";

export type ProviderAvailability = {
  providerId: string;
  driver: string;
  status: ProviderAvailabilityStatus;
  binaryPath?: string;
  missing: string[];
  install?: ProviderInstallStep;
  npmMissing: boolean;
  nodeInstall?: ProviderInstallStep;
  docsUrl: string;
  nodeDocsUrl: string;
  loginHint?: string;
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

export type AgentTerminalLaunch = {
  sessionId: string;
  cwd: string;
  command: string;
  resumed: boolean;
};

export type AgentComputer = {
  id: string;
  name: string;
  direct: boolean;
  hidden: boolean;
  local: boolean;
};

export type DiscoveryCandidate = {
  environmentId: string;
  name: string;
  address: string;
  port: number;
  url: string;
  source: "lan" | "tailscale" | string;
  lastSeenAt: number;
};

export type PeerDirectView = {
  environmentId: string;
  name: string;
  routes: string[];
  port: number;
  connected: boolean;
  lastSeenAt: number;
};

export type PeerIndirectView = {
  environmentId: string;
  name: string;
  hidden: boolean;
  hops: number;
};

export type PeerPendingView = {
  environmentId: string;
  name: string;
  address: string;
  port: number;
  routes: string[];
  createdAt: number;
};

export type PeerOverview = {
  localEnvironmentId: string;
  localName: string;
  direct: PeerDirectView[];
  indirect: PeerIndirectView[];
  candidates: DiscoveryCandidate[];
  pending: PeerPendingView[];
};
