export const WORKSPACE_SESSION_ERROR_MESSAGES = new Set([
  "Please sign in to continue.",
  "This workspace session has expired. Please sign in again.",
]);

export function workspaceAuthReady(input: { hasOverride: boolean; isFetchedAfterMount: boolean; isFetching: boolean }) {
  return input.hasOverride || (input.isFetchedAfterMount && !input.isFetching);
}

export function canLoadWorkspaceData(authReady: boolean, hasWorkspace: boolean) {
  return authReady && hasWorkspace;
}

export function isWorkspaceSessionErrorMessage(message: string) {
  return WORKSPACE_SESSION_ERROR_MESSAGES.has(message);
}
