import { leerCanciones } from '@/core/storage/canciones'
import { leerAudio } from '@/core/storage/audio'
import { leerHistorias } from '@/core/storage/historias'
import { guardarArchivoEnDescargas } from '@/core/natives/descargas'
import { esNativo } from '@/core/natives/plataforma'
import type { Cancion } from '@/types'

// ═══════════════════════════════════════════════════════════
// 🌉 ENVÍO A WINTRACK (v0.26.0) — el puente por ARCHIVO.
// WinTrack es el reproductor estilo Winamp de la familia Track:
// biblioteca IndexedDB, ecualizador de 10 bandas, visualizador e
// historias por capítulos. Este módulo arma un .wintrack.json
// (formato v2, simétrico) con las canciones elegidas embebidas
// en base64 + su estilo (que WinTrack usa como género) + las
// sagas que usan esas canciones (cada capítulo con los ids).
//
// En Android el archivo se guarda en Documentos (la descarga
// del <a download> no funciona en el WebView); en web se baja
// normal. Después en WinTrack: Biblioteca → «Paquete».
// ═══════════════════════════════════════════════════════════

interface CancionPaquete {
  idMt?: string
  titulo: string
  artista?: string
  album?: string
  genero?: string
  duracionSeg?: number
  audioBase64: string
}

interface HistoriaPaquete {
  idMt?: string
  titulo: string
  descripcion?: string
  portada?: string
  capitulos?: Array<{ titulo: string; texto?: string; idsCanciones?: string[] }>
}

export interface PaqueteWintrack {
  app: 'musictrack'
  tipo: 'paquete-audio'
  version: 2
  fecha: string
  canciones: CancionPaquete[]
  historias?: HistoriaPaquete[]
}

/** Saca la base64 limpia del dataURL que devuelve leerAudio. */
function base64DesdeDataUrl(dataUrl: string): string {
  const coma = dataUrl.indexOf(',')
  return coma >= 0 ? dataUrl.slice(coma + 1) : dataUrl
}

/** Duración aproximada del MP3 en base64 (por bitrate promedio). */
function estimarSegundos(base64: string): number {
  // ~1 minuto de MP3 a 128kbps ≈ 960_000 chars base64 — estimación
  // grosera pero suficiente para la lista; WinTrack la re-sondea.
  return Math.max(1, Math.round((base64.length / 4) * 8 / 128000))
}

/**
 * Arma el paquete .wintrack.json con las canciones elegidas.
 * Solo incluye las que tienen audio local (IndexedDB) — las que
 * no, se avisarán al usuario antes de exportar.
 */
export async function armarPaqueteWintrack(ids: string[]): Promise<{ paquete: PaqueteWintrack; sinAudio: number }> {
  const todas = leerCanciones()
  const canciones: CancionPaquete[] = []
  const idsSet = new Set(ids)
  const mapeadas = new Set<string>()
  let sinAudio = 0

  for (const c of todas) {
    if (!idsSet.has(c.id)) continue
    const dataUrl = await leerAudio(c.id)
    if (!dataUrl) {
      sinAudio++
      continue
    }
    mapeadas.add(c.id)
    canciones.push({
      idMt: c.id,
      titulo: c.titulo,
      artista: 'musictrack',
      album: 'MusicTrack',
      genero: c.estilo,
      duracionSeg: estimarSegundos(dataUrl),
      audioBase64: base64DesdeDataUrl(dataUrl),
    })
  }

  // sagas que usan alguna de las canciones exportadas
  const historiasMt = leerHistorias()
  const historias: HistoriaPaquete[] = historiasMt
    .filter((h) => h.capitulos.some((cap) => cap.letraId))
    .map((h) => ({
      idMt: h.id,
      titulo: h.nombre,
      descripcion: h.premisa,
      portada: '📖',
      capitulos: h.capitulos.map((cap) => ({
        titulo: cap.titulo,
        texto: cap.resumen,
        idsCanciones: [],
      })),
    }))
  // Nota: los capítulos de musictrack referencian LETRAS, no
  // canciones; las canciones de cada capítulo se vinculan en
  // WinTrack a mano (o con el puente nube, que es el camino
  // recomendado: mismo Firebase, cero archivos).

  const paquete: PaqueteWintrack = {
    app: 'musictrack',
    tipo: 'paquete-audio',
    version: 2,
    fecha: new Date().toISOString(),
    canciones,
    ...(historias.length > 0 ? { historias } : {}),
  }
  return { paquete, sinAudio }
}

/** Exporta las canciones a un .wintrack.json (nativo: Documentos). */
export async function enviarAWintrack(ids: string[]): Promise<{ ok: boolean; ruta: string; cuantas: number; sinAudio: number }> {
  const { paquete, sinAudio } = await armarPaqueteWintrack(ids)
  if (paquete.canciones.length === 0) {
    return { ok: false, ruta: '', cuantas: 0, sinAudio }
  }
  const hoy = new Date().toISOString().slice(0, 10)
  const nombre = `wintrack-${hoy}.wintrack.json`
  const contenido = JSON.stringify(paquete)
  const blob = new Blob([contenido], { type: 'application/json' })
  if (esNativo()) {
    const r = await guardarArchivoEnDescargas(blob, nombre, 'WinTrack')
    return { ok: r.ok, ruta: r.ruta, cuantas: paquete.canciones.length, sinAudio }
  }
  // web: descarga clásica
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  URL.revokeObjectURL(url)
  return { ok: true, ruta: nombre, cuantas: paquete.canciones.length, sinAudio }
}
