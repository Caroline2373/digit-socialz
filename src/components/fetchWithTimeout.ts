"use client";

/**
 * Client fetch with a hard timeout (Phase 1/2).
 *
 * A hung request on a slow phone connection previously left
 * checkout/wallet/services spinners running forever with no way
 * out. Every money-adjacent call now aborts after `timeoutMs`
 * (default 15s) and throws a plain-language error the caller can
 * show; callers that move money keep their idempotency key on a
 * timeout so a retry can never double-charge.
 */
export async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError")
      throw new Error(
        "That took too long — check your connection and try again. Nothing was charged twice; if money left your wallet, check My purchases or your wallet history before retrying.",
      );
    throw e;
  } finally {
    window.clearTimeout(timer);
  }
}

/** fetchWithTimeout + JSON body ({} when the body is not JSON). */
export async function fetchJsonWithTimeout<T = any>(
  input: string,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<{ res: Response; data: T }> {
  const res = await fetchWithTimeout(input, init, timeoutMs);
  const data = (await res.json().catch(() => ({}))) as T;
  return { res, data };
}
