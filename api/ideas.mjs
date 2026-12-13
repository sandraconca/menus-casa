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
/** Nombre normalizado para comparar: sin espacios sobrantes y en minúsculas. */
function normalizeName(name) {
	return name.trim().replace(/\s+/g, " ").toLowerCase();
}
/** Nombre limpio para guardar: sin espacios sobrantes (respeta mayúsculas y tildes). */
function cleanName(name) {
	return name.trim().replace(/\s+/g, " ");
}
/** Clave de búsqueda: además ignora tildes ("albondigas" encuentra "Albóndigas"). */
function searchKey(text) {
	return normalizeName(text).normalize("NFD").replace(/[̀-ͯ]/g, "");
}
// src/lib/recipes.ts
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
var PROTEIN_GROUPS = [
	"legumbre",
	"pescado",
	"ave",
	"carne",
	"huevo",
	"verdura"
];
var LIMITS = {
	atHome: 10,
	inspiredBy: 3,
	wish: 300,
	avoid: 40,
	item: 60
};
var text = (v, max) => typeof v === "string" ? cleanName(v).slice(0, max) : "";
var list = (v, max, itemMax = LIMITS.item) => Array.isArray(v) ? [...new Set(v.map((x) => text(x, itemMax)).filter(Boolean))].slice(0, max) : [];
var oneOf = (v, options) => options.includes(v) ? v : null;
/** Lo que llega del móvil, limpio y con límites (el servidor no se fía del cliente). */
function sanitizeRequest(raw) {
	const r = raw && typeof raw === "object" ? raw : {};
	return {
		slot: oneOf(r.slot, ["comida", "cena"]),
		effort: oneOf(r.effort, EFFORTS),
		heaviness: oneOf(r.heaviness, ["ligero", "contundente"]),
		proteins: (Array.isArray(r.proteins) ? r.proteins : []).filter((p) => PROTEIN_GROUPS.includes(p)).filter((p, i, a) => a.indexOf(p) === i),
		atHome: list(r.atHome, LIMITS.atHome),
		inspiredBy: list(r.inspiredBy, LIMITS.inspiredBy, 40),
		wish: typeof r.wish === "string" ? r.wish.trim().replace(/\s+/g, " ").slice(0, LIMITS.wish) : "",
		avoid: list(r.avoid, LIMITS.avoid, 120),
		similarTo: text(r.similarTo, 120) || null
	};
}
var DEFAULT_PREFERENCES = {
	dislikes: [],
	allergies: [],
	cooking_for_two: true,
	tupper: false,
	air_fryer: false,
	notes: null
};
var GROUP_PROTEINS = {
	legumbre: "legumbre",
	pescado: "pescado_blanco, pescado_azul o marisco",
	ave: "carne_blanca",
	carne: "carne_roja o procesada",
	huevo: "huevo",
	verdura: "verdura como protagonista (protein ninguna o vegetal, veg_level 2)"
};
var EXAMPLE = { ideas: [{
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
/** Reglas de cada campo del json: las mismas para ideas e importaciones (src/ai/importRecipe.ts). */
var FIELD_RULES = [
	"Reglas de los campos:",
	`- slot_fit: ${SLOT_FITS.join(", ")}. carb (hidrato principal): ${CARBS.join(", ")}.`,
	`- protein (UNA dominante): ${PROTEINS.join(", ")}. Las legumbres llevan carb y protein "legumbre".`,
	"- veg_level: 0 sin verdura, 1 guarnición, 2 protagonista. heaviness: 1 ligero, 2 medio, 3 contundente.",
	`- effort: ${EFFORTS.join(", ")} (rapido = menos de 20 minutos). minutes: tiempo total aproximado.`,
	"- main_ingredient: el ingrediente principal en minúsculas y singular (\"pollo\", \"lenteja\", \"merluza\").",
	"- tags: 0 a 3 palabras en minúsculas (\"tupper\", \"horno\", \"invierno\").",
	"- why: una frase corta (máximo 12 palabras) que diga por qué les puede gustar, citando un plato suyo si encaja.",
	"- ingredients: cantidades para 2 raciones. unit solo \"g\", \"ml\" o \"ud\"; para sal, aceite o especias al gusto, quantity y unit null.",
	`- section: ${SECTIONS.join(", ")}.`,
	"- steps: de 3 a 7 pasos cortos, en imperativo."
];
EXAMPLE.ideas[0];
/** Mensajes para el modelo: instrucciones fijas (system) y lo de hoy (user). */
function buildMessages(req, dishes, prefs) {
	const system = [
		"Eres el asistente de cocina de una pareja en España que organiza su menú semanal de comidas y cenas.",
		`Propón 4 platos NUEVOS, caseros y realistas, que encajen con sus gustos y con lo que piden hoy.`,
		"Ingredientes fáciles de encontrar en un supermercado español (Mercadona). Nombres de platos en español de España, sin marcas.",
		"Responde SOLO con un objeto json con la clave \"ideas\", con este formato exacto:",
		JSON.stringify(EXAMPLE),
		...FIELD_RULES,
		"No repitas platos que ya tienen ni los de la lista de evitar. Nunca uses ingredientes de la lista de alergias ni de lo que no les gusta."
	].join("\n");
	const fav = dishes.filter((d) => d.preference >= 2);
	const lines = [];
	lines.push("Sus platos guardados (nombre · cuándo · proteína · hidrato; ★ = les encanta):");
	for (const d of dishes) lines.push(`- ${d.name} · ${d.slot_fit} · ${d.protein} · ${d.carb}${d.preference >= 2 ? " ★" : ""}`);
	if (!fav.length) lines.push("(No han marcado favoritos.)");
	const p = [];
	if (prefs.dislikes.length) p.push(`No les gusta: ${prefs.dislikes.join(", ")}.`);
	if (prefs.allergies.length) p.push(`Alergias e intolerancias (prohibido): ${prefs.allergies.join(", ")}.`);
	if (prefs.cooking_for_two) p.push("Cocinan para 2.");
	if (prefs.tupper) p.push("Les viene bien que se pueda llevar en tupper.");
	if (prefs.air_fryer) p.push("Tienen freidora de aire.");
	if (prefs.notes) p.push(`Notas: ${prefs.notes}`);
	if (p.length) lines.push("", "Sus gustos:", ...p);
	const want = [];
	if (req.similarTo) want.push(`Ideas parecidas a «${req.similarTo}», pero distintas entre sí.`);
	if (req.slot) want.push(`Para la ${req.slot} (slot_fit "${req.slot}" o "ambas").`);
	if (req.effort) want.push(`Esfuerzo: ${req.effort}.`);
	if (req.heaviness) want.push(req.heaviness === "ligero" ? "Ligeros (heaviness 1)." : "Contundentes (heaviness 3).");
	if (req.proteins.length) want.push(`Proteína: ${req.proteins.map((g) => GROUP_PROTEINS[g]).join("; o ")}.`);
	if (req.atHome.length) want.push(`Tienen en casa y quieren aprovechar: ${req.atHome.join(", ")}.`);
	const inspired = req.inspiredBy.map((id) => dishes.find((d) => d.id === id)?.name).filter(Boolean);
	if (inspired.length) want.push(`Inspirados en sus platos: ${inspired.join(", ")}.`);
	if (req.wish) want.push(`Hoy les apetece: ${req.wish}`);
	lines.push("", "Lo que piden hoy:", ...want.length ? want : ["Sorpréndelos, con variedad."]);
	if (req.avoid.length) lines.push("", `Evita estos, ya los han visto: ${req.avoid.join(" | ")}.`);
	lines.push("", `Devuelve el json con 4 ideas.`);
	return {
		system,
		user: lines.join("\n")
	};
}
var IDEA_ROLES = ["plato", "postre"];
var BadIdeasError = class extends Error {};
var int = (v, min, max) => {
	const n = typeof v === "string" ? Number(v) : v;
	return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : null;
};
/** Esfuerzo a partir de los minutos («rápido» = menos de 20 min); sin minutos, el que diga la IA. */
function effortFromMinutes(minutes, fallback) {
	if (minutes === null) return fallback;
	if (minutes < 20) return "rapido";
	return minutes <= 45 ? "normal" : "elaborado";
}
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
function parseIdea(raw) {
	if (!raw || typeof raw !== "object") return null;
	const r = raw;
	const name = text(r.name, 80);
	const slot_fit = oneOf(r.slot_fit, SLOT_FITS);
	const carb = oneOf(r.carb, CARBS);
	const protein = oneOf(r.protein, PROTEINS);
	const veg_level = int(r.veg_level, 0, 2);
	const heaviness = int(r.heaviness, 1, 3);
	const main_ingredient = text(r.main_ingredient, 40).toLowerCase();
	if (name.length < 3 || !slot_fit || !carb || !protein || veg_level === null || heaviness === null || !main_ingredient) return null;
	const minutes = int(r.minutes, 1, 600);
	const ingredients = [];
	const seen = /* @__PURE__ */ new Set();
	for (const i of Array.isArray(r.ingredients) ? r.ingredients : []) {
		const ing = parseIngredient(i);
		if (ing && !seen.has(searchKey(ing.name))) {
			seen.add(searchKey(ing.name));
			ingredients.push(ing);
		}
	}
	const steps = (Array.isArray(r.steps) ? r.steps : []).map((s) => typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0, 400) : "").filter(Boolean).slice(0, 12);
	if (!ingredients.length || !steps.length) return null;
	return {
		name,
		why: text(r.why, 140),
		minutes,
		slot_fit,
		carb,
		protein,
		veg_level,
		heaviness,
		effort: effortFromMinutes(minutes, oneOf(r.effort, EFFORTS) ?? "normal"),
		main_ingredient,
		tags: [...new Set(list(r.tags, 6, 20).map((t) => t.toLowerCase()))].slice(0, 3),
		preference: 1,
		role: oneOf(r.role, IDEA_ROLES) ?? "plato",
		ingredients: ingredients.slice(0, 20),
		steps
	};
}
/**
* Lee la respuesta de la IA: solo ideas completas y con valores válidos, sin repetir entre sí ni con los
* platos que ya tenéis. Lanza BadIdeasError si no queda ninguna.
*/
function parseIdeas(content, existingNames) {
	let data;
	try {
		data = JSON.parse(content);
	} catch {
		throw new BadIdeasError("La respuesta no es JSON");
	}
	const raw = data && typeof data === "object" ? data.ideas : void 0;
	if (!Array.isArray(raw)) throw new BadIdeasError("Falta la lista de ideas");
	const taken = new Set(existingNames.map(normalizeName));
	const ideas = [];
	for (const r of raw.slice(0, 8)) {
		const idea = parseIdea(r);
		if (!idea || taken.has(normalizeName(idea.name))) continue;
		taken.add(normalizeName(idea.name));
		ideas.push(idea);
	}
	if (!ideas.length) throw new BadIdeasError("Ninguna idea válida");
	return {
		ideas,
		dropped: raw.length - ideas.length
	};
}
// server/_lib/ai.ts
/** Peticiones a la IA por hogar y día (ideas, importaciones y recetas completadas, juntas). */
var DAILY_LIMIT = 40;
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
// server/ideas.ts
/** Vercel corta la función a los 60 s (vercel.json); DeepSeek debe contestar antes. */
var CALL_TIMEOUT_MS = 5e4;
var RETRY_IF_BEFORE_MS = 22e3;
async function handle(request) {
	try {
		if (request.method !== "POST") return json({ error: "METHOD" }, 405);
		const { db, householdId } = await requireHousehold(request);
		const req = sanitizeRequest(await request.json().catch(() => null));
		const [dishesRes, prefsRes] = await Promise.all([db.from("dishes").select("id, name, slot_fit, carb, protein, veg_level, heaviness, effort, preference, active, role").eq("household_id", householdId), db.from("ai_preferences").select("dislikes, allergies, cooking_for_two, tupper, air_fryer, notes").eq("household_id", householdId).maybeSingle()]);
		if (dishesRes.error) throw new HttpError(500, "DB", "No se han podido leer vuestros platos.");
		if (prefsRes.error) throw new HttpError(500, "DB", "No se han podido leer vuestros gustos (¿falta la migración 0019?).");
		const all = dishesRes.data;
		const dishes = all.filter((d) => d.active && d.role === "plato");
		const prefs = {
			...DEFAULT_PREFERENCES,
			...prefsRes.data ?? {}
		};
		await takeQuota(householdId);
		const { system, user } = buildMessages(req, dishes, prefs);
		const names = all.map((d) => d.name);
		const started = Date.now();
		const signal = AbortSignal.timeout(CALL_TIMEOUT_MS);
		for (let attempt = 0;; attempt++) {
			const { content, finish } = await askDeepSeek("ideas", system, user, signal);
			try {
				if (finish === "length") throw new BadIdeasError("Respuesta cortada");
				return json(parseIdeas(content, names));
			} catch (error) {
				if (!(error instanceof BadIdeasError)) throw error;
				console.error("ideas: respuesta no válida", error.message);
				if (attempt > 0 || Date.now() - started > RETRY_IF_BEFORE_MS) throw new HttpError(502, "BAD_OUTPUT", "No se han podido leer las ideas.");
			}
		}
	} catch (error) {
		return errorResponse("ideas", error);
	}
}
var ideas_default = nodeHandler(handle);
export { DAILY_LIMIT, ideas_default as default, handle };
