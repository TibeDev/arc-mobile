import { useEffect, useEffectEvent, useRef, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button, IconButton } from "../../ui";
import { showArcDialog } from "../../lib/dialog";
import type {
  AgentModel,
  AgentModelRef,
  AgentProject,
  AgentProviderInstance,
  AgentSubagentDetail,
  AgentThreadDetail,
  ComposerSeed,
  OpenInEditor,
  ProviderCommand,
  ProviderSkill,
  ProviderStatus,
} from "../../lib/agents/types";
import { store } from "../../lib/agents/store";
import { ensureProjectTrusted } from "../../lib/agents/trust";
import AgentApprovalCard from "./AgentApprovalCard";
import AgentComposer from "./AgentComposer";
import AgentQuestionCard from "./AgentQuestionCard";
import AgentTranscript from "./AgentTranscript";
import AgentTerminalView from "./AgentTerminalView";


function formatWorked(startedAt: string, endedAt: string): string {
  const seconds = Math.max(1, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000));
  if (seconds < 60) return `Worked for ${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const minuteText = `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return rest ? `Worked for ${minuteText} ${rest} second${rest === 1 ? "" : "s"}` : `Worked for ${minuteText}`;
}


export default function AgentConversation({
  detail,
  subagentDetail,
  onCloseSubagent,
  project,
  projectName,
  projectPath,
  sidebarOpen = true,
  onToggleSidebar,
  providers,
  status,
  modelsByProvider,
  commands,
  skills,
  editorWorkspace,
  dirtyPaths,
  confirmDirtyFiles,
  onSaveAllDirty,
  seed = null,
}: {
  detail: AgentThreadDetail;
  subagentDetail: AgentSubagentDetail | null;
  onCloseSubagent: () => void;
  project: AgentProject;
  projectName: string;
  projectPath: string;
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  openInEditor: OpenInEditor;
  onOpenInEditorChange: (editor: OpenInEditor) => void;
  onOpenInEditor: (editor: OpenInEditor, path: string) => void;
  editors: OpenInEditor[];
  allowWorktreeOpen?: boolean;
  providers: AgentProviderInstance[];
  status: ProviderStatus | null;
  modelsByProvider: Record<string, AgentModel[]>;
  commands: ProviderCommand[];
  skills: ProviderSkill[];
  editorWorkspace: string;
  dirtyPaths: string[];
  confirmDirtyFiles: boolean;
  onSaveAllDirty: () => Promise<boolean>;
  seed?: ComposerSeed | null;
}) {
  const thread = detail.thread;
  const [providerId, setProviderId] = useState(thread.providerInstanceId);
  const [handoffActive, setHandoffActive] = useState(false);
  const handoffBaselineRef = useRef<number | null>(null);
  const [modelKey, setModelKey] = useState(
    thread.model ? `${thread.model.providerID}/${thread.model.modelID}` : "",
  );
  useEffect(() => {
    setProviderId(thread.providerInstanceId);
    setModelKey(
      thread.model ? `${thread.model.providerID}/${thread.model.modelID}` : "",
    );
  }, [thread.id, thread.model, thread.providerInstanceId]);
  useEffect(() => {
    setHandoffActive(false);
    handoffBaselineRef.current = null;
  }, [thread.id]);
  useEffect(() => {
    if (!handoffActive || handoffBaselineRef.current === null) return;
    if (detail.items.length > handoffBaselineRef.current + 1) {
      setHandoffActive(false);
    }
  }, [detail.items.length, handoffActive]);
  const models = modelsByProvider[providerId] ?? [];
  const conversationModels = modelsByProvider[thread.providerInstanceId] ?? [];
  const providerChanged = providerId !== thread.providerInstanceId;
  const selectedProvider = providers.find((entry) => entry.id === providerId);
  const currentProvider = providers.find(
    (entry) => entry.id === thread.providerInstanceId,
  );
  const terminalProvider =
    selectedProvider?.kind === "terminal" ? selectedProvider : undefined;
  const started = detail.items.length > 0;
  const composerProviders = started
    ? currentProvider?.kind === "terminal"
      ? providers.filter((entry) => entry.id === thread.providerInstanceId)
      : providers.filter((entry) => entry.kind !== "terminal")
    : providers;
  const activeRun = [...detail.runs]
    .reverse()
    .find((run) =>
      ["starting", "running", "waiting"].includes(run.status),
    );
  const busy = thread.uiStatus === "working" || Boolean(activeRun);
  useEffect(() => {
    if (!busy) setHandoffActive(false);
  }, [busy]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!busy) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [busy, thread.id]);
  const elapsed = activeRun
    ? Math.max(
        0,
        Math.floor((now - Date.parse(activeRun.startedAt)) / 1000),
      )
    : 0;
  const lastItem = detail.items.at(-1);
  const activity = handoffActive
    ? "Handing over context"
    : lastItem?.kind === "tool" && lastItem.status === "running"
      ? "Running tool"
      : elapsed < 6
        ? "Thinking"
        : elapsed < 18
          ? "Planning"
          : "Building";
  const lastCompletedRun = [...detail.runs]
    .reverse()
    .find((run) => run.status === "completed" && run.endedAt);
  const workedFor = lastCompletedRun?.endedAt
    ? formatWorked(lastCompletedRun.startedAt, lastCompletedRun.endedAt)
    : "";
  const conversationModelEntry = thread.model
    ? conversationModels.find(
        (entry) =>
          entry.providerID === thread.model?.providerID &&
          entry.modelID === thread.model?.modelID,
      )
    : undefined;
  const child =
    subagentDetail && subagentDetail.subagent.threadId === thread.id
      ? subagentDetail
      : null;
  const pending = [
    ...detail.approvals
      .filter((approval) => !approval.decision)
      .map((approval) => ({
        kind: "approval" as const,
        createdAt: approval.createdAt,
        approval,
      })),
    ...detail.questions
      .filter((question) => question.status === "pending")
      .map((question) => ({
        kind: "question" as const,
        createdAt: question.createdAt,
        question,
      })),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const selectedModel: AgentModelRef | undefined = (() => {
    const model = models.find(
      (entry) => `${entry.providerID}/${entry.modelID}` === modelKey,
    );
    if (model) return { providerID: model.providerID, modelID: model.modelID };
    return providerChanged ? undefined : thread.model;
  })();

  const send = async (text: string) => {
    if (!(await ensureProjectTrusted(project))) return;
    if (
      confirmDirtyFiles &&
      dirtyPaths.length > 0 &&
      editorWorkspace === projectPath
    ) {
      const choice = await showArcDialog({
        title: "Unsaved editor changes",
        message: `${dirtyPaths.length} file${dirtyPaths.length === 1 ? "" : "s"} have unsaved changes in this project. The agent may read files from disk.`,
        buttons: [
          { label: "Save all", value: "save", primary: true },
          { label: "Cancel", value: "cancel" },
          { label: "Send anyway", value: "send" },
        ],
      });
      if (!choice || choice === "cancel") return;
      if (choice === "save" && !(await onSaveAllDirty())) return;
    }
    if (providerChanged || thread.handoffPending) {
      handoffBaselineRef.current = detail.items.length;
      setHandoffActive(true);
    }
    try {
      if (providerChanged) {
        await store.setThreadProvider(thread.id, providerId);
      }
      await store.send(thread.id, text, selectedModel);
    } catch (error) {
      setHandoffActive(false);
      throw error;
    }
  };

  const [composerInsert, setComposerInsert] = useState<{
    id: number;
    text: string;
  } | null>(null);
  const applySeed = useEffectEvent((next: ComposerSeed) => {
    if (next.autoSend) void send(next.text);
    else setComposerInsert({ id: next.id, text: next.text });
  });
  useEffect(() => {
    if (seed?.threadId !== thread.id) return;
    const next = store.takeComposerSeed(thread.id);
    if (next) applySeed(next);
  }, [seed, thread.id]);

  return (
    <section className="agents-conversation" aria-label="Conversation">
      <div className="agents-chat-topbar">
        {onToggleSidebar ? (
          <IconButton
            label={sidebarOpen ? "Hide projects" : "Show projects"}
            className="agents-chat-sidebar-toggle"
            title={sidebarOpen ? "Hide projects" : "Show projects"}
            onClick={onToggleSidebar}
          >
            {sidebarOpen ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
          </IconButton>
        ) : null}
        <span className="agents-chat-topbar-title">{projectName}</span>
      </div>
      {child ? (
        <>
          <div className="agents-subagent-breadcrumb">
            <Button variant="ghost" size="sm" onClick={onCloseSubagent}>
              Back
            </Button>
            <span>Parent chat / {child.subagent.title}</span>
          </div>
          <AgentTranscript items={child.items} />
        </>
      ) : (
        <>
          {terminalProvider ? (
            <div className="agents-terminal-conversation">
              <div className="agents-terminal-transcript">
                <AgentTranscript
                  items={detail.items}
                  questions={detail.questions}
                />
              </div>
              <div className="agents-terminal-live">
                <AgentTerminalView
                  threadId={thread.id}
                  provider={terminalProvider}
                  cwd={thread.worktreePath ?? projectPath}
                  enabled={thread.providerInstanceId === terminalProvider.id}
                />
              </div>
            </div>
          ) : (
            <AgentTranscript
              items={detail.items}
              questions={detail.questions}
              activity={
                busy
                  ? { status: thread.uiStatus, elapsed, label: activity }
                  : undefined
              }
              workedFor={busy ? "" : workedFor}
            />
          )}
          {pending.length ? (
            <div className="agents-pending">
              {pending.map((entry) =>
                entry.kind === "approval" ? (
                  <AgentApprovalCard
                    key={entry.approval.id}
                    approval={entry.approval}
                    onRespond={(decision) =>
                      store.respondApproval(entry.approval.id, decision)
                    }
                  />
                ) : (
                  <AgentQuestionCard
                    key={entry.question.id}
                    question={entry.question}
                    onRespond={(answers) =>
                      store.respondQuestion(entry.question.id, answers)
                    }
                    onReject={() =>
                      store.rejectQuestion(entry.question.id)
                    }
                  />
                ),
              )}
            </div>
          ) : null}
      <AgentComposer
        seedText={composerInsert}
        onSend={(text) => void send(text)}
        onStop={() => void store.interrupt(thread.id)}
        busy={busy}
        commands={commands}
        skills={skills}
        providers={composerProviders}
        providerId={providerId}
        projectPath={projectPath}
        onProviderChange={(nextProviderId) => {
          if (busy) return;
          setProviderId(nextProviderId);
          setModelKey(
            nextProviderId === thread.providerInstanceId && thread.model
              ? `${thread.model.providerID}/${thread.model.modelID}`
              : "",
          );
          void store.loadProviderModels(nextProviderId);
        }}
        models={models}
        modelKey={modelKey}
        permissionMode={thread.permissionMode}
        onPermissionModeChange={(mode) =>
          void store.setThreadPermissionMode(thread.id, mode)
        }
        onModelChange={(key) => {
          setModelKey(key);
          if (providerChanged) return;
          const model = models.find(
            (entry) => `${entry.providerID}/${entry.modelID}` === key,
          );
          void store.setThreadModel(
            thread.id,
            model
              ? { providerID: model.providerID, modelID: model.modelID }
              : null,
          );
        }}
        providerRunning={Boolean(
          status?.running && status.instanceId === providerId,
        )}
        contextUsage={thread.contextUsage}
        contextWindow={
          thread.contextUsage?.size ?? conversationModelEntry?.contextWindow
        }
      />
        </>
      )}
    </section>
  );
}
