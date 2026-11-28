import {
  Crosshair,
  Hand,
  Menu,
  Minus,
  MousePointer2,
  Plus,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { focusLabel, turnsOfSession } from "@/lib/synapse/model";
import { nextNonce, StoreProvider, useSynapse } from "@/lib/synapse/store";
import { WORKSPACES, type ComposerMode, type PlatformId, type Session } from "@/lib/synapse/types";
import { Canvas } from "./Canvas";
import { Composer, HelpDialog, SettingsDialog, ThreadSheet } from "./Overlays";
import { ReadingPanel } from "./ReadingPanel";
import { Sidebar } from "./Sidebar";

export function SynapseApp() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const { state, dispatch } = useSynapse();
  const [panel, setPanel] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [help, setHelp] = useState(false);
  const [settings, setSettings] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [composer, setComposer] = useState<ComposerMode | null>(null);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const [spacePan, setSpacePan] = useState(false);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 1800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const typing = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable);

    const onKey = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        if (!typing(event.target) && event.type === "keydown") {
          event.preventDefault();
          setSpacePan(true);
        }
        if (event.type === "keyup") setSpacePan(false);
      }
      if (event.type !== "keydown" || typing(event.target)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "Escape") {
        if (composer) setComposer(null);
        else if (threadId) setThreadId(null);
        else if (help) setHelp(false);
        else if (settings) setSettings(false);
        else if (menu) setMenu(false);
        else setPanel(false);
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "v") dispatch({ type: "tool", tool: "select" });
      if (key === "h") dispatch({ type: "tool", tool: "pan" });
      if (key === "?" || (event.shiftKey && event.code === "Slash")) setHelp(true);
      if (key === "n" && state.selectedTurnId) {
        setComposer("follow");
        setPanel(true);
      }
      if (key === "b" && state.selectedTurnId) {
        setComposer("branch");
        setPanel(true);
      }
      if (key === "f") {
        dispatch({ type: "command", command: { type: "locate", nonce: nextNonce(state) } });
      }
      if (event.code === "Digit1" && event.shiftKey) {
        dispatch({ type: "command", command: { type: "fit-scope", nonce: nextNonce(state) } });
      }
      if (event.code === "Digit2" && event.shiftKey) {
        dispatch({ type: "command", command: { type: "fit-card", nonce: nextNonce(state) } });
      }
      if (event.key === "+" || event.key === "=") {
        const current = state.cameras[state.platform].zoom || 1;
        const zoom = Math.min(4, Math.max(0.25, current * 1.12));
        dispatch({ type: "command", command: { type: "zoom", zoom, nonce: nextNonce(state) } });
      }
      if (event.key === "-" || event.key === "_") {
        const current = state.cameras[state.platform].zoom || 1;
        const zoom = Math.min(4, Math.max(0.25, current / 1.12));
        dispatch({ type: "command", command: { type: "zoom", zoom, nonce: nextNonce(state) } });
      }
      if (event.key === "0") {
        dispatch({ type: "command", command: { type: "zoom", zoom: 1, nonce: nextNonce(state) } });
      }
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, [composer, dispatch, help, menu, settings, state, threadId]);

  const openSession = (session: Session) => {
    const chain = turnsOfSession(state.turns, session.id);
    const target = chain[chain.length - 1];
    if (!target) return;
    if (state.scope === "focus") {
      dispatch({ type: "focus-session", sessionId: session.id });
    }
    dispatch({ type: "select", turnId: target.id });
    dispatch({ type: "command", command: { type: "locate", nonce: nextNonce(state) } });
    setPanel(true);
    if (window.innerWidth < 800) setSidebar(false);
  };

  const zoom = state.cameras[state.platform].zoom || 1;

  return (
    <div
      className="shell"
      data-sidebar={sidebar ? "open" : "closed"}
      data-panel={panel && state.selectedTurnId ? "open" : "closed"}
    >
      <button
        type="button"
        className="scrim"
        aria-label="关闭侧栏"
        onClick={() => {
          setSidebar(false);
          setPanel(false);
        }}
      />
      <Sidebar onOpenSettings={() => setSettings(true)} onSelectSession={openSession} />
      <main className="stage">
        <Canvas
          spacePan={spacePan}
          onSelect={(id) => {
            dispatch({ type: "select", turnId: id });
            setPanel(true);
          }}
          onOpenThread={(sessionId) => setThreadId(sessionId)}
          onCreateAt={(x, y) => {
            setOrigin({ x, y });
            setComposer("create");
          }}
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-center gap-2 p-3">
          <button
            type="button"
            className="pointer-events-auto grid size-11 place-items-center rounded-lg border border-line bg-card text-fg md:hidden"
            aria-label="会话列表"
            onClick={() => setSidebar(true)}
          >
            <Menu className="size-5" />
          </button>
          <div className="pointer-events-auto flex h-11 items-center rounded-lg border border-line bg-card p-1 md:hidden">
            {(Object.keys(WORKSPACES) as PlatformId[]).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={state.platform === id}
                className={cn(
                  "h-9 rounded-md px-3 text-sm font-medium",
                  state.platform === id ? "bg-accent text-accent-fg" : "text-muted",
                )}
                onClick={() => dispatch({ type: "platform", platform: id })}
              >
                {WORKSPACES[id].label}
              </button>
            ))}
          </div>
          <div className="pointer-events-auto flex h-11 items-center rounded-lg border border-line bg-card p-1">
            <ScopeButton scope="workspace" label="全工作区" />
            <ScopeButton scope="focus" label="聚焦" />
          </div>
          {state.scope === "focus" && (
            <p className="pointer-events-none hidden max-w-56 truncate rounded-lg bg-card/90 px-3 py-2 text-xs text-muted sm:block">
              {focusLabel(state)} 及其分支
            </p>
          )}
          <div className="pointer-events-auto ml-auto flex items-center gap-2">
            <button type="button" className="btn-ghost h-11" onClick={() => dispatch({ type: "layout" })}>
              整理
            </button>
            <button
              type="button"
              className="grid size-11 place-items-center rounded-lg border border-line bg-card text-sm font-semibold"
              aria-label="快捷键"
              onClick={() => setHelp(true)}
            >
              ?
            </button>
          </div>
        </div>

        <div className="dock pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between p-3">
          <div className="pointer-events-auto flex h-11 items-center rounded-lg border border-line bg-card p-1">
            <ToolButton tool="select" label="选择" icon={<MousePointer2 className="size-4" />} />
            <ToolButton tool="pan" label="平移" icon={<Hand className="size-4" />} />
          </div>
          <p className="legend mb-2 hidden items-center gap-3 rounded-full bg-card/90 px-3 py-1.5 font-mono text-xs text-muted md:flex">
            <span>实线追问</span>
            <span className="text-accent">虚线分支</span>
          </p>
          <div className="pointer-events-auto flex h-11 items-center rounded-lg border border-line bg-card">
            <button
              type="button"
              className="grid size-11 place-items-center"
              aria-label="缩小"
              onClick={() => zoomBy(dispatch, state, 1 / 1.12)}
            >
              <Minus className="size-4" />
            </button>
            <button
              type="button"
              className="min-w-14 px-1 font-mono text-xs"
              aria-expanded={menu}
              onClick={() => setMenu((open) => !open)}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="grid size-11 place-items-center"
              aria-label="放大"
              onClick={() => zoomBy(dispatch, state, 1.12)}
            >
              <Plus className="size-4" />
            </button>
            <button
              type="button"
              className="grid size-11 place-items-center border-l border-line"
              aria-label="定位当前卡片"
              onClick={() =>
                dispatch({ type: "command", command: { type: "locate", nonce: nextNonce(state) } })
              }
            >
              <Crosshair className="size-4" />
            </button>
          </div>
        </div>
        {menu && (
          <div className="absolute right-3 bottom-16 z-30 w-40 overflow-hidden rounded-lg border border-line bg-card shadow-sm">
            <ZoomItem
              label="100%"
              onClick={() => {
                dispatch({ type: "command", command: { type: "zoom", zoom: 1, nonce: nextNonce(state) } });
                setMenu(false);
              }}
            />
            <ZoomItem
              label="适配范围"
              onClick={() => {
                dispatch({ type: "command", command: { type: "fit-scope", nonce: nextNonce(state) } });
                setMenu(false);
              }}
            />
            <ZoomItem
              label="适配卡片"
              onClick={() => {
                dispatch({ type: "command", command: { type: "fit-card", nonce: nextNonce(state) } });
                setMenu(false);
              }}
            />
          </div>
        )}
      </main>
      {panel && state.selectedTurnId && (
        <ReadingPanel
          onClose={() => setPanel(false)}
          onFollow={() => setComposer("follow")}
          onBranch={() => setComposer("branch")}
          onThread={() => {
            const sessionId = state.turns.find((turn) => turn.id === state.selectedTurnId)?.sessionId;
            if (sessionId) setThreadId(sessionId);
          }}
          onCopied={() => setToast("上下文已复制，可贴回 Chamber 或 Cursor")}
        />
      )}
      {composer && (
        <Composer
          mode={composer}
          turnId={state.selectedTurnId}
          origin={origin}
          onClose={() => setComposer(null)}
        />
      )}
      {threadId && <ThreadSheet sessionId={threadId} onClose={() => setThreadId(null)} />}
      {help && <HelpDialog onClose={() => setHelp(false)} />}
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
      {toast && <div className="toast">{toast}</div>}
      <p className="sr-only">
        {WORKSPACES[state.platform].label} 会话地图。拖卡片、开分支、写结论。
      </p>
    </div>
  );
}

function zoomBy(
  dispatch: ReturnType<typeof useSynapse>["dispatch"],
  state: ReturnType<typeof useSynapse>["state"],
  factor: number,
) {
  const current = state.cameras[state.platform].zoom || 1;
  const zoom = Math.min(4, Math.max(0.25, current * factor));
  dispatch({ type: "command", command: { type: "zoom", zoom, nonce: nextNonce(state) } });
}

function ScopeButton({ scope, label }: { scope: "workspace" | "focus"; label: string }) {
  const { state, dispatch } = useSynapse();
  const on = state.scope === scope;
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn("h-9 rounded-md px-3 text-sm", on ? "bg-accent text-accent-fg" : "text-muted")}
      onClick={() => dispatch({ type: "scope", scope })}
    >
      {label}
    </button>
  );
}

function ToolButton({
  tool,
  label,
  icon,
}: {
  tool: "select" | "pan";
  label: string;
  icon: ReactNode;
}) {
  const { state, dispatch } = useSynapse();
  const on = state.tool === tool;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      className={cn(
        "grid size-9 place-items-center rounded-md",
        on ? "bg-accent text-accent-fg" : "text-muted",
      )}
      onClick={() => dispatch({ type: "tool", tool })}
    >
      {icon}
    </button>
  );
}

function ZoomItem({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="block h-11 w-full px-3 text-left text-sm hover:bg-raised" onClick={onClick}>
      {label}
    </button>
  );
}
