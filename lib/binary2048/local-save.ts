// Free-edition persistence: browser-storage saves, best score, and JSON save files
import { importLocalGame, type LocalDifficulty, type LocalGameMode } from "@/lib/binary2048/local-game";
import { buildSessionExport } from "@/lib/binary2048/session-core";
import type { GameExport, GameSession } from "@/lib/binary2048/types";

export const LOCAL_SAVE_KEY = "b2048.free.v1.active";
export const LOCAL_BEST_KEY = "b2048.free.v1.best";

export type LocalStorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type LocalSave = { schema: 1; savedAt: string; mode: LocalGameMode; difficulty: LocalDifficulty; session: GameSession };

export function saveLocalGame(storage: LocalStorageLike, save: Omit<LocalSave, "schema" | "savedAt">): boolean {
  const payload: LocalSave = { schema: 1, savedAt: new Date().toISOString(), ...save };
  try {
    storage.setItem(LOCAL_SAVE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadLocalGame(storage: LocalStorageLike): LocalSave | null {
  const raw = storage.getItem(LOCAL_SAVE_KEY);
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    if ((parsed as Record<string, unknown>).schema !== 1) return null;
    return parsed as LocalSave;
  } catch {
    return null;
  }
}

export function clearLocalGame(storage: LocalStorageLike): void {
  storage.removeItem(LOCAL_SAVE_KEY);
}

export function readBestScore(storage: LocalStorageLike): number {
  const raw = storage.getItem(LOCAL_BEST_KEY);
  if (raw === null) return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

export function recordBestScore(storage: LocalStorageLike, score: number): number {
  const best = Math.max(readBestScore(storage), score);
  storage.setItem(LOCAL_BEST_KEY, String(best));
  return best;
}

export function toSaveFile(session: GameSession): string {
  return JSON.stringify(buildSessionExport(session), null, 2);
}

export function fromSaveFile(text: string): GameSession {
  const parsed = JSON.parse(text) as GameExport;
  return importLocalGame(parsed);
}
