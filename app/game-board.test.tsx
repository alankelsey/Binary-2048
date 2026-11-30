import { renderToStaticMarkup } from "react-dom/server";
import { GameBoard } from "@/app/game-board";
import type { Cell } from "@/lib/binary2048/types";

describe("GameBoard", () => {
  it("renders every cell with its accessible label", () => {
    const grid: Cell[][] = [
      [{ t: "n", v: 2 }, null, null, null],
      [null, { t: "z" }, null, null],
      [null, null, null, null],
      [null, null, null, null]
    ];
    const html = renderToStaticMarkup(
      <GameBoard grid={grid} colorMode="default" cellEffects={{}} ariaLabel="Binary 2048 game board" />
    );
    expect(html.match(/role="gridcell"/g)).toHaveLength(16);
    expect(html).toContain("row 1 column 1 number 2");
    expect(html).toContain("row 2 column 2 zero");
  });
});
