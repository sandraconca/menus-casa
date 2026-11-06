import { createClient } from "@supabase/supabase-js";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
resolve(dirname(fileURLToPath(import.meta.url)), ".session.json");
// server/_lib/mercadona-server.ts
var envValue = (name) => process.env[name]?.trim() || void 0;
var SUPABASE_URL = envValue("SUPABASE_URL") ?? envValue("VITE_SUPABASE_URL");
var SUPABASE_ANON = envValue("SUPABASE_ANON_KEY") ?? envValue("VITE_SUPABASE_ANON_KEY");
var SUPABASE_SERVICE = envValue("SUPABASE_SERVICE_ROLE_KEY") ?? envValue("SUPABASE_SERVICE_ROL_KEY") ?? envValue("SUPABASE_SERVICE_KEY") ?? envValue("SUPABASE_SERVICE_ROLE");
envValue("MERCADONA_TOKEN_KEY");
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
async function sessionStatus(householdId, db) {
	const { data, error } = await db.from("mercadona_sessions").select("household_id,updated_at").eq("household_id", householdId).maybeSingle();
	if (error) throw new HttpError(500, "SESSION_DB", "No se pudo consultar la conexión de Mercadona.");
	return {
		connected: Boolean(data),
		updatedAt: data?.updated_at ?? null
	};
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
// server/mercadona/status.ts
async function handle(request) {
	return withErrors(async () => {
		if (request.method !== "GET") return json({ error: "METHOD" }, 405);
		const { householdId, db } = await requireUser(request);
		return json(await sessionStatus(householdId, db));
	});
}
var status_default = nodeHandler(handle);
export { status_default as default };
