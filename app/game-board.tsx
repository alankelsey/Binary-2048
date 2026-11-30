// Accessible board grid shared by the hosted app and the free edition
import type { CSSProperties, TouchEventHandler } from "react";
import type { CellEffect } from "@/lib/binary2048/cell-effects";
import type { Cell } from "@/lib/binary2048/types";

export type BoardColorMode = "default" | "cb-protanopia" | "cb-deuteranopia" | "cb-tritanopia";

export type GameBoardProps = {
  grid: Cell[][] | null | undefined;
  width?: number;
  colorMode: BoardColorMode;
  cellEffects: Record<string, CellEffect>;
  ariaLabel: string;
  isFocusCell?: (row: number, col: number) => boolean;
  onTouchStart?: TouchEventHandler<HTMLDivElement>;
  onTouchMove?: TouchEventHandler<HTMLDivElement>;
  onTouchEnd?: TouchEventHandler<HTMLDivElement>;
  onTouchCancel?: TouchEventHandler<HTMLDivElement>;
};

export function numberTileStyle(cell: Cell, colorMode: BoardColorMode): CSSProperties | undefined {
  if (!cell || cell.t !== "n") return undefined;
  const exp = Math.max(0, Math.log2(Math.max(1, cell.v)));
  const t = Math.min(1, exp / 11);
  const ramps: Record<BoardColorMode, { from: number; to: number; sat: number }> = {
    default: { from: 210, to: 4, sat: 72 },
    "cb-protanopia": { from: 198, to: 38, sat: 74 },
    "cb-deuteranopia": { from: 235, to: 314, sat: 70 },
    "cb-tritanopia": { from: 178, to: 24, sat: 76 }
  };
  const ramp = ramps[colorMode];
  const hue = Math.round(ramp.from + (ramp.to - ramp.from) * t);
  const lightTop = Math.round(30 + 22 * t);
  const lightBottom = Math.round(22 + 15 * t);
  return {
    color: "#f8fbff",
    background: `linear-gradient(180deg, hsl(${hue} ${ramp.sat}% ${lightTop}%), hsl(${hue} ${Math.min(
      84,
      ramp.sat + 2
    )}% ${lightBottom}%))`,
    borderColor: `hsl(${Math.max(0, hue - 8)} 80% ${Math.min(70, lightTop + 14)}%)`
  };
}

function label(cell: Cell): string {
  if (!cell) return "";
  if (cell.t === "z") return "0";
  if (cell.t === "w") return "";
  if (cell.t === "i") return "";
  return String(cell.v);
}

function cellTypeClass(cell: Cell): string {
  if (!cell) return "cell-empty";
  if (cell.t === "w") return "tile-wild";
  if (cell.t === "z") return "tile-zero";
  if (cell.t === "i") return "tile-lock";
  return "tile-number";
}

export function GameBoard(props: GameBoardProps) {
  const { grid, width = 4, colorMode, cellEffects, ariaLabel, isFocusCell, onTouchStart, onTouchMove, onTouchEnd, onTouchCancel } = props;
  const rows = grid ?? Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => null));

  return (
    <div
      className="board"
      style={{ gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))` }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchCancel}
      role="grid"
      aria-label={ariaLabel}
    >
      {rows.map((row, r) =>
        row.map((cell, c) => {
          const effect = cellEffects[`${r}-${c}`];
          const effectClass = effect ? `fx-${effect}` : "";
          const focusCell = Boolean(isFocusCell?.(r, c));
          const tileLabel = cell
            ? cell.t === "n"
              ? `number ${cell.v}`
              : cell.t === "z"
                ? "zero"
                : cell.t === "i"
                  ? "lock zero"
                  : "wildcard"
            : "empty";
          return (
            <div
              key={`${r}-${c}`}
              className={`cell ${cell ? "filled" : "empty"} ${cellTypeClass(cell)} ${effectClass} ${focusCell ? "tutorial-focus-cell" : ""}`}
              style={numberTileStyle(cell, colorMode)}
              role="gridcell"
              aria-label={`row ${r + 1} column ${c + 1} ${tileLabel}`}
            >
              {cell?.t === "w" ? (
                <span className="wild-icon" aria-label="wildcard tile">
                  ✦<small>2×</small>
                </span>
              ) : cell?.t === "i" ? (
                <span className="lock-icon" aria-label="lock zero tile">
                  ⛓<small>Lock</small>
                </span>
              ) : (
                label(cell)
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
