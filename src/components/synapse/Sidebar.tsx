import { Archive, ArchiveRestore, GitBranch, Search, Settings } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { platformSessions, turnsOfSession } from "@/lib/synapse/model";
import { useSynapse } from "@/lib/synapse/store";
import { WORKSPACES, type PlatformId, type Session } from "@/lib/synapse/types";

export function Sidebar({
  onOpenSettings,
  onSelectSession,
}: {
  onOpenSettings: () => void;
  onSelectSession: (session: Session) => void;
}) {
  const { state } = useSynapse();
  const [query, setQuery] = useState("");
  const ws = WORKSPACES[state.platform];
  const sessions = platformSessions(state, state.platform);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((session) => {
      if (session.title.toLowerCase().includes(q)) return true;
      return state.turns.some(
        (turn) =>
          turn.sessionId === session.id &&
          (turn.prompt.toLowerCase().includes(q) || turn.answer.toLowerCase().includes(q)),
      );
    });
  }, [query, sessions, state.turns]);
  const active = filtered.filter((session) => !session.archived);
  const archived = filtered.filter((session) => session.archived);

  return (
    <aside className="sidebar">
      <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3">
        <div>
          <div className="text-lg font-semibold tracking-tight text-fg">Synapse</div>
          <p className="mt-1 text-xs leading-5 text-muted">会话地图 · 本地投影</p>
        </div>
        <button
          type="button"
          className="grid size-11 place-items-center rounded-lg text-muted hover:bg-raised hover:text-fg"
          aria-label="设置"
          onClick={onOpenSettings}
        >
          <Settings className="size-5" />
        </button>
      </div>

      <div className="px-3">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-raised p-1">
          {(Object.keys(WORKSPACES) as PlatformId[]).map((id) => (
            <PlatformButton key={id} id={id} />
          ))}
        </div>
        <p className="px-1 pt-3 text-xs leading-5 text-muted">{ws.blurb}</p>
        <p className="px-1 font-mono text-xs text-faint">{ws.repo}</p>
      </div>

      <label className="mx-3 mt-3 flex items-center gap-2 rounded-lg border border-line bg-card px-3">
        <Search className="size-4 text-faint" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索会话"
          className="h-11 w-full bg-transparent text-sm text-fg outline-none placeholder:text-faint"
        />
      </label>

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <SessionGroup
          label="进行中"
          sessions={active}
          empty="这张地图还没有进行中的会话。"
          onSelect={onSelectSession}
        />
        {archived.length > 0 && (
          <SessionGroup label="已归档" sessions={archived} empty="" onSelect={onSelectSession} />
        )}
      </div>
      <p className="border-t border-line px-4 py-3 text-xs text-faint">
        位置和结论存在这台设备上。不连接本机的 Chamber 或 Cursor。
      </p>
    </aside>
  );
}

function PlatformButton({ id }: { id: PlatformId }) {
  const { state, dispatch } = useSynapse();
  const selected = state.platform === id;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => dispatch({ type: "platform", platform: id })}
      className={cn(
        "h-11 rounded-md text-sm font-medium",
        selected ? "bg-card text-fg shadow-sm" : "text-muted hover:text-fg",
      )}
    >
      {WORKSPACES[id].label}
    </button>
  );
}

function SessionGroup({
  label,
  sessions,
  empty,
  onSelect,
}: {
  label: string;
  sessions: Session[];
  empty: string;
  onSelect: (session: Session) => void;
}) {
  const { state, dispatch } = useSynapse();
  return (
    <section className="mt-3">
      <h2 className="px-2 pb-1 text-xs font-medium tracking-wide text-faint">{label}</h2>
      {sessions.length === 0 && empty ? (
        <p className="px-2 py-3 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col">
          {sessions.map((session) => {
            const chain = turnsOfSession(state.turns, session.id);
            const selected = chain.some((turn) => turn.id === state.selectedTurnId);
            const parent = session.forkFromTurnId
              ? state.turns.find((turn) => turn.id === session.forkFromTurnId)
              : null;
            return (
              <li key={session.id} className="flex items-stretch">
                <button
                  type="button"
                  onClick={() => onSelect(session)}
                  className={cn(
                    "flex min-w-0 flex-1 flex-col gap-1 rounded-lg px-2 py-2.5 text-left",
                    selected ? "bg-raised" : "hover:bg-raised/70",
                  )}
                >
                  <span className="flex items-center gap-1.5 text-sm font-medium text-fg">
                    {session.forkFromTurnId && (
                      <GitBranch className="size-3.5 shrink-0 text-accent" aria-hidden />
                    )}
                    <span className="truncate">{session.title}</span>
                  </span>
                  <span className="truncate text-xs text-muted">
                    {chain.length} 轮
                    {parent ? ` · 分自 ${parent.prompt.slice(0, 16)}` : ""}
                  </span>
                </button>
                <button
                  type="button"
                  className="grid size-11 shrink-0 place-items-center rounded-lg text-faint hover:bg-raised hover:text-fg"
                  aria-label={session.archived ? "取出归档" : "归档"}
                  onClick={() =>
                    dispatch({
                      type: "archive",
                      sessionId: session.id,
                      archived: !session.archived,
                    })
                  }
                >
                  {session.archived ? (
                    <ArchiveRestore className="size-4" />
                  ) : (
                    <Archive className="size-4" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
