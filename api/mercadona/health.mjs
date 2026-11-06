import { createClient } from "@supabase/supabase-js";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
resolve(dirname(fileURLToPath(import.meta.url)), ".session.json");
// server/_lib/mercadona-server.ts
var envValue = (name) => process.env[name]?.trim() || void 0;
envValue("SUPABASE_URL") ?? envValue("VITE_SUPABASE_URL");
envValue("SUPABASE_ANON_KEY") ?? envValue("VITE_SUPABASE_ANON_KEY");
envValue("SUPABASE_SERVICE_ROLE_KEY") ?? envValue("SUPABASE_SERVICE_ROL_KEY") ?? envValue("SUPABASE_SERVICE_KEY") ?? envValue("SUPABASE_SERVICE_ROLE");
envValue("MERCADONA_TOKEN_KEY");
var json = (body, status = 200) => new Response(JSON.stringify(body), {
	status,
	headers: {
		"Content-Type": "application/json; charset=utf-8",
		"Cache-Control": "no-store"
	}
});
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
// server/mercadona/health.ts
function jwtInfo(token) {
	try {
		const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
		return {
			role: payload.role ?? null,
			ref: payload.ref ?? null,
			iss: payload.iss ?? null
		};
	} catch {
		return null;
	}
}
var health_default = nodeHandler(async () => {
	const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
	const service = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROL_KEY ?? process.env.SUPABASE_SERVICE_KEY ?? process.env.SUPABASE_SERVICE_ROLE;
	let serviceCheck = { checked: false };
	let serviceHttp = { checked: false };
	if (url && service) {
		const { error } = await createClient(url, service, { auth: {
			persistSession: false,
			autoRefreshToken: false
		} }).from("household_members").select("household_id", {
			head: true,
			count: "exact"
		}).limit(1);
		serviceCheck = {
			checked: true,
			ok: !error,
			code: error?.code ?? null,
			message: error?.message?.slice(0, 120) ?? null
		};
		try {
			const response = await fetch(`${url}/rest/v1/household_members?select=household_id&limit=1`, { headers: {
				apikey: service,
				Authorization: `Bearer ${service}`
			} });
			serviceHttp = {
				checked: true,
				status: response.status,
				body: (await response.text()).slice(0, 120)
			};
		} catch (error) {
			serviceHttp = {
				checked: true,
				error: error instanceof Error ? error.message : "fetch"
			};
		}
	}
	return json({
		commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
		vercelEnv: process.env.VERCEL_ENV ?? null,
		envNames: Object.keys(process.env).filter((key) => /SUPABASE|MERCADONA/.test(key)).sort(),
		env: {
			supabaseUrl: Boolean((process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL)?.trim()),
			supabaseAnon: Boolean((process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY)?.trim()),
			serviceRole: Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROL_KEY ?? process.env.SUPABASE_SERVICE_KEY ?? process.env.SUPABASE_SERVICE_ROLE)?.trim()),
			tokenKey: Boolean(process.env.MERCADONA_TOKEN_KEY?.trim())
		},
		serviceJwt: service ? jwtInfo(service) : null,
		serviceCheck,
		serviceHttp
	});
});
export { health_default as default };
