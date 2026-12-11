export const PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen";
export const FALLBACK_GEMINI_MODEL = "gemini-3.1-flash-lite";

export const GEMINI_RETRY_MODELS = [
  PRIMARY_GEMINI_MODEL,
  FALLBACK_GEMINI_MODEL,
  PRIMARY_GEMINI_MODEL,
  FALLBACK_GEMINI_MODEL,
] as const;

export interface GeminiErrorClassification {
  status: string | number;
  isRateLimit: boolean;
  isAuthOrKeyError: boolean;
  isTimeout: boolean;
  isRetryable: boolean;
  userMessage: string;
}

export function classifyGeminiError(
  error: any,
  sentAnyChunk: boolean,
  clientClosed: boolean
): GeminiErrorClassification {
  const status = error?.status ?? error?.code ?? "UNKNOWN";
  const msg = String(error?.message || "");
  const upperMsg = msg.toUpperCase();
  const statusStr = String(status).toUpperCase();

  const isAuthOrKeyError =
    status === 403 ||
    statusStr === "PERMISSION_DENIED" ||
    upperMsg.includes("PERMISSION_DENIED") ||
    upperMsg.includes("API_KEY_INVALID") ||
    upperMsg.includes("API KEY NOT VALID") ||
    upperMsg.includes("ACCESS_TOKEN_SCOPE_INSUFFICIENT");

  const isRateLimit =
    !isAuthOrKeyError &&
    (status === 429 ||
      status === 503 ||
      statusStr === "RESOURCE_EXHAUSTED" ||
      statusStr === "UNAVAILABLE" ||
      upperMsg.includes("429") ||
      upperMsg.includes("503") ||
      upperMsg.includes("RESOURCE_EXHAUSTED") ||
      upperMsg.includes("UNAVAILABLE") ||
      upperMsg.includes("HIGH DEMAND") ||
      upperMsg.includes("OVERLOADED"));

  const isTimeout = error?.name === "AbortError" || upperMsg.includes("TIMEOUT") || upperMsg.includes("ETIMEDOUT");

  const isTransientNetworkOrEmpty =
    status === 500 ||
    status === 502 ||
    status === 504 ||
    status === 404 ||
    statusStr === "NOT_FOUND" ||
    statusStr === "INTERNAL" ||
    upperMsg.includes("NOT_FOUND") ||
    upperMsg.includes("EMPTY RESPONSE") ||
    upperMsg.includes("ECONNRESET") ||
    upperMsg.includes("FETCH FAILED");

  const isRetryable =
    !sentAnyChunk &&
    !clientClosed &&
    !isAuthOrKeyError &&
    (isRateLimit || isTransientNetworkOrEmpty || isTimeout);

  let userMessage = "Failed to generate sleep plan. Please try again.";
  if (isAuthOrKeyError) {
    userMessage =
      "AI service authentication failed on the server. Please verify the Gemini API key configuration.";
  } else if (isRateLimit) {
    userMessage =
      "Our AI is currently experiencing very high demand. Please wait a few moments and try again.";
  } else if (isTimeout) {
    userMessage = "The sleep plan request timed out. Please try again.";
  }

  return {
    status,
    isRateLimit,
    isAuthOrKeyError,
    isTimeout,
    isRetryable,
    userMessage,
  };
}

export function computeRetryDelayMs(attemptIndex: number, isRateLimit: boolean, jitterMs = 0): number {
  const clampedAttempt = Math.max(1, attemptIndex);
  const base = isRateLimit ? 1200 * Math.pow(2, clampedAttempt - 1) : 600 * clampedAttempt;
  return Math.min(base + Math.max(0, Math.min(jitterMs, 500)), 6000);
}
