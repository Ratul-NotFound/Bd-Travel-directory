import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { DbLike } from "../client.js";
import { verifyPassword } from "../crypto.js";
import { adminSessions, adminUsers } from "../schema.js";

export type AdminRole = "super_admin" | "moderator" | "finance";

export interface SafeAdminUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  sessionTokenHash: string;
  expiresAt: Date;
}

export interface AdminAuthMeta {
  ipHash: string;
  userAgent: string;
  now?: Date;
}

export type AdminAuthResult =
  | { ok: true; token: string; user: SafeAdminUser }
  | { ok: false; code: "INVALID_CREDENTIALS" | "LOCKED"; lockedUntil?: Date };

export const ADMIN_MAX_FAILED_ATTEMPTS = 5;
export const ADMIN_LOCKOUT_DURATION_MS = 15 * 60 * 1000;
export const ADMIN_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Computes a SHA-256 hex digest of a raw opaque session token for safe database storage.
 */
export function hashSessionToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Checks whether an admin role satisfies an allowed role set (`super_admin` satisfies any non-empty set).
 */
export function hasAdminRole(role: AdminRole, allowed: readonly AdminRole[]): boolean {
  if (allowed.length === 0) {
    return false;
  }
  if (role === "super_admin") {
    return true;
  }
  return allowed.includes(role);
}

/**
 * Authenticates an admin user with scrypt verification, 5-attempt / 15-minute lockout enforcement,
 * and salted SHA-256 opaque session token issuance.
 */
export async function authenticateAdmin(
  db: DbLike,
  email: string,
  password: string,
  meta: AdminAuthMeta,
): Promise<AdminAuthResult> {
  const now = meta.now ?? new Date();
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    return { ok: false, code: "INVALID_CREDENTIALS" };
  }

  const rows = await db.select().from(adminUsers).where(eq(adminUsers.email, normalizedEmail));
  const user = rows.find((row) => row.email.trim().toLowerCase() === normalizedEmail);
  if (!user || !user.isActive) {
    return { ok: false, code: "INVALID_CREDENTIALS" };
  }

  // Enforce lockout BEFORE verifying password so valid credentials cannot bypass an active lockout.
  if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
    return { ok: false, code: "LOCKED", lockedUntil: user.lockedUntil };
  }

  const passwordValid = verifyPassword(password, user.passwordHash);
  if (!passwordValid) {
    const lockoutExpired = Boolean(user.lockedUntil && user.lockedUntil.getTime() <= now.getTime());
    const baseAttempts = lockoutExpired ? 0 : user.failedAttempts;
    const nextAttempts = baseAttempts + 1;

    if (nextAttempts >= ADMIN_MAX_FAILED_ATTEMPTS) {
      const lockedUntil = new Date(now.getTime() + ADMIN_LOCKOUT_DURATION_MS);
      await db
        .update(adminUsers)
        .set({
          failedAttempts: nextAttempts,
          lockedUntil,
          updatedAt: now,
        })
        .where(eq(adminUsers.id, user.id));
      return { ok: false, code: "LOCKED", lockedUntil };
    }

    await db
      .update(adminUsers)
      .set({
        failedAttempts: nextAttempts,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(eq(adminUsers.id, user.id));
    return { ok: false, code: "INVALID_CREDENTIALS" };
  }

  await db
    .update(adminUsers)
    .set({
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: now,
    })
    .where(eq(adminUsers.id, user.id));

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(now.getTime() + ADMIN_SESSION_TTL_MS);

  await db.insert(adminSessions).values({
    adminUserId: user.id,
    tokenHash,
    ipHash: meta.ipHash,
    userAgent: meta.userAgent.slice(0, 512),
    expiresAt,
    createdAt: now,
  });

  return {
    ok: true,
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      sessionTokenHash: tokenHash,
      expiresAt,
    },
  };
}

/**
 * Resolves an active, non-expired admin session by raw opaque cookie token.
 */
export async function getSessionAdmin(
  db: DbLike,
  rawToken: string,
  now: Date = new Date(),
): Promise<SafeAdminUser | null> {
  if (!rawToken || !rawToken.trim()) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const rows = await db
    .select({
      session: adminSessions,
      user: adminUsers,
    })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminSessions.adminUserId, adminUsers.id))
    .where(
      and(
        eq(adminSessions.tokenHash, tokenHash),
        gt(adminSessions.expiresAt, now),
        eq(adminUsers.isActive, true),
      ),
    );

  const match = (
    rows as Array<{
      session?: typeof adminSessions.$inferSelect;
      user?: typeof adminUsers.$inferSelect;
    }>
  ).find(
    (row) =>
      row.session?.tokenHash === tokenHash &&
      row.session.expiresAt.getTime() > now.getTime() &&
      row.user?.isActive === true,
  );

  if (!match?.session || !match?.user) {
    return null;
  }

  return {
    id: match.user.id,
    email: match.user.email,
    name: match.user.name,
    role: match.user.role,
    sessionTokenHash: match.session.tokenHash,
    expiresAt: match.session.expiresAt,
  };
}

/**
 * Revokes an admin session by deleting its SHA-256 token hash from `admin_sessions`.
 */
export async function revokeSession(db: DbLike, rawToken: string): Promise<void> {
  if (!rawToken || !rawToken.trim()) {
    return;
  }
  const tokenHash = hashSessionToken(rawToken);
  await db.delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
}
