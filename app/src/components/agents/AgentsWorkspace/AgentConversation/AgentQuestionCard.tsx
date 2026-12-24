import { useEffect, useRef, useState } from "react";
import type {
  AgentQuestion,
  AgentQuestionPrompt,
} from "../../../../lib/agents/types";
import { Button, Input } from "../../../../ui";

type AnswerValue = string | number | boolean | string[];

function promptKind(prompt: AgentQuestionPrompt) {
  if (prompt.kind) return prompt.kind;
  if (prompt.options?.length) {
    return prompt.multiple ? "multiselect" : "select";
  }
  return "text";
}

function initialAnswers(question: AgentQuestion) {
  const answers = new Map<string, AnswerValue>();
  for (const prompt of question.questions) {
    const value = prompt.defaultValue;
    if (value === undefined || value === null) continue;
    const kind = promptKind(prompt);
    if (kind === "boolean" && typeof value === "boolean") {
      answers.set(prompt.id, value);
    } else if (
      kind === "number" &&
      (typeof value === "number" || typeof value === "string")
    ) {
      answers.set(prompt.id, value);
    } else if (kind === "multiselect" && Array.isArray(value)) {
      answers.set(
        prompt.id,
        value.filter((entry): entry is string => typeof entry === "string"),
      );
    } else if (typeof value === "string") {
      answers.set(prompt.id, value);
    }
  }
  return Object.fromEntries(answers);
}

function empty(value: AnswerValue | undefined): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
  );
}

function promptError(
  prompt: AgentQuestionPrompt,
  value: AnswerValue | undefined,
): string {
  if (empty(value)) {
    return prompt.required ? `${prompt.header} is required.` : "";
  }
  const kind = promptKind(prompt);
  if (kind === "number") {
    const number = Number(value);
    if (!Number.isFinite(number)) return "Enter a number.";
    if (prompt.min !== undefined && number < prompt.min) {
      return `Minimum is ${prompt.min}.`;
    }
    if (prompt.max !== undefined && number > prompt.max) {
      return `Maximum is ${prompt.max}.`;
    }
  }
  return "";
}

function displayAnswer(prompt: AgentQuestionPrompt, value: unknown): string {
  if (prompt.secret) return "Answer hidden";
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return value === undefined || value === null ? "" : String(value);
}

export default function AgentQuestionCard({
  question,
  onRespond,
  onReject,
}: {
  question: AgentQuestion;
  onRespond: (answers: unknown) => void;
  onReject: () => void;
}) {
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() =>
    initialAnswers(question),
  );
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [attempted, setAttempted] = useState(false);
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const fields = useRef<Record<string, HTMLElement | null>>({});
  const cardRef = useRef<HTMLElement>(null);
  const pending = question.status === "pending";
  const errors = question.questions.map((prompt) => ({
    id: prompt.id,
    error: pending ? promptError(prompt, answers[prompt.id]) : "",
  }));
  const invalid = errors.some((entry) => entry.error);
  const showErrors = attempted || touched.size > 0;
  const visibleInvalid = showErrors && invalid;
  const markTouched = (id: string) => {
    setTouched((current) => current.has(id) ? current : new Set(current).add(id));
  };
  const source = question.sourceSubagentId
    ? `Subagent: ${question.sourceTitle ?? "Subagent"}`
    : question.sourceTitle
      ? `Agent ${question.sourceTitle} asks`
      : "";

  useEffect(() => {
    if (!pending) return;
    const target = cardRef.current?.querySelector<HTMLElement>(".agents-question-option, input, textarea");
    target?.focus({ preventScroll: true });
  }, [pending, question.questions]);

  const setAnswer = (id: string, value: AnswerValue) => {
    markTouched(id);
    setAnswers((current) => ({ ...current, [id]: value }));
  };

  const toggleOption = (prompt: AgentQuestionPrompt, label: string) => {
    const kind = promptKind(prompt);
    if (kind === "multiselect") {
      const existing = answers[prompt.id];
      const list = Array.isArray(existing) ? existing : [];
      setAnswer(
        prompt.id,
        list.includes(label)
          ? list.filter((entry) => entry !== label)
          : [...list, label],
      );
      return;
    }
    setCustom((current) => ({ ...current, [prompt.id]: "" }));
    setAnswer(prompt.id, label);
  };

  const addCustom = (prompt: AgentQuestionPrompt) => {
    const text = custom[prompt.id]?.trim();
    if (!text) return;
    const kind = promptKind(prompt);
    if (kind === "multiselect") {
      const existing = answers[prompt.id];
      const list = Array.isArray(existing) ? existing : [];
      if (!list.includes(text)) setAnswer(prompt.id, [...list, text]);
    } else {
      setAnswer(prompt.id, text);
    }
    setCustom((current) => ({ ...current, [prompt.id]: "" }));
  };

  const submit = () => {
    if (invalid) {
      setAttempted(true);
      return;
    }
    const payload: Record<string, AnswerValue> = {};
    for (const prompt of question.questions) {
      const value = answers[prompt.id];
      if (empty(value)) continue;
      payload[prompt.id] =
        promptKind(prompt) === "number" ? Number(value) : value;
    }
    onRespond(payload);
  };

  return (
    <article className="agents-card agents-question" aria-label="Question" ref={cardRef}>
      {source ? <p className="agents-question-source">{source}</p> : null}
      {pending ? (
        <>
          {question.questions.map((prompt) => {
            const kind = promptKind(prompt);
            const value = answers[prompt.id];
            const error = showErrors ? errors.find((entry) => entry.id === prompt.id)?.error : "";
            const errorId = `agents-question-error-${prompt.id}`;
            return (
              <fieldset
                key={prompt.id}
                className="agents-question-field"
                aria-describedby={error ? errorId : undefined}
              >
                <legend>{prompt.header}</legend>
                <p>{prompt.question}</p>
                {kind === "boolean" ? (
                  <div className="agents-question-options">
                    {[true, false].map((option) => (
                      <Button
                        key={String(option)}
                        variant="secondary"
                        className={`agents-question-option${value === option ? " selected" : ""}`}
                        aria-pressed={value === option}
                        onClick={() => setAnswer(prompt.id, option)}
                      >
                        <span>{option ? "Yes" : "No"}</span>
                      </Button>
                    ))}
                  </div>
                ) : kind === "select" || kind === "multiselect" ? (
                  <>
                    <div className="agents-question-options">
                      {prompt.options?.map((option) => {
                        const isSelected = Array.isArray(value)
                          ? value.includes(option.label)
                          : value === option.label;
                        return (
                          <Button
                            key={option.label}
                            variant="secondary"
                            className={`agents-question-option${isSelected ? " selected" : ""}`}
                            aria-pressed={isSelected}
                            onClick={() => toggleOption(prompt, option.label)}
                          >
                            <span>{option.label}</span>
                            {option.description ? (
                              <small>{option.description}</small>
                            ) : null}
                          </Button>
                        );
                      })}
                    </div>
                    {prompt.allowCustom ? (
                      <div className="agents-question-other">
                        <Input
                          ref={(node) => {
                            fields.current[prompt.id] = node;
                          }}
                          aria-label={`Other answer for ${prompt.header}`}
                          aria-describedby={error ? errorId : undefined}
                          invalid={Boolean(error)}
                          value={custom[prompt.id] ?? ""}
                          placeholder="Other"
                          onChange={(event) => {
                            const text = event.target.value;
                            markTouched(prompt.id);
                            setCustom((current) => ({
                              ...current,
                              [prompt.id]: text,
                            }));
                            if (kind === "select") setAnswer(prompt.id, text);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              addCustom(prompt);
                            }
                          }}
                        />
                        {kind === "multiselect" ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => addCustom(prompt)}
                            disabled={!custom[prompt.id]?.trim()}
                          >
                            Add
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                ) : kind === "number" ? (
                  <Input
                    ref={(node) => {
                      fields.current[prompt.id] = node;
                    }}
                    type="number"
                    min={prompt.min}
                    max={prompt.max}
                    value={value === undefined ? "" : String(value)}
                    aria-label={prompt.header}
                    aria-describedby={error ? errorId : undefined}
                    invalid={Boolean(error)}
                    onChange={(event) => {
                      markTouched(prompt.id);
                      setAnswer(prompt.id, event.target.value);
                    }}
                  />
                ) : prompt.secret ? (
                  <Input
                    ref={(node) => {
                      fields.current[prompt.id] = node;
                    }}
                    type="password"
                    value={typeof value === "string" ? value : ""}
                    aria-label={prompt.header}
                    aria-describedby={error ? errorId : undefined}
                    invalid={Boolean(error)}
                    onChange={(event) => {
                      markTouched(prompt.id);
                      setAnswer(prompt.id, event.target.value);
                    }}
                  />
                ) : (
                  <textarea
                    ref={(node) => {
                      fields.current[prompt.id] = node;
                    }}
                    className="agents-question-input"
                    value={typeof value === "string" ? value : ""}
                    aria-label={prompt.header}
                    aria-describedby={error ? errorId : undefined}
                    aria-invalid={Boolean(error)}
                    rows={2}
                    onChange={(event) => {
                      markTouched(prompt.id);
                      setAnswer(prompt.id, event.target.value);
                    }}
                  />
                )}
                {error ? (
                  <small className="agents-question-error" id={errorId} role="alert">
                    {error}
                  </small>
                ) : null}
              </fieldset>
            );
          })}
          <div className="agents-card-actions">
            <Button variant="primary" onClick={submit} disabled={visibleInvalid}>
              Answer
            </Button>
            <Button
              variant="ghost"
              className="agents-danger"
              onClick={onReject}
            >
              Reject
            </Button>
          </div>
        </>
      ) : (
        <dl className="agents-question-history">
          {question.questions.map((prompt) => (
            <div key={prompt.id}>
              <dt>{prompt.header}</dt>
              <dd>
                {displayAnswer(
                  prompt,
                  (question.answers as Record<string, unknown> | undefined)?.[
                    prompt.id
                  ],
                ) || "No answer"}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}
