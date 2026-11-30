// Encodes 2048 game states and computes legal move candidates for AI
import { applyMove } from "@/lib/binary2048/engine";
import { parseAction, toActionCode, type ActionCode } from "@/lib/binary2048/action";
import type { Cell, Dir, GameState } from "@/lib/binary2048/types";
import { gameStateHash, legacyGameStateHashV1 } from "@/lib/binary2048/state-identity";

export type EncodedCell = {
  type: 0 | 1 | 2 | 3 | 4;
  value: number;
};

export type EncodedState = EncodedCell[][];

export const ACTION_SPACE: ActionCode[] = ["L", "R", "U", "D"];

export function encodeCell(cell: Cell): EncodedCell {
  if (!cell) return { type: 0, value: 0 };
  if (cell.t === "z") return { type: 1, value: 0 };
  if (cell.t === "n") return { type: 2, value: Math.max(0, Math.log2(Math.max(1, cell.v))) };
  if (cell.t === "w") return { type: 3, value: Math.max(0, Math.log2(Math.max(1, cell.m))) };
  if (cell.t === "i") return { type: 4, value: 0 };
  return { type: 0, value: 0 };
}

export function encodeState(state: Pick<GameState, "grid">): EncodedState {
  return state.grid.map((row) => row.map((cell) => encodeCell(cell)));
}

export function legalMoves(state: GameState): Dir[] {
  const dirs: Dir[] = ["up", "down", "left", "right"];
  return dirs.filter((dir) => {
    const moved = applyMove(state, dir);
    return moved.moved;
  });
}

export function legalActionCodes(state: GameState): ActionCode[] {
  return legalMoves(state).map((dir) => toActionCode(dir));
}

export function actionMask(legalActions: ActionCode[]): number[] {
  const set = new Set<ActionCode>(legalActions);
  return ACTION_SPACE.map((action) => (set.has(action) ? 1 : 0));
}

export function actionCandidates(state: GameState) {
  return legalActionCodes(state).map((action) => {
    const dir = parseAction(action);
    if (!dir) throw new Error(`Unsupported action ${action}`);
    const result = applyMove(state, dir);
    let emptyCells = 0;
    let maxTile = 0;
    for (const row of result.state.grid) {
      for (const cell of row) {
        if (!cell) emptyCells += 1;
        if (cell?.t === "n") maxTile = Math.max(maxTile, cell.v);
      }
    }
    return {
      action,
      encodedState: encodeState(result.state),
      scoreDelta: result.state.score - state.score,
      emptyCells,
      maxTile,
      mergeCount: result.events.filter((event) => event.type === "merge").length,
      won: result.state.won,
      over: result.state.over,
      stateHash: stateHash(result.state)
    };
  });
}

export function flattenEncodedState(encoded: EncodedState): number[] {
  const out: number[] = [];
  for (const row of encoded) {
    for (const cell of row) {
      out.push(cell.type, cell.value);
    }
  }
  return out;
}

export function stateHash(
  state: GameState | Pick<GameState, "grid" | "turn" | "score" | "rngStep">
): string {
  return "config" in state ? gameStateHash(state) : legacyGameStateHashV1(state);
}
