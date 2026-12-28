import { randomUUID } from "node:crypto";
import process from "node:process";
import {
  seedDatabase,
  type AdminSessionRow,
  type AdminUserRow,
  type AuditLogRow,
  type AutonomousProposalRow,
  type BoostCampaignRow,
  type CronRunRow,
  type DbLike,
  type DistrictLiveOverrideRow,
  type MonetizationSettingRow,
  type PartnerRow,
  type PaymentRow,
  type PlacementEventsDailyRow,
  type PricingPackageRow,
} from "@64places/db";
import { normalizeTrxId } from "@64places/schema";

export const E2E_ADMIN_EMAIL = "e2e-admin@cholobangla.com";
export const E2E_ADMIN_PASSWORD = "E2E-Test-Password-2026!";

type StoreTableName =
  | "admin_users"
  | "admin_sessions"
  | "pricing_packages"
  | "partners"
  | "boost_campaigns"
  | "payments"
  | "placement_events_daily"
  | "monetization_settings"
  | "district_live_overrides"
  | "autonomous_proposals"
  | "cron_runs"
  | "audit_logs";

interface StoreData {
  admin_users: AdminUserRow[];
  admin_sessions: AdminSessionRow[];
  pricing_packages: PricingPackageRow[];
  partners: PartnerRow[];
  boost_campaigns: BoostCampaignRow[];
  payments: PaymentRow[];
  placement_events_daily: PlacementEventsDailyRow[];
  monetization_settings: MonetizationSettingRow[];
  district_live_overrides: DistrictLiveOverrideRow[];
  autonomous_proposals: AutonomousProposalRow[];
  cron_runs: CronRunRow[];
  audit_logs: AuditLogRow[];
}

interface TestStoreHolder {
  data: StoreData;
  seedPromise: Promise<void> | null;
}

const VALID_TABLES = new Set<StoreTableName>([
  "admin_users",
  "admin_sessions",
  "pricing_packages",
  "partners",
  "boost_campaigns",
  "payments",
  "placement_events_daily",
  "monetization_settings",
  "district_live_overrides",
  "autonomous_proposals",
  "cron_runs",
  "audit_logs",
]);

const GLOBAL_STORE_KEY = Symbol.for("64places.playwrightTestStore");

/**
 * Strictly enabled ONLY when `PLAYWRIGHT_TEST_STORE === "1"`, `DATABASE_URL` is unset,
 * and `VERCEL !== "1"`. Impossible to activate in Neon Postgres or Vercel production runtimes.
 */
export function isTestStoreEnabled(): boolean {
  return (
    process.env.PLAYWRIGHT_TEST_STORE === "1" &&
    !process.env.DATABASE_URL?.trim() &&
    process.env.VERCEL !== "1"
  );
}

function toCamel(colName: string): string {
  return colName.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

function tryResolveTableName(table: unknown): StoreTableName | null {
  if (!table || typeof table !== "object") {
    return null;
  }
  for (const sym of Object.getOwnPropertySymbols(table)) {
    const val = (table as Record<symbol, unknown>)[sym];
    if (typeof val === "string" && VALID_TABLES.has(val as StoreTableName)) {
      return val as StoreTableName;
    }
  }
  const internalName = (table as { _?: { name?: string } })._?.name;
  if (internalName && VALID_TABLES.has(internalName as StoreTableName)) {
    return internalName as StoreTableName;
  }
  return null;
}

function resolveTableName(table: unknown): StoreTableName {
  const resolved = tryResolveTableName(table);
  if (!resolved) {
    throw new Error(`Unsupported table in Playwright test store: ${String(table)}`);
  }
  return resolved;
}

function isColumnChunk(chunk: unknown): chunk is { name: string; table: unknown } {
  return (
    chunk !== null &&
    typeof chunk === "object" &&
    "name" in chunk &&
    "table" in chunk &&
    typeof (chunk as { name?: unknown }).name === "string"
  );
}

function isParamChunk(chunk: unknown): chunk is { value: unknown; encoder: unknown } {
  return chunk !== null && typeof chunk === "object" && "value" in chunk && "encoder" in chunk;
}

function isStringChunk(chunk: unknown): chunk is { value: string[] } {
  return (
    chunk !== null &&
    typeof chunk === "object" &&
    "value" in chunk &&
    !("encoder" in chunk) &&
    Array.isArray((chunk as { value?: unknown }).value)
  );
}

function isSqlChunk(chunk: unknown): chunk is { queryChunks: unknown[] } {
  return (
    chunk !== null &&
    typeof chunk === "object" &&
    Array.isArray((chunk as { queryChunks?: unknown }).queryChunks)
  );
}

type Condition =
  | { kind: "and"; conditions: Condition[] }
  | { kind: "or"; conditions: Condition[] }
  | { kind: "false" }
  | { kind: "true" }
  | { kind: "isNull"; table: StoreTableName; column: string }
  | { kind: "isNotNull"; table: StoreTableName; column: string }
  | { kind: "inArray"; table: StoreTableName; column: string; values: unknown[] }
  | {
      kind: "cmp";
      op: "=" | "<>" | ">" | ">=" | "<" | "<=";
      table: StoreTableName;
      column: string;
      value: unknown;
    }
  | {
      kind: "joinEq";
      leftTable: StoreTableName;
      leftCol: string;
      rightTable: StoreTableName;
      rightCol: string;
    };

function parseCondition(expr: unknown): Condition {
  if (!isSqlChunk(expr)) {
    return { kind: "true" };
  }
  const chunks = expr.queryChunks;
  const stringTokens = chunks.filter(isStringChunk).flatMap((c) => c.value);
  const joinedStr = stringTokens.join("").toLowerCase();

  if (chunks.length === 1 && joinedStr.trim() === "false") {
    return { kind: "false" };
  }

  const nestedSqls = chunks.filter(isSqlChunk);
  if (nestedSqls.length > 0 && (joinedStr.includes(" and ") || joinedStr.includes(" or "))) {
    const conditions = nestedSqls.map((nested) => parseCondition(nested));
    return joinedStr.includes(" or ") ? { kind: "or", conditions } : { kind: "and", conditions };
  }

  // Handle single-wrapped nested SQL (e.g. from Drizzle helpers)
  if (nestedSqls.length === 1 && chunks.filter(isColumnChunk).length === 0) {
    return parseCondition(nestedSqls[0]);
  }

  const columns = chunks.filter(isColumnChunk);
  const params = chunks.filter(isParamChunk);

  if (columns.length === 2 && params.length === 0 && joinedStr.includes("=")) {
    return {
      kind: "joinEq",
      leftTable: resolveTableName(columns[0]!.table),
      leftCol: toCamel(columns[0]!.name),
      rightTable: resolveTableName(columns[1]!.table),
      rightCol: toCamel(columns[1]!.name),
    };
  }

  const col = columns[0];
  if (!col) {
    return { kind: "true" };
  }
  const table = resolveTableName(col.table);
  const column = toCamel(col.name);

  if (joinedStr.includes(" is null")) {
    return { kind: "isNull", table, column };
  }
  if (joinedStr.includes(" is not null")) {
    return { kind: "isNotNull", table, column };
  }
  if (joinedStr.includes(" in ") && params.length >= 1) {
    const values =
      params.length === 1 && Array.isArray(params[0]!.value)
        ? params[0]!.value
        : params.map((p) => p.value);
    return { kind: "inArray", table, column, values };
  }

  if (params.length >= 1) {
    const value = params[0]!.value;
    if (joinedStr.includes(">=")) return { kind: "cmp", op: ">=", table, column, value };
    if (joinedStr.includes("<=")) return { kind: "cmp", op: "<=", table, column, value };
    if (joinedStr.includes("<>") || joinedStr.includes("!=")) {
      return { kind: "cmp", op: "<>", table, column, value };
    }
    if (joinedStr.includes(">")) return { kind: "cmp", op: ">", table, column, value };
    if (joinedStr.includes("<")) return { kind: "cmp", op: "<", table, column, value };
    if (joinedStr.includes("=")) {
      if (joinedStr.includes("upper(trim(") && typeof value === "string") {
        // Defer exact normalization comparison to repo JS filter while avoiding false negatives.
        return { kind: "true" };
      }
      return { kind: "cmp", op: "=", table, column, value };
    }
  }

  return { kind: "true" };
}

function toComparable(val: unknown): number | string | boolean | null {
  if (val === null || val === undefined) {
    return null;
  }
  if (val instanceof Date) {
    return val.getTime();
  }
  if (typeof val === "number" || typeof val === "string" || typeof val === "boolean") {
    return val;
  }
  return String(val);
}

function evaluateCondition(
  rowByTable: Partial<Record<StoreTableName, Record<string, unknown>>>,
  cond: Condition,
): boolean {
  switch (cond.kind) {
    case "true":
      return true;
    case "false":
      return false;
    case "and":
      return cond.conditions.every((c) => evaluateCondition(rowByTable, c));
    case "or":
      return cond.conditions.some((c) => evaluateCondition(rowByTable, c));
    case "isNull": {
      const val = rowByTable[cond.table]?.[cond.column];
      return val === null || val === undefined;
    }
    case "isNotNull": {
      const val = rowByTable[cond.table]?.[cond.column];
      return val !== null && val !== undefined;
    }
    case "inArray": {
      const val = rowByTable[cond.table]?.[cond.column];
      return cond.values.includes(val);
    }
    case "joinEq": {
      const left = toComparable(rowByTable[cond.leftTable]?.[cond.leftCol]);
      const right = toComparable(rowByTable[cond.rightTable]?.[cond.rightCol]);
      return left !== null && left === right;
    }
    case "cmp": {
      const rawLeft = rowByTable[cond.table]?.[cond.column];
      const left = toComparable(rawLeft);
      const right = toComparable(cond.value);
      if (cond.op === "=") return left === right;
      if (cond.op === "<>") return left !== right;
      if (left === null || right === null) return false;
      if (cond.op === ">") return left > right;
      if (cond.op === ">=") return left >= right;
      if (cond.op === "<") return left < right;
      if (cond.op === "<=") return left <= right;
      return false;
    }
  }
}

interface OrderSpec {
  table: StoreTableName;
  column: string;
  dir: "asc" | "desc";
}

function parseOrderSpecs(exprs: unknown[]): OrderSpec[] {
  const specs: OrderSpec[] = [];
  for (const expr of exprs) {
    if (!isSqlChunk(expr)) continue;
    const col = expr.queryChunks.filter(isColumnChunk)[0];
    if (!col) continue;
    const dirText = expr.queryChunks
      .filter(isStringChunk)
      .flatMap((c) => c.value)
      .join("")
      .toLowerCase();
    specs.push({
      table: resolveTableName(col.table),
      column: toCamel(col.name),
      dir: dirText.includes("desc") ? "desc" : "asc",
    });
  }
  return specs;
}

function applyRowDefaults(
  table: StoreTableName,
  raw: Record<string, unknown>,
  now: Date,
): Record<string, unknown> {
  const base: Record<string, unknown> = { ...raw };

  switch (table) {
    case "admin_users":
      return {
        id: base.id ?? randomUUID(),
        role: "moderator",
        failedAttempts: 0,
        lockedUntil: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
        ...base,
      };
    case "admin_sessions":
      return {
        id: base.id ?? randomUUID(),
        createdAt: now,
        ...base,
      };
    case "pricing_packages":
      return {
        id: base.id ?? randomUUID(),
        maxSlotsPerDistrict: 2,
        featuresJson: [],
        isActive: true,
        updatedAt: now,
        ...base,
      };
    case "partners":
      return {
        id: base.id ?? randomUUID(),
        whatsapp: null,
        mapsUrl: null,
        websiteUrl: null,
        imageUrl: null,
        ownerEmail: null,
        verified: false,
        createdAt: now,
        updatedAt: now,
        ...base,
      };
    case "boost_campaigns":
      return {
        id: base.id ?? randomUUID(),
        priorityWeight: 100,
        status: "pending_review",
        rejectionReason: null,
        startsAt: null,
        endsAt: null,
        reminder7dSentAt: null,
        reminder1dSentAt: null,
        createdAt: now,
        updatedAt: now,
        ...base,
      };
    case "payments":
      return {
        id: base.id ?? randomUUID(),
        currency: "BDT",
        senderNumber: null,
        trxId: null,
        gatewayTranId: null,
        gatewayValId: null,
        gatewayRawJson: null,
        status: "pending",
        verifiedBy: null,
        verifiedAt: null,
        notes: null,
        createdAt: now,
        ...base,
      };
    case "placement_events_daily":
      return {
        impressions: 0,
        clicks: 0,
        ...base,
      };
    case "monetization_settings":
      return {
        updatedBy: null,
        updatedAt: now,
        ...base,
      };
    case "district_live_overrides":
      return {
        id: base.id ?? randomUUID(),
        severity: "info",
        active: true,
        expiresAt: null,
        createdBy: null,
        createdAt: now,
        updatedAt: now,
        ...base,
      };
    case "autonomous_proposals":
      return {
        id: base.id ?? randomUUID(),
        districtSlug: null,
        entityRef: null,
        severity: "medium",
        proposedPayloadJson: {},
        status: "open",
        reviewedBy: null,
        reviewedAt: null,
        createdAt: now,
        ...base,
      };
    case "cron_runs":
      return {
        id: base.id ?? randomUUID(),
        metricsJson: {},
        errorMessage: null,
        startedAt: now,
        finishedAt: null,
        ...base,
      };
    case "audit_logs":
      return {
        id: base.id ?? randomUUID(),
        adminUserId: null,
        diffJson: {},
        createdAt: now,
        ...base,
      };
  }
}

function findConflictRow(
  table: StoreTableName,
  rows: Record<string, unknown>[],
  candidate: Record<string, unknown>,
  targetCols: string[],
): Record<string, unknown> | undefined {
  if (targetCols.length > 0) {
    return rows.find((existing) =>
      targetCols.every((col) => existing[col] !== undefined && existing[col] === candidate[col]),
    );
  }

  switch (table) {
    case "pricing_packages":
      return rows.find((r) => r.slug === candidate.slug || r.id === candidate.id);
    case "monetization_settings":
      return rows.find((r) => r.key === candidate.key);
    case "admin_users":
      return rows.find((r) => r.email === candidate.email || r.id === candidate.id);
    case "admin_sessions":
      return rows.find((r) => r.tokenHash === candidate.tokenHash || r.id === candidate.id);
    case "boost_campaigns":
      return rows.find((r) => r.trackingCode === candidate.trackingCode || r.id === candidate.id);
    case "placement_events_daily":
      return rows.find(
        (r) => r.campaignId === candidate.campaignId && r.eventDate === candidate.eventDate,
      );
    case "payments":
      if (candidate.gatewayTranId) {
        const gwMatch = rows.find((r) => r.gatewayTranId === candidate.gatewayTranId);
        if (gwMatch) return gwMatch;
      }
      if (
        typeof candidate.trxId === "string" &&
        (candidate.status === "pending" || candidate.status === "verified")
      ) {
        const norm = normalizeTrxId(candidate.trxId);
        return rows.find(
          (r) =>
            typeof r.trxId === "string" &&
            normalizeTrxId(r.trxId) === norm &&
            (r.status === "pending" || r.status === "verified"),
        );
      }
      return rows.find((r) => r.id === candidate.id);
    default:
      return candidate.id ? rows.find((r) => r.id === candidate.id) : undefined;
  }
}

function resolveTargetColumns(target: unknown): string[] {
  if (!target) return [];
  const items = Array.isArray(target) ? target : [target];
  return items.filter(isColumnChunk).map((col) => toCamel(col.name));
}

function resolveSetPatch(
  existing: Record<string, unknown>,
  rawSet: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(rawSet)) {
    if (isSqlChunk(val)) {
      const col = val.queryChunks.filter(isColumnChunk)[0];
      const param = val.queryChunks.filter(isParamChunk)[0];
      const opStr = val.queryChunks
        .filter(isStringChunk)
        .flatMap((c) => c.value)
        .join("");
      if (col && param && opStr.includes("+") && typeof param.value === "number") {
        next[key] = Number(existing[toCamel(col.name)] ?? 0) + param.value;
        continue;
      }
    }
    next[key] = val;
  }
  return next;
}

function cloneRow<T>(row: T): T {
  if (row instanceof Date) {
    return new Date(row.getTime()) as T;
  }
  if (Array.isArray(row)) {
    return row.map((item) => cloneRow(item)) as T;
  }
  if (row && typeof row === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = cloneRow(v);
    }
    return out as T;
  }
  return row;
}

function snapshotStore(data: StoreData): StoreData {
  const copy = {} as StoreData;
  for (const key of VALID_TABLES) {
    copy[key] = (data[key] as unknown[]).map((r) => cloneRow(r)) as never;
  }
  return copy;
}

function createEmptyStore(): StoreData {
  return {
    admin_users: [],
    admin_sessions: [],
    pricing_packages: [],
    partners: [],
    boost_campaigns: [],
    payments: [],
    placement_events_daily: [],
    monetization_settings: [],
    district_live_overrides: [],
    autonomous_proposals: [],
    cron_runs: [],
    audit_logs: [],
  };
}

function makeDbInterface(holder: TestStoreHolder, skipSeedWait = false): DbLike {
  const waitReady = async () => {
    if (!skipSeedWait && holder.seedPromise) {
      await holder.seedPromise;
    }
  };

  const api = {
    select(projection?: Record<string, unknown>) {
      let baseTable: StoreTableName | null = null;
      const joins: Array<{ table: StoreTableName; onExpr: unknown }> = [];
      let whereExpr: unknown = null;
      let orderExprs: unknown[] = [];
      let limitCount: number | null = null;

      const executeSelect = async () => {
        await waitReady();
        if (!baseTable) return [];

        let combos: Array<Partial<Record<StoreTableName, Record<string, unknown>>>> = (
          holder.data[baseTable] as Record<string, unknown>[]
        ).map((row) => ({ [baseTable!]: row }));

        for (const join of joins) {
          const onCond = parseCondition(join.onExpr);
          const nextCombos: typeof combos = [];
          for (const combo of combos) {
            for (const joinRow of holder.data[join.table] as Record<string, unknown>[]) {
              const merged = { ...combo, [join.table]: joinRow };
              if (evaluateCondition(merged, onCond)) {
                nextCombos.push(merged);
              }
            }
          }
          combos = nextCombos;
        }

        if (whereExpr) {
          const whereCond = parseCondition(whereExpr);
          combos = combos.filter((combo) => evaluateCondition(combo, whereCond));
        }

        const orderSpecs = parseOrderSpecs(orderExprs);
        if (orderSpecs.length > 0) {
          combos.sort((a, b) => {
            for (const spec of orderSpecs) {
              const av = toComparable(a[spec.table]?.[spec.column]);
              const bv = toComparable(b[spec.table]?.[spec.column]);
              if (av === bv) continue;
              if (av === null) return spec.dir === "asc" ? -1 : 1;
              if (bv === null) return spec.dir === "asc" ? 1 : -1;
              if (av < bv) return spec.dir === "asc" ? -1 : 1;
              if (av > bv) return spec.dir === "asc" ? 1 : -1;
            }
            return 0;
          });
        }

        if (limitCount !== null) {
          combos = combos.slice(0, limitCount);
        }

        return combos.map((combo) => {
          if (!projection) {
            return cloneRow(combo[baseTable!] ?? {});
          }
          const projected: Record<string, unknown> = {};
          for (const [alias, target] of Object.entries(projection)) {
            const tbl = tryResolveTableName(target);
            if (tbl) {
              projected[alias] = cloneRow(combo[tbl] ?? null);
            } else if (isColumnChunk(target)) {
              const colTable = resolveTableName(target.table);
              projected[alias] = cloneRow(combo[colTable]?.[toCamel(target.name)] ?? null);
            }
          }
          return projected;
        });
      };

      const chain = {
        from(table: unknown) {
          baseTable = resolveTableName(table);
          return chain;
        },
        innerJoin(table: unknown, onExpr: unknown) {
          joins.push({ table: resolveTableName(table), onExpr });
          return chain;
        },
        where(expr: unknown) {
          whereExpr = expr;
          return chain;
        },
        orderBy(...exprs: unknown[]) {
          orderExprs = exprs;
          return chain;
        },
        limit(n: number) {
          limitCount = n;
          return chain;
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return executeSelect().then(onfulfilled, onrejected);
        },
      };
      return chain;
    },

    insert(table: unknown) {
      const tableName = resolveTableName(table);
      let rawValues: Record<string, unknown>[] = [];
      let conflictMode: "error" | "nothing" | "update" = "error";
      let conflictTargetCols: string[] = [];
      let conflictSet: Record<string, unknown> = {};

      const executeInsert = async () => {
        await waitReady();
        const now = new Date();
        const rows = holder.data[tableName] as Record<string, unknown>[];
        const affected: Record<string, unknown>[] = [];

        for (const raw of rawValues) {
          const candidate = applyRowDefaults(tableName, raw, now);
          const existing = findConflictRow(tableName, rows, candidate, conflictTargetCols);
          if (existing) {
            if (conflictMode === "nothing") {
              continue;
            }
            if (conflictMode === "update") {
              Object.assign(existing, resolveSetPatch(existing, conflictSet));
              affected.push(cloneRow(existing));
              continue;
            }
            const err = new Error(`Duplicate key value violates unique constraint on ${tableName}`);
            (err as { code?: string }).code = "23505";
            throw err;
          }
          rows.push(candidate);
          affected.push(cloneRow(candidate));
        }

        return affected;
      };

      const chain = {
        values(input: Record<string, unknown> | Record<string, unknown>[]) {
          rawValues = Array.isArray(input) ? input : [input];
          return chain;
        },
        onConflictDoNothing(opts?: { target?: unknown }) {
          conflictMode = "nothing";
          conflictTargetCols = resolveTargetColumns(opts?.target);
          return chain;
        },
        onConflictDoUpdate(opts: { target: unknown; set: Record<string, unknown> }) {
          conflictMode = "update";
          conflictTargetCols = resolveTargetColumns(opts.target);
          conflictSet = opts.set;
          return chain;
        },
        returning() {
          return executeInsert();
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return executeInsert().then(onfulfilled, onrejected);
        },
      };
      return chain;
    },

    update(table: unknown) {
      const tableName = resolveTableName(table);
      let patch: Record<string, unknown> = {};
      let whereExpr: unknown = null;

      const executeUpdate = async () => {
        await waitReady();
        const cond = whereExpr ? parseCondition(whereExpr) : { kind: "true" as const };
        const updated: Record<string, unknown>[] = [];
        for (const row of holder.data[tableName] as Record<string, unknown>[]) {
          if (evaluateCondition({ [tableName]: row }, cond)) {
            Object.assign(row, resolveSetPatch(row, patch));
            updated.push(cloneRow(row));
          }
        }
        return updated;
      };

      const chain = {
        set(values: Record<string, unknown>) {
          patch = values;
          return chain;
        },
        where(expr: unknown) {
          whereExpr = expr;
          return chain;
        },
        returning() {
          return executeUpdate();
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return executeUpdate().then(onfulfilled, onrejected);
        },
      };
      return chain;
    },

    delete(table: unknown) {
      const tableName = resolveTableName(table);
      let whereExpr: unknown = null;

      const executeDelete = async () => {
        await waitReady();
        const cond = whereExpr ? parseCondition(whereExpr) : { kind: "true" as const };
        const rows = holder.data[tableName] as Record<string, unknown>[];
        const kept: Record<string, unknown>[] = [];
        const deleted: Record<string, unknown>[] = [];
        for (const row of rows) {
          if (evaluateCondition({ [tableName]: row }, cond)) {
            deleted.push(cloneRow(row));
          } else {
            kept.push(row);
          }
        }
        holder.data[tableName] = kept as never;
        return deleted;
      };

      const chain = {
        where(expr: unknown) {
          whereExpr = expr;
          return chain;
        },
        returning() {
          return executeDelete();
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return executeDelete().then(onfulfilled, onrejected);
        },
      };
      return chain;
    },

    async transaction<T>(fn: (tx: DbLike) => Promise<T>): Promise<T> {
      await waitReady();
      const backup = snapshotStore(holder.data);
      try {
        return await fn(makeDbInterface(holder, true));
      } catch (err) {
        holder.data = backup;
        throw err;
      }
    },
  };

  return api as unknown as DbLike;
}

function getOrCreateHolder(): TestStoreHolder {
  const g = globalThis as Record<symbol, TestStoreHolder | undefined>;
  let holder = g[GLOBAL_STORE_KEY];
  if (!holder) {
    holder = {
      data: createEmptyStore(),
      seedPromise: null,
    };
    const seedDb = makeDbInterface(holder, true);
    holder.seedPromise = seedDatabase(seedDb, {
      seedAdmin: true,
      adminEmail: E2E_ADMIN_EMAIL,
      adminPassword: E2E_ADMIN_PASSWORD,
      adminName: "E2E Admin",
    }).then(() => undefined);
    g[GLOBAL_STORE_KEY] = holder;
  }
  return holder;
}

/**
 * Returns the isolated in-memory E2E `DbLike` store ONLY when `isTestStoreEnabled()` is true.
 */
export function getTestStoreDb(): DbLike | null {
  if (!isTestStoreEnabled()) {
    return null;
  }
  const holder = getOrCreateHolder();
  return makeDbInterface(holder);
}
