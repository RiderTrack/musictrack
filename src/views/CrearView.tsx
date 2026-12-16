import { useState } from 'react'
import { BookOpen, Disc3, FileDown, Gift, PenLine, RefreshCw, Save, Share2, Sparkles, Wand2 } from 'lucide-react'
import { leerAjustes, leer, guardar } from '@/core/storage/almacenamiento'
import { preguntarIA, traducirErrorClaude } from '@/core/ai/claude'
import { descargarLetraPdf } from '@/core/exportar/pdfLetra'
import { Boton } from '@/components/ui/Boton'
import { EmptyState } from '@/components/ui/EmptyState'
import { CuerpoLetra } from '@/components/ui/CuerpoLetra'
import { useToast } from '@/components/ui/Toast'
import { compartir, vibrar, abrirURL, copiarTexto } from '@/core/natives/plataforma'
import { PanelSaga } from '@/components/saga/PanelSaga'
import {
  ARTISTAS_REFERENCIA,
  ESTRUCTURAS,
  GENEROS_MUSICALES,
  IDIOMAS,
  MODELOS_CLAUDE,
  MOODS,
  VOZ_CANTANTE,
  type Letra,
  type PestannaId,
} from '@/types'

// ═══════════════════════════════════════════════════════════
// ✍️ CREAR — dos modos (FASE 2):
//   • Con IA: tema + género + idioma + mood + estructura →
//     Claude escribe la letra (patrón BYO-token Track).
//   • Escribir la mía: título + pegá/escribí tu composición
//     externa y guardala en la biblioteca (origen 'propia').
// ═══════════════════════════════════════════════════════════

const CLAVE_LETRAS = 'letras'

const SISTEMA_LETRISTA = [
  'Sos un letrista profesional latinoamericano con 20 años de experiencia escribiendo canciones.',
  'Escribís letras con rimas naturales, métrica cantable y lenguaje coloquial auténtico.',
  'Respondé SIEMPRE en este formato exacto, sin markdown, sin explicaciones y sin comillas:',
  'TITULO: <título creativo de la canción>',
  'Después, las secciones de la letra etiquetadas entre corchetes, una por línea',
  '(por ejemplo [Verso 1], [Pre-coro], [Coro], [Puente], [Outro] — las que correspondan).',
].join(' ')

export function CrearView({ irA }: { irA: (p: PestannaId) => void }) {
  const { mostrar } = useToast()
  const ajustes = leerAjustes()

  const [tema, setTema] = useState('')
  const [genero, setGenero] = useState<string>(GENEROS_MUSICALES[0])
  const [idioma, setIdioma] = useState<string>(IDIOMAS[0])
  const [mood, setMood] = useState<string>(MOODS[1])
  const [estructura, setEstructura] = useState<string>('estandar')
  const [voz, setVoz] = useState<string>(VOZ_CANTANTE[0])
  // 🎯 v0.9.1 — INSPIRACIÓN POR ARTISTAS (pedido del usuario):
  // «inspírate en Stratovarius o Luca Turilli». Texto libre con
  // chips de sugerencia según el género elegido. Claude lee los
  // NOMBRES al escribir; Suno recibe el retrato sonoro (ver
  // MusicaView / DICCIONARIO_ARTISTAS).
  const [artistas, setArtistas] = useState('')
  const artistasLista = artistas
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
  function alternarArtista(nombre: string) {
    vibrar()
    const i = artistasLista.findIndex((a) => a.toLowerCase() === nombre.toLowerCase())
    setArtistas((i >= 0 ? artistasLista.filter((_, j) => j !== i) : [...artistasLista, nombre]).join(', '))
  }
  const sugerenciasArtistas = ARTISTAS_REFERENCIA[genero] ?? []
  const [letra, setLetra] = useState<Letra | null>(null)
  const [cargando, setCargando] = useState(false)
  const [guardada, setGuardada] = useState(false)
  // 🩹 v0.15.2 — el error de la IA queda FIJO en pantalla (el toast
  // de 4 segundos se perdía): hasta que Rudy no lo lea y decida
  // qué hacer (revisar token, esperar, cambiar modelo), no se va.
  const [errorGenerar, setErrorGenerar] = useState('')

  // 🤖 v0.7.0 — modelo de IA elegible desde acá (se persiste en
  // Ajustes, así Crear y Ajustes siempre muestran lo mismo).
  const [modeloIA, setModeloIA] = useState<string>(ajustes.modeloIA)
  function elegirModeloIA(id: string) {
    if (id === modeloIA) return
    vibrar()
    setModeloIA(id)
    guardar('ajustes', { ...leerAjustes(), modeloIA: id })
  }

  // Modo Escribir la mía (FASE 2)
  const [tituloPropio, setTituloPropio] = useState('')
  const [generoPropio, setGeneroPropio] = useState<string>(GENEROS_MUSICALES[0])
  const [idiomaPropio, setIdiomaPropio] = useState<string>(IDIOMAS[0])
  const [textoPropio, setTextoPropio] = useState('')
  // 📖 v0.25.0 — FASE 21: tercer modo, la SAGA con memoria. El
  // modo se RECUERDA (como la historia activa): si estabas
  // continuando tu saga, al volver a Crear la encontrás ahí.
  const [modo, setModo] = useState<'ia' | 'propia' | 'saga'>(() => {
    const guardado = leer<string>('modoCrear', '')
    return guardado === 'propia' || guardado === 'saga' ? guardado : 'ia'
  })
  function cambiarModo(m: 'ia' | 'propia' | 'saga') {
    if (m === modo) return
    vibrar()
    setModo(m)
    guardar('modoCrear', m)
  }

  /** v0.7.0: etiqueta corta del modelo activo («Sonnet 4.5»). */
  const modeloBonito = MODELOS_CLAUDE.find((m) => m.id === modeloIA)?.etiqueta ?? 'Claude'

  function interpretar(textoIA: string): Letra {
    const coincidencia = textoIA.match(/^TITULO\s*:\s*(.+)$/im)
    const cuerpo = textoIA.replace(/^TITULO\s*:\s*.+$/im, '').trim()
    let titulo = coincidencia?.[1]?.trim() ?? ''
    if (!titulo) {
      const primera = cuerpo
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l && !/^\[.+\]$/.test(l))
      titulo = primera ? primera.slice(0, 42) : 'Sin título'
    }
    return {
      id: `${Date.now()}`,
      titulo,
      tema: tema.trim(),
      genero,
      idioma,
      mood,
      estructura,
      texto: cuerpo,
      origen: 'ia',
      voz: voz === 'Cualquiera' ? undefined : voz,
      artistas: artistas.trim() || undefined,
      fecha: Date.now(),
    }
  }

  /** FASE 2: guarda una composición propia (escrita o pegada) en la biblioteca. */
  function guardarPropia() {
    const titulo = tituloPropio.trim()
    const texto = textoPropio.trim()
    if (!titulo || !texto) {
      mostrar('Poné un título y la letra de tu canción', 'info', 3200)
      return
    }
    vibrar()
    const nueva: Letra = {
      id: `${Date.now()}`,
      titulo,
      tema: '',
      genero: generoPropio,
      idioma: idiomaPropio,
      mood: '',
      estructura: '',
      texto,
      origen: 'propia',
      fecha: Date.now(),
    }
    guardar(CLAVE_LETRAS, [nueva, ...leer<Letra[]>(CLAVE_LETRAS, [])])
    setTituloPropio('')
    setTextoPropio('')
    mostrar('¡Guardada en tu biblioteca! 🎵', 'ok')
    irA('letras')
  }

  async function generar() {
    const temaLimpio = tema.trim()
    if (!temaLimpio || cargando) return
    if (!ajustes.tokenIA) {
      irA('ajustes')
      mostrar('Configurá tu token de Claude en Ajustes', 'info', 3200)
      return
    }
    vibrar()
    setCargando(true)
    setErrorGenerar('')
    try {
      const est = ESTRUCTURAS.find((e) => e.id === estructura)
      const respuesta = await preguntarIA({
        token: ajustes.tokenIA.trim(),
        modelo: modeloIA,
        sistema: SISTEMA_LETRISTA,
        maxTokens: 2000,
        mensajes: [
          {
            rol: 'usuario',
            texto: [
              'Escribí la letra completa de una canción.',
              '',
              `Tema: ${temaLimpio}`,
              `Género musical: ${genero}`,
              `Idioma de la letra: ${idioma}`,
              `Emoción general: ${mood}`,
              artistas.trim()
                ? `Inspiración musical — artistas de referencia: ${artistas.trim()}. Capturá SU ESENCIA (energía, temáticas, actitud, forma de escribir) pero NO los menciones ni escribas sus nombres en la letra.`
                : '',
              voz === 'Cualquiera' ? '' : `Voz del intérprete: ${voz.toLowerCase()} — escribí la letra pensando en esa voz`,
              voz === 'Dúo'
                ? 'Es un DUETO: alterná secciones entre voz masculina y femenina, etiquetando CADA sección (versos, coros y puente) con [Voz hombre] o [Voz mujer] al inicio — ninguna sección sin su etiqueta'
                : '',
              `Estructura: ${est?.detalle ?? 'estructura estándar'}`,
              '',
              'Requisitos: rimas que suenen naturales al cantar, imágenes concretas (nada de',
              `clichés vagos), un coro pegadizo y repetible, y la métrica típica del género ${genero}.`,
            ]
              .filter((l) => l !== '')
              .join('\n'),
          },
        ],
      })
      setLetra(interpretar(respuesta))
      setGuardada(false)
      mostrar('¡Letra lista! 🎵', 'ok')
    } catch (e) {
      // 🩹 v0.15.2 — error en criollo, en toast largo Y en panel
      // fijo debajo del botón (el bug de «no genera nada»)
      const msg = e instanceof Error ? traducirErrorClaude(e.message) : 'Falló la IA'
      setErrorGenerar(msg)
      mostrar(msg, 'error', 6500)
    } finally {
      setCargando(false)
    }
  }

  function guardarLetra() {
    if (!letra || guardada) return
    const letras = leer<Letra[]>(CLAVE_LETRAS, [])
    guardar(CLAVE_LETRAS, [letra, ...letras])
    setGuardada(true)
    vibrar()
    mostrar('Guardada en tu biblioteca 🎵', 'ok')
  }

  async function compartirLetra() {
    if (!letra) return
    const ok = await compartir({ titulo: letra.titulo, texto: `${letra.titulo}\n\n${letra.texto}` })
    if (!ok) mostrar('Compartir no disponible en esta plataforma', 'info')
  }

  /** FASE 3 (motor doble): manda la letra al segundo motor — Suno —
   * para convertirla en canción. La guarda primero si hace falta. */
  function musicalizar() {
    if (!letra) return
    vibrar()
    if (!ajustes.tokenSuno) {
      irA('ajustes')
      mostrar('Primero configurá tu clave de Suno (motor de música)', 'info', 3500)
      return
    }
    let id = letra.id
    if (!guardada) {
      const existentes = leer<Letra[]>(CLAVE_LETRAS, [])
      guardar(CLAVE_LETRAS, [letra, ...existentes])
      setGuardada(true)
      id = letra.id
    }
    guardar('letraMusicalizar', id)
    irA('musica')
  }

  /** Vía gratis mientras cargás créditos: copia la letra y abre el Custom Mode
   * de suno.com (cuenta Google, 50 créditos diarios incluidos). */
  async function probarGratisSuno() {
    if (!letra) return
    vibrar()
    const copiado = await copiarTexto(letra.texto)
    await abrirURL('https://suno.com/create')
    mostrar(
      copiado ? 'Letra copiada ✔ — pegala en Suno (Custom) y listo' : 'Abrí Custom Mode en Suno y pegá tu letra',
      'info',
      5000,
    )
  }

  /** v0.12.0 — PDF BONITO de la letra recién creada (o la propia):
   * tipografía de libro, título en negrita, secciones en cursiva
   * negrita y aire entre estrofas. */
  async function bajarPdf() {
    if (!letra) return
    vibrar()
    const res = await descargarLetraPdf(
      {
        titulo: letra.titulo,
        meta: [letra.genero, letra.mood, letra.voz ? `voz ${letra.voz.toLowerCase()}` : '', letra.idioma].filter(
          Boolean,
        ),
        texto: letra.texto,
        origen: `Creación · ${new Date(letra.fecha).toLocaleDateString('es-PE')}`,
      },
      'Letras de Rudy',
    )
    if (res.ok) mostrar(`PDF guardado en ${res.ruta} 📄`, 'ok', 5000)
    else mostrar(`No pude guardar el PDF — ${res.error}`, 'error', 4500)
  }

  const claseInput =
    'h-11 w-full rounded-xl border border-neutral-300 bg-transparent px-3 text-sm outline-none transition-colors focus:border-acento dark:border-neutral-700'

  return (
    <div className="space-y-4">
      {/* Selector de modo (FASE 2 + FASE 21: saga) */}
      <div
        role="tablist"
        aria-label="Modo de creación"
        className="grid grid-cols-3 gap-1 rounded-2xl border border-neutral-200 bg-neutral-100 p-1 dark:border-neutral-800 dark:bg-neutral-950"
      >
        <button
          type="button"
          role="tab"
          aria-selected={modo === 'ia'}
          onClick={() => cambiarModo('ia')}
          className={`flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${
            modo === 'ia'
              ? 'bg-white text-acento shadow-sm dark:bg-neutral-800'
              : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
          }`}
        >
          <Sparkles className="h-4 w-4" /> Con IA
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={modo === 'propia'}
          onClick={() => cambiarModo('propia')}
          className={`flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${
            modo === 'propia'
              ? 'bg-white text-acento shadow-sm dark:bg-neutral-800'
              : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
          }`}
        >
          <PenLine className="h-4 w-4" /> Escribir la mía
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={modo === 'saga'}
          onClick={() => cambiarModo('saga')}
          className={`flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${
            modo === 'saga'
              ? 'bg-white text-acento shadow-sm dark:bg-neutral-800'
              : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
          }`}
        >
          <BookOpen className="h-4 w-4" /> Saga
        </button>
      </div>

      {modo === 'propia' ? (
        /* ── Composición propia: escribir o pegar de afuera (FASE 2) ── */
        <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-neutral-400">Mi composición</h2>
          <div className="space-y-3">
            <input
              value={tituloPropio}
              onChange={(e) => setTituloPropio(e.target.value)}
              placeholder="Título de la canción"
              maxLength={80}
              className={claseInput}
            />
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">Género</span>
                <select value={generoPropio} onChange={(e) => setGeneroPropio(e.target.value)} className={claseInput}>
                  {GENEROS_MUSICALES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">Idioma</span>
                <select value={idiomaPropio} onChange={(e) => setIdiomaPropio(e.target.value)} className={claseInput}>
                  {IDIOMAS.map((i) => (
                    <option key={i} value={i}>
                      {i}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <textarea
              value={textoPropio}
              onChange={(e) => setTextoPropio(e.target.value)}
              placeholder={
                'Pegá o escribí tu letra acá.\n\nPodés etiquetar las secciones entre corchetes:\n\n[Verso 1]\n…\n\n[Coro]\n…'
              }
              rows={12}
              className="min-h-[220px] w-full resize-y rounded-xl border border-neutral-300 bg-transparent p-3 text-sm outline-none transition-colors placeholder:text-neutral-400 focus:border-acento dark:border-neutral-700"
            />
            <Boton className="w-full" icono={<Save className="h-4 w-4" />} onClick={guardarPropia}>
              Guardar en mi biblioteca
            </Boton>
          </div>
        </section>
      ) : modo === 'saga' ? (
        !ajustes.tokenIA ? (
          <EmptyState
            icono={<BookOpen className="h-7 w-7" />}
            titulo="Las historias también usan tu token"
            descripcion="Las sagas se escriben con Claude — la memoria de tu historia (personajes y lo que pasó en cada canción) viaja en cada capítulo para que la IA continúe justo donde quedó. Configurá tu token de Claude en Ajustes y volvé. (Para escribir una letra propia no necesitás token: usá «Escribir la mía».)"
            accion={<Boton onClick={() => irA('ajustes')}>Ir a Ajustes</Boton>}
          />
        ) : (
          <PanelSaga irA={irA} />
        )
      ) : !ajustes.tokenIA ? (
        <EmptyState
          icono={<Sparkles className="h-7 w-7" />}
          titulo="Falta tu token de Claude"
          descripcion="El patrón de la familia Track: cada usuario trae su propia clave (BYO token). Ponela en Ajustes y volvé a crear tu primera letra. (Para escribir una letra propia no necesitás token: usá «Escribir la mía».)"
          accion={<Boton onClick={() => irA('ajustes')}>Ir a Ajustes</Boton>}
        />
      ) : (
        <>
      {/* Formulario */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-neutral-400">Nueva letra</h2>
        <div className="space-y-3">
          <textarea
            value={tema}
            onChange={(e) => setTema(e.target.value)}
            placeholder="¿De qué va la canción? Ej: una noche de despecho en Lima, bajo la lluvia…"
            rows={2}
            className="w-full resize-none rounded-xl border border-neutral-300 bg-transparent p-3 text-sm outline-none transition-colors placeholder:text-neutral-400 focus:border-acento dark:border-neutral-700"
          />

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">Género</span>
              <select value={genero} onChange={(e) => setGenero(e.target.value)} className={claseInput}>
                {GENEROS_MUSICALES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">Idioma</span>
              <select value={idioma} onChange={(e) => setIdioma(e.target.value)} className={claseInput}>
                {IDIOMAS.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">Emoción</span>
            <div className="flex flex-wrap gap-2">
              {MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMood(m)}
                  aria-pressed={mood === m}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    mood === m
                      ? 'border-acento bg-acento text-white'
                      : 'border-neutral-300 bg-transparent text-neutral-500 hover:border-acento/60 dark:border-neutral-700 dark:text-neutral-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* 🎯 v0.9.1 — INSPIRACIÓN POR ARTISTAS: escribí o tocá
              artistas y Claude captura su esencia al escribir. Al
              musicalizar, su retrato sonoro se suma al estilo de
              Suno (los nombres NUNCA van a Suno — no los acepta). */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              🎯 Inspiración de artistas <span className="font-normal text-neutral-400">(opcional)</span>
            </span>
            <input
              value={artistas}
              onChange={(e) => setArtistas(e.target.value)}
              maxLength={120}
              placeholder="Ej: Stratovarius, Luca Turilli, LiSA…"
              className={claseInput}
            />
            {sugerenciasArtistas.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-2">
                {sugerenciasArtistas.map((a) => {
                  const activo = artistasLista.some((x) => x.toLowerCase() === a.toLowerCase())
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() => alternarArtista(a)}
                      aria-pressed={activo}
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        activo
                          ? 'border-acento bg-acento text-white'
                          : 'border-neutral-300 bg-transparent text-neutral-500 hover:border-acento/60 dark:border-neutral-700 dark:text-neutral-400'
                      }`}
                    >
                      {activo ? `✓ ${a}` : a}
                    </button>
                  )
                })}
              </div>
            )}
            {artistas.trim() ? (
              <p className="mt-1 text-[10px] leading-relaxed text-neutral-400">
                Claude toma su esencia al escribir la letra (sin nombrarlos) y al musicalizar su sonido se suma al estilo
                de Suno — el nombre nunca viaja a Suno porque no lo acepta: viaja su esencia traducida.
              </p>
            ) : (
              <p className="mt-1 text-[10px] leading-relaxed text-neutral-400">
                Tocá artistas del género o escribí los que quieras — por ejemplo, en power metal: Stratovarius o Luca
                Turilli.
              </p>
            )}
          </div>

          {/* 🎤 Voz del intérprete (v0.7.0): Claude escribe la letra
              pensando en esa voz, y viaja con ella hasta Suno. */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">Voz del intérprete</span>
            <div className="flex flex-wrap gap-2">
              {VOZ_CANTANTE.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVoz(v)}
                  aria-pressed={voz === v}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    voz === v
                      ? 'border-acento bg-acento text-white'
                      : 'border-neutral-300 bg-transparent text-neutral-500 hover:border-acento/60 dark:border-neutral-700 dark:text-neutral-400'
                  }`}
                >
                  {v === 'Masculina' ? '👤 Voz masculina' : v === 'Femenina' ? '👤‍♀️ Voz femenina' : v === 'Dúo' ? '🎭 Dúo' : v}
                </button>
              ))}
            </div>
            {voz === 'Dúo' && (
              <p className="mt-1 text-[10px] text-neutral-400">
                El dueto se escribe con [Voz hombre] / [Voz mujer] en cada sección — al musicalizar, Suno las recibe ya traducidas a su idioma para alternar bien las voces
              </p>
            )}
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">Estructura</span>
            {/* v0.8.1 — 4 estructuras (sumó «Épica» para las canciones
                largas de power metal): 2×2 queda más prolijo que 3+1 */}
            <div className="grid grid-cols-2 gap-2">
              {ESTRUCTURAS.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setEstructura(e.id)}
                  aria-pressed={estructura === e.id}
                  className={`rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                    estructura === e.id
                      ? 'border-acento bg-acento/10 text-acento'
                      : 'border-neutral-300 bg-transparent text-neutral-500 hover:border-acento/60 dark:border-neutral-700 dark:text-neutral-400'
                  }`}
                >
                  {e.etiqueta}
                </button>
              ))}
            </div>
          </div>

          {/* 🤖 Modelo de IA (v0.7.0): Haiku para probar rápido,
              Sonnet para el día a día, Opus cuando querés lo máximo. */}
          <div>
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
                  <span className="mt-0.5 block text-[10px] leading-tight">
                    {m.id.includes('haiku') ? '⚡ rápido y barato' : m.id.includes('opus') ? '👑 máxima calidad' : '⭐ recomendado'}
                  </span>
                </button>
              ))}
            </div>
            {MODELOS_CLAUDE.find((m) => m.id === modeloIA) ? (
              <p className="mt-1 text-[10px] text-neutral-400">
                {MODELOS_CLAUDE.find((m) => m.id === modeloIA)?.detalle} — también lo cambiás en Ajustes
              </p>
            ) : (
              <p className="mt-1 text-[10px] text-neutral-400">
                Modelo personalizado ({modeloIA}) — elegí uno de arriba o cambialo en Ajustes
              </p>
            )}
          </div>

          <Boton className="w-full" icono={<Wand2 className="h-4 w-4" />} onClick={generar} cargando={cargando}>
            {cargando ? 'Componiendo…' : 'Generar letra'}
          </Boton>

          {/* 🩹 v0.15.2 — panel de error FIJO: explica qué pasó y
              tiene atajo directo a Ajustes para arreglar el token */}
          {errorGenerar && !cargando && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/40">
              <p className="text-[12px] leading-relaxed text-red-700 dark:text-red-300">
                <b>No pude generar la letra.</b> {errorGenerar}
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
        </div>
      </section>

      {/* Cargando */}
      {cargando && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900">
          <span className="flex justify-center gap-1">
            <span className="h-2 w-2 animate-bounce rounded-full bg-acento" style={{ animationDelay: '0ms' }} />
            <span className="h-2 w-2 animate-bounce rounded-full bg-acento" style={{ animationDelay: '120ms' }} />
            <span className="h-2 w-2 animate-bounce rounded-full bg-acento" style={{ animationDelay: '240ms' }} />
          </span>
          <p className="mt-3 text-center text-sm text-neutral-400">
            {genero} · {mood.toLowerCase()} — {modeloBonito} está buscando las palabras…
          </p>
        </section>
      )}

      {/* Resultado */}
      {letra && !cargando && (
        <section className="rounded-2xl border border-acento/40 bg-acento/5 p-4" aria-label="Letra generada">
          <h3 className="text-lg font-bold text-neutral-900 dark:text-white">{letra.titulo}</h3>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] font-bold uppercase tracking-wide">
            <span className="rounded-full bg-acento/15 px-2 py-0.5 text-acento">{letra.genero}</span>
            <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
              {letra.idioma}
            </span>
            <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
              {letra.mood}
            </span>
            {letra.voz && (
              <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                🎤 voz {letra.voz.toLowerCase()}
              </span>
            )}
            {letra.artistas && (
              <span
                className="max-w-full truncate rounded-full bg-acento/15 px-2 py-0.5 text-acento"
                title={`Inspirada en ${letra.artistas}`}
              >
                🎯 {letra.artistas}
              </span>
            )}
          </div>
          <CuerpoLetra texto={letra.texto} />
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Boton icono={<Save className="h-4 w-4" />} onClick={guardarLetra} disabled={guardada}>
              {guardada ? 'Guardada ✓' : 'Guardar'}
            </Boton>
            <Boton variante="secundario" icono={<RefreshCw className="h-4 w-4" />} onClick={generar}>
              Regenerar
            </Boton>
          </div>
          <Boton className="mt-2 w-full" icono={<Disc3 className="h-4 w-4" />} onClick={musicalizar}>
            🎵 Musicalizar con Suno — motor doble
          </Boton>
          <Boton variante="fantasma" className="mt-2 w-full" icono={<Gift className="h-4 w-4" />} onClick={probarGratisSuno}>
            Gratis: probar en suno.com (50 créditos/día)
          </Boton>
          <Boton variante="fantasma" className="mt-2 w-full" icono={<Share2 className="h-4 w-4" />} onClick={compartirLetra}>
            Compartir
          </Boton>
          <Boton variante="fantasma" className="mt-2 w-full" icono={<FileDown className="h-4 w-4" />} onClick={() => void bajarPdf()}>
            📄 Descargar PDF bonito (tipografía de libro)
          </Boton>
        </section>
      )}
        </>
      )}
    </div>
  )
}
