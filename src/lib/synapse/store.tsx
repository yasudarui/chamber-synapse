import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useState,
  type Dispatch,
  type ReactNode,
} from "react";
import { autoLayout, nudgePosition, sessionOfTurn, titleFromPrompt } from "./model";
import { createSeed } from "./seed";
import {
  CARD_H,
  CARD_W,
  type Camera,
  type CameraCommand,
  type PlatformId,
  type Scope,
  type Session,
  type State,
  type ThemeId,
  type ToolName,
  type Turn,
} from "./types";

const STORAGE_KEY = "chamber-synapse-v1";

type Action =
  | { type: "replace"; state: State }
  | { type: "platform"; platform: PlatformId }
  | { type: "select"; turnId: string | null }
  | { type: "scope"; scope: Scope }
  | { type: "focus-session"; sessionId: string }
  | { type: "tool"; tool: ToolName }
  | { type: "theme"; theme: ThemeId }
  | { type: "wheel"; speed: number }
  | { type: "move"; id: string; x: number; y: number }
  | { type: "collapse"; id: string }
  | { type: "camera"; camera: Camera }
  | { type: "command"; command: CameraCommand }
  | { type: "clear-command" }
  | { type: "answer"; id: string; answer: string }
  | { type: "archive"; sessionId: string; archived: boolean }
  | { type: "phrases"; platform: PlatformId; phrases: string[] }
  | { type: "follow"; fromId: string; prompt: string }
  | { type: "branch"; fromId: string; prompt: string }
  | { type: "create"; x: number; y: number; prompt: string }
  | { type: "layout" }
  | { type: "reset" };

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

function patchTurn(state: State, id: string, patch: Partial<Turn>): State {
  return {
    ...state,
    turns: state.turns.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)),
  };
}

function withSession(state: State, session: Session, turn: Turn, select = true): State {
  return {
    ...state,
    sessions: [...state.sessions, session],
    turns: [...state.turns, turn],
    selectedTurnId: select ? turn.id : state.selectedTurnId,
  };
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "replace":
      return { ...action.state, command: null };
    case "platform": {
      const first = state.turns.find((turn) => {
        const session = state.sessions.find((item) => item.id === turn.sessionId);
        return session?.platform === action.platform && !session.archived && turn.prevId === null;
      });
      const sessionId = first?.sessionId ?? null;
      return {
        ...state,
        platform: action.platform,
        selectedTurnId: first?.id ?? null,
        focusSessionId: sessionId,
        scope: "workspace",
      };
    }
    case "select":
      return { ...state, selectedTurnId: action.turnId };
    case "scope": {
      if (action.scope === "workspace") return { ...state, scope: "workspace" };
      const selected = state.selectedTurnId
        ? sessionOfTurn(state, state.selectedTurnId)?.session.id
        : null;
      const fallback = state.sessions.find(
        (session) => session.platform === state.platform && !session.archived,
      )?.id;
      return {
        ...state,
        scope: "focus",
        focusSessionId: selected ?? state.focusSessionId ?? fallback ?? null,
      };
    }
    case "focus-session":
      return { ...state, scope: "focus", focusSessionId: action.sessionId };
    case "tool":
      return { ...state, tool: action.tool };
    case "theme":
      return { ...state, theme: action.theme };
    case "wheel":
      return { ...state, wheelSpeed: action.speed };
    case "move":
      return patchTurn(state, action.id, { x: action.x, y: action.y });
    case "collapse": {
      const turn = state.turns.find((item) => item.id === action.id);
      if (!turn) return state;
      return patchTurn(state, action.id, { collapsed: !turn.collapsed });
    }
    case "camera":
      return {
        ...state,
        cameras: { ...state.cameras, [state.platform]: action.camera },
      };
    case "command":
      return { ...state, command: action.command };
    case "clear-command":
      return { ...state, command: null };
    case "answer":
      return patchTurn(state, action.id, { answer: action.answer });
    case "archive":
      return {
        ...state,
        sessions: state.sessions.map((session) =>
          session.id === action.sessionId ? { ...session, archived: action.archived } : session,
        ),
        selectedTurnId:
          state.selectedTurnId &&
          state.turns.find((turn) => turn.id === state.selectedTurnId)?.sessionId ===
            action.sessionId &&
          action.archived
            ? null
            : state.selectedTurnId,
      };
    case "phrases":
      return {
        ...state,
        phrases: { ...state.phrases, [action.platform]: action.phrases },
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
      const turnId = uid("turn");
      const session: Session = {
        id: sessionId,
        platform: from.session.platform,
        title: titleFromPrompt(action.prompt),
        forkFromTurnId: from.turn.id,
        archived: false,
        createdAt: Date.now(),
      };
      const turn: Turn = {
        id: turnId,
        sessionId,
        prevId: null,
        prompt: action.prompt.trim(),
        answer: "",
        tools: [],
        files: [...from.turn.files],
        badge: from.session.platform === "cursor" ? "Branch" : "branch",
        x: spot.x,
        y: spot.y,
        collapsed: false,
        createdAt: Date.now(),
      };
      return withSession(state, session, turn);
    }
    case "create": {
      if (!action.prompt.trim()) return state;
      const spot = nudgePosition(
        state.turns,
        action.x - CARD_W / 2,
        action.y - CARD_H / 2,
      );
      const sessionId = uid("session");
      const session: Session = {
        id: sessionId,
        platform: state.platform,
        title: titleFromPrompt(action.prompt),
        forkFromTurnId: null,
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
        files: [],
        badge: state.platform === "cursor" ? "Agent" : "session",
        x: spot.x,
        y: spot.y,
        collapsed: false,
        createdAt: Date.now(),
      };
      return withSession({ ...state, scope: "workspace" }, session, turn);
    }
    case "layout": {
      const camera = state.cameras[state.platform];
      return {
        ...state,
        turns: autoLayout(state.turns, state.sessions, state.platform),
        cameras: {
          ...state.cameras,
          [state.platform]: { ...camera, fitted: false },
        },
      };
    }
    case "reset": {
      const seed = createSeed();
      return {
        ...seed,
        theme: state.theme,
        wheelSpeed: state.wheelSpeed,
        phrases: state.phrases,
        epoch: state.epoch + 1,
      };
    }
    default:
      return state;
  }
}

function sanitize(raw: unknown): State | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<State>;
  if (value.version !== 1 || !Array.isArray(value.sessions) || !Array.isArray(value.turns)) {
    return null;
  }
  const seed = createSeed();
  return {
    ...seed,
    ...value,
    version: 1,
    command: null,
    cameras: {
      chamber: { ...seed.cameras.chamber, ...value.cameras?.chamber },
      cursor: { ...seed.cameras.cursor, ...value.cameras?.cursor },
    },
    phrases: {
      chamber: value.phrases?.chamber?.length ? value.phrases.chamber : seed.phrases.chamber,
      cursor: value.phrases?.cursor?.length ? value.phrases.cursor : seed.phrases.cursor,
    },
  };
}

const Ctx = createContext<{ state: State; dispatch: Dispatch<Action>; ready: boolean } | null>(
  null,
);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, createSeed);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const next = sanitize(JSON.parse(raw) as unknown);
        if (next) dispatch({ type: "replace", state: next });
      }
    } catch {
      /* keep seed */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const { command: _command, ...rest } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
  }, [state, ready]);

  return <Ctx.Provider value={{ state, dispatch, ready }}>{children}</Ctx.Provider>;
}

export function useSynapse() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("Synapse store missing");
  return ctx;
}

export function nextNonce(state: State) {
  return (state.command?.nonce ?? state.epoch) + 1;
}
