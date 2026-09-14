/** Server-backed workspace access with an automatic one-time legacy-browser migration. */
import { trpc } from "@/lib/trpc";
import { workspaceAuthReady } from "@/lib/workspaceAuthState";
import { TRPCClientError } from "@trpc/client";
import { createContext, ReactNode, useContext, useMemo, useState } from "react";

export type WorkspaceAccount = {
  fullName: string;
  organization: string;
  email: string;
  phone: string;
  role: "user" | "admin";
};

type WorkspaceRegistration = Omit<WorkspaceAccount, "role"> & { password: string };
type LegacyWorkspaceAccount = Omit<WorkspaceRegistration, "role">;

const ADMIN_EMAIL = "muhammadkabir11111@gmail.com";

type AuthResult = { ok: boolean; message: string };

type AuthContextValue = {
  workspace: WorkspaceAccount | null;
  isAdmin: boolean;
  ready: boolean;
  createWorkspace: (workspace: WorkspaceRegistration) => Promise<AuthResult>;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
};

const ACCOUNT_KEY = "campaigncloud.workspace.account.v1";
const SESSION_KEY = "campaigncloud.workspace.session.v1";
const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readLegacyAccount() {
  try {
    const stored = window.localStorage.getItem(ACCOUNT_KEY);
    return stored ? (JSON.parse(stored) as LegacyWorkspaceAccount) : null;
  } catch {
    return null;
  }
}

function clearLegacyAccount() {
  try {
    window.localStorage.removeItem(ACCOUNT_KEY);
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Storage is only used for migration compatibility.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const utils = trpc.useUtils();
  const [legacyAccount] = useState<LegacyWorkspaceAccount | null>(() => readLegacyAccount());
  const session = trpc.workspaceAuth.me.useQuery(undefined, { retry: false, staleTime: 0, refetchOnMount: "always" });
  const register = trpc.workspaceAuth.register.useMutation();
  const login = trpc.workspaceAuth.login.useMutation();
  const logout = trpc.workspaceAuth.logout.useMutation();
  const [workspaceOverride, setWorkspaceOverride] = useState<WorkspaceAccount | null | undefined>(undefined);
  const authReady = workspaceAuthReady({ hasOverride: workspaceOverride !== undefined, isFetchedAfterMount: session.isFetchedAfterMount, isFetching: session.isFetching });
  const workspace = workspaceOverride === undefined && !authReady ? null : workspaceOverride === undefined ? session.data ?? null : workspaceOverride;

  async function refreshSession() {
    const account = await utils.workspaceAuth.me.fetch();
    setWorkspaceOverride(account ?? null);
    return account;
  }

  const value = useMemo<AuthContextValue>(() => ({
    workspace,
    isAdmin: workspace?.role === "admin",
    ready: authReady,
    createWorkspace: async (newAccount) => {
      try {
        const account = await register.mutateAsync(newAccount);
        clearLegacyAccount();
        setWorkspaceOverride(account);
        await utils.workspaceAuth.me.invalidate();
        return { ok: true, message: `Workspace created. Welcome, ${account.fullName.split(" ")[0]}.` };
      } catch (error) {
        return { ok: false, message: error instanceof TRPCClientError ? error.message : "Unable to create the workspace. Please try again." };
      }
    },
    signIn: async (email, password) => {
      try {
        const account = await login.mutateAsync({ email, password });
        setWorkspaceOverride(account);
        await utils.workspaceAuth.me.invalidate();
        return { ok: true, message: `Welcome back, ${account.fullName.split(" ")[0]}.` };
      } catch (error) {
        const matchesLegacy = legacyAccount?.email.trim().toLowerCase() === email.trim().toLowerCase() && legacyAccount.password === password;
        if (matchesLegacy) {
          try {
            const account = await register.mutateAsync({ ...legacyAccount, email: legacyAccount.email.trim() });
            clearLegacyAccount();
            setWorkspaceOverride(account);
            await utils.workspaceAuth.me.invalidate();
            return { ok: true, message: `Your existing workspace is now secured for cross-browser access. Welcome back, ${account.fullName.split(" ")[0]}.` };
          } catch (migrationError) {
            return { ok: false, message: migrationError instanceof TRPCClientError ? migrationError.message : "Unable to secure the existing workspace online." };
          }
        }
        return { ok: false, message: error instanceof TRPCClientError ? error.message : "Unable to sign in. Please try again." };
      }
    },
    signOut: async () => {
      try { await logout.mutateAsync(); } finally { setWorkspaceOverride(null); await utils.workspaceAuth.me.invalidate(); }
    },
  }), [authReady, legacyAccount, login, logout, refreshSession, register, utils.workspaceAuth.me, workspace]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useWorkspaceAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useWorkspaceAuth must be used inside AuthProvider");
  return context;
}
