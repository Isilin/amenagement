import type { Account } from '../feature/auth/session.js';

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

const MIN_PASSWORD = 12;

/**
 * The one account: APP_PASSWORD opens the app, whose plans belong to
 * APP_OWNER. Checked at startup: the app never serves without a password.
 */
export const readAccount = (env: Env = process.env): Account => {
  const password = required(env, 'APP_PASSWORD');
  if (password.length < MIN_PASSWORD) {
    throw new Error(`APP_PASSWORD needs at least ${MIN_PASSWORD} characters`);
  }
  return { email: required(env, 'APP_OWNER').trim().toLowerCase(), password };
};

/** Public origin (APP_ORIGIN); the origin of each request without it. */
export const readOrigin = (env: Env = process.env): string | undefined =>
  env.APP_ORIGIN?.replace(/\/+$/, '') || undefined;
