import { GitBranch, Minus, Plus } from "lucide-react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import {
  centerCamera,
  fitCamera,
  hasDescendants,
  visibleTurns,
} from "@/lib/synapse/model";
import { useSynapse } from "@/lib/synapse/store";
import { CARD_H, CARD_W, type Turn } from "@/lib/synapse/types";

export function Canvas({
  spacePan,
  onSelect,
  onOpenThread,
  onCreateAt,
}: {
  spacePan: boolean;
  onSelect: (id: string) => void;
  onOpenThread: (sessionId: string) => void;
  onCreateAt: (x: number, y: number) => void;
}) {
  const { state, dispatch, ready } = useSynapse();
  const viewportRef = useRef<HTMLDivElement>(null);
  const camera = state.cameras[state.platform];
  const camRef = useRef(camera);
  camRef.current = camera;
  const zoom = camera.zoom || 1;
  const turns = visibleTurns(state);
  const panMode = state.tool === "pan" || spacePan;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    if (!ready || camera.fitted) return;
    const el = viewportRef.current;
    if (!el || el.clientWidth < 40) return;
    const pad = el.clientWidth < 800 ? 28 : 72;
    dispatch({
      type: "camera",
      camera: fitCamera(turns, el.clientWidth, el.clientHeight, pad, 1.15),
    });
    // Fit once per platform until the camera is marked fitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, state.platform, camera.fitted, state.epoch]);

  useEffect(() => {
    const command = state.command;
    const el = viewportRef.current;
    if (!command || !el) return;
    const selected =
      turns.find((turn) => turn.id === state.selectedTurnId) ?? turns[0] ?? null;
    if (command.type === "fit-scope") {
      dispatch({
        type: "camera",
        camera: fitCamera(turns, el.clientWidth, el.clientHeight, 64, 1.2),
      });
    } else if (command.type === "fit-card" && selected) {
      dispatch({
        type: "camera",
        camera: fitCamera([selected], el.clientWidth, el.clientHeight, 120, 1.6),
      });
    } else if (command.type === "locate" && selected) {
      dispatch({
        type: "camera",
        camera: centerCamera(selected, el.clientWidth, el.clientHeight, zoom),
      });
    } else if (command.type === "zoom") {
      dispatch({
        type: "camera",
        camera: zoomAt(el, camera, command.zoom, el.clientWidth / 2, el.clientHeight / 2),
      });
    }
    dispatch({ type: "clear-command" });
  }, [state.command]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const speed = state.wheelSpeed;
      const rect = el.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        const next = clampZoom(zoom * (event.deltaY < 0 ? 1.08 : 0.92));
        dispatch({
          type: "camera",
          camera: zoomAt(el, { ...camera, zoom }, next, event.clientX - rect.left, event.clientY - rect.top),
        });
        return;
      }
      const dx = event.shiftKey ? event.deltaY : event.deltaX;
      const dy = event.shiftKey ? 0 : event.deltaY;
      dispatch({
        type: "camera",
        camera: {
          ...camera,
          x: camera.x - dx * speed,
          y: camera.y - dy * speed,
          fitted: true,
        },
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [camera, dispatch, state.wheelSpeed, zoom]);

  const toWorld = (clientX: number, clientY: number) => {
    const rect = viewportRef.current!.getBoundingClientRect();
    return {
      x: (clientX - rect.left - camera.x) / zoom,
      y: (clientY - rect.top - camera.y) / zoom,
    };
  };

  return (
    <div
      ref={viewportRef}
      className={cn("viewport", panMode && "tool-pan", "is-live")}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest("[data-card]")) return;
        const world = toWorld(event.clientX, event.clientY);
        onCreateAt(world.x, world.y);
      }}
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).closest("[data-card]") && !panMode) return;
        if (event.button !== 0 && event.button !== 1) return;
        const el = viewportRef.current;
        if (!el) return;
        el.setPointerCapture(event.pointerId);
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (pointers.current.size === 2) {
          const [a, b] = [...pointers.current.values()];
          pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
        }
      }}
      onPointerMove={(event) => {
        if (!pointers.current.has(event.pointerId)) return;
        const prev = pointers.current.get(event.pointerId)!;
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (pointers.current.size >= 2 && pinch.current) {
          const [a, b] = [...pointers.current.values()];
          const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
          const base = pinch.current;
          const next = clampZoom(base.zoom * (dist / base.dist));
          const rect = viewportRef.current!.getBoundingClientRect();
          const cam = zoomAt(
            viewportRef.current!,
            camRef.current,
            next,
            (a.x + b.x) / 2 - rect.left,
            (a.y + b.y) / 2 - rect.top,
          );
          camRef.current = cam;
          dispatch({ type: "camera", camera: cam });
          return;
        }
        const cam = camRef.current;
        const next = {
          ...cam,
          x: cam.x + event.clientX - prev.x,
          y: cam.y + event.clientY - prev.y,
          fitted: true,
        };
        camRef.current = next;
        dispatch({ type: "camera", camera: next });
      }}
      onPointerUp={(event) => {
        pointers.current.delete(event.pointerId);
        if (pointers.current.size < 2) pinch.current = null;
      }}
      onPointerCancel={(event) => {
        pointers.current.delete(event.pointerId);
        pinch.current = null;
      }}
    >
      <div
        className="world"
        style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${zoom})` }}
      >
        <Edges turns={turns} />
        {turns.map((turn) => (
          <CardNode
            key={turn.id}
            turn={turn}
            selected={turn.id === state.selectedTurnId}
            zoom={zoom}
            onSelect={() => onSelect(turn.id)}
            onOpenThread={() => onOpenThread(turn.sessionId)}
          />
        ))}
      </div>
      {turns.length === 0 && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-8 text-center">
          <p className="max-w-sm text-sm leading-6 text-muted">
            这个范围里没有卡片。切回全工作区，或双击空白处开一张新会话。
          </p>
        </div>
      )}
    </div>
  );
}

function Edges({ turns }: { turns: Turn[] }) {
  const { state } = useSynapse();
  const byId = new Map(turns.map((turn) => [turn.id, turn]));
  const paths: { id: string; d: string; fork: boolean }[] = [];
  for (const turn of turns) {
    if (!turn.prevId) continue;
    const parent = byId.get(turn.prevId);
    if (!parent) continue;
    paths.push({
      id: `${parent.id}-${turn.id}`,
      fork: false,
      d: curve(
        parent.x + CARD_W / 2,
        parent.y + CARD_H,
        turn.x + CARD_W / 2,
        turn.y,
        false,
      ),
    });
  }
  for (const turn of turns) {
    if (turn.prevId) continue;
    const session = state.sessions.find((item) => item.id === turn.sessionId);
    if (!session?.forkFromTurnId) continue;
    const parent = byId.get(session.forkFromTurnId);
    if (!parent) continue;
    paths.push({
      id: `fork-${parent.id}-${turn.id}`,
      fork: true,
      d: curve(parent.x + CARD_W, parent.y + CARD_H / 2, turn.x, turn.y + CARD_H / 2, true),
    });
  }

  return (
    <svg className="pointer-events-none absolute overflow-visible" width="1" height="1" aria-hidden>
      <defs>
        <marker id="arrow-follow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0,0 L8,4 L0,8 Z" fill="var(--follow)" />
        </marker>
        <marker id="arrow-fork" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0,0 L8,4 L0,8 Z" fill="var(--fork)" />
        </marker>
      </defs>
      {paths.map((path) => (
        <path
          key={path.id}
          d={path.d}
          fill="none"
          stroke={path.fork ? "var(--fork)" : "var(--follow)"}
          strokeWidth={path.fork ? 1.6 : 1.4}
          strokeDasharray={path.fork ? "6 5" : undefined}
          markerEnd={path.fork ? "url(#arrow-fork)" : "url(#arrow-follow)"}
        />
      ))}
    </svg>
  );
}

function curve(x1: number, y1: number, x2: number, y2: number, fork: boolean) {
  if (fork) {
    const mid = (x1 + x2) / 2;
    return `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`;
  }
  const mid = (y1 + y2) / 2;
  return `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`;
}

function CardNode({
  turn,
  selected,
  zoom,
  onSelect,
  onOpenThread,
}: {
  turn: Turn;
  selected: boolean;
  zoom: number;
  onSelect: () => void;
  onOpenThread: () => void;
}) {
  const { state, dispatch } = useSynapse();
  const kids = hasDescendants(turn.id, state.turns, state.sessions);
  const session = state.sessions.find((item) => item.id === turn.sessionId);
  const forked = Boolean(session?.forkFromTurnId && turn.prevId === null);

  const onDragStart = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-nodrag]")) return;
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = turn.x;
    const originY = turn.y;
    const scale = zoom || 1;
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / scale;
      const dy = (ev.clientY - startY) / scale;
      if (Math.hypot(dx, dy) > 3) moved = true;
      dispatch({ type: "move", id: turn.id, x: originX + dx, y: originY + dy });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!moved) onSelect();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <article
      data-card
      className={cn("card", selected && "is-selected")}
      style={{ left: turn.x, top: turn.y }}
    >
      <div className="handle flex items-center gap-2" onPointerDown={onDragStart}>
        <span className="truncate font-mono text-xs text-accent">{turn.badge}</span>
        {forked && <GitBranch className="size-3.5 shrink-0 text-accent" aria-hidden />}
        <span className="ml-auto shrink-0 font-mono text-xs text-faint">
          {turn.tools.length > 0 ? `工具 ${turn.tools.length}` : ""}
        </span>
        {kids && (
          <button
            type="button"
            aria-label={turn.collapsed ? "展开分支" : "折叠分支"}
            className="grid size-7 place-items-center rounded-md border border-line text-sm text-fg hover:bg-raised"
            data-nodrag
            onClick={() => dispatch({ type: "collapse", id: turn.id })}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {turn.collapsed ? <Plus className="size-3.5" /> : <Minus className="size-3.5" />}
          </button>
        )}
      </div>
      <button
        type="button"
        className="line-clamp-2 text-left text-sm font-semibold leading-5 text-fg"
        onClick={onSelect}
        onDoubleClick={(event) => {
          event.stopPropagation();
          onOpenThread();
        }}
      >
        {turn.prompt}
      </button>
      <p className="line-clamp-2 text-xs leading-5 text-muted">
        {turn.answer.trim() ? turn.answer : "还没有结论。点开后自己写。"}
      </p>
      {turn.files[0] && (
        <p className="mt-auto truncate font-mono text-xs text-faint">{turn.files[0]}</p>
      )}
    </article>
  );
}

function clampZoom(zoom: number) {
  return Math.min(4, Math.max(0.25, zoom));
}

function zoomAt(
  el: HTMLElement,
  camera: { x: number; y: number; zoom: number },
  nextZoom: number,
  px: number,
  py: number,
) {
  const worldX = (px - camera.x) / (camera.zoom || 1);
  const worldY = (py - camera.y) / (camera.zoom || 1);
  return {
    x: px - worldX * nextZoom,
    y: py - worldY * nextZoom,
    zoom: nextZoom,
    fitted: true,
  };
}
