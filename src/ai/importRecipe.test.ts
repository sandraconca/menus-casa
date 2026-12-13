import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFERENCES, ideaToSave } from './ideas'
import {
  BadInputError,
  NoRecipeError,
  buildImportMessages,
  cleanSourceUrl,
  isPublicHost,
  jsonLdRecipeText,
  looksLikeRecipe,
  pageText,
  parseImported,
  parseTikTokHtml,
  pickSubtitle,
  readInput,
  tiktokPageUrl,
  vttToText,
} from './importRecipe'

const tiktokHtml = (item: unknown) =>
  `<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({
    __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: item } } },
  })}</script></html>`

describe('readInput', () => {
  it('reconoce un enlace compartido con texto alrededor', () => {
    const r = readInput('Mira esto https://vm.tiktok.com/ZNabc123/ 😍')
    expect(r.kind).toBe('url')
    if (r.kind === 'url') expect(r.url.hostname).toBe('vm.tiktok.com')
  })
  it('un texto largo con un enlace dentro es texto', () => {
    const text = `Pasta con nata. Ingredientes: 250 g de pasta, 1 cebolla, 150 g de longaniza, nata, 2 yemas y parmesano. ${'Pasos '.repeat(40)} https://x.com/a`
    expect(readInput(text).kind).toBe('text')
  })
  it('rechaza lo vacío, lo muy corto y las direcciones internas', () => {
    expect(() => readInput('  ')).toThrow(BadInputError)
    expect(() => readInput('pasta rica')).toThrow(BadInputError)
    expect(() => readInput('http://localhost:3000/x')).toThrow(BadInputError)
    expect(() => readInput('http://169.254.169.254/latest')).toThrow(BadInputError)
  })
})

describe('isPublicHost', () => {
  it('distingue webs públicas de direcciones privadas', () => {
    expect(isPublicHost('www.directoalpaladar.com')).toBe(true)
    expect(isPublicHost('8.8.8.8')).toBe(true)
    for (const h of ['10.0.0.1', '192.168.1.10', '172.20.0.1', '127.0.0.1', '[::1]', 'intranet', 'db.internal']) {
      expect(isPublicHost(h)).toBe(false)
    }
  })
})

describe('TikTok', () => {
  it('lee la descripción, el autor y los subtítulos de la página', () => {
    const post = parseTikTokHtml(
      tiktokHtml({
        desc: 'Pasta con nata 🗒️ingredientes - 250g de pasta',
        author: { uniqueId: 'diegodoal' },
        video: { subtitleInfos: [{ LanguageCodeName: 'spa-ES', Source: 'ASR', Format: 'webvtt', Url: 'https://cdn.example/s.vtt' }] },
      }),
    )
    expect(post).toEqual({
      author: 'diegodoal',
      title: null,
      description: 'Pasta con nata 🗒️ingredientes - 250g de pasta',
      isCarousel: false,
      subtitles: [{ lang: 'spa-ES', source: 'ASR', url: 'https://cdn.example/s.vtt' }],
    })
  })
  it('detecta los carruseles de fotos', () => {
    const post = parseTikTokHtml(tiktokHtml({ desc: 'Level: Easy', imagePost: { title: 'Marry me pasta', images: [{}, {}] } }))
    expect(post?.isCarousel).toBe(true)
    expect(post?.title).toBe('Marry me pasta')
  })
  it('null si la página no trae los datos', () => {
    expect(parseTikTokHtml('<html>captcha</html>')).toBeNull()
  })
  it('lee los carruseles con la dirección de vídeo y sin parámetros', () => {
    const u = tiktokPageUrl(new URL('https://www.tiktok.com/@negyyna/photo/7607583969453903126?is_from_webapp=1'))
    expect(u.toString()).toBe('https://www.tiktok.com/@negyyna/video/7607583969453903126')
  })
  it('prefiere los subtítulos originales y, si no, en español', () => {
    const mt = { lang: 'eng-US', source: 'MT', url: 'https://a' }
    const es = { lang: 'spa-ES', source: 'MT', url: 'https://b' }
    const asr = { lang: 'eng-US', source: 'ASR', url: 'https://c' }
    expect(pickSubtitle([mt, es, asr])).toBe(asr)
    expect(pickSubtitle([mt, es])).toBe(es)
    expect(pickSubtitle([])).toBeNull()
  })
  it('convierte WebVTT en texto seguido', () => {
    const vtt = 'WEBVTT\n\n00:00:00.080 --> 00:00:02.360\ntenía mucho antojo de pasta\n\n00:00:02.480 --> 00:00:02.880\npor China\n\n00:00:03.000 --> 00:00:04.000\npor China\n'
    expect(vttToText(vtt)).toBe('tenía mucho antojo de pasta por China')
  })
})

describe('webs de recetas', () => {
  it('lee la receta estándar (JSON-LD), también dentro de @graph y con secciones', () => {
    const ld = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', name: 'x' },
        {
          '@type': ['Recipe'],
          name: 'Lentejas &amp; chorizo',
          recipeYield: ['4', '4 raciones'],
          totalTime: 'PT45M',
          recipeIngredient: ['300 g de lentejas', '1 chorizo'],
          recipeInstructions: [{ '@type': 'HowToSection', name: 'Sofrito', itemListElement: [{ '@type': 'HowToStep', text: 'Pica la <b>cebolla</b>.' }] }, 'Añade las lentejas.'],
        },
      ],
    }
    const text = jsonLdRecipeText(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`)
    expect(text).toContain('Título: Lentejas & chorizo')
    expect(text).toContain('- 300 g de lentejas')
    expect(text).toContain('1. Sofrito:')
    expect(text).toContain('2. Pica la cebolla .')
    expect(text).toContain('3. Añade las lentejas.')
  })
  it('null si no hay receta estándar; entonces se usa el texto visible', () => {
    const html = '<title>Mi blog</title><nav>menú</nav><p>Ingredientes: 2 huevos</p><script>x()</script><p>Bate los huevos.</p>'
    expect(jsonLdRecipeText(html)).toBeNull()
    expect(pageText(html)).toEqual({ title: 'Mi blog', text: 'Ingredientes: 2 huevos\nBate los huevos.' })
  })
})

describe('IA', () => {
  const recipe = {
    name: 'Pasta con nata y longaniza',
    why: 'Pasta cremosa de diario.',
    minutes: 35,
    slot_fit: 'comida',
    carb: 'pasta',
    protein: 'procesada',
    veg_level: 1,
    heaviness: 3,
    effort: 'normal',
    main_ingredient: 'pasta',
    tags: [],
    ingredients: [{ name: 'Pasta', quantity: 200, unit: 'g', section: 'Despensa' }],
    steps: ['Dora la longaniza.', 'Mezcla con la pasta.'],
  }
  it('incluye descripción y subtítulos en el mensaje', () => {
    const { system, user } = buildImportMessages(
      { origin: 'TikTok de @diegodoal', description: '250g de pasta', transcript: 'dorando esa carne' },
      DEFAULT_PREFERENCES,
    )
    expect(system).toContain('json')
    expect(user).toContain('TikTok de @diegodoal')
    expect(user).toContain('250g de pasta')
    expect(user).toContain('dorando esa carne')
  })
  it('lee la receta aunque ya tengáis un plato con ese nombre', () => {
    expect(parseImported(JSON.stringify({ ideas: [recipe] })).name).toBe('Pasta con nata y longaniza')
  })
  it('distingue «no hay receta» de una respuesta ilegible', () => {
    expect(() => parseImported('{"ideas": []}')).toThrow(NoRecipeError)
    expect(() => parseImported('nada')).not.toThrow(NoRecipeError)
    expect(() => parseImported('nada')).toThrow()
  })
  it('pide a la IA que marque los dulces como postre', () => {
    const { system } = buildImportMessages({ origin: 'texto pegado', page: 'Galletas de avena' }, DEFAULT_PREFERENCES)
    expect(system).toContain('"role"')
    expect(system).toContain('galletas')
  })
  it('lee el tipo: «postre» si lo dice la IA; si no, o si no es válido, «plato»', () => {
    expect(parseImported(JSON.stringify({ ideas: [{ ...recipe, role: 'postre' }] })).role).toBe('postre')
    expect(parseImported(JSON.stringify({ ideas: [recipe] })).role).toBe('plato')
    expect(parseImported(JSON.stringify({ ideas: [{ ...recipe, role: 'acompanamiento' }] })).role).toBe('plato')
  })
  it('guarda el tipo elegido en «Revisar y guardar»', () => {
    const idea = parseImported(JSON.stringify({ ideas: [recipe] }))
    expect(ideaToSave(idea, []).dish.role).toBe('plato')
    expect(ideaToSave({ ...idea, role: 'postre' }, []).dish.role).toBe('postre')
  })
  it('guarda el origen en las notas del plato', () => {
    const idea = { ...parseImported(JSON.stringify({ ideas: [recipe] })), source: cleanSourceUrl(new URL('https://www.tiktok.com/@diegodoal/video/1?is_from_webapp=1')) }
    expect(ideaToSave(idea, []).dish.notes).toBe('Unos 35 min. · Receta de https://tiktok.com/@diegodoal/video/1')
  })
})

describe('looksLikeRecipe', () => {
  it('reconoce cantidades o la palabra ingredientes', () => {
    expect(looksLikeRecipe('🗒️ingredientessss - 250g de pasta - 1 cebolla')).toBe(true)
    expect(looksLikeRecipe('1 pound sausage, 2 tablespoons tomato paste')).toBe(true)
    expect(looksLikeRecipe('Hubby gave it an 8.5/10… Level: Easy #pasta #recipe #10minutes')).toBe(false)
  })
})
