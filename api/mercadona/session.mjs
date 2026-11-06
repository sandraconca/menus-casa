import { createCipheriv, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// scripts/mercadona/client.mjs
var MERCADONA_API = "https://tienda.mercadona.es/api";
resolve(dirname(fileURLToPath(import.meta.url)), ".session.json");
var MercadonaError = class extends Error {
	constructor(message, { code = "UNEXPECTED", status = null, cause = void 0 } = {}) {
		super(message, { cause });
		this.name = this.constructor.name;
		this.code = code;
		this.status = status;
	}
};
var SessionExpiredError = class extends MercadonaError {
	constructor(message, options = {}) {
		super(message, {
			...options,
			code: "SESSION_EXPIRED"
		});
	}
};
var RateLimitedError = class extends MercadonaError {
	constructor(message, options = {}) {
		super(message, {
			...options,
			code: "RATE_LIMITED"
		});
	}
};
var UnexpectedResponseError = class extends MercadonaError {
	constructor(message, options = {}) {
		super(message, {
			...options,
			code: "UNEXPECTED_RESPONSE"
		});
	}
};
async function jsonOrThrow(response, context) {
	try {
		return await response.json();
	} catch (error) {
		throw new UnexpectedResponseError(`${context}: la respuesta no es JSON válido.`, {
			status: response.status,
			cause: error
		});
	}
}
/**
* Renueva la sesión con el refresh token. Este endpoint solo cambia tokens;
* no toca el carrito. El refresh token rota y hay que guardar el nuevo.
*/
async function refreshSession(refreshToken, { fetchImpl = fetch, baseUrl = MERCADONA_API } = {}) {
	let response;
	try {
		response = await fetchImpl(`${baseUrl}/auth/tokens/`, {
			method: "POST",
			headers: {
				Accept: "application/json",
				"Content-Type": "application/json",
				"Accept-Language": "es"
			},
			body: JSON.stringify({ refresh_token: refreshToken }),
			redirect: "manual"
		});
	} catch (error) {
		throw new UnexpectedResponseError("No se pudo conectar con Mercadona.", { cause: error });
	}
	if (response.status === 400 || response.status === 401 || response.status === 403) throw new SessionExpiredError("La sesión de Mercadona ha caducado o no es válida. Vuelve a obtener el refresh token.", { status: response.status });
	if (response.status === 429) throw new RateLimitedError("Mercadona ha limitado las peticiones. Espera antes de volver a probar.", { status: response.status });
	if (!response.ok) throw new UnexpectedResponseError(`Mercadona respondió ${response.status} al renovar la sesión.`, { status: response.status });
	const data = await jsonOrThrow(response, "Renovación de sesión");
	if (!data || typeof data !== "object" || typeof data.access_token !== "string" || !data.access_token || typeof data.customer_id !== "string" || !data.customer_id) throw new UnexpectedResponseError("La renovación no devolvió access_token y customer_id utilizables.");
	return {
		accessToken: data.access_token,
		refreshToken: typeof data.refresh_token === "string" && data.refresh_token ? data.refresh_token : refreshToken,
		customerId: data.customer_id
	};
}
// server/_lib/mercadona-server.ts
var envValue = (name) => process.env[name]?.trim() || void 0;
var SUPABASE_URL = envValue("SUPABASE_URL") ?? envValue("VITE_SUPABASE_URL");
var SUPABASE_ANON = envValue("SUPABASE_ANON_KEY") ?? envValue("VITE_SUPABASE_ANON_KEY");
var SUPABASE_SERVICE = envValue("SUPABASE_SERVICE_ROLE_KEY") ?? envValue("SUPABASE_SERVICE_ROL_KEY") ?? envValue("SUPABASE_SERVICE_KEY") ?? envValue("SUPABASE_SERVICE_ROLE");
var TOKEN_KEY = envValue("MERCADONA_TOKEN_KEY");
var HttpError = class extends Error {
	status;
	code;
	constructor(status, code, message) {
		super(message);
		this.status = status;
		this.code = code;
	}
};
var json = (body, status = 200) => new Response(JSON.stringify(body), {
	status,
	headers: {
		"Content-Type": "application/json; charset=utf-8",
		"Cache-Control": "no-store"
	}
});
async function withErrors(fn) {
	try {
		return await fn();
	} catch (error) {
		if (error instanceof HttpError) return json({
			error: error.code,
			message: error.message
		}, error.status);
		console.error("Mercadona server error:", error instanceof Error ? error.message : error);
		return json({
			error: "SERVER_ERROR",
			message: "No se pudo completar la operación."
		}, 500);
	}
}
function adminClient() {
	const missing = [!SUPABASE_URL ? "SUPABASE_URL" : null, !SUPABASE_SERVICE ? "SUPABASE_SERVICE_ROLE_KEY" : null].filter(Boolean);
	if (missing.length) throw new HttpError(500, "SERVER_CONFIG", `Falta la configuración del servidor: ${missing.join(", ")}.`);
	return createClient(SUPABASE_URL, SUPABASE_SERVICE, { auth: {
		persistSession: false,
		autoRefreshToken: false
	} });
}
async function requireUser(request) {
	const header = request.headers.get("authorization") ?? "";
	const token = header.startsWith("Bearer ") ? header.slice(7) : "";
	if (!token || !SUPABASE_URL || !SUPABASE_ANON) throw new HttpError(401, "AUTH_REQUIRED", "Inicia sesión en Gordi's.");
	const auth = createClient(SUPABASE_URL, SUPABASE_ANON, {
		global: { headers: { Authorization: `Bearer ${token}` } },
		auth: {
			persistSession: false,
			autoRefreshToken: false
		}
	});
	const { data, error } = await auth.auth.getUser(token);
	if (error || !data.user) throw new HttpError(401, "AUTH_INVALID", "La sesión de Gordi's no es válida.");
	const { data: members, error: memberError } = await auth.from("household_members").select("household_id").eq("user_id", data.user.id);
	if (memberError) throw new HttpError(403, "HOUSEHOLD_ERROR", "No se pudo verificar el hogar con tu sesión.");
	if (!members?.length) throw new HttpError(403, "NO_HOUSEHOLD", "La cuenta no pertenece a ningún hogar.");
	if (members.length > 1) throw new HttpError(403, "AMBIGUOUS_HOUSEHOLD", "La cuenta pertenece a más de un hogar.");
	return {
		userId: data.user.id,
		householdId: members[0].household_id,
		db: adminClient(),
		userDb: auth
	};
}
function encryptionKey() {
	if (!TOKEN_KEY) throw new HttpError(500, "TOKEN_KEY_MISSING", "Falta MERCADONA_TOKEN_KEY en el servidor.");
	const key = Buffer.from(TOKEN_KEY, "base64");
	if (key.length !== 32) throw new HttpError(500, "TOKEN_KEY_INVALID", "MERCADONA_TOKEN_KEY debe ser una clave de 32 bytes en base64.");
	return key;
}
function encryptToken(value) {
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
	const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
	return `v1.${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${encrypted.toString("base64")}`;
}
async function saveMercadonaSession(householdId, refreshToken, db) {
	const auth = await refreshSession(refreshToken);
	const { error } = await db.from("mercadona_sessions").upsert({
		household_id: householdId,
		encrypted_refresh_token: encryptToken(auth.refreshToken),
		key_version: 1,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	});
	if (error) throw new HttpError(500, "SESSION_SAVE", "No se pudo guardar la conexión de Mercadona.");
	return { connected: true };
}
// server/_lib/http.ts
async function requestFromNode(req) {
	const url = `${String(req.headers?.["x-forwarded-proto"] ?? "https")}://${String(req.headers?.host ?? "localhost")}${req.url ?? "/"}`;
	const chunks = [];
	for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
	const body = chunks.length ? Buffer.concat(chunks) : void 0;
	return new Request(url, {
		method: req.method,
		headers: req.headers,
		body
	});
}
async function sendNode(res, response) {
	res.statusCode = response.status;
	response.headers.forEach((value, key) => res.setHeader(key, value));
	res.end(Buffer.from(await response.arrayBuffer()));
}
function nodeHandler(handler) {
	return async (req, res) => {
		try {
			await sendNode(res, await handler(await requestFromNode(req)));
		} catch {
			res.statusCode = 500;
			res.setHeader("Content-Type", "application/json; charset=utf-8");
			res.end(JSON.stringify({
				error: "SERVER_ERROR",
				message: "Error interno del servidor."
			}));
		}
	};
}
// server/mercadona/session.ts
async function handle(request) {
	return withErrors(async () => {
		if (request.method !== "POST") return json({ error: "METHOD" }, 405);
		const { householdId, db } = await requireUser(request);
		let body;
		try {
			body = await request.json();
		} catch {
			throw new HttpError(400, "BAD_BODY", "Falta el refresh token.");
		}
		const refreshToken = typeof body.refreshToken === "string" ? body.refreshToken.trim() : "";
		if (refreshToken.length < 20 || refreshToken.length > 4e3) throw new HttpError(400, "BAD_TOKEN", "El refresh token no tiene un formato utilizable.");
		try {
			await saveMercadonaSession(householdId, refreshToken, db);
		} catch (error) {
			if (error instanceof HttpError) throw error;
			throw new HttpError(401, "SESSION_INVALID", "Mercadona rechazó la sesión. Vuelve a obtener el refresh token.");
		}
		return json({ connected: true });
	});
}
var session_default = nodeHandler(handle);
export { session_default as default };
