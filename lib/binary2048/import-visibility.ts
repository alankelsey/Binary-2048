// Decides whether to show the JSON import option based on UI and auth state
export function shouldShowImportJson(uiEnabled: boolean, authenticated: boolean): boolean {
  return uiEnabled && authenticated;
}
