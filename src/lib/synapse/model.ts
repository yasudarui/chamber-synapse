import {
  CARD_H,
  CARD_W,
  WORKSPACES,
  type Camera,
  type PlatformId,
  type Session,
  type State,
  type Turn,
} from "./types";

const GAP_X = 88;
const GAP_Y = 40;
const ROOT_GAP = 80;

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function turnsOfSession(turns: Turn[], sessionId: string): Turn[] {
  const list = turns.filter((t) => t.sessionId === sessionId);
  if (list.length === 0) return [];
  const ids = new Set(list.map((t) => t.id));
  const start =
    list.find((t) => t.prevId === null || !ids.has(t.prevId)) ?? list[0];
  const ordered: Turn[] = [];
  const seen = new Set<string>();
  let current: Turn | undefined = start;
  while (current && !seen.has(current.id)) {
    ordered.push(current);
    seen.add(current.id);
    current = list.find((t) => t.prevId === current!.id);
  }
  for (const turn of list) {
    if (!seen.has(turn.id)) ordered.push(turn);
  }
  return ordered;
}

export function sessionOfTurn(state: Pick<State, "sessions" | "turns">, turnId: string) {
  const turn = state.turns.find((t) => t.id === turnId);
  if (!turn) return null;
  const session = state.sessions.find((s) => s.id === turn.sessionId) ?? null;
  return session ? { turn, session } : null;
}

export function platformSessions(state: Pick<State, "sessions">, platform: PlatformId) {
  return state.sessions
    .filter((s) => s.platform === platform)
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt);
}

function descendantIds(turnId: string, turns: Turn[], sessions: Session[]): Set<string> {
  const out = new Set<string>();
  const walkForks = (id: string) => {
    for (const session of sessions) {
      if (session.forkFromTurnId !== id) continue;
      for (const turn of turnsOfSession(turns, session.id)) {
        if (out.has(turn.id)) continue;
        out.add(turn.id);
        walkFrom(turn.id);
      }
    }
  };
  const walkFrom = (id: string) => {
    for (const next of turns) {
      if (next.prevId !== id || out.has(next.id)) continue;
      out.add(next.id);
      walkFrom(next.id);
      walkForks(next.id);
    }
    walkForks(id);
  };
  walkFrom(turnId);
  return out;
}

export function hasDescendants(turnId: string, turns: Turn[], sessions: Session[]) {
  if (turns.some((t) => t.prevId === turnId)) return true;
  return sessions.some((s) => s.forkFromTurnId === turnId);
}

function sessionInFocus(
  session: Session,
  focusId: string,
  sessions: Session[],
  turns: Turn[],
) {
  if (session.id === focusId) return true;
  const guard = new Set<string>();
  let cursor: Session | undefined = session;
  while (cursor && !guard.has(cursor.id)) {
    guard.add(cursor.id);
    const fromId: string | null = cursor.forkFromTurnId;
    if (!fromId) return false;
    const parentTurn: Turn | undefined = turns.find((turn) => turn.id === fromId);
    if (!parentTurn) return false;
    if (parentTurn.sessionId === focusId) return true;
    cursor = sessions.find((item) => item.id === parentTurn.sessionId);
  }
  return false;
}

export function hiddenTurnIds(turns: Turn[], sessions: Session[]) {
  const hidden = new Set<string>();
  for (const turn of turns) {
    if (!turn.collapsed) continue;
    for (const id of descendantIds(turn.id, turns, sessions)) hidden.add(id);
  }
  return hidden;
}

export function visibleTurns(state: State): Turn[] {
  const sessions = platformSessions(state, state.platform).filter((s) => !s.archived);
  const allowed = new Set(sessions.map((s) => s.id));
  const hidden = hiddenTurnIds(state.turns, state.sessions);
  return state.turns.filter((turn) => {
    if (!allowed.has(turn.sessionId) || hidden.has(turn.id)) return false;
    if (state.scope !== "focus" || !state.focusSessionId) return true;
    const session = sessions.find((s) => s.id === turn.sessionId);
    if (!session) return false;
    return sessionInFocus(session, state.focusSessionId, sessions, state.turns);
  });
}

export function visibleSessions(state: State): Session[] {
  const ids = new Set(visibleTurns(state).map((t) => t.sessionId));
  return platformSessions(state, state.platform).filter((s) => ids.has(s.id));
}

function isLayoutRoot(session: Session, sessions: Session[], turns: Turn[]) {
  if (!session.forkFromTurnId) return true;
  const parent = turns.find((t) => t.id === session.forkFromTurnId);
  if (!parent) return true;
  const parentSession = sessions.find((s) => s.id === parent.sessionId);
  if (!parentSession || parentSession.archived || parentSession.platform !== session.platform) {
    return true;
  }
  return false;
}

export function autoLayout(turns: Turn[], sessions: Session[], platform: PlatformId): Turn[] {
  const active = sessions.filter((s) => s.platform === platform && !s.archived);
  const pos = new Map<string, { x: number; y: number }>();

  const layoutSession = (sessionId: string, x: number, y: number) => {
    const chain = turnsOfSession(turns, sessionId);
    if (chain.length === 0) return { w: 0, h: 0 };
    let maxRight = x + CARD_W;
    let maxBottom = y;
    let cursorY = y;
    for (const turn of chain) {
      pos.set(turn.id, { x, y: cursorY });
      maxBottom = Math.max(maxBottom, cursorY + CARD_H);
      const forks = active
        .filter((s) => s.forkFromTurnId === turn.id)
        .sort((a, b) => a.createdAt - b.createdAt);
      let forkY = cursorY;
      for (const fork of forks) {
        const box = layoutSession(fork.id, x + CARD_W + GAP_X, forkY);
        if (box.h === 0) continue;
        maxRight = Math.max(maxRight, x + CARD_W + GAP_X + box.w);
        forkY += box.h + GAP_Y;
        maxBottom = Math.max(maxBottom, forkY - GAP_Y);
      }
      cursorY += CARD_H + GAP_Y;
      maxBottom = Math.max(maxBottom, cursorY - GAP_Y);
    }
    return { w: maxRight - x, h: Math.max(CARD_H, maxBottom - y) };
  };

  let y = 48;
  for (const session of active.filter((s) => isLayoutRoot(s, active, turns))) {
    const box = layoutSession(session.id, 48, y);
    y += box.h + ROOT_GAP;
  }

  return turns.map((turn) => {
    const next = pos.get(turn.id);
    return next ? { ...turn, x: next.x, y: next.y } : turn;
  });
}

export function ancestorTurns(turns: Turn[], sessions: Session[], turnId: string): Turn[] {
  const chain: Turn[] = [];
  const seen = new Set<string>();
  let current = turns.find((t) => t.id === turnId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.push(current);
    if (current.prevId) {
      current = turns.find((t) => t.id === current!.prevId);
      continue;
    }
    const session = sessions.find((s) => s.id === current!.sessionId);
    if (!session?.forkFromTurnId) break;
    current = turns.find((t) => t.id === session.forkFromTurnId);
  }
  return chain.reverse();
}

export function contextDigest(state: State, turnId: string) {
  const found = sessionOfTurn(state, turnId);
  if (!found) return "";
  const chain = ancestorTurns(state.turns, state.sessions, turnId);
  const ws = WORKSPACES[found.session.platform];
  const files = [...new Set(chain.flatMap((t) => t.files))];
  const lines = [
    `Synapse · ${ws.label}`,
    `仓库 ${ws.repo}`,
    `会话 ${found.session.title}`,
    "",
    "到这一轮为止：",
  ];
  chain.forEach((turn, index) => {
    lines.push(`${index + 1}. ${turn.prompt}`);
    if (turn.answer.trim()) lines.push(`   结论：${turn.answer.trim()}`);
  });
  if (files.length) {
    lines.push("", "相关文件：", ...files.map((file) => `- ${file}`));
  }
  lines.push("", "（地图只投影分支和结论，不代替宿主里的模型。）");
  return lines.join("\n");
}

export function boundsOf(turns: Turn[]) {
  if (turns.length === 0) return { x: 0, y: 0, w: CARD_W, h: CARD_H };
  const minX = Math.min(...turns.map((t) => t.x));
  const minY = Math.min(...turns.map((t) => t.y));
  const maxX = Math.max(...turns.map((t) => t.x + CARD_W));
  const maxY = Math.max(...turns.map((t) => t.y + CARD_H));
  return { x: minX, y: minY, w: Math.max(CARD_W, maxX - minX), h: Math.max(CARD_H, maxY - minY) };
}

export function fitCamera(
  turns: Turn[],
  viewW: number,
  viewH: number,
  padding: number,
  maxZoom: number,
): Camera {
  const box = boundsOf(turns);
  const zoom = clamp(
    Math.min((viewW - padding * 2) / box.w, (viewH - padding * 2) / box.h),
    0.25,
    maxZoom,
  );
  return {
    x: (viewW - box.w * zoom) / 2 - box.x * zoom,
    y: (viewH - box.h * zoom) / 2 - box.y * zoom,
    zoom,
    fitted: true,
  };
}

export function centerCamera(turn: Turn, viewW: number, viewH: number, zoom: number): Camera {
  return {
    x: viewW / 2 - (turn.x + CARD_W / 2) * zoom,
    y: viewH / 2 - (turn.y + CARD_H / 2) * zoom,
    zoom,
    fitted: true,
  };
}

export function nudgePosition(turns: Turn[], x: number, y: number) {
  let nextY = y;
  for (let i = 0; i < 16; i += 1) {
    const hit = turns.some(
      (turn) => Math.abs(turn.x - x) < CARD_W - 8 && Math.abs(turn.y - nextY) < CARD_H - 8,
    );
    if (!hit) return { x, y: nextY };
    nextY += CARD_H + 28;
  }
  return { x: x + CARD_W + 48, y };
}

export function titleFromPrompt(prompt: string) {
  const line = prompt.trim().split("\n")[0] ?? "未命名会话";
  return line.length > 28 ? `${line.slice(0, 28)}…` : line;
}

export function focusLabel(state: State) {
  if (state.scope !== "focus") return "全工作区";
  const session = state.sessions.find((s) => s.id === state.focusSessionId);
  return session ? session.title : "聚焦会话";
}
