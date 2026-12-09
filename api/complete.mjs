import { createClient } from "@supabase/supabase-js";
// src/lib/catalog.ts
var SLOT_FITS = [
	"comida",
	"cena",
	"ambas"
];
var CARBS = [
	"pasta",
	"arroz",
	"legumbre",
	"patata",
	"pan",
	"otro_cereal",
	"ninguno"
];
var PROTEINS = [
	"carne_blanca",
	"carne_roja",
	"procesada",
	"pescado_blanco",
	"pescado_azul",
	"marisco",
	"huevo",
	"legumbre",
	"lacteo",
	"vegetal",
	"ninguna"
];
var EFFORTS = [
	"rapido",
	"normal",
	"elaborado"
];
/** Nombre limpio para guardar: sin espacios sobrantes (respeta mayúsculas y tildes). */
function cleanName(name) {
	return name.trim().replace(/\s+/g, " ");
}
// src/lib/recipes.ts
var UNITS = [
	"g",
	"ml",
	"ud"
];
var SECTIONS = [
	"Fruta y verdura",
	"Carne y pescado",
	"Refrigerados",
	"Despensa",
	"Congelados",
	"Otros"
];
var UNIT_ALIASES = {
	g: {
		unit: "g",
		factor: 1
	},
	gr: {
		unit: "g",
		factor: 1
	},
	gramos: {
		unit: "g",
		factor: 1
	},
	kg: {
		unit: "g",
		factor: 1e3
	},
	ml: {
		unit: "ml",
		factor: 1
	},
	l: {
		unit: "ml",
		factor: 1e3
	},
	litro: {
		unit: "ml",
		factor: 1e3
	},
	litros: {
		unit: "ml",
		factor: 1e3
	},
	ud: {
		unit: "ud",
		factor: 1
	},
	u: {
		unit: "ud",
		factor: 1
	},
	unidad: {
		unit: "ud",
		factor: 1
	},
	unidades: {
		unit: "ud",
		factor: 1
	}
};
/** Pasa a la unidad interna (g, ml o ud): 0,3 kg → 300 g. null si la unidad no se conoce. */
function normalizeUnit(quantity, unit) {
	const u = UNIT_ALIASES[unit.trim().toLowerCase().replace(/\.$/, "")];
	if (!u) return null;
	return {
		quantity: Math.round(quantity * u.factor * 1e3) / 1e3,
		unit: u.unit
	};
}
// src/ai/ideas.ts
var text = (v, max) => typeof v === "string" ? cleanName(v).slice(0, max) : "";
var oneOf = (v, options) => options.includes(v) ? v : null;
var EXAMPLE$1 = { ideas: [{
	name: "Bowl de garbanzos asados con feta y espinacas",
	why: "Vuestro poke, versión legumbre.",
	minutes: 25,
	slot_fit: "comida",
	carb: "legumbre",
	protein: "legumbre",
	veg_level: 2,
	heaviness: 1,
	effort: "normal",
	main_ingredient: "garbanzo",
	tags: ["tupper"],
	ingredients: [
		{
			name: "Garbanzos cocidos",
			quantity: 400,
			unit: "g",
			section: "Despensa"
		},
		{
			name: "Pepino",
			quantity: 1,
			unit: "ud",
			section: "Fruta y verdura"
		},
		{
			name: "Comino",
			quantity: null,
			unit: null,
			section: "Despensa"
		}
	],
	steps: ["Escurre los garbanzos y ásalos 20 min a 200 °C con aceite y comino.", "Monta el bowl."]
}] };
`${SLOT_FITS.join(", ")}${CARBS.join(", ")}`, `${PROTEINS.join(", ")}`, `${EFFORTS.join(", ")}`, `${SECTIONS.join(", ")}`;
EXAMPLE$1.ideas[0];
var BadIdeasError = class extends Error {};
function parseIngredient(raw) {
	if (!raw || typeof raw !== "object") return null;
	const r = raw;
	const name = text(r.name, 60);
	if (!name) return null;
	const section = oneOf(r.section, SECTIONS) ?? "Otros";
	const q = typeof r.quantity === "string" ? Number(r.quantity.replace(",", ".")) : r.quantity;
	if (typeof q !== "number" || !Number.isFinite(q) || q <= 0 || typeof r.unit !== "string") return {
		name,
		quantity: null,
		unit: null,
		section
	};
	const n = normalizeUnit(q, r.unit);
	return n ? {
		name,
		quantity: n.quantity,
		unit: n.unit,
		section
	} : {
		name,
		quantity: null,
		unit: null,
		section
	};
}
// src/ai/completeRecipe.ts
var str = (v, max) => typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "";
/** Lo que manda la pantalla, recortado y validado (no se fía de nada). */
function sanitizeComplete(raw) {
	if (!raw || typeof raw !== "object") return null;
	const r = raw;
	const name = str(r.name, 120);
	if (name.length < 2) return null;
	const servings = typeof r.servings === "number" && Number.isInteger(r.servings) && r.servings > 0 && r.servings <= 12 ? r.servings : 2;
	const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : []).slice(0, 40).map((i) => {
		if (!i || typeof i !== "object") return null;
		const x = i;
		const n = str(x.name, 60);
		if (!n) return null;
		const quantity = typeof x.quantity === "number" && Number.isFinite(x.quantity) && x.quantity > 0 ? x.quantity : null;
		const unit = quantity !== null && UNITS.includes(x.unit) ? x.unit : null;
		return {
			name: n,
			quantity: unit ? quantity : null,
			unit,
			note: str(x.note, 120) || null
		};
	}).filter((i) => i !== null);
	const steps = typeof r.steps === "string" ? r.steps.trim().slice(0, 3e3) : "";
	return {
		name,
		notes: str(r.notes, 500) || null,
		servings,
		ingredients,
		steps
	};
}
var EXAMPLE = {
	steps: [
		"Pica la cebolla y el pimiento.",
		"Dora las albóndigas en una sartén con un poco de aceite y resérvalas.",
		"Sofríe la verdura 10 min, añade el tomate y cocina 10 min más.",
		"Vuelve a meter las albóndigas y cocina 10 min a fuego suave."
	],
	add: [{
		name: "Tomate triturado",
		quantity: 400,
		unit: "g",
		section: "Despensa"
	}],
	check: [{
		name: "Albóndigas de cerdo",
		reason: "12 para 2 raciones es mucho; ¿quizá 8?"
	}]
};
function buildCompleteMessages(req) {
	const system = [
		"Eres el asistente de cocina de una pareja en España. Completas la receta de un plato casero suyo.",
		"Respeta su plato: usa sus ingredientes y cantidades tal cual (son los que ellos compran). No cambies el plato ni lo conviertas en otro.",
		"Devuelve SOLO un objeto json con este formato exacto:",
		JSON.stringify(EXAMPLE),
		"Reglas:",
		"- steps: de 3 a 8 pasos cortos, en imperativo, en español de España, con tiempos y temperaturas cuando ayuden. Si ya tienen pasos, mejóralos sin cambiar lo que hacen.",
		"- add: SOLO ingredientes imprescindibles que faltan (los que menciona el nombre o las notas y no están, o sin los que el plato no sale). Si no falta nada, lista vacía. No añadas sal, aceite ni especias salvo que el plato no tenga sentido sin ellas.",
		`- add: cantidades para las raciones indicadas; unit solo "g", "ml" o "ud"; al gusto: quantity y unit null. section: ${SECTIONS.join(", ")}.`,
		"- check: solo cantidades que parezcan claramente erróneas para esas raciones, con una frase corta. Si todo cuadra, lista vacía."
	].join("\n");
	const lines = [`Plato: ${req.name}`, `Raciones: ${req.servings}`];
	if (req.notes) lines.push(`Sus notas: ${req.notes}`);
	if (req.ingredients.length) {
		lines.push("", "Sus ingredientes:");
		for (const i of req.ingredients) {
			const amount = i.quantity !== null && i.unit ? `${i.quantity.toLocaleString("es-ES")} ${i.unit}` : "al gusto";
			lines.push(`- ${i.name}: ${amount}${i.note ? ` (${i.note})` : ""}`);
		}
	} else lines.push("", "Aún no tiene ingredientes: propón en \"add\" los ingredientes completos del plato.");
	if (req.steps) lines.push("", "Sus pasos actuales:", req.steps);
	lines.push("", "Devuelve el json.");
	return {
		system,
		user: lines.join("\n")
	};
}
/** Lee la propuesta de la IA. BadIdeasError si no hay pasos válidos. */
function parseCompletion(content, existing = []) {
	let data;
	try {
		data = JSON.parse(content);
	} catch {
		throw new BadIdeasError("La respuesta no es JSON");
	}
	if (!data || typeof data !== "object") throw new BadIdeasError("Respuesta vacía");
	const steps = (Array.isArray(data.steps) ? data.steps : []).map((s) => str(s, 400).replace(/^\d+[.)]\s*/, "")).filter(Boolean).slice(0, 12);
	if (!steps.length) throw new BadIdeasError("Sin pasos");
	const have = new Set(existing.map((n) => n.toLowerCase()));
	const add = [];
	for (const raw of Array.isArray(data.add) ? data.add : []) {
		const ing = parseIngredient(raw);
		if (ing && !have.has(ing.name.toLowerCase())) {
			have.add(ing.name.toLowerCase());
			add.push(ing);
		}
	}
	const check = (Array.isArray(data.check) ? data.check : []).map((c) => c && typeof c === "object" ? {
		name: str(c.name, 60),
		reason: str(c.reason, 160)
	} : null).filter((c) => Boolean(c?.name && c.reason)).slice(0, 6);
	return {
		steps,
		add: add.slice(0, 15),
		check
	};
}
var env = (name) => process.env[name]?.trim() || void 0;
var SUPABASE_URL = () => env("SUPABASE_URL") ?? env("VITE_SUPABASE_URL");
var SUPABASE_ANON = () => env("SUPABASE_ANON_KEY") ?? env("VITE_SUPABASE_ANON_KEY");
var SUPABASE_SERVICE = () => env("SUPABASE_SERVICE_ROLE_KEY") ?? env("SUPABASE_SERVICE_ROL_KEY") ?? env("SUPABASE_SERVICE_KEY") ?? env("SUPABASE_SERVICE_ROLE");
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
/** Respuesta de error: los HttpError tal cual; el resto, genérico (el detalle solo al registro). */
function errorResponse(label, error) {
	if (error instanceof HttpError) return json({
		error: error.code,
		message: error.message
	}, error.status);
	console.error(`${label}: error`, error instanceof Error ? error.message : error);
	return json({
		error: "SERVER_ERROR",
		message: "No se ha podido completar la petición."
	}, 500);
}
var noSession = {
	persistSession: false,
	autoRefreshToken: false
};
/** Comprueba el token de Supabase y devuelve un cliente con RLS y el hogar (exactamente uno). */
async function requireHousehold(request) {
	const header = request.headers.get("authorization") ?? "";
	const token = header.startsWith("Bearer ") ? header.slice(7) : "";
	const url = SUPABASE_URL();
	const anon = SUPABASE_ANON();
	if (!url || !anon || !SUPABASE_SERVICE()) throw new HttpError(500, "SERVER_CONFIG", "Falta la configuración de Supabase en el servidor.");
	if (!token) throw new HttpError(401, "AUTH_REQUIRED", "Inicia sesión en Gordi's.");
	const db = createClient(url, anon, {
		global: { headers: { Authorization: `Bearer ${token}` } },
		auth: noSession
	});
	const { data, error } = await db.auth.getUser(token);
	if (error || !data.user) throw new HttpError(401, "AUTH_INVALID", "La sesión de Gordi's no es válida.");
	const { data: members, error: memberError } = await db.from("household_members").select("household_id").eq("user_id", data.user.id);
	if (memberError || members?.length !== 1) throw new HttpError(403, "NO_HOUSEHOLD", "No se pudo verificar el hogar.");
	return {
		db,
		householdId: members[0].household_id
	};
}
/** Descuenta una petición del cupo de hoy (ai_take_quota, 0019); 429 si ya no quedan. */
async function takeQuota(householdId) {
	const { data: allowed, error } = await createClient(SUPABASE_URL(), SUPABASE_SERVICE(), { auth: noSession }).rpc("ai_take_quota", {
		p_household: householdId,
		p_limit: 40
	});
	if (error) throw new HttpError(500, "DB", "No se ha podido comprobar el límite de hoy.");
	if (!allowed) throw new HttpError(429, "DAILY_LIMIT", `Habéis llegado a las 40 peticiones de hoy.`);
}
/** Una llamada a DeepSeek que devuelve json. `label` solo sirve para el registro de Vercel. */
async function askDeepSeek(label, system, user, signal) {
	const key = env("DEEPSEEK_API_KEY");
	if (!key) throw new HttpError(500, "SERVER_CONFIG", "Falta DEEPSEEK_API_KEY en el servidor.");
	const base = env("DEEPSEEK_BASE_URL") ?? "https://api.deepseek.com";
	let response;
	try {
		response = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, {
			method: "POST",
			signal,
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${key}`
			},
			body: JSON.stringify({
				model: env("DEEPSEEK_MODEL") ?? "deepseek-flash",
				messages: [{
					role: "system",
					content: system
				}, {
					role: "user",
					content: user
				}],
				thinking: { type: "disabled" },
				response_format: { type: "json_object" },
				max_tokens: 6e3,
				stream: false
			})
		});
	} catch (error) {
		if (signal.aborted) throw new HttpError(504, "AI_TIMEOUT", "La IA ha tardado demasiado.");
		console.error(`${label}: DeepSeek no responde`, error instanceof Error ? error.message : error);
		throw new HttpError(502, "AI_UNREACHABLE", "No se ha podido contactar con la IA.");
	}
	if (response.status === 402) throw new HttpError(402, "NO_BALANCE", "No queda saldo en DeepSeek.");
	if (response.status === 401 || response.status === 403) throw new HttpError(500, "SERVER_CONFIG", "La clave de DeepSeek no es válida.");
	if (!response.ok) {
		console.error(`${label}: DeepSeek responde`, response.status);
		throw new HttpError(503, "AI_BUSY", "La IA está saturada. Prueba en un momento.");
	}
	const payload = await response.json().catch(() => null);
	if (payload?.usage) console.log(`${label}: tokens`, payload.usage.prompt_tokens, payload.usage.completion_tokens);
	const choice = payload?.choices?.[0];
	return {
		content: choice?.message?.content ?? "",
		finish: choice?.finish_reason ?? null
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
// server/complete.ts
var AI_TIMEOUT_MS = 45e3;
async function handle(request) {
	try {
		if (request.method !== "POST") return json({ error: "METHOD" }, 405);
		const { householdId } = await requireHousehold(request);
		const req = sanitizeComplete(await request.json().catch(() => null));
		if (!req) throw new HttpError(400, "BAD_INPUT", "Falta el nombre del plato.");
		await takeQuota(householdId);
		const { system, user } = buildCompleteMessages(req);
		const signal = AbortSignal.timeout(AI_TIMEOUT_MS);
		const existing = req.ingredients.map((i) => i.name);
		for (let attempt = 0;; attempt++) {
			const { content, finish } = await askDeepSeek("complete", system, user, signal);
			try {
				if (finish === "length") throw new BadIdeasError("Respuesta cortada");
				return json(parseCompletion(content, existing));
			} catch (error) {
				if (!(error instanceof BadIdeasError)) throw error;
				console.error("complete: respuesta no válida", error.message);
				if (attempt > 0) throw new HttpError(502, "BAD_OUTPUT", "No se ha podido leer la propuesta.");
			}
		}
	} catch (error) {
		return errorResponse("complete", error);
	}
}
var complete_default = nodeHandler(handle);
export { complete_default as default, handle };
