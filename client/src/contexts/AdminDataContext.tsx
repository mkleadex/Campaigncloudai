/**
 * Administrator-managed configuration for the CampaignCloud AI prototype.
 * Data is deliberately aggregate-only and persists in this browser so the
 * protected console and campaign builder share a single source of truth.
 */
import { CampaignKind, DEMO_REACH, LOCATIONS } from "@/lib/campaignData";
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { useWorkspaceAuth } from "./AuthContext";

export type ManagedLga = { id: string; name: string; estimatedReach: number };
export type ManagedState = { id: string; name: string; lgas: ManagedLga[] };
export type ManagedUser = { id: string; fullName: string; email: string; organization: string; role: "admin" | "user"; createdAt: number };
export type ManagedCampaign = { id: string; type: CampaignKind; location: string; quantity: number; status: "Draft" | "Under review" | "Scheduled" | "Completed"; createdAt: number };
type AdminData = { geography: ManagedState[]; users: ManagedUser[]; campaigns: ManagedCampaign[] };

type AdminDataContextValue = AdminData & {
  addUser: (input: Omit<ManagedUser, "id" | "createdAt">) => { ok: boolean; message: string };
  removeUser: (id: string) => { ok: boolean; message: string };
  addCampaign: (input: Omit<ManagedCampaign, "id" | "createdAt">) => void;
  removeCampaign: (id: string) => void;
  addState: (name: string) => { ok: boolean; message: string };
  removeState: (id: string) => void;
  addLga: (stateId: string, name: string, estimatedReach: number) => { ok: boolean; message: string };
  removeLga: (stateId: string, lgaId: string) => void;
  setReach: (stateId: string, lgaId: string, estimatedReach: number) => void;
};

const STORAGE_KEY = "campaigncloud.admin.configuration.v1";
const AdminDataContext = createContext<AdminDataContextValue | undefined>(undefined);
const makeId = (prefix: string) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`;

function makeDefaultData(): AdminData {
  return {
    geography: Object.entries(LOCATIONS).map(([name, lgas]) => ({
      id: makeId("state"),
      name,
      lgas: [...lgas].map((lga) => ({ id: makeId("lga"), name: lga, estimatedReach: DEMO_REACH[`${name}:${lga}`] ?? 0 })),
    })),
    users: [],
    campaigns: [],
  };
}

function readData(): AdminData {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return makeDefaultData();
    const parsed = JSON.parse(stored) as AdminData;
    if (!Array.isArray(parsed.geography) || !Array.isArray(parsed.users) || !Array.isArray(parsed.campaigns)) return makeDefaultData();
    return parsed;
  } catch {
    return makeDefaultData();
  }
}

export function AdminDataProvider({ children }: { children: ReactNode }) {
  const { workspace, isAdmin } = useWorkspaceAuth();
  const [data, setData] = useState<AdminData>(() => readData());

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data]);

  useEffect(() => {
    if (!workspace) return;
    setData((current) => {
      const email = workspace.email.trim().toLowerCase();
      const record = current.users.find((user) => user.email.toLowerCase() === email);
      const desiredRole: ManagedUser["role"] = isAdmin ? "admin" : "user";
      if (record && record.role === desiredRole) return current;
      const currentUser: ManagedUser = { id: record?.id ?? makeId("usr"), fullName: workspace.fullName, email, organization: workspace.organization, role: desiredRole, createdAt: record?.createdAt ?? Date.now() };
      return { ...current, users: record ? current.users.map((user) => user.id === record.id ? currentUser : user) : [currentUser, ...current.users] };
    });
  }, [isAdmin, workspace]);

  const value = useMemo<AdminDataContextValue>(() => ({
    ...data,
    addUser: (input) => {
      const email = input.email.trim().toLowerCase();
      if (!input.fullName.trim() || !input.organization.trim() || !email) return { ok: false, message: "Enter a name, organisation, and email address." };
      if (data.users.some((user) => user.email.toLowerCase() === email)) return { ok: false, message: "That email is already listed in the workspace directory." };
      setData((current) => ({ ...current, users: [{ ...input, id: makeId("usr"), fullName: input.fullName.trim(), organization: input.organization.trim(), email, createdAt: Date.now() }, ...current.users] }));
      return { ok: true, message: "User added to the workspace directory." };
    },
    removeUser: (id) => {
      const record = data.users.find((user) => user.id === id);
      if (!record) return { ok: false, message: "The user record no longer exists." };
      if (record.role === "admin") return { ok: false, message: "The designated administrator record is protected." };
      setData((current) => ({ ...current, users: current.users.filter((user) => user.id !== id) }));
      return { ok: true, message: "User removed from the workspace directory." };
    },
    addCampaign: (input) => setData((current) => ({ ...current, campaigns: [{ ...input, id: makeId("cmp"), createdAt: Date.now() }, ...current.campaigns] })),
    removeCampaign: (id) => setData((current) => ({ ...current, campaigns: current.campaigns.filter((campaign) => campaign.id !== id) })),
    addState: (name) => {
      const trimmed = name.trim();
      if (!trimmed) return { ok: false, message: "Enter a state or territory name." };
      if (data.geography.some((state) => state.name.toLowerCase() === trimmed.toLowerCase())) return { ok: false, message: "That state is already configured." };
      setData((current) => ({ ...current, geography: [...current.geography, { id: makeId("state"), name: trimmed, lgas: [] }] }));
      return { ok: true, message: "State added to the campaign geography." };
    },
    removeState: (id) => setData((current) => ({ ...current, geography: current.geography.filter((state) => state.id !== id) })),
    addLga: (stateId, name, estimatedReach) => {
      const trimmed = name.trim();
      const state = data.geography.find((item) => item.id === stateId);
      if (!state || !trimmed) return { ok: false, message: "Choose a state and enter an LGA name." };
      if (state.lgas.some((lga) => lga.name.toLowerCase() === trimmed.toLowerCase())) return { ok: false, message: "That local government is already listed for this state." };
      setData((current) => ({ ...current, geography: current.geography.map((item) => item.id === stateId ? { ...item, lgas: [...item.lgas, { id: makeId("lga"), name: trimmed, estimatedReach: Math.max(0, estimatedReach) }] } : item) }));
      return { ok: true, message: "Local government and aggregate reach added." };
    },
    removeLga: (stateId, lgaId) => setData((current) => ({ ...current, geography: current.geography.map((state) => state.id === stateId ? { ...state, lgas: state.lgas.filter((lga) => lga.id !== lgaId) } : state) })),
    setReach: (stateId, lgaId, estimatedReach) => setData((current) => ({ ...current, geography: current.geography.map((state) => state.id === stateId ? { ...state, lgas: state.lgas.map((lga) => lga.id === lgaId ? { ...lga, estimatedReach: Math.max(0, estimatedReach) } : lga) } : state) })),
  }), [data]);

  return <AdminDataContext.Provider value={value}>{children}</AdminDataContext.Provider>;
}

export function useAdminData() {
  const context = useContext(AdminDataContext);
  if (!context) throw new Error("useAdminData must be used inside AdminDataProvider");
  return context;
}
