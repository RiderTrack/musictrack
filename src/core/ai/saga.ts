import { preguntarIA } from '@/core/ai/claude'
import type { Historia } from '@/core/storage/historias'
import { ESTRUCTURAS } from '@/types'

// ═══════════════════════════════════════════════════════════
// 📖 SAGAS CON MEMORIA (FASE 21) — la IA que «se acuerda».
//
// El truco: la IA no tiene memoria entre llamadas, así que la
// APP la tiene por ella. Al escribir cada capítulo se le pasa
// la saga completa: premisa + biblia + qué pasó en los capítulos
// anteriores (sus resúmenes). Claude continúa la historia como
// si hubiera estado ahí todo el tiempo — mismo personajes, misma
// línea narrativa, cero repeticiones.
// ═══════════════════════════════════════════════════════════

const SISTEMA_SAGA = [
  'Sos un letrista profesional latinoamericano con 20 años de experiencia escribiendo canciones Y álbumes conceptuales (como «Amar es un campo de batalla» o los rock-operas que cuentan una historia de punta a punta).',
  'Escribís letras con rimas naturales, métrica cantable y lenguaje coloquial auténtico.',
  'Cada canción que escribís acá es un CAPÍTULO de una saga: respeta los personajes, nombres, mundo y línea narrativa que ya existen, no repitas lo ya contado y avanzá la historia.',
  'Respondé SIEMPRE en este formato exacto, sin markdown, sin explicaciones y sin comillas:',
  'TITULO: <título creativo de ESTE capítulo>',
  'Después, las secciones de la letra etiquetadas entre corchetes, una por línea',
  '(por ejemplo [Verso 1], [Pre-coro], [Coro], [Puente], [Outro] — las que correspondan).',
  'Y al final, en su propia línea, la memoria de la saga:',
  'RESUMEN: <2 a 4 líneas contando QUÉ PASA en este capítulo — con la próxima canción seguirá tu historia desde ahí>',
].join(' ')

const SISTEMA_BIBLIA = [
  'Sos un showrunner experto en álbumes conceptuales: convertís premisas en historias que se pueden contar canción a canción.',
  'Respondé SIEMPRE en texto plano (sin markdown, sin títulos con #), máximo 130 palabras, en este orden:',
  'PERSONAJES: nombres y una línea de quiénes son.',
  'MUNDO Y TONO: dónde pasa y cómo se siente.',
  'ARCO: cómo empieza, cómo se complica y hacia dónde puede ir, sin cerrarlo (los capítulos lo irán resolviendo).',
].join(' ')

/** Convierte la premisa del usuario en una BIBLIA narrativa:
 * personajes, tono y arco. Es la memoria maestra de la saga:
 * la IA la lee en cada capítulo. Si falla (token, red), el
 * llamador puede usar la premisa como biblia. */
export async function generarBiblia(op: { token: string; modelo: string; premisa: string; genero: string }): Promise<string> {
  const r = await preguntarIA({
    token: op.token,
    modelo: op.modelo,
    sistema: SISTEMA_BIBLIA,
    maxTokens: 600,
    mensajes: [
      {
        rol: 'usuario',
        texto: [
          `Premisa de la saga: ${op.premisa}`,
          `Género musical de las canciones: ${op.genero} (la historia tiene que poder contarse en canciones de ese género).`,
          '',
          'Armá la biblia.',
        ].join('\n'),
      },
    ],
  })
  return r.trim()
}

export interface CapituloGenerado {
  titulo: string
  texto: string
  resumen: string
}

/** El prompt de un capítulo: TODA la memoria de la saga. */
export function promptCapitulo(h: Historia, guia: string, numero: number): string {
  const est = ESTRUCTURAS.find((e) => e.id === h.estructura)
  const anteriores =
    h.capitulos.length === 0
      ? 'Todavía no hay capítulos: ESTA canción abre la saga — presentá a los personajes y el mundo, y dejá plantado el conflicto.'
      : [
          'LO QUE YA PASÓ (capítulos anteriores, en orden):',
          ...h.capitulos.map((c) => `Capítulo ${c.numero} — «${c.titulo}»: ${c.resumen}`),
          `Esta es la canción ${numero}: continuá la historia DESPUÉS de lo anterior, sin repetir escenas ya contadas.`,
        ].join('\n')
  return [
    `Estás escribiendo la CANCIÓN ${numero} de la saga «${h.nombre}» — un álbum conceptual que cuenta una historia continua.`,
    '',
    'LA HISTORIA:',
    `Premisa original: ${h.premisa}`,
    `Biblia: ${h.biblia}`,
    '',
    anteriores,
    '',
    guia.trim()
      ? [
          'INDICACIÓN PARA ESTE CAPÍTULO — la guía del autor:',
          'Lo que sigue es lo que el autor quiere que pase en ESTA canción. Puede ser una línea o la historia',
          'completa del capítulo: respetala como la columna vertebral del capítulo (manteniendo la continuidad',
          'de la saga y el lenguaje cantable, no la repitas palabra por palabra — CONTALA en la letra).',
          guia.trim(),
        ].join('\n')
      : 'INDICACIÓN PARA ESTE CAPÍTULO: el siguiente momento narrativo que tenga sentido después de lo anterior.',
    '',
    `Género musical: ${h.genero}`,
    `Idioma de la letra: ${h.idioma}`,
    `Emoción general: ${h.mood}`,
    h.voz ? `Voz del intérprete: ${h.voz.toLowerCase()} — escribí la letra pensando en esa voz` : '',
    h.voz === 'Dúo'
      ? 'Es un DUETO: alterná secciones entre voz masculina y femenina, etiquetando CADA sección con [Voz hombre] o [Voz mujer] al inicio — ninguna sección sin su etiqueta'
      : '',
    `Estructura: ${est?.detalle ?? 'estructura estándar'}`,
    '',
    'Requisitos: rimas que suenen naturales al cantar, imágenes concretas (nada de clichés vagos),',
    `un coro pegadizo y repetible, la métrica típica del género ${h.genero}, y continuidad total con la biblia y los capítulos anteriores.`,
  ]
    .filter((l) => l !== '')
    .join('\n')
}

/** Escribe la canción `numero` de la saga, con toda la memoria.
 * Devuelve título + letra + RESUMEN del capítulo (la memoria
 * nueva que se guardará en la saga). */
export async function generarCapitulo(op: {
  token: string
  modelo: string
  historia: Historia
  guia: string
}): Promise<CapituloGenerado> {
  const h = op.historia
  const numero = h.capitulos.length + 1
  const r = await preguntarIA({
    token: op.token,
    modelo: op.modelo,
    sistema: SISTEMA_SAGA,
    maxTokens: 2600,
    mensajes: [{ rol: 'usuario', texto: promptCapitulo(h, op.guia, numero) }],
  })
  return interpretarCapitulo(r, h, numero)
}

/** Separa TITULO / letra / RESUMEN de la respuesta cruda.
 * Tolerante: si la IA se olvidó del RESUMEN (pasa), se arma uno
 * de emergencia con el título — la saga sigue sin romperse. */
export function interpretarCapitulo(crudo: string, h: Historia, numero: number): CapituloGenerado {
  const mTitulo = crudo.match(/^TITULO\s*:\s*(.+)$/im)
  // greedy hasta el FINAL del texto: el RESUMEN es lo último de
  // la respuesta y puede ocupar varias líneas
  const mResumen = crudo.match(/^RESUMEN\s*:\s*([\s\S]+)$/im)
  let texto = crudo
  if (mTitulo) texto = texto.replace(mTitulo[0], '')
  if (mResumen) texto = texto.replace(mResumen[0], '')
  texto = texto.trim()
  let titulo = mTitulo?.[1]?.trim() ?? ''
  if (!titulo) {
    const primera = texto
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l && !/^\[.+\]$/.test(l))
    titulo = primera ? primera.slice(0, 42) : `Capítulo ${numero}`
  }
  const resumen =
    (mResumen?.[1] ?? '')
      .trim()
      .replace(/\n+/g, ' ') || `Capítulo ${numero} de «${h.nombre}» — ${titulo}`
  return { titulo, texto, resumen }
}
