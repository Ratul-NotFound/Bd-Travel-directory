import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { DbLike } from "./client.js";
import { hashPassword, verifyPassword } from "./crypto.js";
import {
  authenticateAdmin,
  getSessionAdmin,
  hasAdminRole,
  hashSessionToken,
  revokeSession,
} from "./repos/auth.js";

interface MockAuthStore {
  admin_users: Array<{
    id: string;
    email: string;
    name: string;
    passwordHash: string;
    role: "super_admin" | "moderator" | "finance";
    failedAttempts: number;
    lockedUntil: Date | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }>;
  admin_sessions: Array<{
    id: string;
    adminUserId: string;
    tokenHash: string;
    ipHash: string;
    userAgent: string;
    expiresAt: Date;
    createdAt: Date;
  }>;
}

function getTableName(table: unknown): keyof MockAuthStore {
  if (table && typeof table === "object") {
    for (const sym of Object.getOwnPropertySymbols(table)) {
      const val = (table as Record<symbol, unknown>)[sym];
      if (val === "admin_users" || val === "admin_sessions") {
        return val;
      }
    }
    const name = (table as { _: { name?: string } })._?.name;
    if (name === "admin_users" || name === "admin_sessions") {
      return name;
    }
  }
  throw new Error(`Unexpected table in auth mock db: ${String(table)}`);
}

function createAuthMockDb(initial: Partial<MockAuthStore> = {}) {
  const store: MockAuthStore = {
    admin_users: [...(initial.admin_users ?? [])],
    admin_sessions: [...(initial.admin_sessions ?? [])],
  };

  let seq = 1;
  const nextId = () => `00000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`;

  const db = {
    store,
    select(fields?: Record<string, unknown>) {
      let tableName: keyof MockAuthStore | null = null;
      let joinedUsers = false;
      const chain = {
        from(table: unknown) {
          tableName = getTableName(table);
          return chain;
        },
        innerJoin(table: unknown) {
          if (getTableName(table) === "admin_users") {
            joinedUsers = true;
          }
          return chain;
        },
        where() {
          return chain;
        },
        limit() {
          return chain;
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          if (tableName === "admin_sessions" && joinedUsers && fields) {
            const joined = store.admin_sessions.map((session) => ({
              session,
              user: store.admin_users.find((u) => u.id === session.adminUserId),
            }));
            return Promise.resolve(joined).then(onfulfilled, onrejected);
          }
          const rows = tableName ? [...store[tableName]] : [];
          return Promise.resolve(rows).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
    insert(table: unknown) {
      const tableName = getTableName(table);
      let vals: Record<string, unknown>[] = [];
      const apply = () => {
        const inserted: Record<string, unknown>[] = [];
        for (const raw of vals) {
          const row = {
            id: raw.id ?? nextId(),
            createdAt: raw.createdAt ?? new Date(),
            ...raw,
          };
          store[tableName].push(row as never);
          inserted.push(row);
        }
        return inserted;
      };
      const chain = {
        values(input: Record<string, unknown> | Record<string, unknown>[]) {
          vals = Array.isArray(input) ? input : [input];
          return chain;
        },
        returning() {
          return Promise.resolve().then(apply);
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return Promise.resolve().then(apply).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
    update(table: unknown) {
      const tableName = getTableName(table);
      let patch: Record<string, unknown> = {};
      const apply = () => {
        for (const row of store[tableName]) {
          Object.assign(row, patch);
        }
        return [...store[tableName]];
      };
      const chain = {
        set(vals: Record<string, unknown>) {
          patch = vals;
          return chain;
        },
        where() {
          return chain;
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return Promise.resolve().then(apply).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
    delete(table: unknown) {
      const tableName = getTableName(table);
      const chain = {
        where() {
          return chain;
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          const removed = [...store[tableName]];
          store[tableName] = [];
          return Promise.resolve(removed).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
  };

  return db as unknown as DbLike & { store: MockAuthStore };
}

describe("@64places/db admin auth & RBAC", () => {
  const baseNow = new Date("2026-12-27T10:00:00Z");

  it("uses random scrypt salts and verifies passwords in constant time", () => {
    const hash1 = hashPassword("SuperSecret!2026");
    const hash2 = hashPassword("SuperSecret!2026");

    expect(hash1).not.toBe(hash2);
    expect(verifyPassword("SuperSecret!2026", hash1)).toBe(true);
    expect(verifyPassword("SuperSecret!2026", hash2)).toBe(true);
    expect(verifyPassword("WrongPassword!2026", hash1)).toBe(false);
  });

  it("hashes session tokens with SHA-256 hex digest", () => {
    const rawToken = "opaque-admin-token-123";
    const expected = createHash("sha256").update(rawToken).digest("hex");
    expect(hashSessionToken(rawToken)).toBe(expected);
    expect(hashSessionToken(rawToken)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("enforces RBAC role matrix cleanly (Review Focus #1)", () => {
    expect(hasAdminRole("super_admin", ["finance"])).toBe(true);
    expect(hasAdminRole("super_admin", ["moderator"])).toBe(true);
    expect(hasAdminRole("finance", ["super_admin", "finance"])).toBe(true);
    expect(hasAdminRole("moderator", ["super_admin", "finance"])).toBe(false);
    expect(hasAdminRole("moderator", ["moderator"])).toBe(true);
    expect(hasAdminRole("super_admin", [])).toBe(false);
  });

  it("locks account for 15 min after 5 failed logins and rejects even valid password during lockout (Review Focus #3)", async () => {
    const db = createAuthMockDb({
      admin_users: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          email: "owner@64places.bd",
          name: "Owner",
          passwordHash: hashPassword("CorrectHorseBatteryStaple!"),
          role: "super_admin",
          failedAttempts: 0,
          lockedUntil: null,
          isActive: true,
          createdAt: baseNow,
          updatedAt: baseNow,
        },
      ],
    });

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const res = await authenticateAdmin(db, "  OWNER@64places.bd ", "WrongPass", {
        ipHash: "iphash1",
        userAgent: "Vitest",
        now: new Date(baseNow.getTime() + attempt * 1000),
      });
      expect(res).toEqual({ ok: false, code: "INVALID_CREDENTIALS" });
      expect(db.store.admin_users[0]?.failedAttempts).toBe(attempt);
      expect(db.store.admin_users[0]?.lockedUntil).toBeNull();
    }

    const fifthNow = new Date(baseNow.getTime() + 5000);
    const fifthRes = await authenticateAdmin(db, "owner@64places.bd", "WrongPass", {
      ipHash: "iphash1",
      userAgent: "Vitest",
      now: fifthNow,
    });
    expect(fifthRes.ok).toBe(false);
    if (!fifthRes.ok) {
      expect(fifthRes.code).toBe("LOCKED");
      expect(fifthRes.lockedUntil?.getTime()).toBe(fifthNow.getTime() + 15 * 60 * 1000);
    }
    expect(db.store.admin_users[0]?.failedAttempts).toBe(5);
    expect(db.store.admin_sessions).toHaveLength(0);

    // 6th attempt with the CORRECT password while still locked must STILL fail!
    const sixthDuringLockout = await authenticateAdmin(
      db,
      "owner@64places.bd",
      "CorrectHorseBatteryStaple!",
      {
        ipHash: "iphash1",
        userAgent: "Vitest",
        now: new Date(fifthNow.getTime() + 5 * 60 * 1000),
      },
    );
    expect(sixthDuringLockout.ok).toBe(false);
    if (!sixthDuringLockout.ok) {
      expect(sixthDuringLockout.code).toBe("LOCKED");
    }
    expect(db.store.admin_sessions).toHaveLength(0);

    // After 15 minutes expire, correct password succeeds and resets counters
    const afterLockoutNow = new Date(fifthNow.getTime() + 16 * 60 * 1000);
    const successRes = await authenticateAdmin(
      db,
      "owner@64places.bd",
      "CorrectHorseBatteryStaple!",
      {
        ipHash: "iphash1",
        userAgent: "Vitest",
        now: afterLockoutNow,
      },
    );
    expect(successRes.ok).toBe(true);
    if (successRes.ok) {
      expect(successRes.token.length).toBeGreaterThanOrEqual(32);
      expect(successRes.user.email).toBe("owner@64places.bd");
      expect(successRes.user.role).toBe("super_admin");
      expect(successRes.user.sessionTokenHash).toBe(hashSessionToken(successRes.token));
      expect(successRes.user.expiresAt.getTime()).toBe(
        afterLockoutNow.getTime() + 7 * 24 * 60 * 60 * 1000,
      );
      expect(db.store.admin_sessions[0]?.tokenHash).toBe(hashSessionToken(successRes.token));
      expect(db.store.admin_sessions[0]?.tokenHash).not.toBe(successRes.token);
      expect("passwordHash" in successRes.user).toBe(false);
    }
    expect(db.store.admin_users[0]?.failedAttempts).toBe(0);
    expect(db.store.admin_users[0]?.lockedUntil).toBeNull();
  });

  it("rejects inactive users and expired or revoked sessions in getSessionAdmin", async () => {
    const db = createAuthMockDb({
      admin_users: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          email: "mod@64places.bd",
          name: "Moderator",
          passwordHash: hashPassword("ModPass!2026"),
          role: "moderator",
          failedAttempts: 0,
          lockedUntil: null,
          isActive: true,
          createdAt: baseNow,
          updatedAt: baseNow,
        },
      ],
    });

    const login = await authenticateAdmin(db, "mod@64places.bd", "ModPass!2026", {
      ipHash: "ip2",
      userAgent: "Vitest",
      now: baseNow,
    });
    expect(login.ok).toBe(true);
    if (!login.ok) {
      throw new Error("Expected login success");
    }

    const activeUser = await getSessionAdmin(db, login.token, baseNow);
    expect(activeUser).not.toBeNull();
    expect(activeUser?.role).toBe("moderator");

    // Expired session rejected
    const expiredAt = new Date(baseNow.getTime() + 8 * 24 * 60 * 60 * 1000);
    expect(await getSessionAdmin(db, login.token, expiredAt)).toBeNull();

    // Inactive user rejected
    db.store.admin_users[0]!.isActive = false;
    expect(await getSessionAdmin(db, login.token, baseNow)).toBeNull();
    const inactiveLogin = await authenticateAdmin(db, "mod@64places.bd", "ModPass!2026", {
      ipHash: "ip2",
      userAgent: "Vitest",
      now: baseNow,
    });
    expect(inactiveLogin).toEqual({ ok: false, code: "INVALID_CREDENTIALS" });

    // Re-activate then revoke session
    db.store.admin_users[0]!.isActive = true;
    expect(await getSessionAdmin(db, login.token, baseNow)).not.toBeNull();
    await revokeSession(db, login.token);
    expect(await getSessionAdmin(db, login.token, baseNow)).toBeNull();
  });
});
