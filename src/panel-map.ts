import { centerCamera, fitCamera, hasDescendants, visibleTurns } from "./lib/synapse/model";
import { reduce, type Action } from "./lib/synapse/reduce";
import { createSeed } from "./lib/synapse/seed";
import { CARD_H, CARD_W, type Camera, type State, type Turn } from "./lib/synapse/types";

const STORAGE_KEY = "chamber-synapse-v1";

function load(): State {
  const seed = { ...createSeed(), platform: "chamber" as const };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seed;
    const value = JSON.parse(raw) as Partial<State>;
    if (value.version !== 1 || !Array.isArray(value.sessions) || !Array.isArray(value.turns)) return seed;
    return {
      ...seed,
      ...value,
      platform: "chamber",
      version: 1,
      command: null,
      cameras: {
        chamber: { ...seed.cameras.chamber, ...value.cameras?.chamber },
        cursor: seed.cameras.cursor,
      },
    };
  } catch {
    return seed;
  }
}

function save(state: State) {
  const { command: _command, ...rest } = state;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
}

export function mountMap(root: HTMLElement) {
  const style = document.createElement("style");
  style.textContent = CSS;
  root.append(style);
  root.classList.add("syn-root");
  const view = document.createElement("div");
  view.className = "syn-view";
  const world = document.createElement("div");
  world.className = "syn-world";
  const edges = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  edges.setAttribute("class", "syn-edges");
  world.append(edges);
  view.append(world);
  const bar = document.createElement("form");
  bar.className = "syn-bar";
  bar.innerHTML = `<textarea name="prompt" rows="2" placeholder="追问或开分支"></textarea><div class="syn-actions"><button type="submit" name="follow">追问</button><button type="submit" name="branch">分支</button><button type="button" data-fit>适配</button></div>`;
  root.append(view, bar);

  let state = load();
  const pointers = new Map<number, { x: number; y: number }>();

  const dispatch = (action: Action) => {
    state = reduce(state, action);
    save(state);
    draw();
  };

  const camera = (): Camera => state.cameras.chamber;

  const draw = () => {
    const turns = visibleTurns({ ...state, platform: "chamber" });
    const cam = camera();
    const zoom = cam.zoom || 1;
    world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${zoom})`;
    world.querySelectorAll(".syn-card").forEach((node) => node.remove());
    edges.replaceChildren();
    const byId = new Map(turns.map((turn) => [turn.id, turn]));
    for (const turn of turns) {
      const parent = turn.prevId ? byId.get(turn.prevId) : undefined;
      if (!parent) continue;
      edges.append(path(parent.x + CARD_W / 2, parent.y + CARD_H, turn.x + CARD_W / 2, turn.y, false));
    }
    for (const turn of turns) {
      if (turn.prevId) continue;
      const session = state.sessions.find((item) => item.id === turn.sessionId);
      const parent = session?.forkFromTurnId ? byId.get(session.forkFromTurnId) : undefined;
      if (!parent) continue;
      edges.append(path(parent.x + CARD_W, parent.y + CARD_H / 2, turn.x, turn.y + CARD_H / 2, true));
    }
    for (const turn of turns) world.append(card(turn, turn.id === state.selectedTurnId, zoom));
  };

  const card = (turn: Turn, selected: boolean, zoom: number) => {
    const node = document.createElement("article");
    node.className = selected ? "syn-card is-on" : "syn-card";
    node.style.left = `${turn.x}px`;
    node.style.top = `${turn.y}px`;
    const kids = hasDescendants(turn.id, state.turns, state.sessions);
    node.innerHTML = `<header><span>${escape(turn.badge)}</span>${kids ? `<button type="button" data-fold>${turn.collapsed ? "+" : "–"}</button>` : ""}</header><p>${escape(turn.prompt)}</p><small>${escape(turn.answer.trim() || "还没有结论")}</small>`;
    const header = node.querySelector("header")!;
    header.addEventListener("pointerdown", (event) => {
      if ((event.target as HTMLElement).closest("[data-fold]")) return;
      event.stopPropagation();
      const startX = event.clientX;
      const startY = event.clientY;
      const originX = turn.x;
      const originY = turn.y;
      let moved = false;
      const move = (ev: PointerEvent) => {
        const dx = (ev.clientX - startX) / (zoom || 1);
        const dy = (ev.clientY - startY) / (zoom || 1);
        if (Math.hypot(dx, dy) > 3) moved = true;
        dispatch({ type: "move", id: turn.id, x: originX + dx, y: originY + dy });
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        if (!moved) dispatch({ type: "select", turnId: turn.id });
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });
    node.querySelector("[data-fold]")?.addEventListener("click", (event) => {
      event.stopPropagation();
      dispatch({ type: "collapse", id: turn.id });
    });
    node.addEventListener("click", () => dispatch({ type: "select", turnId: turn.id }));
    return node;
  };

  view.addEventListener("pointerdown", (event) => {
    if ((event.target as HTMLElement).closest(".syn-card")) return;
    view.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  });
  view.addEventListener("pointermove", (event) => {
    const prev = pointers.get(event.pointerId);
    if (!prev) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const cam = camera();
    dispatch({
      type: "camera",
      camera: { ...cam, x: cam.x + event.clientX - prev.x, y: cam.y + event.clientY - prev.y, fitted: true },
    });
  });
  const release = (event: PointerEvent) => pointers.delete(event.pointerId);
  view.addEventListener("pointerup", release);
  view.addEventListener("pointercancel", release);
  view.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const cam = camera();
      const zoom = cam.zoom || 1;
      if (event.ctrlKey || event.metaKey) {
        const next = Math.min(2.5, Math.max(0.35, zoom * (event.deltaY < 0 ? 1.08 : 0.92)));
        const rect = view.getBoundingClientRect();
        const px = event.clientX - rect.left;
        const py = event.clientY - rect.top;
        const worldX = (px - cam.x) / zoom;
        const worldY = (py - cam.y) / zoom;
        dispatch({
          type: "camera",
          camera: { x: px - worldX * next, y: py - worldY * next, zoom: next, fitted: true },
        });
        return;
      }
      dispatch({
        type: "camera",
        camera: { ...cam, x: cam.x - event.deltaX, y: cam.y - event.deltaY, fitted: true },
      });
    },
    { passive: false },
  );
  view.addEventListener("dblclick", (event) => {
    const selected = state.turns.find((turn) => turn.id === state.selectedTurnId);
    if (!selected) return;
    if ((event.target as HTMLElement).closest(".syn-card")) {
      dispatch({
        type: "camera",
        camera: centerCamera(selected, view.clientWidth, view.clientHeight, camera().zoom || 1),
      });
    }
  });

  bar.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(bar);
    const prompt = String(data.get("prompt") ?? "");
    const fromId = state.selectedTurnId;
    if (!fromId || !prompt.trim()) return;
    const submitter = (event as SubmitEvent).submitter;
    const branch = submitter instanceof HTMLButtonElement && submitter.name === "branch";
    dispatch({ type: branch ? "branch" : "follow", fromId, prompt });
    const area = bar.querySelector("textarea");
    if (area) area.value = "";
  });
  bar.querySelector("[data-fit]")?.addEventListener("click", () => {
    const turns = visibleTurns({ ...state, platform: "chamber" });
    dispatch({
      type: "camera",
      camera: fitCamera(turns, view.clientWidth, view.clientHeight, 24, 1),
    });
  });

  draw();
  requestAnimationFrame(() => {
    const turns = visibleTurns({ ...state, platform: "chamber" });
    if (view.clientWidth < 40) return;
    dispatch({
      type: "camera",
      camera: fitCamera(turns, view.clientWidth, view.clientHeight, 24, 1),
    });
  });
  return () => {
    style.remove();
    root.replaceChildren();
    root.classList.remove("syn-root");
  };
}

function path(x1: number, y1: number, x2: number, y2: number, fork: boolean) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const mid = fork ? (x1 + x2) / 2 : (y1 + y2) / 2;
  node.setAttribute(
    "d",
    fork ? `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}` : `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`,
  );
  node.setAttribute("fill", "none");
  node.setAttribute("stroke", fork ? "#1d6b45" : "#8d907f");
  node.setAttribute("stroke-width", fork ? "1.6" : "1.4");
  if (fork) node.setAttribute("stroke-dasharray", "6 5");
  return node;
}

function escape(value: string) {
  return value
    .replaceAll("&", "\u0026amp;")
    .replaceAll("<", "\u0026lt;")
    .replaceAll(">", "\u0026gt;");
}

const CSS = `
.syn-root { display:flex; flex-direction:column; height:100%; min-height:0; background:#efece3; color:#1c2118; font:13px/1.45 "Noto Sans SC","PingFang SC",sans-serif; }
.syn-view { position:relative; flex:1; min-height:0; overflow:hidden; touch-action:none; cursor:grab; background-image:radial-gradient(circle,#d9d1c0 1px,transparent 1.1px); background-size:18px 18px; }
.syn-world { position:absolute; top:0; left:0; transform-origin:0 0; }
.syn-edges { position:absolute; overflow:visible; width:1px; height:1px; pointer-events:none; }
.syn-card { position:absolute; width:288px; height:160px; box-sizing:border-box; display:flex; flex-direction:column; gap:6px; padding:10px 12px; border:1px solid #e0d9c8; border-radius:12px; background:#fffcf6; box-shadow:0 8px 20px rgb(48 42 28 / 0.08); }
.syn-card.is-on { border-color:#1d6b45; }
.syn-card header { display:flex; align-items:center; gap:8px; cursor:grab; font:12px/1 ui-monospace,monospace; color:#1d6b45; }
.syn-card header button { margin-left:auto; width:22px; height:22px; border:1px solid #e0d9c8; border-radius:6px; background:#fff; }
.syn-card p { margin:0; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; font-weight:650; }
.syn-card small { color:#5e6758; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
.syn-bar { display:flex; flex-direction:column; gap:8px; padding:8px; border-top:1px solid #e0d9c8; background:#f7f4ec; }
.syn-bar textarea { width:100%; box-sizing:border-box; resize:none; border:1px solid #e0d9c8; border-radius:8px; padding:8px; font:inherit; background:#fffcf6; }
.syn-actions { display:flex; gap:8px; }
.syn-actions button { height:32px; border-radius:8px; border:1px solid #e0d9c8; background:#fff; padding:0 10px; font:inherit; }
.syn-actions button[name="branch"] { background:#1d6b45; color:#f3faf6; border-color:#1d6b45; }
`;
