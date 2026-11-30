import {
  applySessionMove,
  applySessionUndo,
  buildSessionExport,
  createSessionState,
  getUndoMeta
} from "@/lib/binary2048/session-core";

describe("session core", () => {
  it("plays, undoes and exports a seeded game", () => {
    const session = createSessionState({ seed: 12345 });
    for (const dir of ["left", "up", "right"] as const) applySessionMove(session, dir);
    const undo = applySessionUndo(session);
    expect(undo.error).toBeNull();
    expect(session.steps).toHaveLength(2);
    expect(getUndoMeta(session)).toEqual({ limit: 2, used: 1, remaining: 1 });

    const exported = buildSessionExport(session);
    expect(exported.final).toEqual(session.current);
    expect(exported.meta.replay.moves).toEqual(["left", "up"]);
    expect(exported.meta.undo.used).toBe(1);
  });
});
