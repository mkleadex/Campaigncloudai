import { describe, expect, it } from "vitest";
import { canLoadWorkspaceData, isWorkspaceSessionErrorMessage, workspaceAuthReady } from "./workspaceAuthState";

describe("workspace dashboard auth query gate", () => {
  it("holds protected data requests until the mounted session check is settled", () => {
    expect(workspaceAuthReady({ hasOverride: false, isFetchedAfterMount: false, isFetching: true })).toBe(false);
    expect(canLoadWorkspaceData(false, true)).toBe(false);
    expect(workspaceAuthReady({ hasOverride: false, isFetchedAfterMount: true, isFetching: false })).toBe(true);
    expect(canLoadWorkspaceData(true, false)).toBe(false);
    expect(canLoadWorkspaceData(true, true)).toBe(true);
  });

  it("treats only known workspace session messages as quiet login redirects", () => {
    expect(isWorkspaceSessionErrorMessage("Please sign in to continue.")).toBe(true);
    expect(isWorkspaceSessionErrorMessage("This workspace session has expired. Please sign in again.")).toBe(true);
    expect(isWorkspaceSessionErrorMessage("The email or password is incorrect.")).toBe(false);
  });
});
