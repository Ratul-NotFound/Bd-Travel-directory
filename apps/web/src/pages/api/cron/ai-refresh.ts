import process from "node:process";
import {
  listOpenProposalsForAiRefresh,
  recordCronRun,
  upsertOpenProposal,
  type AutonomousProposalRow,
  type CronRunStatus,
  type CronTriggerSource,
  type DbLike,
  type ProposalSeverity,
} from "@64places/db";
import { DistrictLiveOverrideInputSchema } from "@64places/schema";
import type { APIRoute } from "astro";
import { cronJsonResponse, verifyCronAuthorization } from "../../../lib/cron-auth.js";
import { resolveDbSafely, resolveTriggerSource } from "../../../lib/freshness-worker.js";
import { getRuntimeDb } from "../../../lib/runtime-db.js";

export const prerender = false;

const DEFAULT_GEMINI_MODEL = "gemini-2.0-flash";
const DEFAULT_MAX_TICKETS = 5;
const DEFAULT_GEMINI_TIMEOUT_MS = 10_000;
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export interface ExecuteAiRefreshOptions {
  geminiApiKey?: string;
  geminiModel?: string;
  now?: Date;
  triggerSource?: CronTriggerSource;
  fetchImpl?: typeof fetch;
  maxTickets?: number;
  timeoutMs?: number;
}

export interface AiRefreshResult {
  skipped: boolean;
  reason?: "GEMINI_API_KEY_NOT_SET";
  status: CronRunStatus;
  processedTickets: number;
  draftsCreated: number;
  invalidDrafts: number;
  errors: number;
}

export interface CronAiRefreshDeps extends ExecuteAiRefreshOptions {
  cronSecret?: string;
  getDb?: () => DbLike | null;
  runAiRefresh?: (db: DbLike, options?: ExecuteAiRefreshOptions) => Promise<AiRefreshResult>;
}

function buildGeminiOverridePrompt(ticket: AutonomousProposalRow): string {
  return [
    "You are an editorial assistant for CholoBangla (Bangladesh 64-district travel guide).",
    "Convert the following open field ticket into a JSON object matching this exact schema:",
    JSON.stringify({
      districtSlug: ticket.districtSlug ?? "dhaka",
      overrideType: "advisory | fare_update | seasonal_notice | permit_alert",
      titleEn: "Short English title (<= 160 chars)",
      titleBn: "সংক্ষিপ্ত বাংলা শিরোনাম (<= 160 chars)",
      bodyEn: "Concise verified-style notice in English (<= 1000 chars)",
      bodyBn: "বাংলায় সংক্ষিপ্ত নির্দেশনা (<= 1000 chars)",
      severity: "info | warning | critical",
      active: true,
      expiresAt: "YYYY-MM-DD or null",
    }),
    "Return strictly valid JSON only, with no markdown fences or commentary.",
    `Ticket source: ${ticket.source}`,
    `Ticket districtSlug: ${ticket.districtSlug ?? "unknown"}`,
    `Ticket title: ${ticket.title}`,
    `Ticket summary: ${ticket.summary}`,
    `Ticket payload: ${JSON.stringify(ticket.proposedPayloadJson ?? {})}`,
  ].join("\n");
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("```")) {
    return trimmed;
  }
  return trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function extractGeminiCandidateText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return null;
  }
  const first = candidates[0] as { content?: { parts?: Array<{ text?: unknown }> } };
  const text = first?.content?.parts?.[0]?.text;
  return typeof text === "string" ? text : null;
}

async function callGeminiWithTimeout(
  endpoint: string,
  apiKey: string,
  prompt: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const controller = new AbortController();
  let timerId: ReturnType<typeof setTimeout> | undefined;

  try {
    return await new Promise<Response>((resolve, reject) => {
      const onAbort = () => {
        reject(new Error(`Gemini request timed out after ${timeoutMs}ms`));
      };
      controller.signal.addEventListener("abort", onAbort, { once: true });
      timerId = setTimeout(() => {
        controller.abort();
      }, timeoutMs);

      Promise.resolve(
        fetchImpl(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.2,
            },
          }),
          signal: controller.signal,
        }),
      )
        .then((res) => {
          controller.signal.removeEventListener("abort", onAbort);
          resolve(res);
        })
        .catch((err) => {
          controller.signal.removeEventListener("abort", onAbort);
          reject(err);
        });
    });
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }
}

/**
 * Guarded AI Update Drafter: skips cleanly at $0 when `GEMINI_API_KEY` is unset; otherwise
 * drafts `DistrictLiveOverrideInputSchema`-validated proposals into `autonomous_proposals`
 * (`source = "ai_drafter"`, `status = "open"`) without ever bypassing Admin approval.
 */
export async function executeAiRefresh(
  db: DbLike,
  options: ExecuteAiRefreshOptions = {},
): Promise<AiRefreshResult> {
  const triggerSource: CronTriggerSource = options.triggerSource ?? "vercel_cron";
  const startedAt = new Date();
  const rawKey =
    options.geminiApiKey !== undefined ? options.geminiApiKey : process.env.GEMINI_API_KEY;
  const apiKey = rawKey?.trim() ?? "";

  if (!apiKey) {
    await recordCronRun(db, {
      jobName: "ai-refresh",
      triggerSource,
      status: "success",
      metricsJson: {
        skipped: true,
        reason: "GEMINI_API_KEY_NOT_SET",
      },
      errorMessage: null,
      startedAt,
      finishedAt: new Date(),
    });
    return {
      skipped: true,
      reason: "GEMINI_API_KEY_NOT_SET",
      status: "success",
      processedTickets: 0,
      draftsCreated: 0,
      invalidDrafts: 0,
      errors: 0,
    };
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const model = (options.geminiModel ?? process.env.GEMINI_MODEL)?.trim() || DEFAULT_GEMINI_MODEL;
  const maxTickets = Math.max(
    1,
    Math.min(20, Math.floor(options.maxTickets ?? DEFAULT_MAX_TICKETS)),
  );
  const timeoutMs =
    Number.isFinite(options.timeoutMs) && (options.timeoutMs ?? 0) > 0
      ? Math.floor(options.timeoutMs!)
      : DEFAULT_GEMINI_TIMEOUT_MS;
  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

  let processedTickets = 0;
  let draftsCreated = 0;
  let invalidDrafts = 0;
  let errors = 0;

  try {
    const tickets = await listOpenProposalsForAiRefresh(db, maxTickets);

    for (const ticket of tickets) {
      processedTickets += 1;

      let response: Response;
      try {
        response = await callGeminiWithTimeout(
          endpoint,
          apiKey,
          buildGeminiOverridePrompt(ticket),
          timeoutMs,
          fetchImpl,
        );
      } catch {
        errors += 1;
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        errors += 1;
        continue;
      }

      let rawBody: unknown;
      try {
        rawBody = await response.json();
      } catch {
        invalidDrafts += 1;
        continue;
      }

      const candidateText = extractGeminiCandidateText(rawBody);
      if (!candidateText) {
        invalidDrafts += 1;
        continue;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(stripJsonCodeFences(candidateText));
      } catch {
        invalidDrafts += 1;
        continue;
      }

      const validated = DistrictLiveOverrideInputSchema.safeParse(parsedJson);
      if (!validated.success) {
        invalidDrafts += 1;
        continue;
      }

      const severity: ProposalSeverity =
        ticket.severity === "high" || ticket.severity === "medium" || ticket.severity === "low"
          ? ticket.severity
          : "medium";

      await upsertOpenProposal(db, {
        source: "ai_drafter",
        districtSlug: validated.data.districtSlug,
        entityRef: `ai-draft:${ticket.id}`,
        severity,
        title: `AI Draft: ${validated.data.titleEn}`,
        summary: `Drafted ${validated.data.overrideType} override for ${validated.data.districtSlug} from ${ticket.source} (${ticket.id}).`,
        proposedPayloadJson: {
          ...validated.data,
          sourceProposalId: ticket.id,
          sourceProposalType: ticket.source,
        },
      });
      draftsCreated += 1;
    }

    const status: CronRunStatus = invalidDrafts > 0 || errors > 0 ? "partial" : "success";
    const errorMessage =
      status === "partial" ? `${invalidDrafts} invalid draft(s), ${errors} error(s)` : null;

    await recordCronRun(db, {
      jobName: "ai-refresh",
      triggerSource,
      status,
      metricsJson: {
        processedTickets,
        draftsCreated,
        invalidDrafts,
        errors,
      },
      errorMessage,
      startedAt,
      finishedAt: new Date(),
    });

    return {
      skipped: false,
      status,
      processedTickets,
      draftsCreated,
      invalidDrafts,
      errors,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    try {
      await recordCronRun(db, {
        jobName: "ai-refresh",
        triggerSource,
        status: "failed",
        metricsJson: {
          processedTickets,
          draftsCreated,
          invalidDrafts,
          errors,
        },
        errorMessage,
        startedAt,
        finishedAt: new Date(),
      });
    } catch {
      // Preserve primary failure if telemetry insert fails
    }
    throw error;
  }
}

/**
 * Guarded handler for `GET`/`POST /api/cron/ai-refresh`.
 * Enforces constant-time `CRON_SECRET` Bearer auth and queues schema-validated AI drafts into
 * `autonomous_proposals` (never bypassing Admin review).
 */
export async function handleCronAiRefresh(
  request: Request,
  deps: CronAiRefreshDeps = {},
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") {
    return cronJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed." },
      405,
      { Allow: "GET, POST" },
    );
  }

  if (!verifyCronAuthorization(request, deps.cronSecret)) {
    return cronJsonResponse({ ok: false, code: "UNAUTHORIZED", message: "Unauthorized." }, 401);
  }

  const db = resolveDbSafely(deps.getDb ?? getRuntimeDb);
  if (!db) {
    return cronJsonResponse(
      { ok: false, code: "DB_UNAVAILABLE", message: "Database is not configured." },
      503,
    );
  }

  const triggerSource = resolveTriggerSource(request, deps.triggerSource);
  const runAiRefresh = deps.runAiRefresh ?? executeAiRefresh;

  try {
    const result = await runAiRefresh(db, {
      geminiApiKey: deps.geminiApiKey,
      geminiModel: deps.geminiModel,
      now: deps.now,
      triggerSource,
      fetchImpl: deps.fetchImpl,
      maxTickets: deps.maxTickets,
      timeoutMs: deps.timeoutMs,
    });
    return cronJsonResponse(
      {
        ok: true,
        job: "ai-refresh",
        triggerSource,
        ...result,
      },
      200,
    );
  } catch {
    return cronJsonResponse(
      { ok: false, code: "AI_REFRESH_FAILED", message: "AI refresh drafter failed." },
      500,
    );
  }
}

export const GET: APIRoute = async ({ request }) => handleCronAiRefresh(request);

export const POST: APIRoute = async ({ request }) => handleCronAiRefresh(request);

export const ALL: APIRoute = async ({ request }) => handleCronAiRefresh(request);
