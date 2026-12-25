// Signed session cookie. Uses Web Crypto only, so the proxy and route handlers share it.

export const SESSION_COOKIE = "cg_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

const encoder = new TextEncoder();

const toBase64Url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function sign(payload: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64Url(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
}

/** Compares without leaking where two strings first differ. */
export async function safeEqual(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", encoder.encode(s))));
  const left = new Uint8Array(x!);
  const right = new Uint8Array(y!);
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i]! ^ right[i]!;
  return diff === 0;
}

/**
 * The signing key covers the password too, so changing APP_PASSWORD signs
 * everyone out.
 */
const signingKey = (secret: string, password: string) => `${secret}\n${password}`;

/**
 * The cookie names a session kept in the database. The signature lets the proxy
 * turn away forged cookies without a query; requireUser checks the session itself.
 */
export async function createSession(secret: string, password: string, id: string, now = Date.now()) {
  const payload = `v2.${Math.floor(now / 1000) + SESSION_MAX_AGE}.${id}`;
  return `${payload}.${await sign(payload, signingKey(secret, password))}`;
}

/** The session id when the cookie is genuine and in date, otherwise null. */
export async function verifySession(token: string | undefined, secret: string, password: string, now = Date.now()) {
  const [version, expires, id, signature, ...rest] = (token ?? "").split(".");
  if (version !== "v2" || !expires || !id || !signature || rest.length) return null;
  if (!/^\d+$/.test(expires) || Number(expires) * 1000 < now) return null;
  return (await safeEqual(signature, await sign(`${version}.${expires}.${id}`, signingKey(secret, password)))) ? id : null;
}

export type AccessMode = "open" | "password" | "unconfigured";

/**
 * Local development may run open. A production build does so only when
 * PUBLIC_ACCESS is exactly "on": anyone with the address can then run checks and
 * delete records, so it is meant for short demos.
 */
export function accessMode(env: { NODE_ENV?: string; APP_PASSWORD?: string; SESSION_SECRET?: string; PUBLIC_ACCESS?: string }): AccessMode {
  if (env.PUBLIC_ACCESS?.trim().toLowerCase() === "on") return "open";
  const password = env.APP_PASSWORD?.trim() ?? "";
  const secret = env.SESSION_SECRET?.trim() ?? "";
  if (password.length >= 12 && secret.length >= 32) return "password";
  if (password || secret || env.NODE_ENV === "production") return "unconfigured";
  return "open";
}
