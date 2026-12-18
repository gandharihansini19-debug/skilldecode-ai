import { GoogleGenAI, ApiError } from '@google/genai';
import { ANALYSIS_RESPONSE_SCHEMA, buildAnalysisPrompt } from './schema.js';
import { InvalidAIResponseError, validateAndNormalizeAnalysis } from './validator.js';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';
export const DEFAULT_REQUEST_TIMEOUT_MS = 30000;
const PLACEHOLDER_KEY = 'your_gemini_api_key_here';

export class GeminiServiceError extends Error {
  constructor(message, statusCode = 500, code = 'AI_SERVICE_ERROR') {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function getApiKey() {
  return (process.env.GEMINI_API_KEY || '').trim();
}

export function getConfiguredModel() {
  return (process.env.GEMINI_MODEL || '').trim() || DEFAULT_GEMINI_MODEL;
}

export function getConfiguredTimeoutMs() {
  const parsed = Number(process.env.GEMINI_TIMEOUT_MS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_REQUEST_TIMEOUT_MS;
}

export function isApiKeyConfigured() {
  const key = getApiKey();
  return key.length > 0 && key !== PLACEHOLDER_KEY;
}

/**
 * Redacts any API key-like tokens before logging error text.
 */
function sanitizeForLog(text) {
  if (typeof text !== 'string') return '';
  let sanitized = text.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_API_KEY]');
  const activeKey = getApiKey();
  if (activeKey && activeKey.length > 6) {
    sanitized = sanitized.split(activeKey).join('[REDACTED_API_KEY]');
  }
  return sanitized;
}

/**
 * Extracts structured message/status details from @google/genai ApiError payloads.
 */
export function extractProviderErrorDetails(error) {
  const rawMessage = typeof error?.message === 'string' ? error.message.trim() : '';
  let parsedMessage = rawMessage;
  let providerStatus = error?.statusText || null;

  if (rawMessage.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage);
      const inner = parsed?.error || parsed;
      if (typeof inner?.message === 'string' && inner.message.trim()) {
        parsedMessage = inner.message.trim();
      }
      if (typeof inner?.status === 'string') {
        providerStatus = inner.status;
      }
    } catch {
      // Keep rawMessage when not valid JSON
    }
  }

  return {
    message: sanitizeForLog(parsedMessage),
    providerStatus,
  };
}

function logGeminiError(error, model) {
  if (error instanceof GeminiServiceError) return;
  const status = typeof error?.status === 'number' ? error.status : null;
  const { message, providerStatus } = extractProviderErrorDetails(error);
  console.error('[SkillDecode AI][Gemini Error]', {
    model,
    name: error?.name || 'Error',
    status,
    providerStatus,
    code: error?.code || null,
    message: message || 'Unknown error',
    cause: error?.cause?.message ? sanitizeForLog(error.cause.message) : null,
  });
}

/**
 * Strips optional markdown code fences before parsing JSON.
 */
export function parseJsonSafely(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new InvalidAIResponseError('Gemini returned an empty response.');
  }

  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    throw new InvalidAIResponseError('Gemini returned invalid JSON that could not be parsed.');
  }
}

function mapProviderError(error, model) {
  if (error instanceof GeminiServiceError) return error;
  if (error instanceof InvalidAIResponseError) {
    return new GeminiServiceError(
      `AI response validation failed: ${error.message} Please try analyzing again.`,
      502,
      'INVALID_AI_RESPONSE'
    );
  }

  const { message: providerMessage } = extractProviderErrorDetails(error);

  if (error instanceof ApiError || (error && typeof error.status === 'number')) {
    const status = error.status;
    if (status === 400) {
      return new GeminiServiceError(
        providerMessage
          ? `Gemini rejected the request: ${providerMessage}`
          : 'Gemini rejected the request. Please check your job description input or model configuration.',
        400,
        'GEMINI_BAD_REQUEST'
      );
    }
    if (status === 401 || status === 403) {
      return new GeminiServiceError(
        'Your GEMINI_API_KEY appears invalid or lacks permission. Please verify it in Google AI Studio and update your .env file.',
        401,
        'GEMINI_AUTH_ERROR'
      );
    }
    if (status === 404) {
      return new GeminiServiceError(
        `Configured Gemini model "${model}" was not found or is unavailable (${providerMessage || '404 Not Found'}). Update GEMINI_MODEL in .env (for example, gemini-3.1-flash-lite) and restart the server.`,
        404,
        'GEMINI_MODEL_NOT_FOUND'
      );
    }
    if (status === 429) {
      return new GeminiServiceError(
        'Gemini API rate limit or quota reached. Please wait a moment and try again.',
        429,
        'GEMINI_RATE_LIMIT'
      );
    }
    if (status >= 400 && status < 500) {
      return new GeminiServiceError(
        providerMessage
          ? `Gemini API error (${status}): ${providerMessage}`
          : `Gemini API rejected the request (HTTP ${status}).`,
        status,
        'GEMINI_CLIENT_ERROR'
      );
    }
    if (status >= 500) {
      return new GeminiServiceError(
        providerMessage
          ? `Google Gemini service is temporarily unavailable: ${providerMessage}`
          : 'Google Gemini service is temporarily unavailable. Please try again shortly.',
        503,
        'GEMINI_UPSTREAM_ERROR'
      );
    }
  }

  const msg = error?.message || '';
  if (
    error?.name === 'AbortError' ||
    error?.name === 'APIConnectionTimeoutError' ||
    error?.code === 'GEMINI_TIMEOUT' ||
    /timed out|timeout|aborted/i.test(msg)
  ) {
    return new GeminiServiceError(
      'The AI analysis request timed out. Please try again in a moment.',
      504,
      'GEMINI_TIMEOUT'
    );
  }

  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network/i.test(msg)) {
    return new GeminiServiceError(
      'Network error while connecting to Google Gemini API. Check your internet connection and try again.',
      503,
      'NETWORK_ERROR'
    );
  }

  return new GeminiServiceError(
    providerMessage
      ? `Failed to analyze job description with Gemini AI: ${providerMessage}`
      : 'Failed to analyze job description with Gemini AI. Please try again.',
    500,
    'AI_ANALYSIS_FAILED'
  );
}

/**
 * Analyzes a job or internship description using a single Google Gemini API request
 * with a bounded request timeout. Accepts optional client/timeoutMs overrides for testing.
 */
export async function analyzeJobDescription(
  jobDescription,
  { client, timeoutMs = getConfiguredTimeoutMs() } = {}
) {
  const apiKey = getApiKey();
  if (!client && (!apiKey || apiKey === PLACEHOLDER_KEY)) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server. Add your Google AI Studio key to the .env file and restart the server.',
      503,
      'MISSING_API_KEY'
    );
  }

  const model = getConfiguredModel();
  const ai = client || new GoogleGenAI({ apiKey });
  const controller = new AbortController();
  let timeoutId = null;
  const startedAt = Date.now();

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      const timeoutErr = new GeminiServiceError(
        `The AI analysis timed out after ${Math.round(timeoutMs / 1000)} seconds. Please try again.`,
        504,
        'GEMINI_TIMEOUT'
      );
      reject(timeoutErr);
    }, timeoutMs);
  });

  try {
    const generatePromise = ai.models.generateContent({
      model,
      contents: buildAnalysisPrompt(jobDescription),
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: ANALYSIS_RESPONSE_SCHEMA,
        temperature: 0.2,
        abortSignal: controller.signal,
        httpOptions: { timeout: timeoutMs },
      },
    });

    const response = await Promise.race([generatePromise, timeoutPromise]);

    const rawText = typeof response?.text === 'string' ? response.text : '';
    const parsed = parseJsonSafely(rawText);
    const analysis = validateAndNormalizeAnalysis(parsed);
    const durationMs = Date.now() - startedAt;

    console.info(`[SkillDecode AI][Gemini OK] model=${model} durationMs=${durationMs}`);

    return {
      analysis,
      metadata: {
        model,
        durationMs,
        analyzedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    logGeminiError(error, model);
    throw mapProviderError(error, model);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
