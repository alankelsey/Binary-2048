// Pure, browser-safe game-session state: create, move, undo and export without storage
import { applyMove, buildExport, createGame } from "@/lib/binary2048/engine";
import type { Cell, Dir, GameConfig, GameExport, GameSession, GameState, SessionIntegrity, StepRecord } from "@/lib/binary2048/types";

export const UNDO_MODES = {
  normal: { pWildcard: 0.1, undoLimit: 2 },
  ltfg: { pWildcard: 0.2, undoLimit: 1 },
  death: { pWildcard: 0.04, undoLimit: 0 }
} as const;

export const SESSION_SCHEMA_VERSION = 2 as const;

export function inferUndoLimit(config: Partial<GameConfig> | GameConfig | undefined): number {
  const wildcard = config?.spawn?.pWildcard;
  if (typeof wildcard !== "number") return UNDO_MODES.normal.undoLimit;
  const modes = Object.values(UNDO_MODES);
  const best = modes.reduce((prev, cur) => {
    const prevDelta = Math.abs(prev.pWildcard - wildcard);
    const curDelta = Math.abs(cur.pWildcard - wildcard);
    return curDelta < prevDelta ? cur : prev;
  });
  return best.undoLimit;
}

export function getUndoMeta(session: Pick<GameSession, "undoLimit" | "undoUsed">) {
  return {
    limit: session.undoLimit,
    used: session.undoUsed,
    remaining: Math.max(0, session.undoLimit - session.undoUsed)
  };
}

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function replaySessionSteps(initialState: GameState, directions: Dir[]) {
  let current = copy(initialState);
  const fullSteps: StepRecord[] = [];
  for (const dir of directions) {
    const before = copy(current);
    const move = applyMove(current, dir);
    const after = copy(move.state);
    fullSteps.push({ turn: after.turn, dir, moved: move.moved, before, after, events: copy(move.events) });
    current = move.state;
  }
  return { current, fullSteps };
}

export function materializeSessionSteps(session: Pick<GameSession, "initialState" | "steps">): StepRecord[] {
  return replaySessionSteps(session.initialState, session.steps.map((step) => step.dir)).fullSteps;
}

export function createSessionState(
  config?: Partial<GameConfig>,
  initialGrid?: Cell[][],
  integrity?: Partial<SessionIntegrity>
): GameSession {
  const created = createGame(config, initialGrid);
  return {
    sessionVersion: SESSION_SCHEMA_VERSION,
    initialState: created.state,
    current: created.state,
    steps: [],
    undoStates: [],
    undoLimit: inferUndoLimit(created.state.config),
    undoUsed: 0,
    undoEvents: [],
    integrity: {
      sessionClass: "unranked",
      source: "created",
      boardOrigin: "canonical",
      ...integrity
    }
  };
}

export function applySessionMove(session: GameSession, dir: Dir): { session: GameSession; lastStep: StepRecord } {
  const before = copy(session.current);
  const move = applyMove(before, dir);
  const step: StepRecord = {
    turn: move.state.turn,
    dir,
    moved: move.moved,
    before,
    after: move.state,
    events: move.events
  };

  session.steps.push({ turn: step.turn, dir: step.dir, moved: step.moved });
  const undoCapacity = Math.max(0, session.undoLimit - session.undoUsed);
  if (undoCapacity > 0) {
    session.undoStates.push(before);
    if (session.undoStates.length > undoCapacity) {
      session.undoStates.splice(0, session.undoStates.length - undoCapacity);
    }
  }
  session.current = move.state;
  return { session, lastStep: step };
}

export function applySessionUndo(session: GameSession): { session: GameSession; error: null | "LIMIT_REACHED" } {
  if (session.steps.length === 0) return { session, error: null };
  if (session.undoUsed >= session.undoLimit) return { session, error: "LIMIT_REACHED" };

  const step = session.steps.pop();
  if (!step) return { session, error: null };
  const undoState = session.undoStates.pop();
  if (!undoState) throw new Error("Session undo state is unavailable");
  session.current = undoState;
  session.undoUsed += 1;
  session.undoEvents.push({
    i: session.undoEvents.length,
    undoneTurn: step.turn,
    usedAfter: session.undoUsed
  });
  return { session, error: null };
}

export function buildSessionExport(session: GameSession): GameExport {
  const steps = materializeSessionSteps(session);
  return buildExport(
    session.current.config,
    session.initialState,
    steps,
    session.current,
    session.integrity,
    {
      limit: session.undoLimit,
      used: session.undoUsed,
      remaining: Math.max(0, session.undoLimit - session.undoUsed),
      events: session.undoEvents
    }
  );
}
