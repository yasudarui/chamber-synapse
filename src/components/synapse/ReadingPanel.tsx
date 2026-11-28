import { Copy, GitBranch, MessageSquarePlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { contextDigest, sessionOfTurn } from "@/lib/synapse/model";
import { useSynapse } from "@/lib/synapse/store";
import { WORKSPACES } from "@/lib/synapse/types";

export function ReadingPanel({
  onClose,
  onFollow,
  onBranch,
  onThread,
  onCopied,
}: {
  onClose: () => void;
  onFollow: () => void;
  onBranch: () => void;
  onThread: () => void;
  onCopied: () => void;
}) {
  const { state, dispatch } = useSynapse();
  const found = state.selectedTurnId ? sessionOfTurn(state, state.selectedTurnId) : null;
  const [answer, setAnswer] = useState(found?.turn.answer ?? "");
  const [toolsOpen, setToolsOpen] = useState(false);

  useEffect(() => {
    setAnswer(found?.turn.answer ?? "");
    setToolsOpen(false);
  }, [found?.turn.id, found?.turn.answer]);

  if (!found) return null;
  const { turn, session } = found;
  const ws = WORKSPACES[session.platform];
  const parent = session.forkFromTurnId
    ? state.turns.find((item) => item.id === session.forkFromTurnId)
    : null;

  const saveAnswer = () => {
    if (answer !== turn.answer) dispatch({ type: "answer", id: turn.id, answer });
  };

  return (
    <aside className="panel" aria-label="阅读">
      <div className="flex items-start gap-3 px-4 pt-4">
        <div className="min-w-0">
          <p className="font-mono text-xs text-accent">
            {ws.label} · {turn.badge}
          </p>
          <h2 className="mt-1 text-sm font-medium text-muted">{session.title}</h2>
        </div>
        <button
          type="button"
          className="ml-auto grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-raised hover:text-fg"
          aria-label="关闭阅读栏"
          onClick={onClose}
        >
          <X className="size-5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <p className="text-pretty text-base font-semibold leading-6 text-fg">{turn.prompt}</p>
        {parent && turn.prevId === null && (
          <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-muted">
            <GitBranch className="mt-0.5 size-3.5 shrink-0 text-accent" />
            从「{parent.prompt.slice(0, 42)}」分出。虚线是分支，实线是同一会话里的追问。
          </p>
        )}

        <label className="mt-4 block text-xs font-medium text-faint" htmlFor="conclusion">
          结论
        </label>
        <textarea
          id="conclusion"
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
          onBlur={saveAnswer}
          rows={5}
          placeholder="写下这一轮你要记住的结论。地图不代替宿主里的模型。"
          className="mt-1 w-full resize-none rounded-lg border border-line bg-card px-3 py-2 text-sm leading-6 text-fg outline-none placeholder:text-faint"
        />

        {turn.tools.length > 0 && (
          <div className="mt-4">
            <button
              type="button"
              className="text-xs font-medium text-muted hover:text-fg"
              aria-expanded={toolsOpen}
              onClick={() => setToolsOpen((open) => !open)}
            >
              工具 {turn.tools.length}
              {toolsOpen ? " · 收起" : " · 展开"}
            </button>
            {toolsOpen && (
              <ul className="mt-2 flex flex-col gap-2">
                {turn.tools.map((tool) => (
                  <li key={tool.id} className="rounded-lg border border-line bg-card px-3 py-2">
                    <p className="font-mono text-xs text-accent">{tool.name}</p>
                    <p className="mt-1 text-sm text-fg">{tool.summary}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {turn.files.length > 0 && (
          <ul className="mt-4 flex flex-col gap-1">
            {turn.files.map((file) => (
              <li key={file} className="truncate font-mono text-xs text-muted">
                {file}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-line p-3">
        <button type="button" className="btn-ghost" onClick={onFollow}>
          <MessageSquarePlus className="size-4" />
          追问
        </button>
        <button type="button" className="btn-primary" onClick={onBranch}>
          <GitBranch className="size-4" />
          分支
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => {
            saveAnswer();
            const nextState = {
              ...state,
              turns: state.turns.map((item) =>
                item.id === turn.id ? { ...item, answer } : item,
              ),
            };
            void copyText(contextDigest(nextState, turn.id)).then(onCopied);
          }}
        >
          <Copy className="size-4" />
          复制上下文
        </button>
        <button type="button" className="btn-ghost" onClick={onThread}>
          完整会话
        </button>
      </div>
    </aside>
  );
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
}
