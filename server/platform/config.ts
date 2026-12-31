export type Env = Readonly<Record<string, string | undefined>>;

const required = (env: Env, name: string): string => {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
};

/**
 * DATABASE_URL, checked at startup: another kind of URL would leave
 * connections hanging. Errors never show the password.
 */
export const readDatabaseUrl = (env: Env = process.env): string => {
  const value = required(env, 'DATABASE_URL');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL');
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error(
      `DATABASE_URL must be a postgres:// URL, got ${url.protocol}//${url.host}`,
    );
  }
  return value;
};

export interface GoogleConfig {
  readonly clientId: string;
  readonly clientSecret: string;
}

/**
 * Google sign-in (AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET). Null without an id:
 * the app still serves, sign-in answers that it is not configured.
 */
export const readGoogleConfig = (
  env: Env = process.env,
): GoogleConfig | null => {
  const clientId = env.AUTH_GOOGLE_ID;
  return clientId
    ? { clientId, clientSecret: required(env, 'AUTH_GOOGLE_SECRET') }
    : null;
};

/** ALLOWED_EMAILS: the only addresses that may sign in, comma separated. */
export const readAllowedEmails = (
  env: Env = process.env,
): ReadonlySet<string> =>
  new Set(
    (env.ALLOWED_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );

/** Public origin (APP_ORIGIN); the origin of each request without it. */
export const readOrigin = (env: Env = process.env): string | undefined =>
  env.APP_ORIGIN?.replace(/\/+$/, '') || undefined;
