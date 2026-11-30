import { newLocalGame } from "@/lib/binary2048/local-game";
import {
  fromSaveFile,
  loadLocalGame,
  recordBestScore,
  saveLocalGame,
  toSaveFile,
  type LocalStorageLike
} from "@/lib/binary2048/local-save";
import { applySessionMove } from "@/lib/binary2048/session-core";
import { gameStateHash } from "@/lib/binary2048/state-identity";

function memoryStorage(): LocalStorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key)
  };
}

describe("local saves", () => {
  it("resumes the active game from storage", () => {
    const storage = memoryStorage();
    const session = newLocalGame("classic", 5);
    applySessionMove(session, "left");
    expect(saveLocalGame(storage, { mode: "classic", difficulty: "normal", session })).toBe(true);

    const loaded = loadLocalGame(storage);
    expect(loaded?.mode).toBe("classic");
    expect(loaded && gameStateHash(loaded.session.current)).toBe(gameStateHash(session.current));
  });

  it("round-trips a save file and keeps the best score", () => {
    const session = newLocalGame("numbers-only", 8);
    applySessionMove(session, "up");
    const restored = fromSaveFile(toSaveFile(session));
    expect(gameStateHash(restored.current)).toBe(gameStateHash(session.current));

    const storage = memoryStorage();
    recordBestScore(storage, 120);
    expect(recordBestScore(storage, 40)).toBe(120);
  });
});
