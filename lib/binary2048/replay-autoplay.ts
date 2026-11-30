// Converts a 1-10 replay speed value into a delay in milliseconds
export function replaySpeedToDelayMs(speed: number): number {
  const s = Math.min(10, Math.max(1, Math.floor(speed)));
  return 1100 - s * 100;
}
