// Immutable move/undo wrappers the free edition UI calls per input
import { computeCellEffects, type CellEffect } from "@/lib/binary2048/cell-effects";
import type { LocalDifficulty, LocalGameMode } from "@/lib/binary2048/local-game";
import { applySessionMove, applySessionUndo } from "@/lib/binary2048/session-core";
import type { Dir, GameSession } from "@/lib/binary2048/types";

export type PlayState = { session: GameSession; mode: LocalGameMode; difficulty: LocalDifficulty };

function cloneSession(s: GameSession): GameSession {
  return { ...s, steps: [...s.steps], undoStates: [...s.undoStates], undoEvents: [...s.undoEvents] };
}

export function playMove(
  state: PlayState,
  dir: Dir
): { next: PlayState; effects: Record<string, CellEffect> } | null {
  if (state.session.current.over) return null;
  const cloned = cloneSession(state.session);
  const result = applySessionMove(cloned, dir);
  if (!result.lastStep.moved) return null;
  const effects = computeCellEffects(
    state.session.current,
    result.session.current,
    result.lastStep.events,
    dir
  );
  return { next: { session: result.session, mode: state.mode, difficulty: state.difficulty }, effects };
}

export function playUndo(state: PlayState): PlayState | null {
  if (state.session.steps.length === 0) return null;
  const cloned = cloneSession(state.session);
  const result = applySessionUndo(cloned);
  if (result.error) return null;
  return { session: result.session, mode: state.mode, difficulty: state.difficulty };
}
