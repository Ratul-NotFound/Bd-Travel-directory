import { normalizeTrxId } from "@64places/schema";
import { and, inArray, sql } from "drizzle-orm";
import type { DbLike } from "../client.js";
import { payments, type PaymentRow } from "../schema.js";

/**
 * Finds an existing pending or verified payment matching a normalized bKash/Nagad TrxID.
 */
export async function findActiveOrPendingPaymentByTrxId(
  db: DbLike,
  trxId: string,
): Promise<PaymentRow | null> {
  const normalized = normalizeTrxId(trxId);
  if (!normalized) {
    return null;
  }

  const rows = await db
    .select()
    .from(payments)
    .where(
      and(
        sql`UPPER(TRIM(${payments.trxId})) = ${normalized}`,
        inArray(payments.status, ["pending", "verified"]),
      ),
    );

  const match = rows.find(
    (row) =>
      row.trxId != null &&
      normalizeTrxId(row.trxId) === normalized &&
      (row.status === "pending" || row.status === "verified"),
  );
  return match ?? null;
}
