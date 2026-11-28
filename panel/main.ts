import { connectHost, HostRequestError, isGuestSessionItem, type GuestSessionItemMessage, type GuestSessionRecord, type HostClient } from "@openchamber/sdk";

const CARD_W = 232;
const CARD_H = 96;
const GAP_X = 56;
const GAP_Y = 28;

type Point = { x: number; y: number };
type Turn = { id: string; prompt: string; answer: string };

const host: HostClient = connectHost();
const root = document.getElementById("root");
if (!root) throw new Error("missing root");

const style = document.createElement("style");
style.textContent = CSS;
document.head.append(style);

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
bar.innerHTML = `<div class="syn-status" data-status>正在读取项目会话</div><textarea name="prompt" rows="2" placeholder="追问当前会话"></textarea><div class="syn-actions"><button type="submit" name="follow">追问</button><button type="button" data-back hidden>返回项目</button></div>`;
root.append(view, bar);

const status = bar.querySelector("[data-status]") as HTMLElement;
const back = bar.querySelector("[data-back]") as HTMLButtonElement;

let directory: string | null = null;
let projectId: string | null = null;
let currentId: string | null = null;
let sessions: GuestSessionRecord[] = [];
let positions: Record<string, Point> = {};
let camera = { x: 24, y: 24, zoom: 1 };
let messages: GuestSessionItemMessage[] | null = null;
let messageSessionId: string | null = null;
let saveTimer = 0;
let unlistenSessions: (() => void) | null = null;

host.onReady((ctx) => {
  document.body.dataset.theme = ctx.theme.mode;
  directory = ctx.directory;
  currentId = ctx.session?.id ?? currentId;
  if (isGuestSessionItem(ctx.item) && ctx.item.messages) {
    messages = ctx.item.messages;
    messageSessionId = ctx.item.sessionId;
  }
  void refresh();
});

host.onDirectory((value) => {
  directory = value;
  void refresh();
});

host.onSession((session) => {
  currentId = session?.id ?? null;
  draw();
});

back.addEventListener("click", () => {
  messages = null;
  messageSessionId = null;
  back.hidden = true;
  draw();
});

bar.addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(bar);
  const text = String(data.get("prompt") ?? "").trim();
  if (!text) return;
  void follow(text);
});

view.addEventListener("pointerdown", (event) => {
  if ((event.target as HTMLElement).closest(".syn-card")) return;
  view.setPointerCapture(event.pointerId);
  view.dataset.pan = `${event.clientX},${event.clientY},${camera.x},${camera.y}`;
});
view.addEventListener("pointermove", (event) => {
  const raw = view.dataset.pan;
  if (!raw) return;
  const [sx, sy, ox, oy] = raw.split(",").map(Number);
  camera = { ...camera, x: ox + event.clientX - sx, y: oy + event.clientY - sy };
  applyCamera();
});
const endPan = () => {
  delete view.dataset.pan;
};
view.addEventListener("pointerup", endPan);
view.addEventListener("pointercancel", endPan);
view.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    const zoom = camera.zoom;
    const next = Math.min(2, Math.max(0.4, zoom * (event.deltaY < 0 ? 1.08 : 0.92)));
    const rect = view.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const worldX = (px - camera.x) / zoom;
    const worldY = (py - camera.y) / zoom;
    camera = { x: px - worldX * next, y: py - worldY * next, zoom: next };
    applyCamera();
  },
  { passive: false },
);

async function refresh() {
  try {
    const projects = await host.listProjects();
    const project =
      projects.projects.find((item) => item.directory === directory) ??
      (projects.projects.length === 1 ? projects.projects[0] : undefined);
    if (!project) {
      projectId = null;
      sessions = [];
      status.textContent = directory ? "这个目录没有对应的 OpenChamber 项目" : "先打开一个项目";
      draw();
      return;
    }
    if (project.id !== projectId) {
      projectId = project.id;
      unlistenSessions?.();
      unlistenSessions = await host.onSessions(project.id, (snapshot) => {
        sessions = snapshot.sessions.filter((session) => session.archivedAt == null);
        status.textContent = `${project.name} · ${sessions.length} 个会话`;
        draw();
      });
      const stored = await host.storage.get("positions");
      positions = isPointMap(stored) ? stored : {};
    }
    const snapshot = await host.listSessions(project.id);
    sessions = snapshot.sessions.filter((session) => session.archivedAt == null);
    status.textContent = `${project.name} · ${sessions.length} 个会话`;
    draw();
  } catch (error) {
    status.textContent = error instanceof HostRequestError ? error.message : "读会话失败";
  }
}

async function follow(text: string) {
  const target = messageSessionId ?? currentId;
  try {
    if (target && target !== currentId) await host.openSession(target);
    await host.prompt({ text, send: true });
    const area = bar.querySelector("textarea");
    if (area) area.value = "";
    status.textContent = "已发到当前会话";
  } catch (error) {
    status.textContent = error instanceof HostRequestError ? error.message : "发送失败";
  }
}

function draw() {
  back.hidden = messages == null;
  world.querySelectorAll(".syn-card").forEach((node) => node.remove());
  edges.replaceChildren();
  if (messages && messageSessionId) {
    drawMessages(messages);
    return;
  }
  const placed = layout(sessions);
  for (const session of sessions) {
    const parent = session.parentId ? placed.get(session.parentId) : undefined;
    const spot = placed.get(session.id);
    if (!parent || !spot) continue;
    edges.append(path(parent.x + CARD_W, parent.y + CARD_H / 2, spot.x, spot.y + CARD_H / 2));
  }
  for (const session of sessions) {
    const spot = placed.get(session.id);
    if (!spot) continue;
    world.append(sessionCard(session, spot));
  }
  applyCamera();
}

function drawMessages(items: GuestSessionItemMessage[]) {
  const chain = pair(items);
  chain.forEach((turn, index) => {
    const spot = { x: 24, y: 24 + index * (CARD_H + GAP_Y) };
    if (index > 0) {
      const prev = { x: 24, y: 24 + (index - 1) * (CARD_H + GAP_Y) };
      edges.append(path(prev.x + CARD_W / 2, prev.y + CARD_H, spot.x + CARD_W / 2, spot.y));
    }
    const node = document.createElement("article");
    node.className = "syn-card";
    node.style.left = `${spot.x}px`;
    node.style.top = `${spot.y}px`;
    node.innerHTML = `<header>回合 ${index + 1}</header><p>${escape(turn.prompt || "（无提问）")}</p><small>${escape(turn.answer.trim() || "还没有回复")}</small>`;
    world.append(node);
  });
  status.textContent = `这段会话有 ${chain.length} 个回合。项目里的分叉关系在返回后。`;
  applyCamera();
}

function sessionCard(session: GuestSessionRecord, spot: Point) {
  const node = document.createElement("article");
  node.className = session.id === currentId ? "syn-card is-on" : "syn-card";
  node.style.left = `${spot.x}px`;
  node.style.top = `${spot.y}px`;
  const tool = session.tool?.name ? ` · ${session.tool.name}` : "";
  node.innerHTML = `<header>${escape(activity(session))}${escape(tool)}</header><p>${escape(session.title || session.id)}</p><small>${escape(session.directory.split("/").slice(-2).join("/"))}</small>`;
  const header = node.querySelector("header")!;
  header.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = { ...spot };
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / camera.zoom;
      const dy = (ev.clientY - startY) / camera.zoom;
      if (Math.hypot(dx, dy) > 3) moved = true;
      positions[session.id] = { x: origin.x + dx, y: origin.y + dy };
      scheduleSave();
      draw();
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!moved) void host.openSession(session.id).catch(() => undefined);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });
  return node;
}

function layout(list: GuestSessionRecord[]) {
  const ids = new Set(list.map((session) => session.id));
  const children = new Map<string | null, GuestSessionRecord[]>();
  for (const session of list) {
    const parent = session.parentId && ids.has(session.parentId) ? session.parentId : null;
    const bucket = children.get(parent) ?? [];
    bucket.push(session);
    children.set(parent, bucket);
  }
  for (const bucket of children.values()) bucket.sort((a, b) => a.createdAt - b.createdAt);
  const pos = new Map<string, Point>();
  let y = 24;
  const walk = (node: GuestSessionRecord, depth: number) => {
    const kids = children.get(node.id) ?? [];
    const x = 24 + depth * (CARD_W + GAP_X);
    if (kids.length === 0) {
      pos.set(node.id, positions[node.id] ?? { x, y });
      y += CARD_H + GAP_Y;
      return;
    }
    const start = y;
    for (const kid of kids) walk(kid, depth + 1);
    const end = y - GAP_Y;
    pos.set(node.id, positions[node.id] ?? { x, y: start + (end - start - CARD_H) / 2 });
  };
  for (const rootNode of children.get(null) ?? []) walk(rootNode, 0);
  return pos;
}

function pair(items: GuestSessionItemMessage[]): Turn[] {
  const turns: Turn[] = [];
  let current: Turn | null = null;
  for (const item of items) {
    if (item.role === "user") {
      if (current) turns.push(current);
      current = { id: item.id, prompt: item.text, answer: "" };
    } else if (current) {
      current.answer = current.answer ? `${current.answer}\n${item.text}` : item.text;
    } else {
      turns.push({ id: item.id, prompt: "", answer: item.text });
    }
  }
  if (current) turns.push(current);
  return turns;
}

function activity(session: GuestSessionRecord) {
  if (session.activity === "running") return "进行中";
  if (session.activity === "retrying") return "重试";
  if (session.activity === "waiting-permission") return "等批准";
  if (session.activity === "waiting-question") return "等回答";
  if (session.outcome === "failed") return "失败";
  if (session.outcome === "completed") return "完成";
  return "空闲";
}

function path(x1: number, y1: number, x2: number, y2: number) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const mid = (x1 + x2) / 2;
  node.setAttribute("d", `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`);
  node.setAttribute("fill", "none");
  node.setAttribute("stroke", "#1d6b45");
  node.setAttribute("stroke-width", "1.6");
  return node;
}

function applyCamera() {
  world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`;
}

function scheduleSave() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void host.storage.set("positions", positions).catch(() => undefined);
  }, 300);
}

function isPointMap(value: unknown): value is Record<string, Point> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).every((item) => {
    if (!item || typeof item !== "object") return false;
    const point = item as Point;
    return typeof point.x === "number" && typeof point.y === "number";
  });
}

function escape(value: string) {
  return value
    .replaceAll("&", "\u0026amp;")
    .replaceAll("<", "\u0026lt;")
    .replaceAll(">", "\u0026gt;");
}

const CSS = `
html, body, #root { height: 100%; margin: 0; }
#root { display: flex; flex-direction: column; min-height: 0; background: #efece3; color: #1c2118; font: 13px/1.45 "Noto Sans SC", "PingFang SC", sans-serif; }
body[data-theme="dark"] #root { background: #1c2118; color: #f4f1e8; }
.syn-view { position: relative; flex: 1; min-height: 0; overflow: hidden; touch-action: none; cursor: grab; }
.syn-world { position: absolute; top: 0; left: 0; transform-origin: 0 0; }
.syn-edges { position: absolute; overflow: visible; width: 1px; height: 1px; pointer-events: none; }
.syn-card { position: absolute; width: 232px; height: 96px; box-sizing: border-box; display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; border: 1px solid #e0d9c8; border-radius: 12px; background: #fffcf6; }
body[data-theme="dark"] .syn-card { background: #262b22; border-color: #3a4034; }
.syn-card.is-on { border-color: #1d6b45; }
.syn-card header { cursor: grab; font: 11px/1 ui-monospace, monospace; color: #1d6b45; }
.syn-card p, .syn-card small { margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.syn-card p { font-weight: 650; }
.syn-card small { color: #5e6758; }
.syn-bar { display: flex; flex-direction: column; gap: 8px; padding: 8px; border-top: 1px solid #e0d9c8; }
.syn-status { font-size: 12px; color: #5e6758; }
.syn-bar textarea { width: 100%; box-sizing: border-box; resize: none; border: 1px solid #e0d9c8; border-radius: 8px; padding: 8px; font: inherit; background: transparent; color: inherit; }
.syn-actions { display: flex; gap: 8px; }
.syn-actions button { height: 32px; border-radius: 8px; border: 1px solid #1d6b45; background: #1d6b45; color: #f3faf6; padding: 0 10px; font: inherit; }
.syn-actions button[data-back] { background: transparent; color: inherit; border-color: #e0d9c8; }
`;
