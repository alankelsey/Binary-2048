// Tracks move input latency and drop reasons for the 2048 game
export type MoveInputSource = "keyboard" | "touch" | "control" | "recovery";

export type MovePerformancePhase =
  | "input_capture"
  | "accepted"
  | "queued"
  | "dropped"
  | "local_engine_not_run"
  | "local_engine_start"
  | "local_engine_end"
  | "local_prediction_paint"
  | "request_start"
  | "response_headers"
  | "response_parse_start"
  | "response_parse_end"
  | "react_commit"
  | "next_animation_frame";

export type MoveQueueDepthStage = "capture" | "enqueue" | "dequeue" | "drop";

export type MoveInputDropReason =
  | "modal_open"
  | "tutorial_unavailable"
  | "replay_active"
  | "game_unavailable"
  | "game_over"
  | "win_continuation_required"
  | "queue_full"
  | "busy"
  | "prediction_blocked"
  | "ranked_offline"
  | "buffer_cleared_new_game"
  | "buffer_cleared_move_error"
  | "buffer_cleared_divergence"
  | "buffer_cleared_terminal_state"
  | "buffer_cleared_tutorial_start"
  | "component_unmounted";

type PerformanceEntryLike = { name: string };

export type MovePerformanceTarget = {
  now(): number;
  mark(name: string, options?: { detail?: unknown }): unknown;
  measure(name: string, options: { start: number; end: number; detail?: unknown }): unknown;
  clearMarks(name?: string): void;
  clearMeasures(name?: string): void;
  getEntriesByName(name: string): PerformanceEntryLike[];
};

export type MovePerformanceTrace = {
  id: string;
  direction: string;
  source: MoveInputSource;
  phases: Array<{
    phase: MovePerformancePhase;
    atMs: number;
    attempt?: number;
  }>;
  queueDepthSamples: Array<{
    stage: MoveQueueDepthStage;
    depth: number;
    atMs: number;
  }>;
  payloadSamples: Array<{
    attempt: number;
    requestBytes: number;
    responseBytes: number;
    requestRecoveryHistoryLength: number;
    responseRecoveryHistoryLength: number | null;
  }>;
  localStorageSamples: Array<{
    operation: "read" | "write";
    durationMs: number;
    attempt: number;
  }>;
  checkpointSamples: Array<{
    durationMs: number;
    recoveryHistoryLength: number;
  }>;
  reconciliationSamples: Array<{
    classification: string;
    expectedTurn: number;
    actualTurn: number;
  }>;
};

export const MOVE_PERFORMANCE_COMPLETE_MARK = "binary2048:move-complete";
export const MOVE_PERFORMANCE_MEASURE = "binary2048:move-input-to-next-frame";
export const MOVE_PERFORMANCE_DROPPED_MARK = "binary2048:move-dropped";
const MAX_COMPLETED_ENTRIES = 100;
let nextTraceSequence = 0;

function browserPerformance(): MovePerformanceTarget | null {
  if (typeof performance === "undefined") return null;
  if (
    typeof performance.mark !== "function" ||
    typeof performance.measure !== "function" ||
    typeof performance.clearMarks !== "function" ||
    typeof performance.clearMeasures !== "function" ||
    typeof performance.getEntriesByName !== "function"
  ) return null;
  return performance;
}

function markName(trace: MovePerformanceTrace, phase: MovePerformancePhase, attempt?: number) {
  return `binary2048:move:${trace.id}:${phase}${attempt ? `:${attempt}` : ""}`;
}

function queueDepthMarkName(trace: MovePerformanceTrace, stage: MoveQueueDepthStage) {
  return `binary2048:move:${trace.id}:queue_depth:${stage}`;
}

function trimCompletedEntries(target: MovePerformanceTarget) {
  if (target.getEntriesByName(MOVE_PERFORMANCE_COMPLETE_MARK).length >= MAX_COMPLETED_ENTRIES) {
    target.clearMarks(MOVE_PERFORMANCE_COMPLETE_MARK);
  }
  if (target.getEntriesByName(MOVE_PERFORMANCE_MEASURE).length >= MAX_COMPLETED_ENTRIES) {
    target.clearMeasures(MOVE_PERFORMANCE_MEASURE);
  }
}

function trimDroppedEntries(target: MovePerformanceTarget) {
  if (target.getEntriesByName(MOVE_PERFORMANCE_DROPPED_MARK).length >= MAX_COMPLETED_ENTRIES) {
    target.clearMarks(MOVE_PERFORMANCE_DROPPED_MARK);
  }
}

export function startMovePerformanceTrace(
  direction: string,
  source: MoveInputSource,
  target: MovePerformanceTarget | null = browserPerformance()
): MovePerformanceTrace {
  nextTraceSequence += 1;
  const trace: MovePerformanceTrace = {
    id: `${nextTraceSequence.toString(36)}-${Math.round(target?.now() ?? 0).toString(36)}`,
    direction,
    source,
    phases: [],
    queueDepthSamples: [],
    payloadSamples: [],
    localStorageSamples: [],
    checkpointSamples: [],
    reconciliationSamples: []
  };
  markMovePerformancePhase(trace, "input_capture", undefined, target);
  return trace;
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

export function recordMovePayloadMetrics(
  trace: MovePerformanceTrace,
  sample: MovePerformanceTrace["payloadSamples"][number]
) {
  trace.payloadSamples.push({
    ...sample,
    requestBytes: Math.max(0, Math.trunc(sample.requestBytes)),
    responseBytes: Math.max(0, Math.trunc(sample.responseBytes)),
    requestRecoveryHistoryLength: Math.max(0, Math.trunc(sample.requestRecoveryHistoryLength)),
    responseRecoveryHistoryLength:
      sample.responseRecoveryHistoryLength === null
        ? null
        : Math.max(0, Math.trunc(sample.responseRecoveryHistoryLength))
  });
}

export function recordMoveLocalStorageDuration(
  trace: MovePerformanceTrace,
  operation: "read" | "write",
  durationMs: number,
  attempt: number
) {
  trace.localStorageSamples.push({ operation, durationMs: Math.max(0, durationMs), attempt });
}

export function recordMoveCheckpointDuration(
  trace: MovePerformanceTrace,
  durationMs: number,
  recoveryHistoryLength: number
) {
  trace.checkpointSamples.push({
    durationMs: Math.max(0, durationMs),
    recoveryHistoryLength: Math.max(0, Math.trunc(recoveryHistoryLength))
  });
}

export function recordMoveReconciliation(
  trace: MovePerformanceTrace,
  classification: string,
  expectedTurn: number,
  actualTurn: number
) {
  trace.reconciliationSamples.push({ classification, expectedTurn, actualTurn });
}

export function recordMoveQueueDepth(
  trace: MovePerformanceTrace,
  stage: MoveQueueDepthStage,
  depth: number,
  target: MovePerformanceTarget | null = browserPerformance()
) {
  if (!target) return;
  const atMs = target.now();
  const normalizedDepth = Math.max(0, Math.trunc(depth));
  trace.queueDepthSamples.push({ stage, depth: normalizedDepth, atMs });
  target.mark(queueDepthMarkName(trace, stage), {
    detail: {
      traceId: trace.id,
      direction: trace.direction,
      source: trace.source,
      stage,
      depth: normalizedDepth
    }
  });
}

export function markMovePerformancePhase(
  trace: MovePerformanceTrace,
  phase: MovePerformancePhase,
  attempt?: number,
  target: MovePerformanceTarget | null = browserPerformance()
) {
  if (!target) return;
  const atMs = target.now();
  trace.phases.push({ phase, atMs, ...(attempt ? { attempt } : {}) });
  target.mark(markName(trace, phase, attempt), {
    detail: { traceId: trace.id, direction: trace.direction, source: trace.source, phase, attempt: attempt ?? null }
  });
}

export function discardMovePerformanceTrace(
  trace: MovePerformanceTrace,
  target: MovePerformanceTarget | null = browserPerformance()
) {
  if (!target) return;
  for (const phase of trace.phases) {
    target.clearMarks(markName(trace, phase.phase, phase.attempt));
  }
  for (const sample of trace.queueDepthSamples) {
    target.clearMarks(queueDepthMarkName(trace, sample.stage));
  }
}

export function dropMovePerformanceTrace(
  trace: MovePerformanceTrace,
  reason: MoveInputDropReason,
  queueDepth: number,
  target: MovePerformanceTarget | null = browserPerformance()
) {
  if (!target) return;
  recordMoveQueueDepth(trace, "drop", queueDepth, target);
  markMovePerformancePhase(trace, "dropped", undefined, target);
  trimDroppedEntries(target);
  target.mark(MOVE_PERFORMANCE_DROPPED_MARK, {
    detail: {
      traceId: trace.id,
      direction: trace.direction,
      source: trace.source,
      outcome: "dropped",
      dropReason: reason,
      queueDepthSamples: trace.queueDepthSamples.map((sample) => ({ ...sample })),
      phases: trace.phases.map((phase) => ({ ...phase }))
    }
  });
  discardMovePerformanceTrace(trace, target);
}

export function finishMovePerformanceTrace(
  trace: MovePerformanceTrace,
  target: MovePerformanceTarget | null = browserPerformance()
) {
  if (!target) return;
  markMovePerformancePhase(trace, "next_animation_frame", undefined, target);
  const first = trace.phases[0];
  const last = trace.phases.at(-1);
  if (!first || !last) return;

  trimCompletedEntries(target);
  const localEngineStart = trace.phases.find((phase) => phase.phase === "local_engine_start");
  const localEngineEnd = trace.phases.find((phase) => phase.phase === "local_engine_end");
  const localEngineDurationMs =
    localEngineStart && localEngineEnd
      ? Math.max(0, localEngineEnd.atMs - localEngineStart.atMs)
      : null;
  const detail = {
    traceId: trace.id,
    direction: trace.direction,
    source: trace.source,
    localEngineStatus: localEngineDurationMs === null ? "not_run" : "completed",
    localEngineDurationMs,
    outcome: "completed",
    queueDepthSamples: trace.queueDepthSamples.map((sample) => ({ ...sample })),
    payloadSamples: trace.payloadSamples.map((sample) => ({ ...sample })),
    localStorageSamples: trace.localStorageSamples.map((sample) => ({ ...sample })),
    checkpointSamples: trace.checkpointSamples.map((sample) => ({ ...sample })),
    reconciliationSamples: trace.reconciliationSamples.map((sample) => ({ ...sample })),
    phases: trace.phases.map((phase) => ({ ...phase }))
  };
  target.measure(MOVE_PERFORMANCE_MEASURE, { start: first.atMs, end: last.atMs, detail });
  target.mark(MOVE_PERFORMANCE_COMPLETE_MARK, { detail });
  discardMovePerformanceTrace(trace, target);
}
