import { handleSubmission, type PagesContext, type WorkerEnvBase } from "./_shared.js";

/**
 * Cloudflare Pages Function handler for `POST /api/report`.
 */
export function onRequest(context: PagesContext<WorkerEnvBase>): Promise<Response> {
  return handleSubmission(context, { kind: "report" });
}

export const onRequestPost = onRequest;
