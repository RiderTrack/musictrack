import { leer, guardar } from '@/core/storage/almacenamiento'

// ═══════════════════════════════════════════════════════════
// 📖 v0.25.0 — FASE 21: HISTORIAS (SAGAS CON MEMORIA).
// «Estoy haciendo una historia de amor en varias canciones y
// quiero que la IA se acuerde de dónde quedamos» — Rudy.
//
// Una Historia es un álbum conceptual: tiene una premisa, una
// BIBLIA (personajes, tono y arco — la memoria viva que la IA
// lee en cada capítulo) y sus CAPÍTULOS (cada uno una canción
// con su propio resumen de «qué pasó»). Al generar el capítulo
// N, la app le pasa a Claude TODA la historia: premisa + biblia
// + resúmenes de los capítulos anteriores → la canción continúa
// exactamente donde quedó, con los mismos personajes y la misma
// línea narrativa. La memoria vive en el dispositivo (viaja en
// respaldo y sync como toda clave prefijada).
// ═══════════════════════════════════════════════════════════

/** Un capítulo de la saga: una canción con SU resumen narrativo.
 * `resumen` es la clave de la memoria — es lo que la IA lee del
 * capítulo al escribir el siguiente (la letra completa no se
 * repite: pesa y dispersa; el resumen mantiene la continuidad). */
export interface CapituloHistoria {
  numero: number
  /** Id de la Letra guardada en la biblioteca ('letras'). */
  letraId: string
  titulo: string
  resumen: string
  fecha: number
}

export interface Historia {
  id: string
  /** Nombre de la saga: «La historia del repartidor». */
  nombre: string
  /** Lo que el usuario contó que quiere: la semilla. */
  premisa: string
  /** Personajes, mundo, tono y arco — generada con IA a partir
   * de la premisa (o la propia premisa si algo falla). Se puede
   * editar a mano: es la memoria maestra de la saga. */
  biblia: string
  genero: string
  idioma: string
  mood: string
  voz?: string
  /** Id de ESTRUCTURAS — la estructura de cada capítulo. */
  estructura: string
  capitulos: CapituloHistoria[]
  fechaCreacion: number
  fechaActualizacion: number
}

export const CLAVE_HISTORIAS = 'historias'
/** La última saga que estabas continuando (se recuerda al volver
 * a Crear → Saga: «te acordás que estábamos con esta historia»). */
export const CLAVE_HISTORIA_ACTIVA = 'historiaActiva'
export const EVENTO_HISTORIAS = 'musictrack:historias-actualizadas'

export function leerHistorias(): Historia[] {
  return leer<Historia[]>(CLAVE_HISTORIAS, [])
}

function persistir(hs: Historia[]): void {
  guardar(CLAVE_HISTORIAS, hs)
  window.dispatchEvent(new CustomEvent<Historia[]>(EVENTO_HISTORIAS, { detail: hs }))
}

/** Crea la saga (sin capítulos aún). La biblia puede llegar vacía
 * y llenarse después — o ser la propia premisa. */
export function crearHistoria(h: {
  nombre: string
  premisa: string
  biblia?: string
  genero: string
  idioma: string
  mood: string
  voz?: string
  estructura: string
}): Historia {
  const nueva: Historia = {
    id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    nombre: h.nombre.trim() || 'Mi historia',
    premisa: h.premisa.trim(),
    biblia: h.biblia?.trim() || h.premisa.trim(),
    genero: h.genero,
    idioma: h.idioma,
    mood: h.mood,
    voz: h.voz === 'Cualquiera' || !h.voz ? undefined : h.voz,
    estructura: h.estructura,
    capitulos: [],
    fechaCreacion: Date.now(),
    fechaActualizacion: Date.now(),
  }
  persistir([nueva, ...leerHistorias()])
  return nueva
}

/** Guarda los cambios de una saga existente (biblia editada,
 * capítulo agregado o quitado…). */
export function actualizarHistoria(h: Historia): void {
  persistir(leerHistorias().map((x) => (x.id === h.id ? { ...h, fechaActualizacion: Date.now() } : x)))
}

/** Quita un capítulo de la saga (la LETRA queda en la biblioteca
 * — solo se pierde el lugar en la memoria narrativa). El número
 * del próximo capítulo baja solo: siempre es capitulos.length+1. */
export function quitarCapitulo(historiaId: string, numero: number): void {
  persistir(
    leerHistorias().map((h) =>
      h.id === historiaId
        ? { ...h, capitulos: h.capitulos.filter((c) => c.numero !== numero), fechaActualizacion: Date.now() }
        : h,
    ),
  )
}

/** Elimina la saga completa. Las letras de sus capítulos quedan
 * en la biblioteca con su etiqueta (la saga ya no existe, pero
 * la canción sigue siendo tuya). */
export function borrarHistoria(id: string): void {
  persistir(leerHistorias().filter((h) => h.id !== id))
  // si la activa era esta, se limpia
  if (leer<string>(CLAVE_HISTORIA_ACTIVA, '') === id) guardar(CLAVE_HISTORIA_ACTIVA, '')
}

export function leerHistoriaActiva(): Historia | null {
  const id = leer<string>(CLAVE_HISTORIA_ACTIVA, '')
  if (!id) return null
  return leerHistorias().find((h) => h.id === id) ?? null
}

export function elegirHistoriaActiva(id: string | null): void {
  guardar(CLAVE_HISTORIA_ACTIVA, id ?? '')
}
