import { autonomousProposals, type DbLike } from "@64places/db";
import type { APIRoute } from "astro";
import { jsonResponse } from "../../../../../functions/api/_shared.js";
import { withTimeout } from "../../lib/db-timeout.js";
import { getRuntimeDb } from "../../lib/runtime-db.js";
import { prepareSsrSubmission, type SsrSubmissionEnv } from "../../lib/ssr-submission.js";

export const prerender = false;

const REPORT_DB_TIMEOUT_MS = 3000;

export interface ReportRouteDeps {
  getDb?: () => DbLike | null;
  env?: SsrSubmissionEnv;
  timeoutMs?: number;
}

/**
 * Handles `POST /api/report` in Astro SSR, persisting reports into `autonomous_proposals`
 * when Neon `getDb()` is active while failing open on DB outage or timeout.
 */
export async function handleReportPost(
  request: Request,
  deps: ReportRouteDeps = {},
): Promise<Response> {
  const prepared = await prepareSsrSubmission(request, "report", deps.env);
  if (!prepared.ok) {
    return prepared.response;
  }

  const { id, createdAt, data } = prepared;
  const resolveDb = deps.getDb ?? getRuntimeDb;
  const timeoutMs = deps.timeoutMs ?? REPORT_DB_TIMEOUT_MS;

  let stored = false;
  let db: DbLike | null = null;
  try {
    db = resolveDb();
  } catch {
    db = null;
  }

  if (db) {
    const title = data.district
      ? `User report (${data.topic}) — ${data.district}`
      : `User report (${data.topic})`;

    try {
      await withTimeout(
        db.insert(autonomousProposals).values({
          source: "user_report",
          districtSlug: data.district ?? null,
          entityRef: data.route ?? null,
          severity: "medium",
          title,
          summary: data.message,
          proposedPayloadJson: {
            submissionId: id,
            topic: data.topic,
            district: data.district ?? null,
            route: data.route ?? null,
            reporterName: data.name,
            reporterEmail: data.email,
            message: data.message,
            createdAt,
          },
          status: "open",
        }),
        timeoutMs,
      );
      stored = true;
    } catch {
      // Fail open: DB timeout or transient outage never breaks public report submissions.
      stored = false;
    }
  }

  return jsonResponse(
    {
      ok: true,
      id,
      kind: "report",
      stored,
    },
    201,
  );
}

export const POST: APIRoute = async ({ request }) => handleReportPost(request);

export const ALL: APIRoute = async ({ request }) => handleReportPost(request);
