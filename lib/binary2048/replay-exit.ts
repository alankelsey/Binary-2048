// Start a new game when replay ends without live state
export function shouldStartNewGameOnReplayExit(hasLiveState: boolean): boolean {
  return !hasLiveState;
}
