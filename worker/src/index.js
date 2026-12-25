const PIN_TTL_SECONDS = 5 * 60;
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const ISSUE_COOLDOWN_SECONDS = 15;
const IP_WINDOW_SECONDS = 10 * 60;
const IP_MAX_ATTEMPTS = 10;
const IP_BLOCK_SECONDS = 10 * 60;
const COOKIE_NAME = "__Secure-POLSKIEMC_AUTH";

const encoder = new TextEncoder();

function allowedOrigins(env) {
  return String(env.APP_ORIGINS || "https://polskiemc.pl")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
  });

  if (origin && allowedOrigins(env).includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
  }
  return headers;
}

function jsonResponse(request, env, payload, status = 200, extraHeaders = {}) {
  const headers = corsHeaders(request, env);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store, max-age=0");
  for (const [key, value] of Object.entries(extraHeaders)) headers.set(key, value);
  return new Response(JSON.stringify(payload), { status, headers });
}

function emptyResponse(request, env, status = 204) {
  return new Response(null, { status, headers: corsHeaders(request, env) });
}

function isAllowedBrowserOrigin(request, env) {
  const origin = request.headers.get("Origin");
  return Boolean(origin && allowedOrigins(env).includes(origin));
}

function constantTimeEqual(a, b) {
  const left = encoder.encode(String(a));
  const right = encoder.encode(String(b));
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    difference |= (left[i] || 0) ^ (right[i] || 0);
  }
  return difference === 0;
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
  return Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomToken(byteLength = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function readCookie(request, name) {
  const cookieHeader = request.headers.get("Cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }
  return null;
}

function cookieDomain(env) {
  const domain = String(env.COOKIE_DOMAIN || ".polskiemc.pl").trim();
  if (!/^\.?[a-z0-9.-]+$/i.test(domain)) throw new Error("invalid_cookie_domain");
  return domain.startsWith(".") ? domain : `.${domain}`;
}

function sessionCookie(token, env) {
  const maxAge = SESSION_TTL_SECONDS;
  return `${COOKIE_NAME}=${token}; Domain=${cookieDomain(env)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

function clearSessionCookie(env) {
  return `${COOKIE_NAME}=; Domain=${cookieDomain(env)}; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

async function readJson(request) {
  const type = request.headers.get("Content-Type") || "";
  if (!type.toLowerCase().includes("application/json")) return null;
  try {
    const raw = await request.text();
    if (encoder.encode(raw).byteLength > 2048) return null;
    const body = JSON.parse(raw);
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

function secretsReady(env, names) {
  return names.every((name) => typeof env[name] === "string" && env[name].length >= 32);
}

async function issuePin(request, env) {
  if (request.method !== "POST") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!secretsReady(env, ["PLUGIN_API_KEY", "PIN_PEPPER"])) {
    return jsonResponse(request, env, { error: "service_not_configured" }, 503);
  }

  const authorization = request.headers.get("Authorization") || "";
  const suppliedKey = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!suppliedKey || !constantTimeEqual(suppliedKey, env.PLUGIN_API_KEY)) {
    return jsonResponse(request, env, { error: "unauthorized" }, 401);
  }

  const body = await readJson(request);
  const uuid = typeof body?.uuid === "string" ? body.uuid.toLowerCase() : "";
  const username = typeof body?.username === "string" ? body.username : "";
  const pin = typeof body?.pin === "string" ? body.pin : "";

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid)
      || !/^[A-Za-z0-9_]{3,16}$/.test(username)
      || !/^\d{8}$/.test(pin)) {
    return jsonResponse(request, env, { error: "invalid_request" }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const cooldown = await env.DB.prepare(`
    INSERT INTO auth_issue_limits (uuid, last_issued_at)
    VALUES (?, ?)
    ON CONFLICT(uuid) DO UPDATE SET last_issued_at = excluded.last_issued_at
    WHERE auth_issue_limits.last_issued_at <= ?
    RETURNING uuid
  `).bind(uuid, now, now - ISSUE_COOLDOWN_SECONDS).first();

  if (!cooldown) return jsonResponse(request, env, { error: "rate_limited" }, 429);

  const pinHash = await hmacHex(env.PIN_PEPPER, pin);
  try {
    await env.DB.prepare(`
      INSERT INTO auth_pins (uuid, username, pin_hash, created_at, expires_at, used_at)
      VALUES (?, ?, ?, ?, ?, NULL)
      ON CONFLICT(uuid) DO UPDATE SET
        username = excluded.username,
        pin_hash = excluded.pin_hash,
        created_at = excluded.created_at,
        expires_at = excluded.expires_at,
        used_at = NULL
    `).bind(uuid, username, pinHash, now, now + PIN_TTL_SECONDS).run();
  } catch {
    return jsonResponse(request, env, { error: "pin_collision" }, 409);
  }

  return jsonResponse(request, env, { ok: true, expiresInSeconds: PIN_TTL_SECONDS });
}

async function registerIpAttempt(env, ipHash, now) {
  const result = await env.DB.prepare(`
    INSERT INTO auth_ip_limits (ip_hash, window_started_at, attempts, blocked_until)
    VALUES (?, ?, 1, NULL)
    ON CONFLICT(ip_hash) DO UPDATE SET
      window_started_at = CASE
        WHEN auth_ip_limits.window_started_at <= ? THEN excluded.window_started_at
        ELSE auth_ip_limits.window_started_at
      END,
      attempts = CASE
        WHEN auth_ip_limits.window_started_at <= ? THEN 1
        ELSE auth_ip_limits.attempts + 1
      END,
      blocked_until = CASE
        WHEN auth_ip_limits.window_started_at <= ? THEN NULL
        WHEN auth_ip_limits.attempts >= ? THEN excluded.window_started_at + ?
        ELSE NULL
      END
    WHERE auth_ip_limits.blocked_until IS NULL OR auth_ip_limits.blocked_until <= ?
    RETURNING attempts, blocked_until
  `).bind(
    ipHash,
    now,
    now - IP_WINDOW_SECONDS,
    now - IP_WINDOW_SECONDS,
    now - IP_WINDOW_SECONDS,
    IP_MAX_ATTEMPTS,
    IP_BLOCK_SECONDS,
    now,
  ).first();

  if (!result) return false;
  return !(result.blocked_until && Number(result.blocked_until) > now);
}

async function verifyPin(request, env) {
  if (request.method !== "POST") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!isAllowedBrowserOrigin(request, env)) {
    return jsonResponse(request, env, { error: "origin_not_allowed" }, 403);
  }
  if (!secretsReady(env, ["PIN_PEPPER", "SESSION_PEPPER", "RATE_LIMIT_PEPPER"])) {
    return jsonResponse(request, env, { error: "service_not_configured" }, 503);
  }

  const body = await readJson(request);
  const pin = typeof body?.pin === "string" ? body.pin : "";
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Math.floor(Date.now() / 1000);
  const ipHash = await hmacHex(env.RATE_LIMIT_PEPPER, ip);
  const allowed = await registerIpAttempt(env, ipHash, now);
  if (!allowed) return jsonResponse(request, env, { error: "rate_limited" }, 429);

  if (!/^\d{8}$/.test(pin)) {
    return jsonResponse(request, env, { error: "invalid_pin" }, 401);
  }

  const pinHash = await hmacHex(env.PIN_PEPPER, pin);
  const consumed = await env.DB.prepare(`
    UPDATE auth_pins
    SET used_at = ?
    WHERE pin_hash = ? AND used_at IS NULL AND expires_at > ?
    RETURNING uuid, username
  `).bind(now, pinHash, now).first();

  if (!consumed) return jsonResponse(request, env, { error: "invalid_pin" }, 401);

  const token = randomToken(32);
  const tokenHash = await hmacHex(env.SESSION_PEPPER, token);
  await env.DB.prepare(`
    INSERT INTO auth_sessions (token_hash, uuid, username, created_at, expires_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, NULL)
  `).bind(tokenHash, consumed.uuid, consumed.username, now, now + SESSION_TTL_SECONDS).run();

  await env.DB.prepare("DELETE FROM auth_ip_limits WHERE ip_hash = ?").bind(ipHash).run();

  return jsonResponse(
    request,
    env,
    { ok: true },
    200,
    { "Set-Cookie": sessionCookie(token, env) },
  );
}

async function getSession(request, env) {
  if (request.method !== "GET") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!isAllowedBrowserOrigin(request, env)) {
    return jsonResponse(request, env, { error: "origin_not_allowed" }, 403);
  }
  const token = readCookie(request, COOKIE_NAME);
  if (!token || !secretsReady(env, ["SESSION_PEPPER"])) {
    return jsonResponse(request, env, { authenticated: false });
  }

  const tokenHash = await hmacHex(env.SESSION_PEPPER, token);
  const now = Math.floor(Date.now() / 1000);
  const session = await env.DB.prepare(`
    SELECT uuid, username
    FROM auth_sessions
    WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?
    LIMIT 1
  `).bind(tokenHash, now).first();

  if (!session) return jsonResponse(request, env, { authenticated: false });
  return jsonResponse(request, env, {
    authenticated: true,
    player: { uuid: session.uuid, name: session.username },
  });
}

async function logout(request, env) {
  if (request.method !== "POST") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!isAllowedBrowserOrigin(request, env)) {
    return jsonResponse(request, env, { error: "origin_not_allowed" }, 403);
  }
  const token = readCookie(request, COOKIE_NAME);
  if (token && secretsReady(env, ["SESSION_PEPPER"])) {
    const tokenHash = await hmacHex(env.SESSION_PEPPER, token);
    const now = Math.floor(Date.now() / 1000);
    await env.DB.prepare(`
      UPDATE auth_sessions SET revoked_at = ?
      WHERE token_hash = ? AND revoked_at IS NULL
    `).bind(now, tokenHash).run();
  }
  return jsonResponse(request, env, { ok: true }, 200, { "Set-Cookie": clearSessionCookie(env) });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") return emptyResponse(request, env);

    try {
      if (path === "/health" && request.method === "GET") {
        await env.DB.prepare("SELECT 1 AS ok").first();
        return jsonResponse(request, env, { ok: true, service: "polskiemc-tier-auth" });
      }
      if (path === "/minecraft/pin/issue") return await issuePin(request, env);
      if (path === "/auth/pin/verify") return await verifyPin(request, env);
      if (path === "/auth/session") return await getSession(request, env);
      if (path === "/auth/session/logout") return await logout(request, env);
      return jsonResponse(request, env, { error: "not_found" }, 404);
    } catch (error) {
      // Nie logujemy treści PIN-u, tokenów, sekretów ani pełnych danych żądania.
      console.error("TierAuth request failed:", error instanceof Error ? error.name : "unknown_error");
      return jsonResponse(request, env, { error: "service_unavailable" }, 503);
    }
  },
};
