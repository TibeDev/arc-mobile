import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Button, IconButton } from "../../../../ui";
import { showArcDialog } from "../../../../lib/dialog";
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
} from "../../../../lib/agents/types";
import { store } from "../../../../lib/agents/store";
import { ensureProjectTrusted } from "../../../../lib/agents/trust";
import AgentApprovalCard from "./AgentApprovalCard";
import AgentComposer from "./AgentComposer/AgentComposer";
import AgentQuestionCard from "./AgentQuestionCard";
import AgentTranscript from "./AgentTranscript";

function formatWorked(startedAt: string, endedAt: string): string {
  const seconds = Math.max(1, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000));
  if (seconds < 60) return `Worked for ${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const minuteText = `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return rest ? `Worked for ${minuteText} ${rest} second${rest === 1 ? "" : "s"}` : `Worked for ${minuteText}`;
}

function ProjectSwitcher({
  projects,
  projectId,
  projectName,
  onSwitchProject,
}: {
  projects: AgentProject[];
  projectId: string;
  projectName: string;
  onSwitchProject: (projectId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      window.requestAnimationFrame(() =>
        rootRef.current
          ?.querySelector<HTMLButtonElement>(".agents-start-project-trigger")
          ?.focus(),
      );
    };
    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span className="agents-start-project-switcher" ref={rootRef}>
      <Button
        variant="ghost"
        className="agents-start-project-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Switch project"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {projectName}
        <ChevronDown size={14} />
      </Button>
      {open ? (
        <div
          className="agents-start-project-menu ui-menu"
          role="menu"
          aria-label="Switch project"
        >
          {projects.map((project) => (
            <Button
              key={project.id}
              variant="ghost"
              size="sm"
              role="menuitemradio"
              aria-checked={project.id === projectId}
              autoFocus={project.id === projectId}
              className={`ui-menu-item agents-start-project-option${project.id === projectId ? " selected" : ""}`}
              onClick={() => {
                setOpen(false);
                if (project.id !== projectId) onSwitchProject(project.id);
              }}
            >
              <span className="agents-start-project-option-label">
                {project.name}
              </span>
              <span className="agents-start-project-option-path">
                {project.path}
              </span>
              {project.id === projectId ? <Check size={14} /> : null}
            </Button>
          ))}
        </div>
      ) : null}
    </span>
  );
}

export default function AgentConversation({
  detail,
  subagentDetail,
  onCloseSubagent,
  project,
  projectName,
  projectPath,
  projects,
  onSwitchProject,
  initialDraft = "",
  onDraftChange,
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
  projects: AgentProject[];
  onSwitchProject: (projectId: string) => void;
  initialDraft?: string;
  onDraftChange?: (text: string) => void;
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
  const [variant, setVariant] = useState(thread.model?.variant ?? "");
  useEffect(() => {
    setProviderId(thread.providerInstanceId);
    setModelKey(
      thread.model ? `${thread.model.providerID}/${thread.model.modelID}` : "",
    );
    setVariant(thread.model?.variant ?? "");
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
  useEffect(() => {
    if (!providerId) return;
    void store.ensureModels(providerId);
  }, [thread.id, providerId]);
  const models = modelsByProvider[providerId] ?? [];
  const conversationModels = modelsByProvider[thread.providerInstanceId] ?? [];
  const providerChanged = providerId !== thread.providerInstanceId;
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
    if (model) {
      const ref: AgentModelRef = {
        providerID: model.providerID,
        modelID: model.modelID,
      };
      if (variant && model.variants?.includes(variant)) ref.variant = variant;
      return ref;
    }
    return providerChanged ? undefined : thread.model;
  })();
  const changeModel = ({
    providerId: nextProviderId,
    modelKey: key,
    variant: nextVariant,
  }: {
    providerId: string;
    modelKey: string;
    variant?: string;
  }) => {
    const nextModel = (modelsByProvider[nextProviderId] ?? []).find(
      (entry) => `${entry.providerID}/${entry.modelID}` === key,
    );
    const nextVariantValue =
      nextVariant && nextModel?.variants?.includes(nextVariant)
        ? nextVariant
        : "";
    setProviderId(nextProviderId);
    setModelKey(key);
    setVariant(nextVariantValue);
    void store.ensureModels(nextProviderId);
    if (nextProviderId !== thread.providerInstanceId) return;
    if (!nextModel) {
      void store.setThreadModel(thread.id, null);
      return;
    }
    const ref: AgentModelRef = {
      providerID: nextModel.providerID,
      modelID: nextModel.modelID,
    };
    if (nextVariantValue) ref.variant = nextVariantValue;
    void store.setThreadModel(thread.id, ref);
  };
  const started = detail.items.length > 0;
  const showStartScreen = !child && !started && pending.length === 0;
  const chatTitle = thread.title.trim() || "New chat";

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

  const renderComposer = (startMode: boolean) => (
    <AgentComposer
      seedText={composerInsert}
      onSend={(text) => void send(text)}
      onStop={() => void store.interrupt(thread.id)}
      busy={busy}
      commands={commands}
      skills={skills}
      providers={providers}
      providerId={providerId}
      projectPath={projectPath}
      modelKey={modelKey}
      variant={variant}
      permissionMode={thread.permissionMode}
      onPermissionModeChange={(mode) =>
        void store.setThreadPermissionMode(thread.id, mode)
      }
      onModelChange={changeModel}
      providerRunning={Boolean(
        status?.running && status.instanceId === providerId,
      )}
      contextUsage={startMode ? undefined : thread.contextUsage}
      contextWindow={
        startMode
          ? undefined
          : (thread.contextUsage?.size ?? conversationModelEntry?.contextWindow)
      }
      initialText={startMode ? initialDraft : ""}
      onDraftChange={startMode ? onDraftChange : undefined}
    />
  );

  return (
    <section
      className={`agents-conversation${showStartScreen ? " agents-conversation-start" : ""}`}
      aria-label="Conversation"
    >
      {!showStartScreen ? (
        <div className="agents-chat-topbar">
          {onToggleSidebar ? (
            <IconButton
              label={sidebarOpen ? "Hide projects" : "Show projects"}
              className="agents-chat-sidebar-toggle"
              title={sidebarOpen ? "Hide projects" : "Show projects"}
              onClick={onToggleSidebar}
            >
              {sidebarOpen ? (
                <PanelLeftClose size={15} />
              ) : (
                <PanelLeftOpen size={15} />
              )}
            </IconButton>
          ) : null}
          <div className="agents-chat-topbar-heading">
            <span className="agents-chat-topbar-title">{chatTitle}</span>
            <span className="agents-chat-topbar-project">{projectName}</span>
          </div>
        </div>
      ) : null}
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
      ) : showStartScreen ? (
        <div className="agents-start-screen">
          {onToggleSidebar ? (
            <div className="agents-start-actions">
              <IconButton
                label={sidebarOpen ? "Hide projects" : "Show projects"}
                title={sidebarOpen ? "Hide projects" : "Show projects"}
                onClick={onToggleSidebar}
              >
                {sidebarOpen ? (
                  <PanelLeftClose size={15} />
                ) : (
                  <PanelLeftOpen size={15} />
                )}
              </IconButton>
            </div>
          ) : null}
          <div className="agents-start-inner">
            <h1 className="agents-start-title">
              <ProjectSwitcher
                projects={projects}
                projectId={project.id}
                projectName={projectName}
                onSwitchProject={onSwitchProject}
              />
            </h1>
            {renderComposer(true)}
          </div>
        </div>
      ) : (
        <>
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
          {pending.length ? (
            <div className="agents-pending">
              {pending.map((entry) =>
                entry.kind === "approval" ? (
                  <AgentApprovalCard
                    key={entry.approval.id}
                    approval={entry.approval}
                    onRespond={(decision) =>
                      void store.respondApproval(entry.approval.id, decision)
                    }
                  />
                ) : (
                  <AgentQuestionCard
                    key={entry.question.id}
                    question={entry.question}
                    onRespond={(answers) =>
                      void store.respondQuestion(entry.question.id, answers)
                    }
                    onReject={() =>
                      void store.rejectQuestion(entry.question.id)
                    }
                  />
                ),
              )}
            </div>
          ) : null}
          {renderComposer(false)}
        </>
      )}
    </section>
  );
}
