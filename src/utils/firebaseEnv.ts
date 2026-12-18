export type AppEnvironment = 'development' | 'staging' | 'production';

export interface PublicFirebaseConfig {
  appEnv: AppEnvironment;
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
  authDomain: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

declare global {
  interface Window {
    __LULLABY_FIREBASE_CONFIG__?: PublicFirebaseConfig;
  }
}

const BLOCKED_PROD_PROJECT_FP = '9dac966a:7dc3605c:b30f189b';
const BLOCKED_PROD_DATABASE_FP = '287d82c9:a3b909c9:64f1d766';
const BLOCKED_PROD_AUTHDOMAIN_FP = '7acf1b47:60041871:bcd9d0da';

function identifierFingerprint(value: string): string {
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 5381 >>> 0;
  let h3 = 0 >>> 0;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (((h2 << 5) + h2) ^ c) >>> 0;
    h3 = (c + (h3 << 6) + (h3 << 16) - h3) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}:${h2.toString(16).padStart(8, '0')}:${h3.toString(16).padStart(8, '0')}`;
}

const VALID_APP_ENVS: ReadonlySet<AppEnvironment> = new Set([
  'development',
  'staging',
  'production',
]);

function trimNonEmpty(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

export function resolveAppEnvironment(
  env: Record<string, string | undefined>
): AppEnvironment {
  const rawAppEnv = trimNonEmpty(env.APP_ENV).toLowerCase();
  if (rawAppEnv) {
    if (VALID_APP_ENVS.has(rawAppEnv as AppEnvironment)) {
      return rawAppEnv as AppEnvironment;
    }
    throw new Error(
      `Invalid APP_ENV "${rawAppEnv}". Expected "development", "staging", or "production".`
    );
  }

  const nodeEnv = trimNonEmpty(env.NODE_ENV).toLowerCase();
  return nodeEnv === 'production' ? 'production' : 'development';
}

export function validatePublicFirebaseConfig(
  raw: unknown,
  expectedEnv?: AppEnvironment
): { ok: true; config: PublicFirebaseConfig } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Firebase configuration must be a JSON object.' };
  }

  const obj = raw as Record<string, unknown>;
  const rawEnv = trimNonEmpty(obj.appEnv).toLowerCase();
  if (rawEnv && !VALID_APP_ENVS.has(rawEnv as AppEnvironment)) {
    return { ok: false, error: `Unsupported appEnv "${rawEnv}" in Firebase configuration.` };
  }
  if (expectedEnv && rawEnv && rawEnv !== expectedEnv) {
    return {
      ok: false,
      error: `Firebase configuration appEnv "${rawEnv}" does not match expected environment "${expectedEnv}".`,
    };
  }

  const appEnv: AppEnvironment = (rawEnv as AppEnvironment) || expectedEnv || 'development';
  const projectId = trimNonEmpty(obj.projectId);
  const firestoreDatabaseId = trimNonEmpty(obj.firestoreDatabaseId);
  const apiKey = trimNonEmpty(obj.apiKey);
  const authDomain = trimNonEmpty(obj.authDomain);
  const appId = trimNonEmpty(obj.appId);

  const missing: string[] = [];
  if (!projectId || projectId === 'remixed-project-id') {
    missing.push('projectId (FIREBASE_PROJECT_ID)');
  }
  if (!firestoreDatabaseId) {
    missing.push('firestoreDatabaseId (FIREBASE_DATABASE_ID)');
  }
  if (!apiKey) {
    missing.push('apiKey (FIREBASE_API_KEY)');
  }
  if (!authDomain) {
    missing.push('authDomain (FIREBASE_AUTH_DOMAIN)');
  }
  if (!appId) {
    missing.push('appId (FIREBASE_APP_ID)');
  }

  if (missing.length > 0) {
    return {
      ok: false,
      error: `[${appEnv}] Missing or invalid required Firebase configuration field(s): ${missing.join(', ')}.`,
    };
  }

  if (appEnv !== 'production') {
    const blocked: string[] = [];
    if (identifierFingerprint(projectId) === BLOCKED_PROD_PROJECT_FP) {
      blocked.push('projectId');
    }
    if (identifierFingerprint(firestoreDatabaseId) === BLOCKED_PROD_DATABASE_FP) {
      blocked.push('firestoreDatabaseId');
    }
    if (identifierFingerprint(authDomain.toLowerCase()) === BLOCKED_PROD_AUTHDOMAIN_FP) {
      blocked.push('authDomain');
    }
    if (blocked.length > 0) {
      return {
        ok: false,
        error: `[${appEnv}] Production Firebase resource(s) (${blocked.join(', ')}) cannot be used in "${appEnv}" environment. Configure a separate non-production Firebase project and database.`,
      };
    }
  }

  // Strictly allowlist public Firebase Web SDK fields only (never include server secrets).
  const sanitized: PublicFirebaseConfig = {
    appEnv,
    projectId,
    firestoreDatabaseId,
    apiKey,
    authDomain,
    appId,
  };

  const storageBucket = trimNonEmpty(obj.storageBucket);
  const messagingSenderId = trimNonEmpty(obj.messagingSenderId);
  const measurementId = trimNonEmpty(obj.measurementId);

  if (storageBucket) sanitized.storageBucket = storageBucket;
  if (messagingSenderId) sanitized.messagingSenderId = messagingSenderId;
  if (measurementId) sanitized.measurementId = measurementId;

  return { ok: true, config: sanitized };
}

export function resolveRuntimeFirebaseConfig(
  env: Record<string, string | undefined>,
  devFallbackConfig?: unknown | (() => unknown)
): { ok: true; config: PublicFirebaseConfig } | { ok: false; error: string } {
  let appEnv: AppEnvironment;
  try {
    appEnv = resolveAppEnvironment(env);
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Invalid APP_ENV value.' };
  }

  const isProdNodeEnv = trimNonEmpty(env.NODE_ENV).toLowerCase() === 'production';
  const hasExplicitAppEnv = trimNonEmpty(env.APP_ENV).length > 0;

  if (isProdNodeEnv && !hasExplicitAppEnv) {
    return {
      ok: false,
      error:
        '[production] APP_ENV is unset while NODE_ENV="production". Explicit APP_ENV ("staging" or "production") and FIREBASE_* environment variables are required; development fallback is disabled in production mode.',
    };
  }

  if (isProdNodeEnv && appEnv === 'development') {
    return {
      ok: false,
      error:
        '[production] APP_ENV="development" is not permitted when NODE_ENV="production". Set APP_ENV="staging" or APP_ENV="production" with explicit FIREBASE_* environment variables.',
    };
  }

  let jsonConfig: Record<string, unknown> = {};
  const rawJson = trimNonEmpty(env.FIREBASE_WEB_CONFIG_JSON);
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {
          ok: false,
          error: `[${appEnv}] FIREBASE_WEB_CONFIG_JSON must parse to a JSON object.`,
        };
      }
      jsonConfig = parsed as Record<string, unknown>;
    } catch {
      return {
        ok: false,
        error: `[${appEnv}] FIREBASE_WEB_CONFIG_JSON is not valid JSON.`,
      };
    }
  }

  const explicitEnvOverrides: Record<string, string> = {
    projectId: trimNonEmpty(env.FIREBASE_PROJECT_ID),
    firestoreDatabaseId:
      trimNonEmpty(env.FIREBASE_DATABASE_ID) || trimNonEmpty(env.FIRESTORE_DATABASE_ID),
    apiKey: trimNonEmpty(env.FIREBASE_API_KEY),
    authDomain: trimNonEmpty(env.FIREBASE_AUTH_DOMAIN),
    appId: trimNonEmpty(env.FIREBASE_APP_ID),
    storageBucket: trimNonEmpty(env.FIREBASE_STORAGE_BUCKET),
    messagingSenderId: trimNonEmpty(env.FIREBASE_MESSAGING_SENDER_ID),
    measurementId: trimNonEmpty(env.FIREBASE_MEASUREMENT_ID),
  };

  const hasExplicitEnvConfig =
    rawJson.length > 0 || Object.values(explicitEnvOverrides).some((value) => value.length > 0);

  const allowDevFallback = appEnv === 'development' && !isProdNodeEnv && !hasExplicitEnvConfig;

  const baseFallback = allowDevFallback
    ? (() => {
        const resolved =
          typeof devFallbackConfig === 'function'
            ? (devFallbackConfig as () => unknown)()
            : devFallbackConfig;
        return resolved && typeof resolved === 'object' && !Array.isArray(resolved)
          ? (resolved as Record<string, unknown>)
          : {};
      })()
    : {};

  const mergedCandidate: Record<string, unknown> = {
    ...baseFallback,
    ...jsonConfig,
  };

  for (const [key, value] of Object.entries(explicitEnvOverrides)) {
    if (value) {
      mergedCandidate[key] = value;
    }
  }

  return validatePublicFirebaseConfig(mergedCandidate, appEnv);
}

export function buildRuntimeEnvConfigScript(config: PublicFirebaseConfig): string {
  const validated = validatePublicFirebaseConfig(config, config.appEnv);
  if (!validated.ok) {
    const errMsg = 'error' in validated ? validated.error : 'Invalid Firebase configuration.';
    throw new Error(errMsg);
  }
  const serialized = JSON.stringify(validated.config)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `window.__LULLABY_FIREBASE_CONFIG__ = ${serialized};\n`;
}

export interface SelectFrontendFirebaseConfigInput {
  runtimeConfig?: unknown;
  viteEnv?: Record<string, unknown>;
  processEnv?: Record<string, string | undefined>;
  devFallbackConfig?: unknown;
}

export function selectFrontendFirebaseConfig(
  input: SelectFrontendFirebaseConfigInput
): PublicFirebaseConfig {
  const rawViteEnv = trimNonEmpty(input.viteEnv?.VITE_APP_ENV);
  const rawProcessEnv = trimNonEmpty(input.processEnv?.APP_ENV);

  if (rawViteEnv && rawProcessEnv && rawViteEnv.toLowerCase() !== rawProcessEnv.toLowerCase()) {
    throw new Error(
      `Environment declaration mismatch: VITE_APP_ENV="${rawViteEnv}" disagrees with APP_ENV="${rawProcessEnv}".`
    );
  }

  const rawDeclaredEnv = rawViteEnv || rawProcessEnv;
  let declaredEnv: AppEnvironment | undefined;
  if (rawDeclaredEnv) {
    const lowered = rawDeclaredEnv.toLowerCase();
    if (!VALID_APP_ENVS.has(lowered as AppEnvironment)) {
      throw new Error(
        `Invalid frontend environment "${rawDeclaredEnv}". Expected "development", "staging", or "production".`
      );
    }
    declaredEnv = lowered as AppEnvironment;
  }

  const isProdRuntime =
    input.viteEnv?.PROD === true ||
    trimNonEmpty(input.processEnv?.NODE_ENV).toLowerCase() === 'production';

  const isExplicitDevRuntime =
    !isProdRuntime &&
    (input.viteEnv?.DEV === true ||
      trimNonEmpty(input.processEnv?.NODE_ENV).toLowerCase() === 'development');

  if (isProdRuntime && declaredEnv === 'development') {
    throw new Error(
      '[production] Frontend environment "development" is not allowed in a production build or runtime.'
    );
  }

  if (input.runtimeConfig !== undefined && input.runtimeConfig !== null) {
    const validated = validatePublicFirebaseConfig(input.runtimeConfig, declaredEnv);
    if (!validated.ok) {
      const errMsg = 'error' in validated ? validated.error : 'Invalid runtime Firebase config.';
      throw new Error(errMsg);
    }
    if (isProdRuntime && validated.config.appEnv === 'development') {
      throw new Error(
        '[production] Runtime /env-config.js provided appEnv="development", which is forbidden in a production build or runtime.'
      );
    }
    if (isExplicitDevRuntime && validated.config.appEnv === 'production') {
      throw new Error(
        '[development] Runtime /env-config.js provided appEnv="production", which is forbidden in a development runtime.'
      );
    }
    return validated.config;
  }

  const effectiveEnv: AppEnvironment = declaredEnv || (isProdRuntime ? 'production' : 'development');
  if (isProdRuntime || effectiveEnv !== 'development') {
    throw new Error(
      `[${effectiveEnv}] Missing runtime Firebase configuration (window.__LULLABY_FIREBASE_CONFIG__). Staging and production require explicit runtime /env-config.js configuration and never fall back to firebase-applet-config.json.`
    );
  }

  const fallbackRes = validatePublicFirebaseConfig(input.devFallbackConfig, 'development');
  if (!fallbackRes.ok) {
    const errMsg =
      'error' in fallbackRes ? fallbackRes.error : 'Development Firebase fallback is missing.';
    throw new Error(errMsg);
  }
  return fallbackRes.config;
}

export function resolveServerPort(env: Record<string, string | undefined>): number {
  const nodeEnv = trimNonEmpty(env.NODE_ENV).toLowerCase();
  if (nodeEnv === 'production' && trimNonEmpty(env.PORT)) {
    const parsed = Number(trimNonEmpty(env.PORT));
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
      return parsed;
    }
  }
  return 3000;
}
