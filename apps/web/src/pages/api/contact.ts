import type { APIRoute } from "astro";
import { jsonResponse } from "../../../../../functions/api/_shared.js";
import { prepareSsrSubmission, type SsrSubmissionEnv } from "../../lib/ssr-submission.js";

export const prerender = false;

export interface ContactRouteDeps {
  env?: SsrSubmissionEnv;
}

/**
 * Handles `POST /api/contact` in Astro SSR with shared validation, rate limiting, and Turnstile.
 */
export async function handleContactPost(
  request: Request,
  deps: ContactRouteDeps = {},
): Promise<Response> {
  const prepared = await prepareSsrSubmission(request, "contact", deps.env);
  if (!prepared.ok) {
    return prepared.response;
  }

  return jsonResponse(
    {
      ok: true,
      id: prepared.id,
      kind: "contact",
      stored: false,
    },
    201,
  );
}

export const POST: APIRoute = async ({ request }) => handleContactPost(request);

export const ALL: APIRoute = async ({ request }) => handleContactPost(request);
