// Free-edition game controller: builds guest games and imports saves by replaying them locally
import { DEFAULT_CONFIG, generateBitstormInitialGrid } from "@/lib/binary2048/engine";
import { applyLockEconomyPolicy, type LockEconomyContext } from "@/lib/binary2048/lock-economy";
import { createNumbersOnlyConfig, NUMBERS_ONLY_MODE, NUMBERS_ONLY_RULESET_ID } from "@/lib/binary2048/numbers-only";
import { applySessionMove, createSessionState, inferUndoLimit } from "@/lib/binary2048/session-core";
import { gameStateHash } from "@/lib/binary2048/state-identity";
import type { Cell, GameConfig, GameExport, GameSession } from "@/lib/binary2048/types";

export type LocalGameMode = "classic" | "bitstorm" | "numbers-only";
export type LocalDifficulty = "normal" | "ltfg" | "death";

export const LOCAL_DIFFICULTIES: Record<LocalDifficulty, { label: string; pWildcard: number; pLock: number }> = {
  normal: { label: "Normal", pWildcard: 0.1, pLock: 0.03 },
  ltfg: { label: "LTFG", pWildcard: 0.2, pLock: 0.02 },
  death: { label: "Death by AI", pWildcard: 0.04, pLock: 0.08 }
};

const GUEST_ECONOMY: LockEconomyContext = { sessionClass: "unranked", userTier: "guest", entitlements: [] };

export function newLocalGame(mode: LocalGameMode, seed?: number, difficulty: LocalDifficulty = "normal"): GameSession {
  const s = seed ?? Math.floor(Math.random() * 2147483647) + 1;
  let config: GameConfig;
  let grid: Cell[][] | undefined;

  if (mode === "numbers-only") {
    config = createNumbersOnlyConfig(s);
  } else {
    const { pWildcard, pLock } = LOCAL_DIFFICULTIES[difficulty];
    config = applyLockEconomyPolicy(
      { ...DEFAULT_CONFIG, seed: s, spawn: { ...DEFAULT_CONFIG.spawn, pZero: 0.15, pOne: 1 - 0.15 - pWildcard - pLock, pWildcard, pLock, wildcardMultipliers: [2] } },
      GUEST_ECONOMY
    );
    if (mode === "bitstorm") grid = generateBitstormInitialGrid(config);
  }

  return createSessionState(config, grid, {
    gameMode: mode,
    modeRulesetId: mode === NUMBERS_ONLY_MODE ? NUMBERS_ONLY_RULESET_ID : undefined
  });
}

export function importLocalGame(exported: GameExport): GameSession {
  const initial = exported.initial;
  const session: GameSession = {
    sessionVersion: 2,
    initialState: initial,
    current: initial,
    steps: [],
    undoStates: [],
    undoLimit: inferUndoLimit(exported.config),
    undoUsed: 0,
    undoEvents: [],
    integrity: {
      boardOrigin: "canonical",
      ...exported.meta.integrity,
      sessionClass: "unranked",
      source: "imported"
    }
  };

  for (const dir of exported.meta.replay.moves) {
    applySessionMove(session, dir);
  }

  if (gameStateHash(session.current) !== gameStateHash(exported.final)) {
    throw new Error("Save does not match its replay");
  }

  const undoUsed = exported.meta.undo.used;
  session.undoUsed = undoUsed;
  session.undoEvents = exported.meta.undo.events;
  const keep = Math.max(0, session.undoLimit - undoUsed);
  if (session.undoStates.length > keep) {
    session.undoStates.splice(0, session.undoStates.length - keep);
  }

  return session;
}
