import process from "node:process";

const DEFAULT_SSLCOMMERZ_TIMEOUT_MS = 8000;

export interface SslcommerzConfig {
  storeId?: string;
  storePassword?: string;
  sandbox?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface InitiateSslcommerzParams {
  tranId: string;
  amountBdt: number;
  productName: string;
  productCategory?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  customerAddress?: string;
  customerCity?: string;
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl: string;
}

export type InitiateSslcommerzResult =
  | {
      ok: true;
      gatewayPageUrl: string;
      sessionKey: string | null;
      raw: Record<string, unknown>;
    }
  | {
      ok: false;
      error: string;
      raw?: Record<string, unknown>;
    };

export interface SslcommerzValidationResult {
  valid: boolean;
  status: string;
  amountBdt: number | null;
  currency: string | null;
  tranId: string | null;
  raw: Record<string, unknown>;
}

interface ResolvedSslcommerzConfig {
  storeId: string;
  storePassword: string;
  sandbox: boolean;
  baseUrl: string;
  timeoutMs: number;
  fetchImpl: typeof fetch;
}

function resolveSslcommerzConfig(
  config?: SslcommerzConfig,
  fetchImplOverride?: typeof fetch,
): ResolvedSslcommerzConfig {
  const storeId = config?.storeId?.trim() ?? process.env.SSLCOMMERZ_STORE_ID?.trim() ?? "";
  const storePassword =
    config?.storePassword?.trim() ?? process.env.SSLCOMMERZ_STORE_PASSWORD?.trim() ?? "";
  const sandbox = config?.sandbox ?? process.env.SSLCOMMERZ_SANDBOX?.trim() === "true";
  const baseUrl = sandbox ? "https://sandbox.sslcommerz.com" : "https://securepay.sslcommerz.com";

  return {
    storeId,
    storePassword,
    sandbox,
    baseUrl,
    timeoutMs: config?.timeoutMs ?? DEFAULT_SSLCOMMERZ_TIMEOUT_MS,
    fetchImpl: fetchImplOverride ?? config?.fetchImpl ?? fetch,
  };
}

/**
 * Validates that a gateway checkout redirect URL uses HTTPS and belongs strictly to `sslcommerz.com`.
 */
export function isSafeSslcommerzRedirectUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const hostname = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === "https:" &&
      (hostname === "sslcommerz.com" || hostname.endsWith(".sslcommerz.com"))
    );
  } catch {
    return false;
  }
}

/**
 * Returns true when both `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD` are configured.
 */
export function isSslcommerzConfigured(config?: SslcommerzConfig): boolean {
  const resolved = resolveSslcommerzConfig(config);
  return resolved.storeId.length > 0 && resolved.storePassword.length > 0;
}

async function fetchWithAbort(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timerId);
  }
}

function asPlainObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Initiates a hosted SSLCommerz v4 checkout session and returns the `GatewayPageURL` redirect.
 */
export async function initiateSslcommerzSession(
  params: InitiateSslcommerzParams,
  config?: SslcommerzConfig,
  fetchImpl?: typeof fetch,
): Promise<InitiateSslcommerzResult> {
  const resolved = resolveSslcommerzConfig(config, fetchImpl);
  if (!resolved.storeId || !resolved.storePassword) {
    return { ok: false, error: "SSLCommerz credentials are not configured" };
  }

  const form = new URLSearchParams({
    store_id: resolved.storeId,
    store_passwd: resolved.storePassword,
    total_amount: String(params.amountBdt),
    currency: "BDT",
    tran_id: params.tranId,
    success_url: params.successUrl,
    fail_url: params.failUrl,
    cancel_url: params.cancelUrl,
    ipn_url: params.ipnUrl,
    shipping_method: "NO",
    product_name: params.productName,
    product_category: params.productCategory ?? "Travel Promotion",
    product_profile: "non-physical-goods",
    cus_name: params.customerName,
    cus_email: params.customerEmail?.trim() || "merchant@cholobangla.com",
    cus_add1: params.customerAddress?.trim() || "Bangladesh",
    cus_city: params.customerCity?.trim() || "Dhaka",
    cus_country: "Bangladesh",
    cus_phone: params.customerPhone,
  });

  try {
    const res = await fetchWithAbort(
      resolved.fetchImpl,
      `${resolved.baseUrl}/gwprocess/v4/api.php`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      },
      resolved.timeoutMs,
    );

    const json = asPlainObject(await res.json().catch(() => ({})));
    const status = typeof json.status === "string" ? json.status.trim().toUpperCase() : "";
    const gatewayPageUrl =
      typeof json.GatewayPageURL === "string" ? json.GatewayPageURL.trim() : "";

    if (!res.ok || status !== "SUCCESS" || !gatewayPageUrl) {
      const reason =
        typeof json.failedreason === "string" && json.failedreason.trim()
          ? json.failedreason.trim()
          : `Gateway session initialization failed (HTTP ${res.status})`;
      return { ok: false, error: reason, raw: json };
    }

    if (!isSafeSslcommerzRedirectUrl(gatewayPageUrl)) {
      return { ok: false, error: "Gateway returned an untrusted redirect URL", raw: json };
    }

    const sessionKey =
      typeof json.sessionkey === "string" && json.sessionkey.trim() ? json.sessionkey.trim() : null;

    return {
      ok: true,
      gatewayPageUrl,
      sessionKey,
      raw: json,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "SSLCommerz session request failed",
    };
  }
}

/**
 * Validates an SSLCommerz IPN `val_id` server-to-server against the Order Validation API,
 * requiring `(status === "VALID" || status === "VALIDATED") && currency === "BDT"`.
 */
export async function validateSslcommerzTransaction(
  valId: string,
  config?: SslcommerzConfig,
  fetchImpl?: typeof fetch,
): Promise<SslcommerzValidationResult> {
  const cleanValId = valId.trim();
  const resolved = resolveSslcommerzConfig(config, fetchImpl);

  if (!cleanValId) {
    return {
      valid: false,
      status: "INVALID",
      amountBdt: null,
      currency: null,
      tranId: null,
      raw: {},
    };
  }

  if (!resolved.storeId || !resolved.storePassword) {
    return {
      valid: false,
      status: "UNCONFIGURED",
      amountBdt: null,
      currency: null,
      tranId: null,
      raw: {},
    };
  }

  const query = new URLSearchParams({
    val_id: cleanValId,
    store_id: resolved.storeId,
    store_passwd: resolved.storePassword,
    format: "json",
  });

  try {
    const res = await fetchWithAbort(
      resolved.fetchImpl,
      `${resolved.baseUrl}/validator/api/validationserverAPI.php?${query.toString()}`,
      { method: "GET" },
      resolved.timeoutMs,
    );

    const raw = asPlainObject(await res.json().catch(() => ({})));
    const status =
      typeof raw.status === "string" && raw.status.trim()
        ? raw.status.trim().toUpperCase()
        : "UNKNOWN";

    const rawCurrency =
      typeof raw.currency === "string"
        ? raw.currency
        : typeof raw.currency_type === "string"
          ? raw.currency_type
          : null;
    const currency = rawCurrency?.trim() ? rawCurrency.trim().toUpperCase() : null;

    const parsedAmount =
      typeof raw.amount === "number"
        ? raw.amount
        : typeof raw.amount === "string" && raw.amount.trim() !== ""
          ? Number(raw.amount.trim())
          : Number.NaN;
    const amountBdt = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : null;

    const tranId =
      typeof raw.tran_id === "string" && raw.tran_id.trim() ? raw.tran_id.trim() : null;

    const valid =
      res.ok &&
      (status === "VALID" || status === "VALIDATED") &&
      currency === "BDT" &&
      amountBdt !== null &&
      tranId !== null;

    return {
      valid,
      status,
      amountBdt,
      currency,
      tranId,
      raw,
    };
  } catch {
    return {
      valid: false,
      status: "NETWORK_ERROR",
      amountBdt: null,
      currency: null,
      tranId: null,
      raw: {},
    };
  }
}
