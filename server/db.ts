import { and, eq, gt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { InsertUser, InsertWorkspaceAccount, WorkspaceAccount, users, workspaceAccounts, workspaceSessions } from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function getWorkspaceAccountByEmail(email: string) {
  const db = await getDb();
  if (!db) throw new Error("Workspace database is unavailable.");
  const result = await db.select().from(workspaceAccounts).where(eq(workspaceAccounts.email, email)).limit(1);
  return result[0];
}

export async function createWorkspaceAccount(account: InsertWorkspaceAccount) {
  const db = await getDb();
  if (!db) throw new Error("Workspace database is unavailable.");
  const result = await db.insert(workspaceAccounts).values(account);
  const id = Number(result[0].insertId);
  const created = await db.select().from(workspaceAccounts).where(eq(workspaceAccounts.id, id)).limit(1);
  return created[0] as WorkspaceAccount;
}

export async function touchWorkspaceAccount(accountId: number) {
  const db = await getDb();
  if (!db) throw new Error("Workspace database is unavailable.");
  await db.update(workspaceAccounts).set({ lastSignedIn: new Date() }).where(eq(workspaceAccounts.id, accountId));
}

export async function createWorkspaceSession(accountId: number, tokenHash: string, expiresAt: Date) {
  const db = await getDb();
  if (!db) throw new Error("Workspace database is unavailable.");
  await db.insert(workspaceSessions).values({ accountId, tokenHash, expiresAt });
}

export async function getWorkspaceAccountForSession(tokenHash: string) {
  const db = await getDb();
  if (!db) throw new Error("Workspace database is unavailable.");
  const result = await db
    .select({ account: workspaceAccounts })
    .from(workspaceSessions)
    .innerJoin(workspaceAccounts, eq(workspaceSessions.accountId, workspaceAccounts.id))
    .where(and(eq(workspaceSessions.tokenHash, tokenHash), gt(workspaceSessions.expiresAt, new Date())))
    .limit(1);
  return result[0]?.account;
}

export async function deleteWorkspaceSession(tokenHash: string) {
  const db = await getDb();
  if (!db) throw new Error("Workspace database is unavailable.");
  await db.delete(workspaceSessions).where(eq(workspaceSessions.tokenHash, tokenHash));
}
