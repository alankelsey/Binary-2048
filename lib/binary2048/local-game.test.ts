import { importLocalGame, newLocalGame } from "@/lib/binary2048/local-game";
import { applySessionMove, buildSessionExport } from "@/lib/binary2048/session-core";
import { gameStateHash } from "@/lib/binary2048/state-identity";

describe("local game", () => {
  it("round-trips a played game through export and import", () => {
    const session = newLocalGame("classic", 777);
    for (const dir of ["left", "down", "right", "up"] as const) applySessionMove(session, dir);
    const exported = buildSessionExport(session);

    const restored = importLocalGame(exported);
    expect(gameStateHash(restored.current)).toBe(gameStateHash(session.current));
    expect(restored.integrity.source).toBe("imported");
  });

  it("applies the difficulty spawn rates and undo limit", () => {
    const session = newLocalGame("classic", 9, "ltfg");
    expect(session.current.config.spawn.pWildcard).toBe(0.2);
    expect(session.undoLimit).toBe(1);
  });

  it("rejects a save whose final state was edited", () => {
    const exported = buildSessionExport(newLocalGame("bitstorm", 42));
    const tampered = { ...exported, final: { ...exported.final, score: exported.final.score + 1000 } };
    expect(() => importLocalGame(tampered)).toThrow("Save does not match its replay");
  });
});
