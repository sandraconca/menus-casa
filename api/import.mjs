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
var DEFAULT_PREFERENCES = {
	dislikes: [],
	allergies: [],
	cooking_for_two: true,
	tupper: false,
	air_fryer: false,
	notes: null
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
var IDEA_EXAMPLE = EXAMPLE.ideas[0];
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
// src/ai/importRecipe.ts
var IMPORT_LIMITS = {
	text: 8e3,
	url: 600,
	transcript: 6e3,
	page: 12e3
};
var BadInputError = class extends Error {};
/** Enlace (el primero que aparezca) o texto. Los textos muy cortos no bastan para una receta. */
function readInput(raw) {
	const value = typeof raw === "string" ? raw.trim() : "";
	if (!value) throw new BadInputError("Pega un enlace o el texto de la receta.");
	const link = value.match(/https?:\/\/[^\s<>"']+/i)?.[0];
	if (link && value.length - link.length < 200) {
		if (link.length > IMPORT_LIMITS.url) throw new BadInputError("El enlace es demasiado largo.");
		let url;
		try {
			url = new URL(link);
		} catch {
			throw new BadInputError("El enlace no es válido.");
		}
		if (!isPublicHost(url.hostname)) throw new BadInputError("Ese enlace no se puede abrir.");
		return {
			kind: "url",
			url
		};
	}
	if (value.length < 40) throw new BadInputError("Pega un enlace o un texto con la receta (ingredientes y pasos).");
	return {
		kind: "text",
		text: value.slice(0, IMPORT_LIMITS.text)
	};
}
/** Solo webs públicas: nada de localhost, IPs privadas ni direcciones internas. */
function isPublicHost(hostname) {
	const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
	if (!h || h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return false;
	if (h.includes(":")) return false;
	const ip = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
	if (ip) {
		const [a, b] = [Number(ip[1]), Number(ip[2])];
		if (a === 10 || a === 127 || a === 0 || a >= 224) return false;
		if (a === 169 && b === 254) return false;
		if (a === 172 && b >= 16 && b <= 31) return false;
		if (a === 192 && b === 168) return false;
		if (a === 100 && b >= 64 && b <= 127) return false;
	}
	return h.includes(".");
}
var isTikTok = (url) => /(^|\.)tiktok\.com$/i.test(url.hostname);
/** Enlace limpio para guardar en las notas del plato (sin parámetros de seguimiento). */
function cleanSourceUrl(url) {
	return `${url.protocol}//${url.hostname.replace(/^www\./, "")}${url.pathname}`.replace(/\/$/, "").slice(0, 200);
}
/**
* ¿Trae el texto algo de receta? (cantidades o una lista de ingredientes). Sirve para no gastar una
* petición en un carrusel cuya receta solo está en las fotos.
*/
function looksLikeRecipe(text) {
	const t = text.replace(/#\S+/g, " ");
	return (t.match(/\d+(?:[.,]\d+)?\s*(?:g|gr|kg|ml|l|cl|ud|uds|cucharad\w*|cuchar\w*|tazas?|cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|cloves?|dientes?|huevos?|yemas?)\b/gi) ?? []).length >= 2 || /ingredientes|ingredients/i.test(t);
}
/** Los carruseles de fotos se leen con la dirección de vídeo (/photo/ no trae los datos). */
function tiktokPageUrl(url) {
	const u = new URL(url.toString());
	u.search = "";
	u.hash = "";
	u.pathname = u.pathname.replace(/\/photo\/(\d+)/, "/video/$1");
	return u;
}
/** Datos del post en la página pública de TikTok; null si la página no los trae. */
function parseTikTokHtml(html) {
	const m = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/);
	if (!m) return null;
	let data;
	try {
		data = JSON.parse(m[1]);
	} catch {
		return null;
	}
	const item = ((data?.__DEFAULT_SCOPE__)?.["webapp.video-detail"])?.itemInfo?.itemStruct;
	if (!item) return null;
	const video = item.video ?? {};
	const imagePost = item.imagePost;
	const author = item.author?.uniqueId;
	const subtitles = (video.subtitleInfos ?? []).map((s) => ({
		lang: String(s.LanguageCodeName ?? ""),
		source: String(s.Source ?? ""),
		url: String(s.Url ?? "")
	})).filter((s) => /^https:\/\//.test(s.url));
	return {
		author: typeof author === "string" ? author : null,
		title: typeof imagePost?.title === "string" && imagePost.title.trim() ? imagePost.title.trim() : null,
		description: typeof item.desc === "string" ? item.desc.trim() : "",
		isCarousel: Array.isArray(imagePost?.images) && imagePost.images.length > 0,
		subtitles
	};
}
/**
* Subtítulos que mejor cuentan lo que se dice: los automáticos del idioma original (ASR); si no hay,
* la traducción al español; si no, cualquiera.
*/
function pickSubtitle(list) {
	return list.find((s) => s.source === "ASR") ?? list.find((s) => s.lang.toLowerCase().startsWith("spa") || s.lang.toLowerCase().startsWith("es")) ?? list[0] ?? null;
}
/** Texto de unos subtítulos WebVTT, sin tiempos ni líneas repetidas. */
function vttToText(vtt) {
	const out = [];
	for (const raw of vtt.split(/\r?\n/)) {
		const line = raw.replace(/<[^>]+>/g, "").trim();
		if (!line || line === "WEBVTT" || /-->/.test(line) || /^\d+$/.test(line) || /^(NOTE|STYLE|Kind:|Language:)/.test(line)) continue;
		if (out[out.length - 1] !== line) out.push(line);
	}
	return out.join(" ").replace(/\s+/g, " ").trim().slice(0, IMPORT_LIMITS.transcript);
}
var decode = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
var stripTags = (s) => decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
function isRecipe(node) {
	const t = node["@type"];
	return t === "Recipe" || Array.isArray(t) && t.includes("Recipe");
}
function findRecipe(node) {
	if (!node || typeof node !== "object") return null;
	if (Array.isArray(node)) {
		for (const n of node) {
			const r = findRecipe(n);
			if (r) return r;
		}
		return null;
	}
	const obj = node;
	if (isRecipe(obj)) return obj;
	return findRecipe(obj["@graph"]) ?? findRecipe(obj.mainEntity);
}
function instructionLines(node) {
	if (typeof node === "string") return [stripTags(node)].filter(Boolean);
	if (Array.isArray(node)) return node.flatMap(instructionLines);
	if (node && typeof node === "object") {
		const o = node;
		if (o.itemListElement) return [...o.name ? [`${stripTags(String(o.name))}:`] : [], ...instructionLines(o.itemListElement)];
		if (typeof o.text === "string") return [stripTags(o.text)];
		if (typeof o.name === "string") return [stripTags(o.name)];
	}
	return [];
}
/** Receta en formato estándar (schema.org/Recipe en JSON-LD) como texto; null si la web no la trae. */
function jsonLdRecipeText(html) {
	const scripts = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
	for (const [, body] of scripts) {
		let data;
		try {
			data = JSON.parse(body.trim());
		} catch {
			continue;
		}
		const r = findRecipe(data);
		if (!r) continue;
		const lines = [];
		if (r.name) lines.push(`Título: ${stripTags(String(r.name))}`);
		if (r.recipeYield) lines.push(`Raciones: ${[r.recipeYield].flat().map(String).join(" / ")}`);
		if (r.totalTime || r.cookTime) lines.push(`Tiempo: ${String(r.totalTime ?? r.cookTime)}`);
		if (r.description) lines.push(`Descripción: ${stripTags(String(r.description)).slice(0, 500)}`);
		const ingredients = [r.recipeIngredient ?? r.ingredients].flat().filter((i) => typeof i === "string");
		if (ingredients.length) lines.push("Ingredientes:", ...ingredients.map((i) => `- ${stripTags(i)}`));
		const steps = instructionLines(r.recipeInstructions);
		if (steps.length) lines.push("Pasos:", ...steps.map((s, i) => `${i + 1}. ${s}`));
		if (ingredients.length) return lines.join("\n").slice(0, IMPORT_LIMITS.page);
	}
	return null;
}
/** Título y texto visible de una página (para webs sin receta estándar). */
function pageText(html) {
	const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
	const text = stripTags(html.replace(/<(head|title|script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<\/(p|div|li|h\d|br|tr)>/gi, "\n").replace(/\n/g, " ¶ ")).split("¶").map((l) => l.trim()).filter(Boolean).join("\n");
	return {
		title: title ? stripTags(title) : null,
		text: text.slice(0, IMPORT_LIMITS.page)
	};
}
function buildImportMessages(source, prefs) {
	const system = [
		"Eres el asistente de cocina de una pareja en España. Te paso el contenido de una receta (de un vídeo de TikTok, una web o un texto) y la conviertes en un plato para su recetario.",
		"Extrae SOLO la receta que aparece: no inventes un plato distinto. Si faltan cantidades o pasos, complétalos con criterio de cocina casera y dilo en \"why\".",
		"Todo en español de España: traduce si viene en otro idioma. Convierte tazas, onzas, libras y cucharadas a g o ml, y ajusta las cantidades a 2 raciones.",
		"Usa ingredientes como se llaman en un supermercado español, sin marcas.",
		"Si el contenido no tiene ninguna receta (ni ingredientes ni pasos reconocibles), responde {\"ideas\": []}. Un título o el nombre de un plato sin ingredientes no es una receta: no la inventes.",
		"Responde SOLO con un objeto json con la clave \"ideas\" y UNA sola receta, con este formato exacto:",
		JSON.stringify({ ideas: [{
			...IDEA_EXAMPLE,
			role: "plato"
		}] }),
		...FIELD_RULES,
		"- Para esta receta, \"why\" es una frase corta (máximo 14 palabras) que resuma el plato o diga qué has tenido que completar.",
		"- steps: los pasos de la receta, de 3 a 10, cortos y en imperativo.",
		"- role: \"postre\" si es un dulce o un postre (galletas, bizcochos, tartas, flanes, helados, magdalenas, brownies, natillas…); si no, \"plato\". Un postre no entra en el menú semanal: rellena igualmente los demás campos (protein \"ninguna\" o la que tenga, carb \"ninguno\" si no aplica)."
	].join("\n");
	const lines = [`Origen: ${source.origin}.`];
	if (source.title) lines.push(`Título: ${source.title}`);
	if (source.description) lines.push("", "Descripción:", source.description);
	if (source.transcript) lines.push("", "Lo que se dice en el vídeo (subtítulos automáticos, puede tener errores):", source.transcript);
	if (source.page) lines.push("", "Contenido:", source.page);
	const p = [];
	if (prefs.allergies.length) p.push(`Alergias e intolerancias: ${prefs.allergies.join(", ")}. No las quites de la receta, pero menciónalo en "why" si aparecen.`);
	if (prefs.air_fryer) p.push("Tienen freidora de aire.");
	if (p.length) lines.push("", ...p);
	lines.push("", "Devuelve el json con la receta.");
	return {
		system,
		user: lines.join("\n")
	};
}
var NoRecipeError = class extends Error {};
/** La receta de la respuesta. NoRecipeError si la IA dice que no hay receta; BadIdeasError si no se lee. */
function parseImported(content) {
	let data;
	try {
		data = JSON.parse(content);
	} catch {
		throw new BadIdeasError("La respuesta no es JSON");
	}
	const raw = data?.ideas;
	if (Array.isArray(raw) && raw.length === 0) throw new NoRecipeError("No hay receta");
	return parseIdeas(content, []).ideas[0];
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
// server/import.ts
var FETCH_TIMEOUT_MS = 15e3;
var AI_TIMEOUT_MS = 4e4;
var MAX_PAGE_BYTES = 3e6;
var BROWSER_HEADERS = {
	"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
	Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
	"Accept-Language": "es-ES,es;q=0.9,en;q=0.8"
};
/** Descarga una página siguiendo redirecciones, pero solo hacia webs públicas. */
async function fetchPage(start, signal) {
	let url = start;
	for (let hop = 0; hop < 5; hop++) {
		if (!isPublicHost(url.hostname) || !/^https?:$/.test(url.protocol)) throw new HttpError(400, "BAD_INPUT", "Ese enlace no se puede abrir.");
		let response;
		try {
			response = await fetch(url, {
				headers: BROWSER_HEADERS,
				redirect: "manual",
				signal
			});
		} catch {
			throw new HttpError(502, "UNREADABLE", "No se ha podido abrir el enlace.");
		}
		const next = response.headers.get("location");
		if (response.status >= 300 && response.status < 400 && next) {
			url = new URL(next, url);
			continue;
		}
		if (!response.ok) {
			console.log("import: la página responde", response.status, url.hostname);
			throw new HttpError(502, "UNREADABLE", "La página no se ha podido leer.");
		}
		if (Number(response.headers.get("content-length") ?? 0) > MAX_PAGE_BYTES) throw new HttpError(502, "UNREADABLE", "La página es demasiado grande.");
		const buffer = await response.arrayBuffer();
		if (buffer.byteLength > MAX_PAGE_BYTES) throw new HttpError(502, "UNREADABLE", "La página es demasiado grande.");
		return {
			url,
			html: new TextDecoder("utf-8").decode(buffer)
		};
	}
	throw new HttpError(502, "UNREADABLE", "El enlace redirige demasiadas veces.");
}
async function fromTikTok(start, signal) {
	const short = !/\/(video|photo)\/\d+/.test(start.pathname);
	let url = start;
	let html = "";
	if (short) ({url, html} = await fetchPage(start, signal));
	const page = tiktokPageUrl(url);
	if (!short || page.toString() !== url.toString()) ({html} = await fetchPage(page, signal));
	const post = parseTikTokHtml(html);
	if (!post) {
		console.log("import: TikTok sin datos", html.length);
		throw new HttpError(502, "UNREADABLE", "TikTok no ha dejado leer este post.");
	}
	let transcript = null;
	const sub = pickSubtitle(post.subtitles);
	if (sub) try {
		const r = await fetch(sub.url, {
			headers: {
				...BROWSER_HEADERS,
				Referer: "https://www.tiktok.com/"
			},
			signal
		});
		if (r.ok) transcript = vttToText(await r.text()) || null;
	} catch {}
	console.log("import: TikTok", {
		carousel: post.isCarousel,
		desc: post.description.length,
		transcript: transcript?.length ?? 0
	});
	return {
		source: {
			origin: post.author ? `TikTok de @${post.author}` : "TikTok",
			title: post.title,
			description: post.description,
			transcript
		},
		carousel: post.isCarousel,
		link: cleanSourceUrl(page)
	};
}
async function fromWeb(start, signal) {
	const { url, html } = await fetchPage(start, signal);
	const host = url.hostname.replace(/^www\./, "");
	const recipe = jsonLdRecipeText(html);
	if (recipe) return {
		source: {
			origin: `web ${host}`,
			page: recipe
		},
		link: cleanSourceUrl(url)
	};
	const { title, text } = pageText(html);
	if (text.length < 80) throw new HttpError(502, "UNREADABLE", "La página no tiene texto que leer.");
	return {
		source: {
			origin: `web ${host}`,
			title,
			page: text
		},
		link: cleanSourceUrl(url)
	};
}
async function handle(request) {
	try {
		if (request.method !== "POST") return json({ error: "METHOD" }, 405);
		const { db, householdId } = await requireHousehold(request);
		const body = await request.json().catch(() => null);
		let input;
		try {
			input = readInput(body?.input);
		} catch (error) {
			if (error instanceof BadInputError) throw new HttpError(400, "BAD_INPUT", error.message);
			throw error;
		}
		const prefsRes = await db.from("ai_preferences").select("allergies, air_fryer").eq("household_id", householdId).maybeSingle();
		const prefs = {
			...DEFAULT_PREFERENCES,
			...prefsRes.data ?? {}
		};
		const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
		let source;
		let carousel = false;
		let link = null;
		if (input.kind === "text") source = {
			origin: "texto pegado",
			page: input.text
		};
		else if (isTikTok(input.url)) ({source, carousel, link} = await fromTikTok(input.url, signal));
		else ({source, link} = await fromWeb(input.url, signal));
		if (carousel && !source.transcript && !looksLikeRecipe(source.description ?? "")) throw new HttpError(422, "CAROUSEL", "La receta está en las fotos del carrusel y aún no sé leerlas.");
		await takeQuota(householdId);
		const { system, user } = buildImportMessages(source, prefs);
		const aiSignal = AbortSignal.timeout(AI_TIMEOUT_MS);
		for (let attempt = 0;; attempt++) {
			const { content, finish } = await askDeepSeek("import", system, user, aiSignal);
			try {
				if (finish === "length") throw new BadIdeasError("Respuesta cortada");
				return json({
					recipe: {
						...parseImported(content),
						source: link
					},
					carousel
				});
			} catch (error) {
				if (error instanceof NoRecipeError) throw carousel ? new HttpError(422, "CAROUSEL", "La receta está en las fotos del carrusel y aún no sé leerlas.") : new HttpError(422, "NO_RECIPE", "No he encontrado ninguna receta ahí.");
				if (!(error instanceof BadIdeasError)) throw error;
				console.error("import: respuesta no válida", error.message);
				if (attempt > 0) throw new HttpError(502, "BAD_OUTPUT", "No se ha podido leer la receta.");
			}
		}
	} catch (error) {
		return errorResponse("import", error);
	}
}
var import_default = nodeHandler(handle);
export { import_default as default, handle };
