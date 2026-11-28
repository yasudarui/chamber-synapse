import { X } from "lucide-react";
import { useState } from "react";
import { contextDigest } from "@/lib/synapse/model";
import { useSynapse } from "@/lib/synapse/store";
import { WORKSPACES, type ComposerMode, type ThemeId, type Turn } from "@/lib/synapse/types";

const THEMES: { id: ThemeId; label: string }[] = [
  { id: "paper", label: "纸本" },
  { id: "ink", label: "墨色" },
  { id: "mist", label: "薄雾" },
];

const SPEEDS = [
  { value: 0.7, label: "慢" },
  { value: 1, label: "标准" },
  { value: 1.35, label: "快" },
];

export function Composer({
  mode,
  turnId,
  origin,
  onClose,
}: {
  mode: ComposerMode;
  turnId: string | null;
  origin: { x: number; y: number } | null;
  onClose: () => void;
}) {
  const { state, dispatch } = useSynapse();
  const phrases = state.phrases[state.platform];
  const [prompt, setPrompt] = useState("");
  const digest =
    mode !== "create" && turnId ? contextDigest(state, turnId) : "";
  const titles: Record<ComposerMode, string> = {
    follow: "追问",
    branch: "开一条分支",
    create: "新会话",
  };
  const hints: Record<ComposerMode, string> = {
    follow: "新卡片接在这一轮下面，实线相连。位置不会打乱其他卡片。",
    branch: "新会话从这一轮分出，虚线相连。可贴回 Chamber 或 Cursor。",
    create: "卡片会出现在你双击的位置。",
  };

  const submit = () => {
    const text = prompt.trim();
    if (!text) return;
    if (mode === "follow" && turnId) dispatch({ type: "follow", fromId: turnId, prompt: text });
    if (mode === "branch" && turnId) dispatch({ type: "branch", fromId: turnId, prompt: text });
    if (mode === "create") {
      dispatch({
        type: "create",
        prompt: text,
        x: origin?.x ?? 180,
        y: origin?.y ?? 140,
      });
    }
    onClose();
  };

  return (
    <div className="overlay" role="presentation" onPointerDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="composer-title"
        className="sheet"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div>
            <h2 id="composer-title" className="text-lg font-semibold text-fg">
              {titles[mode]}
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted">{hints[mode]}</p>
          </div>
          <button type="button" className="ml-auto grid size-11 place-items-center rounded-lg text-muted" aria-label="关闭" onClick={onClose}>
            <X className="size-5" />
          </button>
        </div>
        {digest && (
          <pre className="mt-3 max-h-36 overflow-auto rounded-lg border border-line bg-bg px-3 py-2 font-mono text-xs leading-5 text-muted whitespace-pre-wrap">
            {digest}
          </pre>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {phrases.map((phrase) => (
            <button
              key={phrase}
              type="button"
              className="rounded-full border border-line bg-card px-3 py-1.5 text-xs text-fg hover:border-accent"
              onClick={() => setPrompt((value) => (value ? `${value}\n${phrase}` : phrase))}
            >
              {phrase}
            </button>
          ))}
        </div>
        <textarea
          autoFocus
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              event.preventDefault();
              submit();
            }
          }}
          rows={4}
          placeholder="要记住的下一问"
          className="mt-3 w-full resize-none rounded-lg border border-line bg-card px-3 py-2 text-sm leading-6 text-fg outline-none"
        />
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!prompt.trim()}
            onClick={submit}
          >
            放到地图上
          </button>
        </div>
      </div>
    </div>
  );
}

export function ThreadSheet({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const { state, dispatch } = useSynapse();
  const session = state.sessions.find((item) => item.id === sessionId);
  const turns = sessionTurns(state.turns, sessionId);
  if (!session) return null;
  return (
    <div className="overlay" role="presentation" onPointerDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="thread-title"
        className="sheet max-h-[80dvh]"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div>
            <p className="font-mono text-xs text-accent">{WORKSPACES[session.platform].label}</p>
            <h2 id="thread-title" className="text-lg font-semibold text-fg">
              {session.title}
            </h2>
          </div>
          <button type="button" className="ml-auto grid size-11 place-items-center rounded-lg" aria-label="关闭" onClick={onClose}>
            <X className="size-5" />
          </button>
        </div>
        <ol className="mt-3 flex max-h-[56dvh] flex-col gap-3 overflow-y-auto">
          {turns.map((turn, index) => (
            <li key={turn.id}>
              <button
                type="button"
                className="w-full rounded-lg border border-line bg-card px-3 py-3 text-left hover:border-accent"
                onClick={() => {
                  dispatch({ type: "select", turnId: turn.id });
                  onClose();
                }}
              >
                <span className="font-mono text-xs text-faint">{index + 1}</span>
                <p className="mt-1 text-sm font-medium text-fg">{turn.prompt}</p>
                {turn.answer && <p className="mt-1 text-sm leading-6 text-muted">{turn.answer}</p>}
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function sessionTurns(turns: Turn[], sessionId: string) {
  return turns
    .filter((turn) => turn.sessionId === sessionId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const rows = [
    ["拖卡片标题", "记住位置，不会自动重排"],
    ["单击卡片", "打开右侧阅读栏"],
    ["双击标题", "看完整会话"],
    ["双击空白", "在落点新开会话"],
    ["滚轮", "平移"],
    ["Shift + 滚轮", "横向平移"],
    ["Ctrl 或 ⌘ + 滚轮", "按指针缩放"],
    ["空格拖动 / 手掌", "平移"],
    ["V / H", "选择 / 平移"],
    ["+  −  0", "放大、缩小、100%"],
    ["Shift + 1 / 2", "适配范围 / 适配卡片"],
    ["F", "定位当前卡片"],
    ["N / B", "追问 / 分支"],
    ["Esc", "关闭面板"],
  ];
  return (
    <div className="overlay" role="presentation" onPointerDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-title"
        className="sheet"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          <h2 id="help-title" className="text-lg font-semibold">
            怎么用这张地图
          </h2>
          <button type="button" className="ml-auto grid size-11 place-items-center" aria-label="关闭" onClick={onClose}>
            <X className="size-5" />
          </button>
        </div>
        <p className="mt-1 text-sm leading-6 text-muted">
          交互对齐 dsh-synapse：原生会话是事实来源，地图只投影分支、位置和结论。这里的宿主是 Chamber 与 Cursor 两套示例工作区。
        </p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {rows.map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="font-mono text-xs leading-6 text-accent">{key}</dt>
              <dd className="leading-6 text-fg">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useSynapse();
  const [draft, setDraft] = useState("");
  const phrases = state.phrases[state.platform];
  return (
    <div className="overlay" role="presentation" onPointerDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="sheet"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          <h2 id="settings-title" className="text-lg font-semibold">
            设置
          </h2>
          <button type="button" className="ml-auto grid size-11 place-items-center" aria-label="关闭" onClick={onClose}>
            <X className="size-5" />
          </button>
        </div>
        <p className="mt-4 text-xs font-medium text-faint">主题</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              aria-pressed={state.theme === theme.id}
              className={state.theme === theme.id ? "btn-primary w-full" : "btn-ghost w-full"}
              onClick={() => dispatch({ type: "theme", theme: theme.id })}
            >
              {theme.label}
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs font-medium text-faint">滚轮速度</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {SPEEDS.map((speed) => (
            <button
              key={speed.label}
              type="button"
              aria-pressed={state.wheelSpeed === speed.value}
              className={state.wheelSpeed === speed.value ? "btn-primary w-full" : "btn-ghost w-full"}
              onClick={() => dispatch({ type: "wheel", speed: speed.value })}
            >
              {speed.label}
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs font-medium text-faint">
          {WORKSPACES[state.platform].label} 的快捷追问
        </p>
        <ul className="mt-2 flex flex-col gap-1">
          {phrases.map((phrase) => (
            <li key={phrase} className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{phrase}</span>
              <button
                type="button"
                className="h-9 rounded-md px-2 text-xs text-muted hover:bg-raised"
                onClick={() =>
                  dispatch({
                    type: "phrases",
                    platform: state.platform,
                    phrases: phrases.filter((item) => item !== phrase),
                  })
                }
              >
                移除
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const text = draft.trim();
            if (!text || phrases.includes(text)) return;
            dispatch({
              type: "phrases",
              platform: state.platform,
              phrases: [...phrases, text],
            });
            setDraft("");
          }}
        >
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="加一条短语"
            className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-card px-3 text-sm outline-none"
          />
          <button type="submit" className="btn-primary">
            添加
          </button>
        </form>
        <button
          type="button"
          className="btn-ghost mt-4 w-full"
          onClick={() => {
            dispatch({ type: "reset" });
            onClose();
          }}
        >
          恢复示例地图
        </button>
      </div>
    </div>
  );
}
