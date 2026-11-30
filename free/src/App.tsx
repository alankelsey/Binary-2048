// Free edition UI: plays Binary 2048 entirely in the browser with local saves
import { useEffect, useRef, useState, type ChangeEvent, type TouchEvent, type TouchList } from "react";
import { GameBoard } from "@/app/game-board";
import { GameOverOverlay, WinOverlay } from "@/app/game-overlays";
import type { CellEffect } from "@/lib/binary2048/cell-effects";
import { beginSwipeGesture, cancelSwipeGesture, continueSwipeGesture, createSwipeGestureState, endSwipeGesture, keyToDir, swipeToDir, type SwipeGestureState, type SwipeTouchPoint } from "@/lib/binary2048/input";
import { LOCAL_DIFFICULTIES, newLocalGame, type LocalDifficulty, type LocalGameMode } from "@/lib/binary2048/local-game";
import { fromSaveFile, loadLocalGame, readBestScore, recordBestScore, saveLocalGame, toSaveFile } from "@/lib/binary2048/local-save";
import { getUndoMeta } from "@/lib/binary2048/session-core";
import type { Dir } from "@/lib/binary2048/types";
import { playMove, playUndo, type PlayState } from "./play";

function toPoints(list: TouchList): SwipeTouchPoint[] {
  const pts: SwipeTouchPoint[] = [];
  for (let i = 0; i < list.length; i++) {
    const t = list.item(i);
    if (t) pts.push({ identifier: t.identifier, clientX: t.clientX, clientY: t.clientY });
  }
  return pts;
}

export function App() {
  const [play, setPlay] = useState<PlayState>(() => {
    const saved = loadLocalGame(window.localStorage);
    return saved ? { session: saved.session, mode: saved.mode, difficulty: saved.difficulty } : { session: newLocalGame("classic", undefined, "normal"), mode: "classic", difficulty: "normal" };
  });
  const [best, setBest] = useState(() => readBestScore(window.localStorage));
  const [effects, setEffects] = useState<Record<string, CellEffect>>({});
  const [error, setError] = useState("");
  const [winDismissed, setWinDismissed] = useState(false);
  const [nextMode, setNextMode] = useState<LocalGameMode>(play.mode);
  const [nextDifficulty, setNextDifficulty] = useState<LocalDifficulty>(play.difficulty);

  const playRef = useRef(play);
  useEffect(() => { playRef.current = play; }, [play]);

  function commit(next: PlayState) {
    playRef.current = next;
    setPlay(next);
    saveLocalGame(window.localStorage, next);
    setBest(recordBestScore(window.localStorage, next.session.current.score));
  }

  const effectsTimerRef = useRef<number | undefined>(undefined);

  function move(dir: Dir) {
    const result = playMove(playRef.current, dir);
    if (!result) return;
    commit(result.next);
    setEffects(result.effects);
    window.clearTimeout(effectsTimerRef.current);
    effectsTimerRef.current = window.setTimeout(() => setEffects({}), 220);
  }

  const moveRef = useRef(move);
  useEffect(() => { moveRef.current = move; }, [move]);

  useEffect(() => {
    function handler(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA") return;
      const dir = keyToDir(event.key);
      if (!dir) return;
      event.preventDefault();
      moveRef.current(dir);
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const gestureRef = useRef<SwipeGestureState>(createSwipeGestureState());

  function handleTouchStart(event: TouchEvent<HTMLDivElement>) {
    gestureRef.current = beginSwipeGesture(gestureRef.current, toPoints(event.touches));
  }

  function handleTouchMove(event: TouchEvent<HTMLDivElement>) {
    gestureRef.current = continueSwipeGesture(gestureRef.current, toPoints(event.touches));
  }

  function handleTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const result = endSwipeGesture(gestureRef.current, toPoints(event.touches), toPoints(event.changedTouches));
    gestureRef.current = result.state;
    if (result.delta) {
      const dir = swipeToDir(result.delta.dx, result.delta.dy);
      if (dir) move(dir);
    }
  }

  function handleTouchCancel(event: TouchEvent<HTMLDivElement>) {
    gestureRef.current = cancelSwipeGesture(toPoints(event.touches));
  }

  const undoMeta = getUndoMeta(play.session);
  const canUndo = play.session.steps.length > 0 && undoMeta.remaining > 0;

  function handleUndo() {
    const next = playUndo(play);
    if (next) commit(next);
  }

  function newGame() {
    commit({ session: newLocalGame(nextMode, undefined, nextDifficulty), mode: nextMode, difficulty: nextDifficulty });
    setWinDismissed(false);
    setError("");
  }

  function exportSave() {
    const blob = new Blob([toSaveFile(play.session)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `binary2048-${play.session.current.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleImportClick() {
    fileInputRef.current?.click();
  }

  async function handleImportChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    try {
      commit({ session: fromSaveFile(text), mode: play.mode, difficulty: play.difficulty });
      setError("");
    } catch {
      setError("That file isn\u2019t a valid Binary 2048 save.");
    } finally {
      input.value = "";
    }
  }

  function openHelp() {
    window.open("https://binary2048.com/docs/user", "_blank", "noopener");
  }

  const current = play.session.current;
  const modeLabel = play.mode === "classic" ? "Classic" : play.mode === "bitstorm" ? "Bitstorm" : "Numbers only";

  return (
    <main>
      <header className="brand">
        <div>
          <h1>Binary 2048</h1>
          <p className="brand-subtitle">Free edition · saves stay in this browser</p>
        </div>
      </header>
      <div className="card">
        <div className="meta">
          <span>Score: {current.score}</span>
          <span>Moves: {current.turn}</span>
          <span>Best: {best}</span>
          <span>Difficulty: {LOCAL_DIFFICULTIES[play.difficulty].label}</span>
          <span>Mode: {modeLabel}</span>
        </div>
        <div className="board-shell">
          <GameBoard
            grid={current.grid}
            width={current.width}
            colorMode="default"
            cellEffects={effects}
            ariaLabel="Binary 2048 game board"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
          />
          <GameOverOverlay visible={current.over} score={current.score} highScore={best} onNewGame={newGame} onTutorial={openHelp} onExport={exportSave} />
          <WinOverlay visible={current.won && !current.over && !winDismissed} score={current.score} highScore={best} sessionClass="unranked" canContinue onContinue={() => setWinDismissed(true)} onNewGame={newGame} onTutorial={openHelp} onExport={exportSave} />
        </div>
        <div className="free-controls">
          <button type="button" disabled={!canUndo} onClick={handleUndo}>Undo ({undoMeta.remaining})</button>
          <select id="free-mode" aria-label="Game mode" value={nextMode} onChange={(e) => setNextMode(e.target.value as LocalGameMode)}>
            <option value="classic">Classic</option>
            <option value="bitstorm">Bitstorm</option>
            <option value="numbers-only">Numbers only</option>
          </select>
          <select id="free-difficulty" aria-label="Difficulty" value={nextDifficulty} onChange={(e) => setNextDifficulty(e.target.value as LocalDifficulty)}>
            {Object.entries(LOCAL_DIFFICULTIES).map(([key, val]) => (
              <option key={key} value={key}>{val.label}</option>
            ))}
          </select>
          <button type="button" onClick={newGame}>New game</button>
          <button type="button" onClick={exportSave}>Export</button>
          <button type="button" onClick={handleImportClick}>Import</button>
          <input ref={fileInputRef} type="file" accept="application/json,.json" className="free-file-input" onChange={handleImportChange} />
        </div>
        {error ? <p className="free-error" role="alert">{error}</p> : null}
      </div>
      <p className="free-footer">Ranked play, leaderboards and replays → <a href="https://binary2048.com">binary2048.com</a></p>
    </main>
  );
}
