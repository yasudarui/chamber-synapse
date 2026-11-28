export type PlatformId = "chamber" | "cursor";

export type ThemeId = "paper" | "ink" | "mist";

export type ToolName = "select" | "pan";

export type Scope = "workspace" | "focus";

export type ToolCall = {
  id: string;
  name: string;
  summary: string;
};

export type Turn = {
  id: string;
  sessionId: string;
  prevId: string | null;
  prompt: string;
  answer: string;
  tools: ToolCall[];
  files: string[];
  badge: string;
  x: number;
  y: number;
  collapsed: boolean;
  createdAt: number;
};

export type Session = {
  id: string;
  platform: PlatformId;
  title: string;
  forkFromTurnId: string | null;
  archived: boolean;
  createdAt: number;
};

export type Camera = {
  x: number;
  y: number;
  zoom: number;
  fitted: boolean;
};

export type CameraCommand =
  | { nonce: number; type: "fit-scope" | "fit-card" | "locate" }
  | { nonce: number; type: "zoom"; zoom: number };

export type State = {
  version: 1;
  platform: PlatformId;
  sessions: Session[];
  turns: Turn[];
  selectedTurnId: string | null;
  scope: Scope;
  focusSessionId: string | null;
  cameras: Record<PlatformId, Camera>;
  tool: ToolName;
  theme: ThemeId;
  wheelSpeed: number;
  phrases: Record<PlatformId, string[]>;
  command: CameraCommand | null;
  epoch: number;
};

export type ComposerMode = "follow" | "branch" | "create";

export const CARD_W = 288;
export const CARD_H = 160;

export const WORKSPACES: Record<
  PlatformId,
  { label: string; repo: string; blurb: string }
> = {
  chamber: {
    label: "Chamber",
    repo: "atlas-pay",
    blurb: "OpenCode 会话、worktree、并行 agent",
  },
  cursor: {
    label: "Cursor",
    repo: "billing-web",
    blurb: "Agent、Branch chat、Background",
  },
};
