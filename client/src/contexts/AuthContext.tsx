/**
 * Quiet Infrastructure local-access layer: browser-only workspace persistence
 * for the interactive prototype. Production authentication requires a backend.
 */
import { createContext, ReactNode, useContext, useMemo, useState } from "react";

export type WorkspaceAccount = {
  fullName: string;
  organization: string;
  email: string;
  phone: string;
  password: string;
};

const ADMIN_EMAIL = "muhammadkabir11111@gmail.com";

type AuthResult = { ok: boolean; message: string };

type AuthContextValue = {
  workspace: WorkspaceAccount | null;
  isAdmin: boolean;
  ready: boolean;
  createWorkspace: (workspace: WorkspaceAccount) => AuthResult;
  signIn: (email: string, password: string) => AuthResult;
  signOut: () => void;
};

const ACCOUNT_KEY = "campaigncloud.workspace.account.v1";
const SESSION_KEY = "campaigncloud.workspace.session.v1";
const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readAccount() {
  try {
    const stored = window.localStorage.getItem(ACCOUNT_KEY);
    return stored ? (JSON.parse(stored) as WorkspaceAccount) : null;
  } catch {
    return null;
  }
}

function hasSession() {
  try {
    return window.localStorage.getItem(SESSION_KEY) === "active";
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<WorkspaceAccount | null>(() => readAccount());
  const [workspace, setWorkspace] = useState<WorkspaceAccount | null>(() => hasSession() ? readAccount() : null);

  const value = useMemo<AuthContextValue>(() => ({
    workspace,
    isAdmin: workspace?.email.trim().toLowerCase() === ADMIN_EMAIL,
    ready: true,
    createWorkspace: (newAccount) => {
      if (account) return { ok: false, message: "A workspace already exists in this browser. Please sign in instead." };
      window.localStorage.setItem(ACCOUNT_KEY, JSON.stringify(newAccount));
      window.localStorage.setItem(SESSION_KEY, "active");
      setAccount(newAccount);
      setWorkspace(newAccount);
      return { ok: true, message: "Workspace created. You are now signed in." };
    },
    signIn: (email, password) => {
      if (!account) return { ok: false, message: "No workspace is stored in this browser yet. Create a workspace first." };
      if (account.email.toLowerCase() !== email.trim().toLowerCase() || account.password !== password) return { ok: false, message: "That email or password does not match the saved workspace." };
      window.localStorage.setItem(SESSION_KEY, "active");
      setWorkspace(account);
      return { ok: true, message: `Welcome back, ${account.fullName.split(" ")[0]}.` };
    },
    signOut: () => {
      window.localStorage.removeItem(SESSION_KEY);
      setWorkspace(null);
    },
  }), [account, workspace]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useWorkspaceAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useWorkspaceAuth must be used inside AuthProvider");
  return context;
}
