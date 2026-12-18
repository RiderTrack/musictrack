import { useEffect, useState } from 'react'
import {
  BookHeart,
  BookOpen,
  ChevronLeft,
  Disc3,
  Edit3,
  FileDown,
  Plus,
  RefreshCw,
  Save,
  Share2,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { leer, guardar, leerAjustes } from '@/core/storage/almacenamiento'
import {
  borrarHistoria,
  elegirHistoriaActiva,
  leerHistoriaActiva,
  leerHistorias,
  quitarCapitulo,
  actualizarHistoria,
  EVENTO_HISTORIAS,
  type Historia,
} from '@/core/storage/historias'
import { generarCapitulo, type CapituloGenerado } from '@/core/ai/saga'
import { traducirErrorClaude } from '@/core/ai/claude'
import { descargarLetraPdf } from '@/core/exportar/pdfLetra'
import { Boton } from '@/components/ui/Boton'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { CuerpoLetra } from '@/components/ui/CuerpoLetra'
import { useToast } from '@/components/ui/Toast'
import { compartir, vibrar } from '@/core/natives/plataforma'
import { MODELOS_CLAUDE, type Letra, type PestannaId } from '@/types'
import { ModalNuevaHistoria } from './ModalNuevaHistoria'

// ═══════════════════════════════════════════════════════════
// 📖 PANEL SAGA (FASE 21) — el estudio de álbumes conceptuales.
// Lista de historias → detalle con su BIBLIA (memoria editable)
// y sus capítulos → «Escribir el capítulo N»: la IA recibe
// TODA la historia y continúa donde quedó. Cada capítulo se
// guarda como letra en la Biblioteca (con su etiqueta de saga)
// y su resumen queda en la memoria de la saga.
// ═══════════════════════════════════════════════════════════

const CLAVE_LETRAS = 'letras'

export function PanelSaga({ irA }: { irA: (p: PestannaId) => void }) {
  const { mostrar } = useToast()
  const ajustes = leerAjustes()

  const [historias, setHistorias] = useState<Historia[]>(() => leerHistorias())
  const [activa, setActiva] = useState<Historia | null>(() => leerHistoriaActiva())
  const [nuevaAbierta, setNuevaAbierta] = useState(false)

  // escribir el próximo capítulo
  const [guia, setGuia] = useState('')
  const [cargando, setCargando] = useState(false)
  const [errorGenerar, setErrorGenerar] = useState('')
  const [capitulo, setCapitulo] = useState<CapituloGenerado | null>(null)
  const [capituloGuardado, setCapituloGuardado] = useState(false)

  // biblia editable + ver letra de un capítulo
  const [editandoBiblia, setEditandoBiblia] = useState(false)
  const [bibliaEdit, setBibliaEdit] = useState('')
  const [letraAbierta, setLetraAbierta] = useState<Letra | null>(null)

  // modelo de IA — mismo patrón de CrearView
  const [modeloIA, setModeloIA] = useState<string>(ajustes.modeloIA)
  function elegirModeloIA(id: string) {
    if (id === modeloIA) return
    vibrar()
    setModeloIA(id)
    guardar('ajustes', { ...leerAjustes(), modeloIA: id })
  }

  useEffect(() => {
    function refrescar() {
      const hs = leerHistorias()
      setHistorias(hs)
      setActiva((a) => (a ? (hs.find((h) => h.id === a.id) ?? null) : null))
    }
    window.addEventListener(EVENTO_HISTORIAS, refrescar)
    return () => window.removeEventListener(EVENTO_HISTORIAS, refrescar)
  }, [])

  function abrir(h: Historia) {
    vibrar()
    setActiva(h)
    elegirHistoriaActiva(h.id)
    setGuia('')
    setCapitulo(null)
    setCapituloGuardado(false)
    setErrorGenerar('')
  }

  function volverALista() {
    vibrar('media')
    setActiva(null)
    elegirHistoriaActiva(null)
    setCapitulo(null)
    setEditandoBiblia(false)
  }

  async function escribirCapitulo() {
    if (!activa || cargando) return
    vibrar()
    setCargando(true)
    setErrorGenerar('')
    setCapitulo(null)
    setCapituloGuardado(false)
    try {
      const r = await generarCapitulo({
        token: ajustes.tokenIA.trim(),
        modelo: modeloIA,
        historia: activa,
        guia,
      })
      setCapitulo(r)
      mostrar(`Capítulo ${activa.capitulos.length + 1} listo 📖`, 'ok')
    } catch (e) {
      const msg = e instanceof Error ? traducirErrorClaude(e.message) : 'Falló la IA'
      setErrorGenerar(msg)
      mostrar(msg, 'error', 6500)
    } finally {
      setCargando(false)
    }
  }

  /** Guarda el capítulo: letra en la biblioteca (etiquetada con
   * su saga) + resumen en la memoria de la historia. Devuelve el
   * id de la letra guardada. */
  function guardarCapituloInterno(): string | null {
    if (!activa || !capitulo || capituloGuardado) return null
    const n = activa.capitulos.length + 1
    const nueva: Letra = {
      id: `${Date.now()}`,
      titulo: capitulo.titulo,
      tema: `${activa.nombre} — capítulo ${n}`,
      genero: activa.genero,
      idioma: activa.idioma,
      mood: activa.mood,
      estructura: activa.estructura,
      texto: capitulo.texto,
      origen: 'ia',
      voz: activa.voz,
      historiaId: activa.id,
      historiaNombre: activa.nombre,
      capitulo: n,
      fecha: Date.now(),
    }
    guardar(CLAVE_LETRAS, [nueva, ...leer<Letra[]>(CLAVE_LETRAS, [])])
    const h: Historia = {
      ...activa,
      capitulos: [
        ...activa.capitulos,
        { numero: n, letraId: nueva.id, titulo: capitulo.titulo, resumen: capitulo.resumen, fecha: Date.now() },
      ],
    }
    actualizarHistoria(h)
    setActiva(h)
    setCapituloGuardado(true)
    vibrar()
    mostrar('Capítulo guardado — la saga ya lo tiene en su memoria 📖', 'ok', 4500)
    return nueva.id
  }

  function guardarCapitulo() {
    guardarCapituloInterno()
  }

  function musicalizarCapitulo() {
    if (!activa || !capitulo) return
    vibrar()
    if (!ajustes.tokenSuno) {
      irA('ajustes')
      mostrar('Primero configurá tu clave de Suno (motor de música)', 'info', 3500)
      return
    }
    // si todavía no lo guardó, se guarda primero (como en Crear)
    const id = capituloGuardado
      ? activa.capitulos[activa.capitulos.length - 1]?.letraId
      : guardarCapituloInterno()
    if (id) {
      guardar('letraMusicalizar', id)
      irA('musica')
    }
  }

  async function compartirCapitulo() {
    if (!capitulo) return
    const ok = await compartir({ titulo: capitulo.titulo, texto: `${capitulo.titulo}\n\n${capitulo.texto}` })
    if (!ok) mostrar('Compartir no disponible en esta plataforma', 'info')
  }

  async function bajarPdfCapitulo() {
    if (!capitulo || !activa) return
    vibrar()
    const res = await descargarLetraPdf(
      {
        titulo: capitulo.titulo,
        meta: [activa.genero, activa.mood, `capítulo ${activa.capitulos.length + 1} de «${activa.nombre}»`],
        texto: capitulo.texto,
        origen: `Saga · ${new Date().toLocaleDateString('es-PE')}`,
      },
      'Letras de Rudy',
    )
    if (res.ok) mostrar(`PDF guardado en ${res.ruta} 📄`, 'ok', 5000)
    else mostrar(`No pude guardar el PDF — ${res.error}`, 'error', 4500)
  }

  function verLetraDe(letraId: string) {
    const l = leer<Letra[]>(CLAVE_LETRAS, []).find((x) => x.id === letraId)
    if (!l) {
      mostrar('La letra de ese capítulo ya no está en tu biblioteca', 'info', 3500)
      return
    }
    setLetraAbierta(l)
  }

  function guardarBibliaEditada() {
    if (!activa) return
    const h = { ...activa, biblia: bibliaEdit.trim() || activa.premisa }
    actualizarHistoria(h)
    setActiva(h)
    setEditandoBiblia(false)
    vibrar()
    mostrar('Biblia actualizada — la IA leerá esta memoria de ahora en más', 'ok', 4000)
  }

  function quitarCap(h: Historia, numero: number) {
    vibrar('media')
    quitarCapitulo(h.id, numero)
    mostrar(`Capítulo ${numero} sacado de la saga — su letra queda en la biblioteca`, 'info', 4200)
  }

  function eliminarHistoria() {
    if (!activa) return
    vibrar('media')
    borrarHistoria(activa.id)
    setActiva(null)
    mostrar('Historia eliminada — las letras de sus capítulos quedan en tu biblioteca', 'info', 4500)
  }

  const claseInput =
    'h-11 w-full rounded-xl border border-neutral-300 bg-transparent px-3 text-sm outline-none transition-colors focus:border-acento dark:border-neutral-700'

  // ════════════════════════════════════════════════════════
  // VISTA: LISTA de historias
  // ════════════════════════════════════════════════════════
  if (!activa) {
    return (
      <>
        {historias.length === 0 ? (
          <EmptyState
            icono={<BookOpen className="h-7 w-7" />}
            titulo="Contá una historia en varias canciones"
            descripcion="Creá una historia — una premisa, sus personajes — y escribila capítulo a capítulo. La IA se acuerda de dónde quedaste: «sigamos con esta historia» y continúa con los mismos personajes y la misma línea narrativa."
            accion={
              <Boton icono={<BookHeart className="h-4 w-4" />} onClick={() => setNuevaAbierta(true)}>
                Crear mi primera historia
              </Boton>
            }
          />
        ) : (
          <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Mis historias</h2>
              <Boton tamano="sm" icono={<Plus className="h-4 w-4" />} onClick={() => setNuevaAbierta(true)}>
                Nueva
              </Boton>
            </div>
            <ul className="space-y-2.5" aria-label="Mis historias">
              {historias.map((h) => (
                <li key={h.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => abrir(h)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') abrir(h)
                    }}
                    className="cursor-pointer rounded-2xl border border-neutral-200 bg-white p-4 transition-colors hover:border-acento/50 dark:border-neutral-800 dark:bg-neutral-900"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate font-semibold text-neutral-900 dark:text-white">{h.nombre}</p>
                      <span className="shrink-0 rounded-full bg-acento/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-acento">
                        {h.capitulos.length === 0 ? 'sin capítulos' : `${h.capitulos.length} ${h.capitulos.length === 1 ? 'capítulo' : 'capítulos'}`}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-sm text-neutral-500 dark:text-neutral-400">{h.premisa}</p>
                    <div className="mt-1.5 flex items-center gap-2 text-[10px] uppercase tracking-wide text-neutral-400">
                      <span className="font-bold text-acento">{h.genero}</span>
                      <span aria-hidden="true">·</span>
                      <span>{h.capitulos.length === 0 ? 'empezá el capítulo 1' : `último: «${h.capitulos[h.capitulos.length - 1].titulo}»`}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        <ModalNuevaHistoria
          abierto={nuevaAbierta}
          onCerrar={() => setNuevaAbierta(false)}
          alCrear={(h) => abrir(h)}
        />
      </>
    )
  }

  // ════════════════════════════════════════════════════════
  // VISTA: DETALLE de la historia activa
  // ════════════════════════════════════════════════════════
  const proximoNumero = activa.capitulos.length + 1
  return (
    <div className="space-y-4">
      <Boton variante="fantasma" tamano="sm" icono={<ChevronLeft className="h-4 w-4" />} onClick={volverALista}>
        Mis historias
      </Boton>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{activa.nombre}</h2>
            <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-bold uppercase tracking-wide">
              <span className="rounded-full bg-acento/15 px-2 py-0.5 text-acento">{activa.genero}</span>
              <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                {activa.idioma}
              </span>
              <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                {activa.mood}
              </span>
              {activa.voz && (
                <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                  voz {activa.voz.toLowerCase()}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={eliminarHistoria}
            aria-label="Eliminar historia"
            title="Eliminar la historia (las letras quedan en tu biblioteca)"
            className="shrink-0 rounded-lg p-2 text-neutral-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 whitespace-pre-wrap text-sm italic leading-relaxed text-neutral-600 dark:text-neutral-300">
          {activa.premisa}
        </p>

        {/* La BIBLIA — la memoria maestra */}
        <div className="mt-4 rounded-xl border border-acento/30 bg-acento/5 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-acento">📖 La biblia de tu historia</span>
            {editandoBiblia ? (
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={guardarBibliaEditada}
                  className="rounded-lg p-1.5 text-acento hover:bg-acento/10"
                  aria-label="Guardar biblia"
                  title="Guardar biblia"
                >
                  <Save className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditandoBiblia(false)}
                  className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  aria-label="Cancelar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setBibliaEdit(activa.biblia)
                  setEditandoBiblia(true)
                }}
                className="flex items-center gap-1 text-[11px] font-semibold text-neutral-400 hover:text-acento"
              >
                <Edit3 className="h-3.5 w-3.5" /> editar
              </button>
            )}
          </div>
          {editandoBiblia ? (
            <textarea
              value={bibliaEdit}
              onChange={(e) => setBibliaEdit(e.target.value)}
              rows={6}
              className="mt-2 w-full resize-y rounded-xl border border-neutral-300 bg-transparent p-3 text-sm leading-relaxed outline-none transition-colors focus:border-acento dark:border-neutral-700"
            />
          ) : (
            <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
              {activa.biblia}
            </p>
          )}
          <p className="mt-2 text-[10px] leading-relaxed text-neutral-400">
            Esto es lo que la IA lee en cada capítulo: personajes, tono y arco. Podés editarlo para corregir o guiar la
            memoria de tu saga.
          </p>
        </div>

        {/* Capítulos */}
        {activa.capitulos.length > 0 && (
          <div className="mt-4">
            <span className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-neutral-400">
              Capítulos ({activa.capitulos.length})
            </span>
            <ul className="space-y-2">
              {activa.capitulos.map((c) => (
                <li
                  key={c.numero}
                  className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-acento/15 text-[11px] font-bold text-acento">
                      {c.numero}
                    </span>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => verLetraDe(c.letraId)}
                        className="block max-w-full truncate text-left font-semibold text-neutral-900 hover:text-acento dark:text-white"
                      >
                        «{c.titulo}»
                      </button>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                        {c.resumen}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => quitarCap(activa, c.numero)}
                      aria-label={`Quitar capítulo ${c.numero} de la saga`}
                      title="Quitar de la saga (la letra queda en la biblioteca)"
                      className="shrink-0 rounded-lg p-1.5 text-neutral-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Escribir el próximo capítulo */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h3 className="mb-1 text-sm font-bold uppercase tracking-wider text-neutral-400">
          Capítulo {proximoNumero} — el próximo paso de la historia
        </h3>
        <p className="mb-3 text-[11px] leading-relaxed text-neutral-400">
          La IA lee TODA la memoria de la saga — la biblia y lo que pasó en cada capítulo — y continúa justo donde quedó,
          con los mismos personajes. Si querés, contá la historia completa de este capítulo: mientras más le digas, más
          fiel sale la canción.
        </p>
        <textarea
          value={guia}
          onChange={(e) => setGuia(e.target.value)}
          placeholder={
            activa.capitulos.length === 0
              ? 'Opcional — podés contar la historia completa del capítulo: quiénes son, qué pasa, cómo empieza y cómo termina…'
              : 'Opcional — contá la historia completa de este capítulo: qué pasa, con quién, cómo sigue lo anterior y cómo termina…'
          }
          rows={6}
          maxLength={5000}
          className="w-full resize-y rounded-xl border border-neutral-300 bg-transparent p-3 text-sm leading-relaxed outline-none transition-colors placeholder:text-neutral-400 focus:border-acento dark:border-neutral-700"
        />
        {/* contador: escribir la historia completa ya es legal */}
        <p className={`mt-1 text-right text-[10px] ${guia.length >= 4800 ? 'font-bold text-amber-500' : 'text-neutral-400'}`}>
          {guia.length >= 4400
            ? `${guia.length} / 5000 caracteres`
            : guia.length > 0
              ? `${guia.length} caracteres — seguí contando tranquilo 📝`
              : 'hasta 5000 caracteres para contar la historia del capítulo'}
        </p>

        {/* Modelo de IA */}
        <div className="mt-3">
          <span className="mb-1.5 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">Modelo de IA</span>
          <div className="grid grid-cols-3 gap-2">
            {MODELOS_CLAUDE.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => elegirModeloIA(m.id)}
                aria-pressed={modeloIA === m.id}
                title={m.detalle}
                className={`rounded-xl border px-2 py-2 text-center transition-colors ${
                  modeloIA === m.id
                    ? 'border-acento bg-acento/10 text-acento'
                    : 'border-neutral-300 bg-transparent text-neutral-500 hover:border-acento/60 dark:border-neutral-700 dark:text-neutral-400'
                }`}
              >
                <span className="block text-xs font-bold">{m.etiqueta}</span>
              </button>
            ))}
          </div>
        </div>

        <Boton className="mt-3 w-full" icono={<Wand2 className="h-4 w-4" />} onClick={() => void escribirCapitulo()} cargando={cargando}>
          {cargando ? `Escribiendo el capítulo ${proximoNumero}…` : `Escribir el capítulo ${proximoNumero}`}
        </Boton>

        {errorGenerar && !cargando && (
          <div className="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/40">
            <p className="text-[12px] leading-relaxed text-red-700 dark:text-red-300">
              <b>No pude escribir el capítulo.</b> {errorGenerar}
            </p>
            <button
              type="button"
              onClick={() => irA('ajustes')}
              className="mt-2 text-[11px] font-bold text-red-700 underline underline-offset-2 dark:text-red-300"
            >
              Revisar mi token en Ajustes →
            </button>
          </div>
        )}
      </section>

      {/* Cargando — mismo patrón de Crear */}
      {cargando && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900">
          <span className="flex justify-center gap-1">
            <span className="h-2 w-2 animate-bounce rounded-full bg-acento" style={{ animationDelay: '0ms' }} />
            <span className="h-2 w-2 animate-bounce rounded-full bg-acento" style={{ animationDelay: '120ms' }} />
            <span className="h-2 w-2 animate-bounce rounded-full bg-acento" style={{ animationDelay: '240ms' }} />
          </span>
          <p className="mt-3 text-center text-sm text-neutral-400">
            {activa.capitulos.length === 0
              ? `Abriendo la saga «${activa.nombre}»…`
              : `Recordando dónde quedó «${activa.nombre}» — capítulo ${proximoNumero}…`}
          </p>
        </section>
      )}

      {/* Resultado del capítulo */}
      {capitulo && !cargando && (
        <section className="rounded-2xl border border-acento/40 bg-acento/5 p-4" aria-label="Capítulo generado">
          <p className="text-[10px] font-bold uppercase tracking-wider text-acento">
            Capítulo {proximoNumero} de «{activa.nombre}»
          </p>
          <h3 className="mt-0.5 text-lg font-bold text-neutral-900 dark:text-white">{capitulo.titulo}</h3>
          <CuerpoLetra texto={capitulo.texto} />
          <div className="mt-3 rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Lo que pasa en este capítulo (memoria de la saga)</span>
            <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">{capitulo.resumen}</p>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Boton icono={<Save className="h-4 w-4" />} onClick={guardarCapitulo} disabled={capituloGuardado}>
              {capituloGuardado ? 'Guardado ✓' : 'Guardar capítulo'}
            </Boton>
            <Boton
              variante="secundario"
              icono={<RefreshCw className="h-4 w-4" />}
              onClick={() => void escribirCapitulo()}
              disabled={capituloGuardado}
            >
              Regenerar
            </Boton>
          </div>
          <Boton className="mt-2 w-full" icono={<Disc3 className="h-4 w-4" />} onClick={musicalizarCapitulo}>
            🎵 Musicalizar con Suno — motor doble
          </Boton>
          <Boton variante="fantasma" className="mt-2 w-full" icono={<Share2 className="h-4 w-4" />} onClick={() => void compartirCapitulo()}>
            Compartir
          </Boton>
          <Boton variante="fantasma" className="mt-2 w-full" icono={<FileDown className="h-4 w-4" />} onClick={() => void bajarPdfCapitulo()}>
            📄 Descargar PDF bonito
          </Boton>
        </section>
      )}

      <ModalNuevaHistoria abierto={nuevaAbierta} onCerrar={() => setNuevaAbierta(false)} alCrear={(h) => abrir(h)} />

      {/* Letra completa de un capítulo anterior */}
      <Modal abierto={letraAbierta !== null} onCerrar={() => setLetraAbierta(null)} titulo={letraAbierta?.titulo ?? ''}>
        {letraAbierta && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5 text-[10px] font-bold uppercase tracking-wide">
              <span className="rounded-full bg-acento/15 px-2 py-0.5 text-acento">
                Capítulo {letraAbierta.capitulo} de «{letraAbierta.historiaNombre}»
              </span>
              <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                {letraAbierta.genero}
              </span>
            </div>
            <CuerpoLetra texto={letraAbierta.texto} />
            <Boton
              variante="secundario"
              className="w-full"
              icono={<Disc3 className="h-4 w-4" />}
              onClick={() => {
                guardar('letraMusicalizar', letraAbierta.id)
                setLetraAbierta(null)
                irA('musica')
              }}
            >
              🎵 Musicalizar esta con Suno
            </Boton>
          </div>
        )}
      </Modal>
    </div>
  )
}
