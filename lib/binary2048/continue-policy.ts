// Decides if a 2048 player can keep playing after winning based on session type
export type SessionClass = "ranked" | "unranked";

export function canContinueAfterWin(sessionClass: SessionClass): boolean {
  return sessionClass === "unranked";
}
