// Core engine for a 2048 variant with seeded RNG, wildcards, and zero-annihilation
import type {
  Cell,
  Coord,
  Dir,
  GameConfig,
  GameEvent,
  GameExport,
  GameState,
  ReplayStepLog,
  SessionIntegrity,
  StepRecord,
  Tile,
  UndoEvent
} from "@/lib/binary2048/types";

export const DEFAULT_CONFIG: GameConfig = {
  width: 4,
  height: 4,
  seed: 42,
  winTile: 2048,
  zeroBehavior: "annihilate",
  spawnOnNoopMove: false,
  spawn: {
    pZero: 0.15,
    pOne: 0.72,
    pWildcard: 0.1,
    pLock: 0.03,
    wildcardMultipliers: [2, 4, 8]
  }
};

export function createGame(
  partialConfig?: Partial<GameConfig>,
  initialGrid?: Cell[][]
): { state: GameState; events: GameEvent[] } {
  const baseConfig = mergeConfig(partialConfig);
  const config: GameConfig =
    partialConfig?.seed === undefined ? { ...baseConfig, seed: randomSeed() } : baseConfig;
  validateConfig(config);
  const normalizedInitialGrid = normalizeInitialGrid(initialGrid, config);
  const events: GameEvent[] = [];
  const state: GameState = {
    id: createGameId(),
    config,
    width: config.width,
    height: config.height,
    seed: config.seed,
    rngStep: 0,
    score: 0,
    turn: 0,
    won: false,
    over: false,
    grid: normalizedInitialGrid ? cloneGrid(normalizedInitialGrid) : newEmptyGrid(config.height, config.width)
  };
  const withSpawns = normalizedInitialGrid ? state : spawnN(state, 2, events);
  return { state: updateWinLose(withSpawns, events), events };
}

function createGameId(): string {
  const timestamp = Date.now().toString(36);
  const entropy = Math.random().toString(36).slice(2, 8);
  return `g_${timestamp}_${entropy}`;
}

export function generateBitstormInitialGrid(config: GameConfig): Cell[][] {
  validateConfig(config);
  const grid = newEmptyGrid(config.height, config.width);
  const total = config.height * config.width;
  const targetFilled = Math.max(4, Math.min(total - 1, Math.floor(total * 0.38)));
  const used = new Set<number>();
  let step = 0;

  for (let i = 0; i < targetFilled; i++) {
    let flat = Math.floor(randomUnit(config.seed, step++) * total);
    while (used.has(flat)) flat = (flat + 1) % total;
    used.add(flat);

    const r = Math.floor(flat / config.width);
    const c = flat % config.width;
    grid[r][c] = bitstormTileForStep(config, step++);
  }

  return grid;
}

function randomSeed(): number {
  return Math.floor(Math.random() * 2147483647) + 1;
}

function bitstormTileForStep(config: GameConfig, step: number): Tile {
  const roll = randomUnit(config.seed, step);
  const zeroThreshold = Math.min(0.22, Math.max(0.04, config.spawn.pZero));
  const wildcardThreshold = Math.min(0.98, zeroThreshold + Math.max(0.08, config.spawn.pWildcard * 0.9));

  if (roll < zeroThreshold) return { t: "z" };
  if (roll < wildcardThreshold) {
    const multiplierStep = step + 13;
    const multiplierIndex = Math.floor(
      randomUnit(config.seed, multiplierStep) * config.spawn.wildcardMultipliers.length
    );
    return { t: "w", m: config.spawn.wildcardMultipliers[multiplierIndex] };
  }

  // Bitstorm can open with a broader number range (1..1024) for seeded challenge starts.
  // 2048 is intentionally excluded from generation.
  const numberStep = step + 29;
  const numberRoll = randomUnit(config.seed, numberStep);
  if (numberRoll < 0.24) return { t: "n", v: 1 };
  if (numberRoll < 0.44) return { t: "n", v: 2 };
  if (numberRoll < 0.6) return { t: "n", v: 4 };
  if (numberRoll < 0.72) return { t: "n", v: 8 };
  if (numberRoll < 0.82) return { t: "n", v: 16 };
  if (numberRoll < 0.89) return { t: "n", v: 32 };
  if (numberRoll < 0.94) return { t: "n", v: 64 };
  if (numberRoll < 0.97) return { t: "n", v: 128 };
  if (numberRoll < 0.985) return { t: "n", v: 256 };
  if (numberRoll < 0.995) return { t: "n", v: 512 };
  return { t: "n", v: 1024 };
}

export function applyMove(state: GameState, dir: Dir): { state: GameState; moved: boolean; events: GameEvent[] } {
  if (state.over) return { state, moved: false, events: [] };

  const before = cloneState(state);
  const events: GameEvent[] = [];
  const lines = extractLines(before.grid, dir);
  const nextLines: Cell[][] = [];
  let moved = false;
  let gainedScore = 0;

  for (const line of lines) {
    const { line: out, changed, gainedScore: lineScore } = resolveLine(line, events, before.turn);
    nextLines.push(out);
    if (changed) moved = true;
    gainedScore += lineScore;
  }

  let next = cloneState(before);
  next.grid = writeLines(before.grid, dir, nextLines);
  if (moved) next.turn += 1;
  next.score += gainedScore;

  if (moved || next.config.spawnOnNoopMove) {
    next = spawnN(next, 1, events);
  }

  next = updateWinLose(next, events);
  return { state: next, moved, events };
}

export function runScenario(config: GameConfig, initialGrid: Cell[][], moves: Dir[]): GameExport {
  validateConfig(config);
  let current = createGame(config, initialGrid).state;
  const initial = cloneState(current);
  const steps: StepRecord[] = [];

  for (const dir of moves) {
    const before = cloneState(current);
    const move = applyMove(current, dir);
    const after = move.state;
    steps.push({ turn: after.turn, dir, moved: move.moved, before, after: cloneState(after), events: move.events });
    current = after;
    if (current.over) break;
  }

  return buildExport(config, initial, steps, current);
}

export function buildExport(
  config: GameConfig,
  initial: GameState,
  steps: StepRecord[],
  final: GameState,
  integrity: SessionIntegrity = { sessionClass: "unranked", source: "created" },
  undoMeta?: {
    limit: number;
    used: number;
    remaining: number;
    events: UndoEvent[];
  }
): GameExport {
  const engineVersion = process.env.NEXT_PUBLIC_APP_COMMIT ?? "dev";
  const moves = steps.map((step) => step.dir);
  const stepLog = buildReplayStepLog(steps);
  return {
    version: 1,
    meta: {
      createdAtISO: new Date().toISOString(),
      engine: "binary-2048",
      rulesetId: "binary2048-v1",
      engineVersion,
      replay: {
        seed: config.seed,
        moves,
        movesApplied: moves.length,
        stepLog
      },
      spawnProbs: {
        zero: config.spawn.pZero,
        one: config.spawn.pOne,
        wildcard: config.spawn.pWildcard,
        lock: config.spawn.pLock,
        wildcardMultipliers: [...config.spawn.wildcardMultipliers]
      },
      undo: undoMeta ?? {
        limit: 0,
        used: 0,
        remaining: 0,
        events: []
      },
      integrity
    },
    config,
    initial,
    steps,
    final
  };
}

function normalizeReplayEvent(event: GameEvent): ReplayStepLog["events"][number] {
  if (event.type === "spawn") {
    return {
      t: "spawn",
      payload: {
        r: event.at[0],
        c: event.at[1],
        tile: event.tile
      }
    };
  }
  if (event.type === "merge") {
    return {
      t: "merge",
      payload: {
        r: event.at[0],
        c: event.at[1],
        into: event.into
      }
    };
  }
  if (event.type === "lock_block" || event.type === "lock_break") {
    return {
      t: event.type,
      payload: {
        r: event.at[0],
        c: event.at[1],
        turn: event.turn
      }
    };
  }
  if (event.type === "game_won") {
    return {
      t: "game_won",
      payload: {
        r: event.at[0],
        c: event.at[1],
        tile: event.tile
      }
    };
  }
  return { t: "game_over", payload: {} };
}

function firstSpawnInStep(events: GameEvent[]): ReplayStepLog["spawned"] {
  const spawn = events.find((event) => event.type === "spawn");
  if (!spawn || spawn.type !== "spawn") return null;
  return {
    r: spawn.at[0],
    c: spawn.at[1],
    tile: spawn.tile
  };
}

function buildReplayStepLog(steps: StepRecord[]): ReplayStepLog[] {
  return steps.map((step, index) => ({
    i: index,
    dir: step.dir,
    rngStepStart: step.before.rngStep,
    rngStepEnd: step.after.rngStep,
    scoreDelta: step.after.score - step.before.score,
    scoreTotal: step.after.score,
    spawned: firstSpawnInStep(step.events),
    events: step.events.map(normalizeReplayEvent)
  }));
}

function mergeConfig(partial: Partial<GameConfig> | undefined): GameConfig {
  if (!partial) return DEFAULT_CONFIG;
  return {
    ...DEFAULT_CONFIG,
    ...partial,
    spawn: {
      ...DEFAULT_CONFIG.spawn,
      ...(partial.spawn ?? {})
    }
  };
}

function validateConfig(config: GameConfig) {
  if (config.width < 2 || config.height < 2) throw new Error("Grid too small");
  const s = config.spawn.pZero + config.spawn.pOne + config.spawn.pWildcard + config.spawn.pLock;
  if (Math.abs(s - 1) > 1e-6) throw new Error("Spawn probabilities must sum to 1");
  if (!config.spawn.wildcardMultipliers.length) throw new Error("wildcardMultipliers cannot be empty");
}

function normalizeInitialGrid(initialGrid: Cell[][] | undefined, config: GameConfig): Cell[][] | undefined {
  if (initialGrid === undefined || initialGrid === null) return undefined;
  if (!Array.isArray(initialGrid) || initialGrid.length === 0) {
    throw new Error("initialGrid must be a non-empty 2D array when provided");
  }
  if (initialGrid.length !== config.height) {
    throw new Error(`initialGrid height must match config.height (${config.height})`);
  }
  for (const row of initialGrid) {
    if (!Array.isArray(row) || row.length !== config.width) {
      throw new Error(`each initialGrid row must have config.width (${config.width}) cells`);
    }
  }
  return initialGrid;
}

function resolveLine(
  line: Cell[],
  events: GameEvent[],
  turn: number
): { line: Cell[]; changed: boolean; gainedScore: number } {
  const compact = line.filter((c) => c !== null);
  const out: Cell[] = [];
  let i = 0;
  let gainedScore = 0;

  while (i < compact.length) {
    const a = compact[i] as Tile;
    const b = compact[i + 1] as Tile | undefined;
    if (b && canMerge(a, b, turn)) {
      if ((a.t === "i" || b.t === "i") && canDestroyLockOnTurn(turn)) {
        events.push({ type: "lock_break", at: [-1, -1], turn });
      }
      const merged = mergePair(a, b, turn);
      if (merged) {
        out.push(merged);
        events.push({ type: "merge", at: [-1, -1], into: merged });
        gainedScore += pointsForMerge(merged);
      }
      i += 2;
    } else {
      if (b && (a.t === "i" || b.t === "i") && !canDestroyLockOnTurn(turn)) {
        events.push({ type: "lock_block", at: [-1, -1], turn });
      }
      out.push(a);
      i += 1;
    }
  }

  while (out.length < line.length) out.push(null);
  const changed = serializeLine(line) !== serializeLine(out);
  return { line: out, changed, gainedScore };
}

function pointsForMerge(tile: Tile): number {
  if (tile.t === "n") return tile.v;
  if (tile.t === "w") return tile.m;
  return 0;
}

function canDestroyLockOnTurn(turn: number): boolean {
  return turn % 2 === 1;
}

function asZeroWhenDestroyed(tile: Tile, turn: number): Tile {
  if (tile.t !== "i") return tile;
  if (!canDestroyLockOnTurn(turn)) return tile;
  return { t: "z" };
}

function canMerge(a: Tile, b: Tile, turn = 0): boolean {
  if ((a.t === "i" || b.t === "i") && !canDestroyLockOnTurn(turn)) return false;
  const left = asZeroWhenDestroyed(a, turn);
  const right = asZeroWhenDestroyed(b, turn);
  if (left.t === "z" || right.t === "z") return true;
  if (left.t === "n" && right.t === "n") return left.v === right.v;
  if (left.t === "w" && right.t === "w") return left.m === right.m;
  if ((left.t === "w" && right.t === "n") || (left.t === "n" && right.t === "w")) return true;
  return false;
}

function mergePair(a: Tile, b: Tile, turn = 0): Tile | null {
  const left = asZeroWhenDestroyed(a, turn);
  const right = asZeroWhenDestroyed(b, turn);
  if (left.t === "z" && right.t === "z") return null;
  if ((left.t === "z" && right.t === "w") || (left.t === "w" && right.t === "z")) return null;
  if (left.t === "z") return right;
  if (right.t === "z") return left;
  if (left.t === "n" && right.t === "n") return { t: "n", v: left.v * 2 };
  if (left.t === "w" && right.t === "w") return { t: "w", m: left.m * 2 };
  if (left.t === "w" && right.t === "n") return { t: "n", v: right.v * left.m };
  if (left.t === "n" && right.t === "w") return { t: "n", v: left.v * right.m };
  return left;
}

function spawnN(state: GameState, n: number, events: GameEvent[]): GameState {
  let out = cloneState(state);
  for (let i = 0; i < n; i++) {
    const empties = getEmptyCoords(out.grid);
    if (!empties.length) break;
    const { value: idx, state: s1 } = nextInt(out, empties.length);
    const at = empties[idx];
    const { tile, state: s2 } = sampleSpawnTile(s1);
    out = cloneState(s2);
    out.grid[at[0]][at[1]] = tile;
    events.push({ type: "spawn", at, tile });
  }
  return out;
}

function sampleSpawnTile(state: GameState): { tile: Tile; state: GameState } {
  const a = nextRand(state);
  // Fixed-draw contract: always consume a wildcard-slot draw for every spawn,
  // even when the sampled tile is not a wildcard.
  const b = nextInt(a.state, state.config.spawn.wildcardMultipliers.length);
  const pz = state.config.spawn.pZero;
  const po = pz + state.config.spawn.pOne;
  const pw = po + state.config.spawn.pWildcard;
  if (a.value < pz) return { tile: { t: "z" }, state: b.state };
  if (a.value < po) return { tile: { t: "n", v: 1 }, state: b.state };
  if (a.value < pw) {
    return {
      tile: { t: "w", m: state.config.spawn.wildcardMultipliers[b.value] },
      state: b.state
    };
  }
  return { tile: { t: "i" }, state: b.state };
}

function updateWinLose(state: GameState, events: GameEvent[]): GameState {
  const out = cloneState(state);
  if (!out.won) {
    for (let r = 0; r < out.height; r++) {
      for (let c = 0; c < out.width; c++) {
        const cell = out.grid[r][c];
        if (cell?.t === "n" && cell.v >= out.config.winTile) {
          out.won = true;
          events.push({ type: "game_won", at: [r, c], tile: cell });
          break;
        }
      }
      if (out.won) break;
    }
  }
  if (isGameOver(out.grid, out.turn)) {
    out.over = true;
    events.push({ type: "game_over" });
  }
  return out;
}

function isGameOver(grid: Cell[][], turn: number): boolean {
  if (!Array.isArray(grid) || grid.length === 0 || !Array.isArray(grid[0])) return false;
  if (getEmptyCoords(grid).length > 0) return false;
  const h = grid.length;
  const w = grid[0].length;
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const cur = grid[r][c];
      const right = c + 1 < w ? grid[r][c + 1] : null;
      const down = r + 1 < h ? grid[r + 1][c] : null;
      if (cur && right && canMerge(cur, right, turn)) return false;
      if (cur && down && canMerge(cur, down, turn)) return false;
    }
  }
  return true;
}

function extractLines(grid: Cell[][], dir: Dir): Cell[][] {
  const h = grid.length;
  const w = grid[0].length;
  const lines: Cell[][] = [];

  if (dir === "left") {
    for (let r = 0; r < h; r++) lines.push([...grid[r]]);
  } else if (dir === "right") {
    for (let r = 0; r < h; r++) lines.push([...grid[r]].reverse());
  } else if (dir === "up") {
    for (let c = 0; c < w; c++) {
      const col: Cell[] = [];
      for (let r = 0; r < h; r++) col.push(grid[r][c]);
      lines.push(col);
    }
  } else {
    for (let c = 0; c < w; c++) {
      const col: Cell[] = [];
      for (let r = 0; r < h; r++) col.push(grid[r][c]);
      lines.push(col.reverse());
    }
  }
  return lines;
}

function writeLines(grid: Cell[][], dir: Dir, lines: Cell[][]): Cell[][] {
  const h = grid.length;
  const w = grid[0].length;
  const out = newEmptyGrid(h, w);

  if (dir === "left") {
    for (let r = 0; r < h; r++) out[r] = [...lines[r]];
  } else if (dir === "right") {
    for (let r = 0; r < h; r++) out[r] = [...lines[r]].reverse();
  } else if (dir === "up") {
    for (let c = 0; c < w; c++) {
      for (let r = 0; r < h; r++) out[r][c] = lines[c][r];
    }
  } else {
    for (let c = 0; c < w; c++) {
      const col = [...lines[c]].reverse();
      for (let r = 0; r < h; r++) out[r][c] = col[r];
    }
  }
  return out;
}

function getEmptyCoords(grid: Cell[][]): Coord[] {
  const out: Coord[] = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] === null) out.push([r, c]);
    }
  }
  return out;
}

function nextRand(state: GameState): { value: number; state: GameState } {
  const value = randomUnit(state.seed, state.rngStep);
  const out = cloneState(state);
  out.rngStep += 1;
  return { value, state: out };
}

function nextInt(state: GameState, max: number): { value: number; state: GameState } {
  const v = nextRand(state);
  return { value: Math.floor(v.value * max), state: v.state };
}

function randomUnit(seed: number, step: number): number {
  let x = (seed ^ (Math.imul(step + 1, 747796405) + 2891336453)) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  x = Math.imul(x, 2246822519) >>> 0;
  x = (x ^ (x >>> 13)) >>> 0;
  x = Math.imul(x, 3266489917) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return (x >>> 0) / 4294967296;
}

function newEmptyGrid(height: number, width: number): Cell[][] {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => null));
}

function cloneGrid(grid: Cell[][]): Cell[][] {
  return grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function cloneState(state: GameState): GameState {
  return {
    ...state,
    config: {
      ...state.config,
      spawn: {
        ...state.config.spawn,
        wildcardMultipliers: [...state.config.spawn.wildcardMultipliers]
      }
    },
    grid: cloneGrid(state.grid)
  };
}

function serializeLine(line: Cell[]): string {
  return line
    .map((c) => {
      if (!c) return "_";
      if (c.t === "n") return `n${c.v}`;
      if (c.t === "w") return `w${c.m}`;
      if (c.t === "i") return "i";
      return "z";
    })
    .join("|");
}
