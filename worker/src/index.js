const PIN_TTL_SECONDS = 5 * 60;
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const ISSUE_COOLDOWN_SECONDS = 15;
const IP_WINDOW_SECONDS = 10 * 60;
const IP_MAX_ATTEMPTS = 10;
const IP_BLOCK_SECONDS = 10 * 60;
const COOKIE_NAME = "__Secure-POLSKIEMC_AUTH";
const PROFILE_CATEGORIES = ["mace", "breach-swap", "rocket-mace", "spear-mace", "sword", "axe", "uhc", "pot", "crystal", "minecart", "diamond-smp"];
const TIER_POINTS = { LT6: 1, HT6: 2, LT5: 3, HT5: 4, LT4: 5, HT4: 6, LT3: 7, HT3: 8, LT2: 9, HT2: 10, LT1: 11, HT1: 12 };
const encoder = new TextEncoder();

function allowedOrigins(env) {
  return String(env.APP_ORIGINS || "https://polskiemc.pl")
    .split(",").map((value) => value.trim()).filter(Boolean);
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

function redirectResponse(location, status = 302, extraHeaders = {}) {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  for (const [key, value] of Object.entries(extraHeaders)) headers.set(key, value);
  return new Response(null, { status, headers });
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
  for (let i = 0; i < length; i++) difference |= (left[i] || 0) ^ (right[i] || 0);
  return difference === 0;
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
  return Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Base64Url(value) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
  let binary = "";
  for (const byte of digest) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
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
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return null;
}

function cookieDomain(env) {
  const domain = String(env.COOKIE_DOMAIN || ".polskiemc.pl").trim();
  if (!/^\.?[a-z0-9.-]+$/i.test(domain)) throw new Error("invalid_cookie_domain");
  return domain.startsWith(".") ? domain : `.${domain}`;
}

function sessionCookie(token, env) {
  return `${COOKIE_NAME}=${token}; Domain=${cookieDomain(env)}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; Secure; SameSite=Lax`;
}

function clearSessionCookie(env) {
  return `${COOKIE_NAME}=; Domain=${cookieDomain(env)}; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

async function readJson(request) {
  const type = request.headers.get("Content-Type") || "";
  if (!type.toLowerCase().includes("application/json")) return null;
  try {
    const raw = await request.text();
    if (encoder.encode(raw).byteLength > 4096) return null;
    const body = JSON.parse(raw);
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

function secretsReady(env, names) {
  return names.every((name) => typeof env[name] === "string" && env[name].length >= 32);
}

function pluginAuthorized(request, env) {
  if (!secretsReady(env, ["PLUGIN_API_KEY"])) return false;
  const authorization = request.headers.get("Authorization") || "";
  const suppliedKey = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  return Boolean(suppliedKey && constantTimeEqual(suppliedKey, env.PLUGIN_API_KEY));
}

async function upsertPlayerProfile(env, uuid, username, now) {
  await env.DB.prepare(`
    INSERT INTO player_profiles (uuid, username, bio, first_seen_at, last_seen_at, updated_at)
    VALUES (?, ?, '', ?, ?, ?)
    ON CONFLICT(uuid) DO UPDATE SET
      username = excluded.username,
      last_seen_at = excluded.last_seen_at,
      updated_at = excluded.updated_at
  `).bind(uuid, username, now, now, now).run();
}

async function issuePin(request, env) {
  if (request.method !== "POST") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!secretsReady(env, ["PLUGIN_API_KEY", "PIN_PEPPER"])) return jsonResponse(request, env, { error: "service_not_configured" }, 503);
  if (!pluginAuthorized(request, env)) return jsonResponse(request, env, { error: "unauthorized" }, 401);

  const body = await readJson(request);
  const uuid = typeof body?.uuid === "string" ? body.uuid.toLowerCase() : "";
  const username = typeof body?.username === "string" ? body.username : "";
  const pin = typeof body?.pin === "string" ? body.pin : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid)
      || !/^[A-Za-z0-9_]{3,16}$/.test(username) || !/^\d{8}$/.test(pin)) {
    return jsonResponse(request, env, { error: "invalid_request" }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const cooldown = await env.DB.prepare(`
    INSERT INTO auth_issue_limits (uuid, last_issued_at) VALUES (?, ?)
    ON CONFLICT(uuid) DO UPDATE SET last_issued_at = excluded.last_issued_at
    WHERE auth_issue_limits.last_issued_at <= ? RETURNING uuid
  `).bind(uuid, now, now - ISSUE_COOLDOWN_SECONDS).first();
  if (!cooldown) return jsonResponse(request, env, { error: "rate_limited" }, 429);

  await upsertPlayerProfile(env, uuid, username, now);
  const pinHash = await hmacHex(env.PIN_PEPPER, pin);
  try {
    await env.DB.prepare(`
      INSERT INTO auth_pins (uuid, username, pin_hash, created_at, expires_at, used_at)
      VALUES (?, ?, ?, ?, ?, NULL)
      ON CONFLICT(uuid) DO UPDATE SET
        username = excluded.username, pin_hash = excluded.pin_hash,
        created_at = excluded.created_at, expires_at = excluded.expires_at, used_at = NULL
    `).bind(uuid, username, pinHash, now, now + PIN_TTL_SECONDS).run();
  } catch {
    return jsonResponse(request, env, { error: "pin_collision" }, 409);
  }
  return jsonResponse(request, env, { ok: true, expiresInSeconds: PIN_TTL_SECONDS });
}

async function syncPlayer(request, env) {
  if (request.method !== "POST") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!pluginAuthorized(request, env)) return jsonResponse(request, env, { error: "unauthorized" }, 401);
  const body = await readJson(request);
  const uuid = typeof body?.uuid === "string" ? body.uuid.toLowerCase() : "";
  const username = typeof body?.username === "string" ? body.username : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid)
      || !/^[A-Za-z0-9_]{3,16}$/.test(username)) {
    return jsonResponse(request, env, { error: "invalid_request" }, 400);
  }
  await upsertPlayerProfile(env, uuid, username, Math.floor(Date.now() / 1000));
  return jsonResponse(request, env, { ok: true });
}

async function syncPlayerTiers(request, env) {
  if (request.method !== "POST") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!pluginAuthorized(request, env)) return jsonResponse(request, env, { error: "unauthorized" }, 401);
  const body = await readJson(request);
  const uuid = typeof body?.uuid === "string" ? body.uuid.toLowerCase() : "";
  const username = typeof body?.username === "string" ? body.username : "";
  const tiers = body?.tiers;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid)
      || !/^[A-Za-z0-9_]{3,16}$/.test(username) || !tiers || typeof tiers !== "object" || Array.isArray(tiers)) {
    return jsonResponse(request, env, { error: "invalid_request" }, 400);
  }
  const now = Math.floor(Date.now() / 1000);
  await upsertPlayerProfile(env, uuid, username, now);
  const statements = [];
  for (const category of PROFILE_CATEGORIES) {
    if (!(category in tiers)) continue;
    const tier = tiers[category] == null || tiers[category] === "" ? null : String(tiers[category]).toUpperCase();
    if (tier !== null && !(tier in TIER_POINTS)) return jsonResponse(request, env, { error: "invalid_tier" }, 400);
    if (tier === null) {
      statements.push(env.DB.prepare("DELETE FROM player_tiers WHERE uuid = ? AND category_id = ?").bind(uuid, category));
    } else {
      statements.push(env.DB.prepare(`
        INSERT INTO player_tiers (uuid, category_id, tier, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(uuid, category_id) DO UPDATE SET tier = excluded.tier, updated_at = excluded.updated_at
      `).bind(uuid, category, tier, now));
    }
  }
  if (statements.length) await env.DB.batch(statements);
  return jsonResponse(request, env, { ok: true, categoriesUpdated: statements.length });
}

async function registerIpAttempt(env, ipHash, now) {
  const result = await env.DB.prepare(`
    INSERT INTO auth_ip_limits (ip_hash, window_started_at, attempts, blocked_until)
    VALUES (?, ?, 1, NULL)
    ON CONFLICT(ip_hash) DO UPDATE SET
      window_started_at = CASE WHEN auth_ip_limits.window_started_at <= ? THEN excluded.window_started_at ELSE auth_ip_limits.window_started_at END,
      attempts = CASE WHEN auth_ip_limits.window_started_at <= ? THEN 1 ELSE auth_ip_limits.attempts + 1 END,
      blocked_until = CASE
        WHEN auth_ip_limits.window_started_at <= ? THEN NULL
        WHEN auth_ip_limits.attempts >= ? THEN excluded.window_started_at + ? ELSE NULL END
    WHERE auth_ip_limits.blocked_until IS NULL OR auth_ip_limits.blocked_until <= ?
    RETURNING attempts, blocked_until
  `).bind(ipHash, now, now - IP_WINDOW_SECONDS, now - IP_WINDOW_SECONDS, now - IP_WINDOW_SECONDS, IP_MAX_ATTEMPTS, IP_BLOCK_SECONDS, now).first();
  if (!result) return false;
  return !(result.blocked_until && Number(result.blocked_until) > now);
}

async function verifyPin(request, env) {
  if (request.method !== "POST") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!isAllowedBrowserOrigin(request, env)) return jsonResponse(request, env, { error: "origin_not_allowed" }, 403);
  if (!secretsReady(env, ["PIN_PEPPER", "SESSION_PEPPER", "RATE_LIMIT_PEPPER"])) return jsonResponse(request, env, { error: "service_not_configured" }, 503);

  const body = await readJson(request);
  const pin = typeof body?.pin === "string" ? body.pin : "";
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Math.floor(Date.now() / 1000);
  const ipHash = await hmacHex(env.RATE_LIMIT_PEPPER, ip);
  if (!await registerIpAttempt(env, ipHash, now)) return jsonResponse(request, env, { error: "rate_limited" }, 429);
  if (!/^\d{8}$/.test(pin)) return jsonResponse(request, env, { error: "invalid_pin" }, 401);

  const pinHash = await hmacHex(env.PIN_PEPPER, pin);
  const consumed = await env.DB.prepare(`
    UPDATE auth_pins SET used_at = ? WHERE pin_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING uuid, username
  `).bind(now, pinHash, now).first();
  if (!consumed) return jsonResponse(request, env, { error: "invalid_pin" }, 401);

  const token = randomToken(32);
  const tokenHash = await hmacHex(env.SESSION_PEPPER, token);
  await env.DB.prepare(`
    INSERT INTO auth_sessions (token_hash, uuid, username, created_at, expires_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, NULL)
  `).bind(tokenHash, consumed.uuid, consumed.username, now, now + SESSION_TTL_SECONDS).run();
  await env.DB.prepare("DELETE FROM auth_ip_limits WHERE ip_hash = ?").bind(ipHash).run();
  return jsonResponse(request, env, { ok: true }, 200, { "Set-Cookie": sessionCookie(token, env) });
}

async function findAuthSession(request, env) {
  const token = readCookie(request, COOKIE_NAME);
  if (!token || !secretsReady(env, ["SESSION_PEPPER"])) return null;
  const tokenHash = await hmacHex(env.SESSION_PEPPER, token);
  const now = Math.floor(Date.now() / 1000);
  return await env.DB.prepare(`
    SELECT uuid, username FROM auth_sessions
    WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ? LIMIT 1
  `).bind(tokenHash, now).first();
}

async function getSession(request, env) {
  if (request.method !== "GET") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!isAllowedBrowserOrigin(request, env)) return jsonResponse(request, env, { error: "origin_not_allowed" }, 403);
  const session = await findAuthSession(request, env);
  if (!session) return jsonResponse(request, env, { authenticated: false });
  return jsonResponse(request, env, { authenticated: true, player: { uuid: session.uuid, name: session.username } });
}

async function logout(request, env) {
  if (request.method !== "POST") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!isAllowedBrowserOrigin(request, env)) return jsonResponse(request, env, { error: "origin_not_allowed" }, 403);
  const token = readCookie(request, COOKIE_NAME);
  if (token && secretsReady(env, ["SESSION_PEPPER"])) {
    const tokenHash = await hmacHex(env.SESSION_PEPPER, token);
    await env.DB.prepare("UPDATE auth_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL")
      .bind(Math.floor(Date.now() / 1000), tokenHash).run();
  }
  return jsonResponse(request, env, { ok: true }, 200, { "Set-Cookie": clearSessionCookie(env) });
}

async function getMyProfile(request, env) {
  if (request.method !== "GET") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!isAllowedBrowserOrigin(request, env)) return jsonResponse(request, env, { error: "origin_not_allowed" }, 403);
  const session = await findAuthSession(request, env);
  if (!session) return jsonResponse(request, env, { error: "unauthorized" }, 401);
  const now = Math.floor(Date.now() / 1000);
  const [profile, discord] = await Promise.all([
    env.DB.prepare("SELECT bio, first_seen_at, last_seen_at FROM player_profiles WHERE uuid = ? LIMIT 1").bind(session.uuid).first(),
    env.DB.prepare("SELECT discord_id, discord_username, discord_global_name, avatar_hash FROM discord_links WHERE uuid = ? LIMIT 1").bind(session.uuid).first(),
  ]);
  const discordReady = Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET && env.DISCORD_REDIRECT_URI);
  return jsonResponse(request, env, {
    ok: true,
    player: { uuid: session.uuid, name: session.username },
    bio: profile?.bio || "",
    firstSeenAt: Number(profile?.first_seen_at || now),
    lastSeenAt: Number(profile?.last_seen_at || now),
    discordReady,
    discord: discord ? {
      connected: true,
      username: discord.discord_global_name || discord.discord_username,
      avatarUrl: discord.avatar_hash ? `https://cdn.discordapp.com/avatars/${discord.discord_id}/${discord.avatar_hash}.${discord.avatar_hash.startsWith("a_") ? "gif" : "png"}` : null,
    } : { connected: false, username: null, avatarUrl: null },
  });
}

async function saveBio(request, env) {
  if (request.method !== "POST") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!isAllowedBrowserOrigin(request, env)) return jsonResponse(request, env, { error: "origin_not_allowed" }, 403);
  const session = await findAuthSession(request, env);
  if (!session) return jsonResponse(request, env, { error: "unauthorized" }, 401);
  const body = await readJson(request);
  if (typeof body?.bio !== "string") return jsonResponse(request, env, { error: "invalid_bio" }, 400);
  const bio = Array.from(body.bio.replace(/[\u0000-\u001f\u007f]/g, "").trim());
  if (bio.length > 50) return jsonResponse(request, env, { error: "bio_too_long", maxLength: 50 }, 400);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("UPDATE player_profiles SET bio = ?, updated_at = ? WHERE uuid = ?")
    .bind(bio.join(""), now, session.uuid).run();
  return jsonResponse(request, env, { ok: true, bio: bio.join(""), remaining: 50 - bio.length });
}

function profileStatsSql() {
  return `
    SELECT uuid,
      COALESCE(SUM(CASE UPPER(tier)
        WHEN 'LT6' THEN 1 WHEN 'HT6' THEN 2 WHEN 'LT5' THEN 3 WHEN 'HT5' THEN 4
        WHEN 'LT4' THEN 5 WHEN 'HT4' THEN 6 WHEN 'LT3' THEN 7 WHEN 'HT3' THEN 8
        WHEN 'LT2' THEN 9 WHEN 'HT2' THEN 10 WHEN 'LT1' THEN 11 WHEN 'HT1' THEN 12 ELSE 0 END), 0) AS total_points,
      COUNT(*) AS active_categories
    FROM player_tiers GROUP BY uuid
  `;
}

async function searchProfiles(request, env) {
  if (request.method !== "GET") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!isAllowedBrowserOrigin(request, env)) return jsonResponse(request, env, { error: "origin_not_allowed" }, 403);
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 32);
  const sort = url.searchParams.get("sort") || "points";
  const page = Math.max(1, Math.min(500, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1));
  const limit = Math.max(1, Math.min(40, Number.parseInt(url.searchParams.get("limit") || "24", 10) || 24));
  const orderBy = {
    points: "total_points DESC, active_categories DESC, p.username COLLATE NOCASE ASC",
    active: "active_categories DESC, total_points DESC, p.username COLLATE NOCASE ASC",
    name: "p.username COLLATE NOCASE ASC",
    recent: "p.last_seen_at DESC, p.username COLLATE NOCASE ASC",
  }[sort] || "total_points DESC, active_categories DESC, p.username COLLATE NOCASE ASC";
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const where = q ? "WHERE p.username LIKE ? ESCAPE '\\'" : "";
  const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS total FROM player_profiles p ${where}`)
    .bind(...(q ? [pattern] : [])).first();
  const total = Number(totalRow?.total || 0);
  const offset = (page - 1) * limit;
  const rows = await env.DB.prepare(`
    SELECT p.uuid, p.username, p.bio, p.last_seen_at,
      COALESCE(s.total_points, 0) AS total_points,
      COALESCE(s.active_categories, 0) AS active_categories
    FROM player_profiles p
    LEFT JOIN (${profileStatsSql()}) s ON s.uuid = p.uuid
    ${where}
    ORDER BY ${orderBy}
    LIMIT ? OFFSET ?
  `).bind(...(q ? [pattern, limit, offset] : [limit, offset])).all();
  return jsonResponse(request, env, {
    ok: true,
    players: (rows.results || []).map((row) => ({
      uuid: row.uuid, username: row.username, bio: row.bio || "",
      totalPoints: Number(row.total_points || 0), activeCategories: Number(row.active_categories || 0),
      lastSeenAt: Number(row.last_seen_at || 0), hasStats: Number(row.active_categories || 0) > 0,
    })),
    page, limit, total, pages: Math.max(1, Math.ceil(total / limit)), sort,
  });
}

async function getPublicProfile(request, env) {
  if (request.method !== "GET") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!isAllowedBrowserOrigin(request, env)) return jsonResponse(request, env, { error: "origin_not_allowed" }, 403);
  const url = new URL(request.url);
  const uuid = (url.searchParams.get("uuid") || "").toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid)) {
    return jsonResponse(request, env, { error: "invalid_uuid" }, 400);
  }
  const profile = await env.DB.prepare("SELECT uuid, username, bio, first_seen_at, last_seen_at FROM player_profiles WHERE uuid = ? LIMIT 1").bind(uuid).first();
  if (!profile) return jsonResponse(request, env, { error: "player_not_found" }, 404);
  const rows = await env.DB.prepare("SELECT category_id, tier, updated_at FROM player_tiers WHERE uuid = ? ORDER BY category_id").bind(uuid).all();
  const tiers = {};
  let points = 0;
  for (const row of rows.results || []) {
    tiers[row.category_id] = row.tier;
    points += TIER_POINTS[String(row.tier).toUpperCase()] || 0;
  }
  return jsonResponse(request, env, {
    ok: true,
    player: {
      uuid: profile.uuid, username: profile.username, bio: profile.bio || "",
      firstSeenAt: Number(profile.first_seen_at || 0), lastSeenAt: Number(profile.last_seen_at || 0),
      totalPoints: points, activeCategories: Object.keys(tiers).length, hasStats: Object.keys(tiers).length > 0,
      tiers,
    },
  });
}

function discordRedirectUri(env) {
  return String(env.DISCORD_REDIRECT_URI || "https://auth.polskiemc.pl/auth/discord/callback");
}

async function startDiscordLink(request, env) {
  if (request.method !== "GET") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  const settingsUrl = "https://polskiemc.pl/tierlista/ustawienia.html";
  const session = await findAuthSession(request, env);
  if (!session) return redirectResponse("https://polskiemc.pl/tierlista/tierlista.html?login=1&return=%2Ftierlista%2Fustawienia.html");
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !secretsReady(env, ["SESSION_PEPPER"])) {
    return redirectResponse(`${settingsUrl}?discord=not_configured`);
  }
  const state = randomToken(32);
  const verifier = randomToken(48);
  const challenge = await sha256Base64Url(verifier);
  const stateHash = await hmacHex(env.SESSION_PEPPER, `discord-oauth:${state}`);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("DELETE FROM discord_oauth_states WHERE expires_at < ? OR used_at IS NOT NULL").bind(now - 24 * 60 * 60).run();
  await env.DB.prepare(`
    INSERT INTO discord_oauth_states (state_hash, uuid, code_verifier, created_at, expires_at, used_at)
    VALUES (?, ?, ?, ?, ?, NULL)
  `).bind(stateHash, session.uuid, verifier, now, now + 5 * 60).run();

  const authorize = new URL("https://discord.com/oauth2/authorize");
  authorize.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", discordRedirectUri(env));
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "identify");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("code_challenge", challenge);
  authorize.searchParams.set("code_challenge_method", "S256");
  return redirectResponse(authorize.toString());
}

const APP_ORIGIN = "https://polskiemc.pl";

function safeDiscordReturnPath(value) {
  const fallback = "/tierlista/tierlista.html";
  try {
    const target = new URL(typeof value === "string" && value ? value : fallback, APP_ORIGIN);
    if (target.origin !== APP_ORIGIN || !target.pathname.startsWith("/tierlista/") || target.pathname.includes("..")) {
      return fallback;
    }
    return `${target.pathname}${target.search}`;
  } catch {
    return fallback;
  }
}

function discordLoginErrorUrl(status, returnTo) {
  const url = new URL("/tierlista/tierlista.html", APP_ORIGIN);
  url.searchParams.set("login", "1");
  url.searchParams.set("discord_login", status);
  url.searchParams.set("return", safeDiscordReturnPath(returnTo));
  return url.toString();
}

async function startDiscordLogin(request, env) {
  if (request.method !== "GET") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  const returnTo = safeDiscordReturnPath(new URL(request.url).searchParams.get("return"));
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !secretsReady(env, ["SESSION_PEPPER"])) {
    return redirectResponse(discordLoginErrorUrl("not_configured", returnTo));
  }

  const state = randomToken(32);
  const verifier = randomToken(48);
  const challenge = await sha256Base64Url(verifier);
  const stateHash = await hmacHex(env.SESSION_PEPPER, `discord-login:${state}`);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("DELETE FROM auth_discord_login_states WHERE expires_at < ? OR used_at IS NOT NULL")
    .bind(now - 24 * 60 * 60).run();
  await env.DB.prepare(`
    INSERT INTO auth_discord_login_states (state_hash, code_verifier, return_to, created_at, expires_at, used_at)
    VALUES (?, ?, ?, ?, ?, NULL)
  `).bind(stateHash, verifier, returnTo, now, now + 5 * 60).run();

  const authorize = new URL("https://discord.com/oauth2/authorize");
  authorize.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", discordRedirectUri(env));
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "identify");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("code_challenge", challenge);
  authorize.searchParams.set("code_challenge_method", "S256");
  return redirectResponse(authorize.toString());
}

async function discordCallback(request, env) {
  if (request.method !== "GET") return redirectResponse(`${APP_ORIGIN}/tierlista/ustawienia.html?discord=error`);
  const url = new URL(request.url);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const issuer = url.searchParams.get("iss");
  const oauthError = url.searchParams.get("error");
  const settingsUrl = `${APP_ORIGIN}/tierlista/ustawienia.html`;

  if (!secretsReady(env, ["SESSION_PEPPER"]) || !env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) {
    return redirectResponse(discordLoginErrorUrl("not_configured", "/tierlista/tierlista.html"));
  }

  // Discord cancellation returns no authorization code. Identify the pending flow
  // from its one-time state and consume it before redirecting back to the site.
  if (oauthError || !code) {
    if (state) {
      const loginStateHash = await hmacHex(env.SESSION_PEPPER, `discord-login:${state}`);
      const loginState = await env.DB.prepare(`
        UPDATE auth_discord_login_states SET used_at = ?
        WHERE state_hash = ? AND used_at IS NULL AND expires_at > ?
        RETURNING return_to
      `).bind(Math.floor(Date.now() / 1000), loginStateHash, Math.floor(Date.now() / 1000)).first();
      if (loginState) return redirectResponse(discordLoginErrorUrl("cancelled", loginState.return_to));
    }
    return redirectResponse(`${settingsUrl}?discord=cancelled`);
  }
  if (!state || issuer !== "https://discord.com") {
    return redirectResponse(discordLoginErrorUrl("invalid_state", "/tierlista/tierlista.html"));
  }

  const now = Math.floor(Date.now() / 1000);
  const linkStateHash = await hmacHex(env.SESSION_PEPPER, `discord-oauth:${state}`);
  const linkState = await env.DB.prepare(`
    UPDATE discord_oauth_states SET used_at = ?
    WHERE state_hash = ? AND used_at IS NULL AND expires_at > ?
    RETURNING uuid, code_verifier
  `).bind(now, linkStateHash, now).first();

  let loginState = null;
  if (!linkState) {
    const loginStateHash = await hmacHex(env.SESSION_PEPPER, `discord-login:${state}`);
    loginState = await env.DB.prepare(`
      UPDATE auth_discord_login_states SET used_at = ?
      WHERE state_hash = ? AND used_at IS NULL AND expires_at > ?
      RETURNING code_verifier, return_to
    `).bind(now, loginStateHash, now).first();
  }
  if (!linkState && !loginState) {
    return redirectResponse(discordLoginErrorUrl("invalid_state", "/tierlista/tierlista.html"));
  }

  const returnTo = loginState ? safeDiscordReturnPath(loginState.return_to) : "/tierlista/tierlista.html";
  const verifier = linkState ? linkState.code_verifier : loginState.code_verifier;
  const tokenBody = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    client_secret: env.DISCORD_CLIENT_SECRET,
    grant_type: "authorization_code",
    code,
    redirect_uri: discordRedirectUri(env),
    code_verifier: verifier,
  });
  const tokenResponse = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
    body: tokenBody,
  });
  if (!tokenResponse.ok) {
    return loginState
      ? redirectResponse(discordLoginErrorUrl("token_error", returnTo))
      : redirectResponse(`${settingsUrl}?discord=token_error`);
  }
  const tokenData = await tokenResponse.json();
  if (typeof tokenData.access_token !== "string") {
    return loginState
      ? redirectResponse(discordLoginErrorUrl("token_error", returnTo))
      : redirectResponse(`${settingsUrl}?discord=token_error`);
  }

  const userResponse = await fetch("https://discord.com/api/v10/users/@me", {
    headers: { Authorization: `Bearer ${tokenData.access_token}`, "Accept": "application/json" },
  });
  if (!userResponse.ok) {
    return loginState
      ? redirectResponse(discordLoginErrorUrl("profile_error", returnTo))
      : redirectResponse(`${settingsUrl}?discord=profile_error`);
  }
  const discordUser = await userResponse.json();
  if (typeof discordUser.id !== "string" || typeof discordUser.username !== "string") {
    return loginState
      ? redirectResponse(discordLoginErrorUrl("profile_error", returnTo))
      : redirectResponse(`${settingsUrl}?discord=profile_error`);
  }

  if (linkState) {
    const linkedToAnother = await env.DB.prepare("SELECT uuid FROM discord_links WHERE discord_id = ? LIMIT 1")
      .bind(discordUser.id).first();
    if (linkedToAnother && linkedToAnother.uuid !== linkState.uuid) {
      return redirectResponse(`${settingsUrl}?discord=already_linked`);
    }
    const existingLink = await env.DB.prepare("SELECT discord_id FROM discord_links WHERE uuid = ? LIMIT 1")
      .bind(linkState.uuid).first();
    if (existingLink && existingLink.discord_id !== discordUser.id) {
      return redirectResponse(`${settingsUrl}?discord=unlink_first`);
    }
    await env.DB.prepare(`
      INSERT INTO discord_links (uuid, discord_id, discord_username, discord_global_name, avatar_hash, linked_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(uuid) DO UPDATE SET
        discord_username = excluded.discord_username,
        discord_global_name = excluded.discord_global_name,
        avatar_hash = excluded.avatar_hash,
        linked_at = excluded.linked_at
    `).bind(
      linkState.uuid, discordUser.id, discordUser.username,
      typeof discordUser.global_name === "string" ? discordUser.global_name : null,
      typeof discordUser.avatar === "string" ? discordUser.avatar : null, now,
    ).run();
    return redirectResponse(`${settingsUrl}?discord=linked`);
  }

  // Discord login succeeds only when this Discord ID is already linked to one
  // Minecraft UUID. The Minecraft username is taken from the synchronized profile.
  const linkedPlayer = await env.DB.prepare(`
    SELECT d.uuid, p.username
    FROM discord_links d
    LEFT JOIN player_profiles p ON p.uuid = d.uuid
    WHERE d.discord_id = ?
    LIMIT 1
  `).bind(discordUser.id).first();
  if (!linkedPlayer) return redirectResponse(discordLoginErrorUrl("not_linked", returnTo));
  const username = typeof linkedPlayer.username === "string" ? linkedPlayer.username : "";
  if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) {
    return redirectResponse(discordLoginErrorUrl("profile_missing", returnTo));
  }

  const sessionToken = randomToken(32);
  const sessionHash = await hmacHex(env.SESSION_PEPPER, sessionToken);
  await env.DB.prepare(`
    INSERT INTO auth_sessions (token_hash, uuid, username, created_at, expires_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, NULL)
  `).bind(sessionHash, linkedPlayer.uuid, username, now, now + SESSION_TTL_SECONDS).run();

  const destination = new URL(returnTo, APP_ORIGIN);
  destination.searchParams.set("discord_login", "success");
  return redirectResponse(destination.toString(), 302, { "Set-Cookie": sessionCookie(sessionToken, env) });
}

async function unlinkDiscord(request, env) {
  if (request.method !== "POST") return jsonResponse(request, env, { error: "method_not_allowed" }, 405);
  if (!isAllowedBrowserOrigin(request, env)) return jsonResponse(request, env, { error: "origin_not_allowed" }, 403);
  const session = await findAuthSession(request, env);
  if (!session) return jsonResponse(request, env, { error: "unauthorized" }, 401);
  await env.DB.prepare("DELETE FROM discord_links WHERE uuid = ?").bind(session.uuid).run();
  return jsonResponse(request, env, { ok: true });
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
      if (path === "/minecraft/player/sync") return await syncPlayer(request, env);
      if (path === "/minecraft/player/tiers/sync") return await syncPlayerTiers(request, env);
      if (path === "/auth/pin/verify") return await verifyPin(request, env);
      if (path === "/auth/session") return await getSession(request, env);
      if (path === "/auth/session/logout") return await logout(request, env);
      if (path === "/auth/profile") return await getMyProfile(request, env);
      if (path === "/auth/profile/bio") return await saveBio(request, env);
      if (path === "/auth/discord/login") return await startDiscordLogin(request, env);
      if (path === "/auth/discord/link") return await startDiscordLink(request, env);
      if (path === "/auth/discord/callback") return await discordCallback(request, env);
      if (path === "/auth/discord/unlink") return await unlinkDiscord(request, env);
      if (path === "/profiles/search") return await searchProfiles(request, env);
      if (path === "/profiles/player") return await getPublicProfile(request, env);
      return jsonResponse(request, env, { error: "not_found" }, 404);
    } catch (error) {
      console.error("TierAuth request failed:", error instanceof Error ? error.name : "unknown_error");
      return jsonResponse(request, env, { error: "service_unavailable" }, 503);
    }
  },
};
