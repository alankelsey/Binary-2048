import { newLocalGame } from "@/lib/binary2048/local-game";
import { playMove, playUndo, type PlayState } from "./play";

describe("free play", () => {
  it("moves and undoes without mutating the previous state", () => {
    const start: PlayState = { session: newLocalGame("classic", 31), mode: "classic", difficulty: "normal" };
    const dirs = ["left", "right", "up", "down"] as const;
    const moved = dirs.map((dir) => playMove(start, dir)).find((result) => result !== null);
    expect(moved).toBeDefined();
    expect(start.session.steps).toHaveLength(0);
    expect(moved!.next.session.steps).toHaveLength(1);

    const undone = playUndo(moved!.next);
    expect(undone?.session.current).toEqual(start.session.current);
    expect(moved!.next.session.steps).toHaveLength(1);
  });
});
