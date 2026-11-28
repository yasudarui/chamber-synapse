import { autoLayout, nudgePosition, sessionOfTurn, titleFromPrompt } from "./model";
import { createSeed } from "./seed";
import { CARD_H, CARD_W, type Camera, type Scope, type Session, type State, type Turn } from "./types";

export type Action =
  | { type: "replace"; state: State }
  | { type: "select"; turnId: string | null }
  | { type: "scope"; scope: Scope }
  | { type: "move"; id: string; x: number; y: number }
  | { type: "collapse"; id: string }
  | { type: "camera"; camera: Camera }
  | { type: "answer"; id: string; answer: string }
  | { type: "follow"; fromId: string; prompt: string }
  | { type: "branch"; fromId: string; prompt: string }
  | { type: "layout" }
  | { type: "reset" };

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

export function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "replace":
      return { ...action.state, platform: "chamber", command: null };
    case "select":
      return { ...state, selectedTurnId: action.turnId };
    case "scope":
      return { ...state, scope: action.scope };
    case "move":
      return {
        ...state,
        turns: state.turns.map((turn) =>
          turn.id === action.id ? { ...turn, x: action.x, y: action.y } : turn,
        ),
      };
    case "collapse": {
      const turn = state.turns.find((item) => item.id === action.id);
      if (!turn) return state;
      return {
        ...state,
        turns: state.turns.map((item) =>
          item.id === action.id ? { ...item, collapsed: !item.collapsed } : item,
        ),
      };
    }
    case "camera":
      return { ...state, cameras: { ...state.cameras, chamber: action.camera } };
    case "answer":
      return {
        ...state,
        turns: state.turns.map((turn) =>
          turn.id === action.id ? { ...turn, answer: action.answer } : turn,
        ),
      };
    case "follow": {
      const from = state.turns.find((turn) => turn.id === action.fromId);
      if (!from || !action.prompt.trim()) return state;
      const spot = nudgePosition(state.turns, from.x, from.y + CARD_H + 40);
      const next: Turn = {
        id: uid("turn"),
        sessionId: from.sessionId,
        prevId: from.id,
        prompt: action.prompt.trim(),
        answer: "",
        tools: [],
        files: [...from.files],
        badge: from.badge,
        x: spot.x,
        y: spot.y,
        collapsed: false,
        createdAt: Date.now(),
      };
      return { ...state, turns: [...state.turns, next], selectedTurnId: next.id };
    }
    case "branch": {
      const from = sessionOfTurn(state, action.fromId);
      if (!from || !action.prompt.trim()) return state;
      const spot = nudgePosition(state.turns, from.turn.x + CARD_W + 88, from.turn.y);
      const sessionId = uid("session");
      const session: Session = {
        id: sessionId,
        platform: "chamber",
        title: titleFromPrompt(action.prompt),
        forkFromTurnId: from.turn.id,
        archived: false,
        createdAt: Date.now(),
      };
      const turn: Turn = {
        id: uid("turn"),
        sessionId,
        prevId: null,
        prompt: action.prompt.trim(),
        answer: "",
        tools: [],
        files: [...from.turn.files],
        badge: "branch",
        x: spot.x,
        y: spot.y,
        collapsed: false,
        createdAt: Date.now(),
      };
      return {
        ...state,
        sessions: [...state.sessions, session],
        turns: [...state.turns, turn],
        selectedTurnId: turn.id,
      };
    }
    case "layout":
      return {
        ...state,
        turns: autoLayout(state.turns, state.sessions, "chamber"),
        cameras: {
          ...state.cameras,
          chamber: { ...state.cameras.chamber, fitted: false },
        },
      };
    case "reset": {
      const seed = createSeed();
      return { ...seed, platform: "chamber", epoch: state.epoch + 1 };
    }
    default:
      return state;
  }
}
