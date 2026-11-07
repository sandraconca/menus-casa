import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// src/shopping/list.ts
var r3$2 = (n) => Math.round(n * 1e3) / 1e3;
var MEAL_ORDER = {
	comida: 0,
	cena: 1
};
/** Huecos que cuentan: planificados con plato (también los pasados o bloqueados), en orden. */
function plannedSlots(slots) {
	return slots.filter((s) => s.status === "planificado" && s.dishId).sort((a, b) => a.date.localeCompare(b.date) || MEAL_ORDER[a.meal] - MEAL_ORDER[b.meal]);
}
/** Platos (y acompañamientos) de cada hueco planificado; un plato repetido cuenta cada vez. */
function slotDishes(slots, dishes) {
	return plannedSlots(slots).flatMap((slot) => [slot.dishId, slot.sideDishId].flatMap((id) => {
		const dish = id ? dishes.get(id) : void 0;
		return dish ? [{
			slot,
			dish
		}] : [];
	}));
}
/** Lo que pide el menú, por ingrediente: cantidad_receta × comensales / raciones_base, sumado por unidad. */
function weekNeeds(slots, dishes, links, ingredients, diners) {
	const byDish = /* @__PURE__ */ new Map();
	for (const l of links) byDish.set(l.dish_id, [...byDish.get(l.dish_id) ?? [], l]);
	const needs = /* @__PURE__ */ new Map();
	for (const { slot, dish } of slotDishes(slots, dishes)) {
		const scale = diners / dish.servings_base;
		for (const l of byDish.get(dish.id) ?? []) {
			const ingredient = ingredients.get(l.ingredient_id);
			if (!ingredient) continue;
			const need = needs.get(ingredient.id) ?? {
				ingredient,
				amounts: [],
				toTaste: false,
				sources: []
			};
			needs.set(ingredient.id, need);
			const quantity = l.quantity === null || l.unit === null ? null : r3$2(l.quantity * scale);
			need.sources.push({
				date: slot.date,
				meal: slot.meal,
				dishName: dish.name,
				quantity,
				unit: quantity === null ? null : l.unit
			});
			if (quantity === null) {
				need.toTaste = true;
				continue;
			}
			const same = need.amounts.find((a) => a.unit === l.unit);
			if (same) same.quantity = r3$2(same.quantity + quantity);
			else need.amounts.push({
				unit: l.unit,
				quantity
			});
		}
	}
	return [...needs.values()].sort((a, b) => a.ingredient.name.localeCompare(b.ingredient.name, "es"));
}
var NO_DECISION = {
	have_qty: null,
	have_unit: null,
	have_all: false,
	have_amounts: null,
	bought: false,
	bought_qty: null,
	bought_amounts: null,
	excluded: false,
	wanted: false,
	product_id: null,
	product_state: null
};
var amountSum = (amounts, unit) => r3$2(amounts.filter((a) => a.unit === unit).reduce((n, a) => n + a.quantity, 0));
function lineOf(need, decision = NO_DECISION) {
	const single = need.amounts.length === 1 && !need.toTaste ? need.amounts[0] : null;
	let have = "nada";
	let pending = need.amounts;
	const snapshot = decision.have_amounts && decision.have_amounts.length > 0 ? decision.have_amounts : null;
	if (snapshot) {
		let anyCovered = false;
		pending = need.amounts.map((a) => {
			const covered = amountSum(snapshot, a.unit);
			if (covered > 0) anyCovered = true;
			return {
				unit: a.unit,
				quantity: r3$2(Math.max(0, a.quantity - covered))
			};
		}).filter((a) => a.quantity > 0);
		have = pending.length === 0 ? "todo" : anyCovered ? "parte" : "nada";
	} else if (decision.have_all) {
		pending = [];
		have = "todo";
	} else if (single && decision.have_qty !== null && decision.have_unit === single.unit) {
		const left = r3$2(Math.max(0, single.quantity - decision.have_qty));
		pending = left > 0 ? [{
			unit: single.unit,
			quantity: left
		}] : [];
		have = left === 0 ? "todo" : decision.have_qty > 0 ? "parte" : "nada";
	}
	const toBuy = pending.length > 0 || need.toTaste && have !== "todo";
	let grew = false;
	if (decision.bought && decision.bought_amounts && decision.bought_amounts.length > 0) grew = pending.some((a) => a.quantity > amountSum(decision.bought_amounts, a.unit));
	else grew = Boolean(single && pending[0] && decision.bought_qty !== null && pending[0].quantity > decision.bought_qty);
	return {
		need,
		decision,
		single,
		have,
		pending,
		toBuy,
		bought: decision.bought && !grew,
		boughtStale: decision.bought && grew
	};
}
// src/shopping/purchase.ts
var r3$1 = (n) => Math.round(n * 1e3) / 1e3;
/**
* Una unidad de venta: envase = 1; granel = mínimo que permite la tienda.
* El coste es el de esa cantidad, no una estimación de la receta.
*/
function oneSaleUnit(p) {
	if (p.selling_method === "granel") {
		const quantity = p.min_amount && p.min_amount > 0 ? p.min_amount : p.step && p.step > 0 ? p.step : 1;
		const price = p.bulk_price ?? p.reference_price;
		if (price === null) return {
			quantity,
			cost: null,
			price: null
		};
		const per = (p.size_format ?? p.reference_unit ?? "").toLowerCase();
		return {
			quantity,
			cost: per === "g" || per === "ml" ? r3$1(quantity / 1e3 * price) : r3$1(quantity * price),
			price
		};
	}
	return {
		quantity: 1,
		cost: p.pack_price,
		price: p.pack_price
	};
}
// src/shopping/mercadona-proposal.ts
var r3 = (n) => Math.round(n * 1e3) / 1e3;
function fingerprint(value) {
	const text = JSON.stringify(value);
	let a = 2166136261;
	let b = 522970236;
	for (let i = 0; i < text.length; i++) {
		const c = text.charCodeAt(i);
		a ^= c;
		a = Math.imul(a, 16777619);
		b ^= c + i;
		b = Math.imul(b, 16777619);
	}
	return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}
var formatOf = (p) => {
	const size = p.size !== null && p.size_format !== null ? `${p.size.toLocaleString("es-ES", {
		maximumFractionDigits: 3,
		useGrouping: false
	})} ${p.size_format}` : null;
	return [p.packaging, size].filter(Boolean).join(" · ") || "formato sin especificar";
};
var cartTotal = (cart) => {
	const summary = cart.summary?.total;
	if (typeof summary === "number" && Number.isFinite(summary)) return summary;
	let total = 0;
	for (const line of cart.lines) {
		if (typeof line.product.price !== "number" || !Number.isFinite(line.product.price)) return null;
		total += line.product.price * line.quantity;
	}
	return r3(total);
};
/**
* Construye la propuesta. Cada producto se envía una sola vez con una unidad de venta;
* si ya está en el carrito no se toca. Los productos al peso usan el mínimo de la tienda.
*/
function buildMercadonaProposal(input) {
	const cart = input.cart;
	if (!cart?.id || !input.customerId || !input.listId || !input.weekStart) throw new Error("Faltan datos para vincular la propuesta a la cuenta, la lista o el carrito.");
	if (!Number.isInteger(cart.version)) throw new Error("El carrito no trae una versión utilizable.");
	const byCart = new Map(cart.lines.map((line) => [String(line.product.id), line]));
	const selected = /* @__PURE__ */ new Map();
	const pending = [];
	const bought = [];
	for (const need of input.needs) {
		const decision = input.decisions.get(need.ingredient.id) ?? NO_DECISION;
		if (decision.excluded) continue;
		if (need.ingredient.is_basic && !decision.wanted) continue;
		if (decision.bought) {
			bought.push({
				ingredientId: need.ingredient.id,
				name: need.ingredient.name,
				quantity: ""
			});
			continue;
		}
		if (!lineOf(need, decision).toBuy) continue;
		if (!decision.product_id) {
			pending.push({
				ingredientId: need.ingredient.id,
				name: need.ingredient.name,
				reason: "Sin producto elegido",
				pending: "—"
			});
			continue;
		}
		const imported = input.products.get(decision.product_id);
		if (!imported) {
			pending.push({
				ingredientId: need.ingredient.id,
				name: need.ingredient.name,
				reason: "El producto ya no está en el catálogo",
				pending: "—"
			});
			continue;
		}
		const current = input.currentProducts.get(decision.product_id);
		if (!current || current.published === false) {
			pending.push({
				ingredientId: need.ingredient.id,
				name: need.ingredient.name,
				reason: "Mercadona ya no vende o no publica este producto",
				pending: "—"
			});
			continue;
		}
		if (!selected.has(decision.product_id)) selected.set(decision.product_id, {
			product: imported,
			current,
			name: current.name
		});
	}
	for (const extra of input.extras ?? []) {
		if (input.boughtExtraIds?.has(extra.id)) continue;
		const current = input.currentProducts.get(extra.product.id);
		if (!current || current.published === false) {
			pending.push({
				ingredientId: `extra:${extra.id}`,
				name: extra.name,
				reason: "Mercadona ya no vende o no publica este producto",
				pending: "—"
			});
			continue;
		}
		if (!selected.has(extra.product.id)) selected.set(extra.product.id, {
			product: extra.product,
			current,
			name: current.name
		});
	}
	for (const extra of input.pendingExtras ?? []) pending.push({
		ingredientId: `extra:${extra.name}`,
		name: extra.name,
		reason: extra.reason,
		pending: "—"
	});
	const items = [];
	const priceChanges = [];
	for (const [productId, entry] of selected) {
		const unit = oneSaleUnit(entry.current);
		const cartLine = byCart.get(productId);
		const cartQty = cartLine && Number.isFinite(cartLine.quantity) ? cartLine.quantity : 0;
		const existing = cartQty > 0;
		const state = existing ? "covered" : "add";
		const priceFrom = cartLine?.product.price ?? null;
		const priceTo = unit.price;
		if (priceFrom !== null && priceTo !== null && priceFrom !== priceTo) priceChanges.push({
			productId,
			name: entry.name,
			from: priceFrom,
			to: priceTo
		});
		items.push({
			productId,
			name: entry.name,
			format: formatOf(entry.current),
			requiredQty: unit.quantity,
			cartQty: Math.max(0, cartQty),
			finalQty: existing ? cartQty : unit.quantity,
			state,
			reason: null,
			priceFrom,
			priceTo,
			priceChanged: priceFrom !== null && priceTo !== null && priceFrom !== priceTo
		});
	}
	const listedIds = new Set(items.map((item) => item.productId));
	const foreignLines = cart.lines.filter((line) => !listedIds.has(String(line.product.id))).map((line) => ({
		productId: String(line.product.id),
		name: line.product.name?.trim() || String(line.product.id),
		quantity: line.quantity
	}));
	let totalProposed = cartTotal(cart);
	let partial = pending.length > 0;
	if (totalProposed !== null) for (const item of items) {
		if (item.state !== "add") continue;
		if (item.priceTo === null || !Number.isFinite(item.priceTo)) {
			totalProposed = null;
			partial = true;
			break;
		}
		totalProposed = r3(totalProposed + item.requiredQty * item.priceTo);
	}
	else partial = true;
	const counts = {
		add: items.filter((item) => item.state === "add").length,
		increase: 0,
		covered: items.filter((item) => item.state === "covered").length,
		pending: pending.length
	};
	const accountRef = fingerprint({ customerId: input.customerId }).slice(0, 8);
	const hash = fingerprint({
		accountRef,
		customerId: input.customerId,
		cartId: cart.id,
		version: cart.version,
		listId: input.listId,
		weekStart: input.weekStart,
		needs: input.needs.map((need) => ({
			id: need.ingredient.id,
			sources: need.sources,
			toTaste: need.toTaste
		})),
		decisions: input.needs.map((need) => [need.ingredient.id, input.decisions.get(need.ingredient.id) ?? NO_DECISION]),
		extras: (input.extras ?? []).map((extra) => ({
			id: extra.id,
			product: extra.product.id
		})),
		cartLines: cart.lines.map((line) => ({
			id: line.product.id,
			quantity: line.quantity,
			sources: line.sources ?? []
		})),
		items,
		pending,
		bought
	});
	return {
		weekStart: input.weekStart,
		listId: input.listId,
		accountRef,
		cartId: cart.id,
		version: cart.version,
		items,
		pending,
		bought,
		foreignLines,
		priceChanges,
		totalCurrent: cartTotal(cart),
		totalProposed,
		partial,
		counts,
		fingerprint: hash
	};
}
// src/shopping/mercadona-selection.ts
function selectProposal(proposal, selectedIds) {
	const valid = new Set(proposal.items.filter((item) => item.state === "add" || item.state === "increase").filter((item) => selectedIds.includes(item.productId)).map((item) => item.productId));
	const selectedItems = proposal.items.filter((item) => valid.has(item.productId));
	let selectedCost = 0;
	for (const item of selectedItems) {
		if (item.priceTo === null || item.finalQty === null) {
			selectedCost = null;
			break;
		}
		selectedCost += (item.finalQty - item.cartQty) * item.priceTo;
	}
	return {
		selectedIds: [...valid],
		selectedItems,
		selectedCost,
		fingerprint: `${proposal.fingerprint}-${[...valid].sort().join(",")}`
	};
}
/** El cuerpo parte de todas las líneas del carrito; solo modifica/añade las seleccionadas. */
function bodyForSelection(rawCart, selected) {
	const lines = rawCart.lines.map((line) => ({
		product_id: line.product.id,
		quantity: line.quantity,
		sources: [...line.sources ?? []]
	}));
	for (const item of selected.selectedItems) {
		const existing = lines.find((line) => line.product_id === item.productId);
		if (existing && item.finalQty !== null) existing.quantity = item.finalQty;
		else if (!existing && item.finalQty !== null) lines.push({
			product_id: item.productId,
			quantity: item.finalQty,
			sources: ["+CT"]
		});
	}
	return {
		version: rawCart.version,
		lines
	};
}
// src/mercadona/adapter.ts
var PHOTO_HOST = "prod-mercadona.imgix.net";
/** Minúsculas, sin tildes y con un solo espacio: para buscar. */
function searchText(text) {
	return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}
function num(v) {
	if (v === null || v === void 0 || v === "") return null;
	const n = typeof v === "number" ? v : Number(v);
	return Number.isFinite(n) ? n : null;
}
var text = (v) => typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ") : null;
var round = (n) => Math.round(n * 1e3) / 1e3;
/** Solo fotos HTTPS del servidor de imágenes de Mercadona; con otro tamaño si se pide. */
function photoUrl(url, size) {
	if (typeof url !== "string") return null;
	let u;
	try {
		u = new URL(url);
	} catch {
		return null;
	}
	if (u.protocol !== "https:" || u.hostname !== PHOTO_HOST || !u.pathname.startsWith("/images/")) return null;
	if (size) {
		u.searchParams.set("fit", "crop");
		u.searchParams.set("w", String(size));
		u.searchParams.set("h", String(size));
	}
	return u.toString();
}
function referenceUnit(format) {
	switch (typeof format === "string" ? format.toLowerCase() : null) {
		case "kg": return "kg";
		case "l": return "l";
		case "dc":
		case "dz": return "docena";
		case "ud":
		case "u": return "ud";
		default: return null;
	}
}
/** Lo aprovechable de un envase en la unidad de las recetas (g, ml o ud). */
function usable(p) {
	const none = {
		qty: null,
		unit: null,
		basis: null
	};
	if (p.selling_method === "granel") return none;
	if (p.drained_weight !== null && p.drained_weight > 0) return {
		qty: round(p.drained_weight * 1e3),
		unit: "g",
		basis: "escurrido"
	};
	if (p.size === null || p.size <= 0) return none;
	const basis = p.approx_size ? "aproximado" : "contenido";
	switch (p.size_format?.toLowerCase()) {
		case "kg": return {
			qty: round(p.size * 1e3),
			unit: "g",
			basis
		};
		case "g": return {
			qty: round(p.size),
			unit: "g",
			basis
		};
		case "l": return {
			qty: round(p.size * 1e3),
			unit: "ml",
			basis
		};
		case "ml": return {
			qty: round(p.size),
			unit: "ml",
			basis
		};
		case "ud": return {
			qty: p.size,
			unit: "ud",
			basis
		};
		default: return none;
	}
}
function adaptProduct(raw, ctx) {
	if (!raw || typeof raw !== "object") return {
		ok: false,
		id: null,
		error: "ficha vacía"
	};
	const r = raw;
	const id = typeof r.id === "string" || typeof r.id === "number" ? String(r.id).trim() : "";
	if (!id) return {
		ok: false,
		id: null,
		error: "sin id"
	};
	const name = text(r.display_name);
	if (!name) return {
		ok: false,
		id,
		error: "sin nombre"
	};
	const pi = r.price_instructions;
	if (!pi || typeof pi !== "object") return {
		ok: false,
		id,
		error: "sin precios"
	};
	const p = pi;
	if (p.selling_method !== 0 && p.selling_method !== 1) return {
		ok: false,
		id,
		error: `método de venta desconocido (${String(p.selling_method)})`
	};
	const selling_method = p.selling_method === 1 ? "granel" : "envase";
	const bulk = selling_method === "granel";
	const size = num(p.unit_size);
	const size_format = text(p.size_format);
	const approx_size = p.approx_size === true || r.is_variable_weight === true;
	const drained_weight = num(p.drained_weight);
	const use = usable({
		selling_method,
		size,
		size_format,
		approx_size,
		drained_weight
	});
	const per100 = typeof p.reference_format === "string" ? p.reference_format.replace(/\s+/g, "").toLowerCase() : null;
	const rawReference = num(p.reference_price);
	const reference_price = rawReference !== null && (per100 === "100g" || per100 === "100ml") ? round(rawReference * 10) : rawReference;
	const pack_price = bulk ? null : num(p.unit_price);
	if (pack_price === null && reference_price === null) return {
		ok: false,
		id,
		error: "sin ningún precio"
	};
	const thumb = photoUrl(r.thumbnail);
	const weekdays = Array.isArray(r.unavailable_weekdays) ? r.unavailable_weekdays.filter((d) => Number.isInteger(d)) : [];
	return {
		ok: true,
		product: {
			context: ctx.context,
			id,
			name,
			brand: text(r.brand),
			category_id: ctx.categoryId,
			category: ctx.category,
			packaging: text(r.packaging),
			selling_method,
			size,
			size_format,
			approx_size,
			is_pack: p.is_pack === true,
			pack_size: num(p.pack_size),
			total_units: num(p.total_units),
			drained_weight,
			usable_qty: use.qty,
			usable_unit: use.unit,
			usable_basis: use.basis,
			min_amount: bulk ? num(p.min_bunch_amount) : null,
			step: bulk ? num(p.increment_bunch_amount) : null,
			pack_price,
			reference_price,
			reference_unit: per100 === "100g" ? "kg" : per100 === "100ml" ? "l" : referenceUnit(p.reference_format),
			bulk_price: num(p.bulk_price),
			published: r.published !== false,
			unavailable_from: text(r.unavailable_from),
			unavailable_weekdays: weekdays,
			thumbnail_url: thumb,
			photo_url: thumb ? photoUrl(thumb, 600) : null,
			share_url: typeof r.share_url === "string" && r.share_url.startsWith("https://tienda.mercadona.es/") ? r.share_url : null,
			search: searchText(name),
			price_date: ctx.priceDate
		}
	};
}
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
var AccessDeniedError = class extends MercadonaError {
	constructor(message, options = {}) {
		super(message, {
			...options,
			code: "ACCESS_DENIED"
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
/** Ficha actual de un producto con la sesión de la cuenta; no modifica nada. */
async function getCurrentProduct({ accessToken, productId, deviceId = randomUUID(), fetchImpl = fetch, baseUrl = MERCADONA_API }) {
	let response;
	try {
		response = await fetchImpl(`${baseUrl}/products/${encodeURIComponent(productId)}/?lang=es`, {
			method: "GET",
			headers: {
				Accept: "application/json",
				"Accept-Language": "es",
				Authorization: `Bearer ${accessToken}`,
				"X-Customer-Device-Id": deviceId
			},
			redirect: "manual"
		});
	} catch (error) {
		throw new UnexpectedResponseError("No se pudo consultar la ficha actual del producto.", { cause: error });
	}
	if (response.status === 401) throw new SessionExpiredError("La sesión caducó al consultar un producto.", { status: 401 });
	if (response.status === 403) throw new AccessDeniedError("La cuenta no tiene acceso a la ficha del producto.", { status: 403 });
	if (response.status === 429) throw new RateLimitedError("Mercadona ha limitado las peticiones de fichas.", { status: 429 });
	if (response.status === 404) return null;
	if (!response.ok) throw new UnexpectedResponseError(`Mercadona respondió ${response.status} al consultar un producto.`, { status: response.status });
	const product = await jsonOrThrow(response, "Ficha de producto");
	if (!product || typeof product !== "object") throw new UnexpectedResponseError("La ficha del producto no tiene un formato utilizable.");
	return product;
}
/** Lee el carrito. Nunca hace PUT/POST sobre el carrito ni crea pedidos. */
async function getCart({ accessToken, customerId, deviceId = randomUUID(), fetchImpl = fetch, baseUrl = MERCADONA_API }) {
	let response;
	try {
		response = await fetchImpl(`${baseUrl}/customers/${encodeURIComponent(customerId)}/cart/`, {
			method: "GET",
			headers: {
				Accept: "application/json",
				"Accept-Language": "es",
				Authorization: `Bearer ${accessToken}`,
				"X-Customer-Device-Id": deviceId
			},
			redirect: "manual"
		});
	} catch (error) {
		throw new UnexpectedResponseError("No se pudo conectar con Mercadona al leer el carrito.", { cause: error });
	}
	if (response.status === 401) throw new SessionExpiredError("Mercadona rechazó la sesión al leer el carrito.", { status: 401 });
	if (response.status === 403) throw new AccessDeniedError("La cuenta no tiene acceso a este carrito.", { status: 403 });
	if (response.status === 429) throw new RateLimitedError("Mercadona ha limitado las peticiones. Espera antes de volver a probar.", { status: 429 });
	if (!response.ok) throw new UnexpectedResponseError(`Mercadona respondió ${response.status} al leer el carrito.`, { status: response.status });
	const cart = await jsonOrThrow(response, "Lectura del carrito");
	if (!cart || typeof cart !== "object" || !Array.isArray(cart.lines)) throw new UnexpectedResponseError("La respuesta del carrito no contiene una lista de líneas.");
	return cart;
}
// scripts/mercadona/write-cart.mjs
var CartWriteError = class extends Error {
	constructor(message, { code = "WRITE_ERROR", status = null, details = null, cause = void 0 } = {}) {
		super(message, { cause });
		this.name = this.constructor.name;
		this.code = code;
		this.status = status;
		this.details = details;
	}
};
var CartValidationError = class extends CartWriteError {
	constructor(message, options = {}) {
		super(message, {
			...options,
			code: "VALIDATION"
		});
	}
};
var CartConflictError = class extends CartWriteError {
	constructor(message, options = {}) {
		super(message, {
			...options,
			code: "CONFLICT"
		});
	}
};
var WriteValidationError = class extends CartWriteError {
	constructor(message, options = {}) {
		super(message, {
			...options,
			code: "WRITE_VALIDATION"
		});
	}
};
var AmbiguousWriteError = class extends CartWriteError {
	constructor(message, options = {}) {
		super(message, {
			...options,
			code: "AMBIGUOUS"
		});
	}
};
function productIdOf(line) {
	const raw = line?.product?.id ?? line?.product_id;
	return raw === void 0 || raw === null ? null : String(raw);
}
function normalizeLine(line) {
	const productId = productIdOf(line);
	if (!productId) throw new CartValidationError("Hay una línea sin identificador de producto.");
	const quantity = Number(line?.quantity);
	if (!Number.isFinite(quantity) || quantity <= 0) throw new CartValidationError(`La línea ${productId} no tiene una cantidad positiva.`);
	if (!Array.isArray(line?.sources) || line.sources.some((source) => typeof source !== "string")) throw new CartValidationError(`La línea ${productId} no trae sources utilizables; no se enviará una lista incompleta.`);
	return {
		productId,
		quantity,
		sources: [...line.sources]
	};
}
function normalizeCart(cart) {
	if (!cart || typeof cart !== "object" || !Array.isArray(cart.lines)) throw new CartValidationError("La respuesta del carrito no contiene líneas.");
	const lines = cart.lines.map(normalizeLine);
	const ids = /* @__PURE__ */ new Set();
	for (const line of lines) {
		if (ids.has(line.productId)) throw new CartValidationError(`El producto ${line.productId} aparece duplicado en el carrito.`);
		ids.add(line.productId);
	}
	return lines;
}
function conflictFrom(status, details) {
	if (status === 409) return true;
	if (status !== 400) return false;
	const text = JSON.stringify(details ?? "").toLowerCase();
	return /version/.test(text) && /(conflict|cambi|desactualiz|expected|actual|outdated|stale|optimista)/.test(text);
}
/** PUT del carrito completo. No reintenta nada. */
async function putCart({ state, body, fetchImpl = fetch, baseUrl = MERCADONA_API }) {
	let response;
	try {
		response = await fetchImpl(`${baseUrl}/customers/${encodeURIComponent(state.customerId)}/cart/`, {
			method: "PUT",
			headers: {
				Accept: "application/json",
				"Accept-Language": "es",
				"Content-Type": "application/json",
				Authorization: `Bearer ${state.accessToken}`,
				"X-Customer-Device-Id": state.deviceId
			},
			body: JSON.stringify(body),
			redirect: "manual"
		});
	} catch (error) {
		throw new AmbiguousWriteError("No se pudo confirmar la escritura por un error de red o timeout. No se reintenta automáticamente.", { cause: error });
	}
	let details = null;
	const text = await response.text().catch(() => "");
	if (text) try {
		details = JSON.parse(text);
	} catch {
		details = text.slice(0, 500);
	}
	if (response.status === 401) throw new CartWriteError("La sesión caducó durante la escritura.", {
		code: "SESSION_EXPIRED",
		status: 401,
		details
	});
	if (response.status === 403) throw new CartWriteError("La cuenta no tiene permiso para escribir este carrito.", {
		code: "ACCESS_DENIED",
		status: 403,
		details
	});
	if (response.status === 429) throw new CartWriteError("Mercadona ha limitado las peticiones; no se reintenta.", {
		code: "RATE_LIMITED",
		status: 429,
		details
	});
	if (conflictFrom(response.status, details)) throw new CartConflictError("La versión del carrito ya no es la misma; no se aplica el cuerpo aprobado. Relee y vuelve a proponer.", {
		status: response.status,
		details
	});
	if (response.status === 400) throw new WriteValidationError("Mercadona rechazó la escritura por validación; no se interpreta como conflicto ni se reintenta.", {
		status: 400,
		details
	});
	if (!response.ok) throw new CartWriteError(`Mercadona respondió ${response.status} al escribir. No se reintenta.`, {
		code: "WRITE_ERROR",
		status: response.status,
		details
	});
	return details;
}
/** Compara el estado leído después del PUT con el cuerpo aprobado. */
function verifyApplied(body, cart) {
	let lines;
	try {
		lines = normalizeCart(cart);
	} catch {
		return "ambiguous";
	}
	const current = lines.map((line) => ({
		product_id: line.productId,
		quantity: line.quantity,
		sources: line.sources
	}));
	const expected = body.lines;
	if (JSON.stringify(current) === JSON.stringify(expected)) return "applied";
	if (expected.find((line) => !current.some((c) => c.product_id === line.product_id))) return "not-applied";
	return expected.every((line) => {
		const c = current.find((x) => x.product_id === line.product_id);
		return c && c.quantity === line.quantity && JSON.stringify(c.sources) === JSON.stringify(line.sources);
	}) && current.length === expected.length ? "applied" : "ambiguous";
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
function decryptToken(value) {
	const [version, ivText, tagText, dataText] = value.split(".");
	if (version !== "v1" || !ivText || !tagText || !dataText) throw new HttpError(500, "TOKEN_INVALID", "La sesión guardada no tiene un formato válido.");
	const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64"));
	decipher.setAuthTag(Buffer.from(tagText, "base64"));
	return Buffer.concat([decipher.update(Buffer.from(dataText, "base64")), decipher.final()]).toString("utf8");
}
/** Renueva con lease de base de datos y persiste el nuevo refresh token cifrado. */
async function getMercadonaAuth(householdId, db) {
	const { data: row, error } = await db.from("mercadona_sessions").select("encrypted_refresh_token").eq("household_id", householdId).maybeSingle();
	if (error) throw new HttpError(500, "SESSION_DB", "No se pudo leer la conexión de Mercadona.");
	if (!row) throw new HttpError(409, "NOT_CONNECTED", "Mercadona todavía no está conectada en este hogar.");
	const { data: claimed, error: claimError } = await db.rpc("mercadona_claim_refresh", {
		p_household: householdId,
		p_lease_seconds: 45
	});
	if (claimError) throw new HttpError(500, "LEASE_ERROR", "No se pudo coordinar la renovación de la sesión.");
	if (!claimed) throw new HttpError(409, "REFRESH_BUSY", "La sesión se está renovando; vuelve a intentarlo en unos segundos.");
	let auth;
	try {
		try {
			auth = await refreshSession(decryptToken(row.encrypted_refresh_token));
		} catch {
			throw new HttpError(401, "MERCADONA_SESSION", "La sesión de Mercadona caducó. Vuelve a conectarla.");
		}
		if (auth.refreshToken) {
			const { error: updateError } = await db.from("mercadona_sessions").update({
				encrypted_refresh_token: encryptToken(auth.refreshToken),
				updated_at: (/* @__PURE__ */ new Date()).toISOString()
			}).eq("household_id", householdId);
			if (updateError) throw new HttpError(500, "TOKEN_SAVE", "No se pudo guardar la sesión renovada.");
		}
	} finally {
		await db.rpc("mercadona_release_refresh", { p_household: householdId });
	}
	return auth;
}
async function loadGordiContext(householdId, weekStart, db) {
	const { data: menu, error: menuError } = await db.from("weekly_menus").select("id,week_start").eq("household_id", householdId).eq("week_start", weekStart).maybeSingle();
	if (menuError) throw new HttpError(500, "LIST_DB", "No se pudo leer la semana.");
	if (!menu) throw new HttpError(404, "NO_WEEK", "Esa semana no existe en Gordi's.");
	const [{ data: slots }, { data: dishes }, { data: links }, { data: ingredients }, { data: list }] = await Promise.all([
		db.from("menu_slots").select("date,meal,status,dish_id,side_dish_id,locked").eq("menu_id", menu.id),
		db.from("dishes").select("id,name,servings_base,ingredients_status").eq("household_id", householdId),
		db.from("dish_ingredients").select("id,dish_id,ingredient_id,quantity,unit,note").eq("household_id", householdId),
		db.from("ingredients").select("id,name,name_norm,section,is_basic,aliases").eq("household_id", householdId),
		db.from("shopping_lists").select("id,menu_id,diners").eq("menu_id", menu.id).maybeSingle()
	]);
	if (!list) throw new HttpError(404, "NO_LIST", "La lista de esa semana aún no existe.");
	const [{ data: decisions }, { data: extras }] = await Promise.all([db.from("shopping_list_ingredients").select("*").eq("list_id", list.id), db.from("shopping_list_extras").select("*").eq("list_id", list.id)]);
	if (!slots || !dishes || !links || !ingredients) throw new HttpError(500, "LIST_DATA", "Faltan datos de la lista.");
	const needs = weekNeeds(slots.map((s) => ({
		date: s.date,
		meal: s.meal,
		status: s.status,
		dishId: s.dish_id,
		sideDishId: s.side_dish_id,
		locked: s.locked
	})), new Map(dishes.map((d) => [d.id, d])), links, new Map(ingredients.map((i) => [i.id, i])), list.diners ?? 2);
	const decisionMap = new Map(decisions.map((row) => {
		const { ingredient_id, ...decision } = row;
		return [ingredient_id, decision];
	}));
	const extraRows = extras ?? [];
	const productsById = /* @__PURE__ */ new Map();
	const productIds = [...[...decisionMap.values()].flatMap((d) => d.product_id ? [d.product_id] : []), ...extraRows.flatMap((e) => e.product_id ? [e.product_id] : [])];
	if (productIds.length) {
		const { data: catalog } = await db.from("catalog_products").select("*").in("id", [...new Set(productIds)]);
		for (const row of catalog ?? []) productsById.set(String(row.id), row);
	}
	return {
		menu,
		list,
		needs,
		decisions: decisionMap,
		products: productsById,
		extras: extraRows.flatMap((e) => {
			if (!e.product_id) return [];
			const product = productsById.get(e.product_id);
			return product ? [{
				id: String(e.id),
				name: String(e.name),
				section: String(e.section),
				product
			}] : [];
		}),
		boughtExtraIds: new Set(extraRows.filter((e) => Boolean(e.bought)).map((e) => String(e.id))),
		pendingExtras: extraRows.filter((e) => !e.product_id || !(Number(e.buy_qty) > 0) || !e.buy_unit || !e.buy_format).map((e) => ({
			name: String(e.name),
			reason: "extra manual sin producto de Mercadona asociado"
		}))
	};
}
async function currentProductsFor(auth, productIds, imported) {
	const result = /* @__PURE__ */ new Map();
	for (const id of [...new Set(productIds)]) {
		const raw = await getCurrentProduct({
			accessToken: auth.accessToken,
			productId: id,
			deviceId: randomUUID()
		});
		if (!raw) continue;
		const base = imported.get(id);
		const adapted = adaptProduct(raw, {
			context: base?.context ?? "datania",
			categoryId: base?.category_id ?? 0,
			category: base?.category ?? "",
			priceDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
		});
		if (adapted.ok) result.set(id, adapted.product);
	}
	return result;
}
async function buildCloudProposal(householdId, weekStart, db, readDb = db) {
	const auth = await getMercadonaAuth(householdId, db);
	const context = await loadGordiContext(householdId, weekStart, readDb);
	const deviceId = randomUUID();
	let rawCart;
	try {
		rawCart = await getCart({
			accessToken: auth.accessToken,
			customerId: auth.customerId,
			deviceId
		});
	} catch {
		throw new HttpError(401, "MERCADONA_SESSION", "Mercadona rechazó la sesión. Vuelve a conectarla.");
	}
	const currentProducts = await currentProductsFor(auth, [...context.products.keys()], context.products);
	const cart = {
		id: String(rawCart.id),
		version: Number(rawCart.version),
		summary: { total: rawCart.summary?.total ?? null },
		lines: (rawCart.lines ?? []).map((line) => {
			const product = line.product ?? {};
			const id = String(product.id);
			const current = currentProducts.get(id);
			return {
				product: {
					id,
					name: current?.name ?? String(product.display_name ?? product.name ?? id),
					price: Number(product.price_instructions?.unit_price ?? current?.pack_price ?? null),
					packaging: current?.packaging ?? product.packaging ?? null,
					published: current?.published ?? product.published !== false
				},
				quantity: Number(line.quantity),
				sources: Array.isArray(line.sources) ? line.sources : []
			};
		})
	};
	const proposal = buildMercadonaProposal({
		weekStart,
		listId: context.list.id,
		customerId: auth.customerId,
		context: "datania",
		cart,
		needs: context.needs,
		decisions: context.decisions,
		products: context.products,
		currentProducts,
		extras: context.extras,
		boughtExtraIds: context.boughtExtraIds,
		pendingExtras: context.pendingExtras
	});
	return {
		auth,
		context,
		rawCart,
		proposal,
		currentProducts,
		deviceId
	};
}
var selectionOf = selectProposal;
function proposalResponse(built, selectedIds) {
	const allSelectable = built.proposal.items.filter((item) => item.state === "add" || item.state === "increase").map((item) => item.productId);
	const selected = selectProposal(built.proposal, selectedIds ?? allSelectable);
	const totalProposed = built.proposal.totalCurrent !== null && selected.selectedCost !== null ? Math.round((built.proposal.totalCurrent + selected.selectedCost) * 100) / 100 : null;
	return {
		weekStart: built.proposal.weekStart,
		listId: built.proposal.listId,
		accountRef: built.proposal.accountRef,
		cartVersion: built.proposal.version,
		fingerprint: selected.fingerprint,
		items: built.proposal.items.map((item) => ({
			...item,
			thumbnailUrl: built.currentProducts.get(item.productId)?.thumbnail_url ?? null
		})),
		selectedIds: selected.selectedIds,
		selectedCost: selected.selectedCost,
		pending: built.proposal.pending,
		foreignLines: built.proposal.foreignLines,
		priceChanges: built.proposal.priceChanges,
		totalCurrent: built.proposal.totalCurrent,
		totalProposed,
		partial: built.proposal.partial || selected.selectedCost === null,
		counts: built.proposal.counts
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
// server/mercadona/apply.ts
var isDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
var signature = (cart) => JSON.stringify({
	version: cart.version,
	lines: cart.lines.map((line) => {
		const product = line.product ?? {};
		return {
			id: String(product.id),
			quantity: Number(line.quantity),
			sources: Array.isArray(line.sources) ? line.sources : []
		};
	})
});
async function mark(db, id, status, result) {
	await db.from("mercadona_operations").update({
		status,
		result,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("id", id);
}
async function handle(request) {
	return withErrors(async () => {
		if (request.method !== "POST") return json({ error: "METHOD" }, 405);
		const { householdId, userId, db, userDb } = await requireUser(request);
		let body;
		try {
			body = await request.json();
		} catch {
			throw new HttpError(400, "BAD_BODY", "Faltan datos para aplicar la propuesta.");
		}
		if (!isDate(body.weekStart)) throw new HttpError(400, "BAD_WEEK", "La semana no es válida.");
		if (typeof body.fingerprint !== "string" || !body.fingerprint) throw new HttpError(400, "NO_FINGERPRINT", "Falta la huella de la propuesta.");
		if (typeof body.operationId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.operationId)) throw new HttpError(400, "BAD_OPERATION", "La operación no es válida.");
		const selected = Array.isArray(body.selectedProductIds) ? body.selectedProductIds.filter((id) => typeof id === "string") : [];
		const { data: previous, error: previousError } = await db.from("mercadona_operations").select("*").eq("operation_key", body.operationId).maybeSingle();
		if (previousError) throw new HttpError(500, "OPERATION_DB", "No se pudo consultar la operación.");
		if (previous) {
			if (previous.status === "succeeded" && previous.result) return json({
				...previous.result,
				idempotent: true
			});
			return json({
				error: "OPERATION_EXISTS",
				message: "Esa operación ya existe y no está terminada.",
				status: previous.status
			}, 409);
		}
		const built = await buildCloudProposal(householdId, body.weekStart, db, userDb);
		const selection = selectionOf(built.proposal, selected);
		if (selection.fingerprint !== body.fingerprint) return json({
			error: "PROPOSAL_STALE",
			message: "La propuesta cambió. Revisa la nueva antes de confirmar.",
			proposal: proposalResponse(built, selected)
		}, 409);
		if (selection.selectedItems.length === 0) throw new HttpError(400, "NOTHING_SELECTED", "No hay productos válidos seleccionados.");
		const bodyToSend = bodyForSelection(built.rawCart, selection);
		if (signature(await getCart({
			accessToken: built.auth.accessToken,
			customerId: built.auth.customerId,
			deviceId: randomUUID()
		})) !== signature(built.rawCart)) return json({
			error: "CART_CHANGED",
			message: "El carrito cambió después de la propuesta. Vuelve a revisarla.",
			proposal: proposalResponse(await buildCloudProposal(householdId, body.weekStart, db), selected)
		}, 409);
		const { data: operation, error: insertError } = await db.from("mercadona_operations").insert({
			operation_key: body.operationId,
			household_id: householdId,
			user_id: userId,
			cart_id: String(built.rawCart.id),
			week_start: body.weekStart,
			fingerprint: selection.fingerprint,
			status: "pending"
		}).select("id").single();
		if (insertError) {
			if (insertError.code === "23505") return json({
				error: "OPERATION_IN_PROGRESS",
				message: "Hay otra operación pendiente sobre este carrito. Espera o comprueba el estado."
			}, 409);
			throw new HttpError(500, "OPERATION_SAVE", "No se pudo registrar la operación.");
		}
		try {
			await putCart({
				state: {
					customerId: built.auth.customerId,
					accessToken: built.auth.accessToken,
					deviceId: built.deviceId
				},
				body: bodyToSend
			});
		} catch (error) {
			if (error instanceof CartConflictError) {
				await mark(db, operation.id, "failed", { reason: "version_conflict" });
				return json({
					error: "CART_CONFLICT",
					message: "La versión del carrito cambió. No se aplicó el cuerpo; vuelve a revisar."
				}, 409);
			}
			if (error instanceof AmbiguousWriteError) {
				if (verifyApplied(bodyToSend, await getCart({
					accessToken: built.auth.accessToken,
					customerId: built.auth.customerId,
					deviceId: randomUUID()
				})) === "applied") {
					const result = {
						operationId: body.operationId,
						status: "succeeded",
						message: "Cambio aplicado y verificado tras un timeout."
					};
					await mark(db, operation.id, "succeeded", result);
					return json(result);
				}
				await mark(db, operation.id, "ambiguous", { reason: "timeout" });
				return json({
					error: "WRITE_AMBIGUOUS",
					message: "No se pudo confirmar el resultado. No se reintenta; comprueba el carrito.",
					operationId: body.operationId
				}, 202);
			}
			if (error instanceof CartWriteError) {
				await mark(db, operation.id, "failed", {
					code: error.code,
					status: error.status
				});
				return json({
					error: error.code,
					message: error.message
				}, error.status === 401 ? 401 : 400);
			}
			await mark(db, operation.id, "ambiguous", { reason: "unexpected" });
			throw error;
		}
		if (verifyApplied(bodyToSend, await getCart({
			accessToken: built.auth.accessToken,
			customerId: built.auth.customerId,
			deviceId: randomUUID()
		})) !== "applied") {
			await mark(db, operation.id, "ambiguous", { reason: "verification_mismatch" });
			return json({
				error: "VERIFY_MISMATCH",
				message: "La escritura terminó, pero la lectura no coincide. No se reintenta.",
				operationId: body.operationId
			}, 202);
		}
		const result = {
			operationId: body.operationId,
			status: "succeeded",
			selectedIds: selection.selectedIds,
			selectedCost: selection.selectedCost,
			totalProposed: proposalResponse(built, selected).totalProposed,
			message: "Cambio aplicado y verificado."
		};
		await mark(db, operation.id, "succeeded", result);
		return json(result);
	});
}
var apply_default = nodeHandler(handle);
export { apply_default as default };
