import { useState } from 'react'
import { BookHeart, Loader2 } from 'lucide-react'
import { leerAjustes } from '@/core/storage/almacenamiento'
import { crearHistoria, actualizarHistoria, type Historia } from '@/core/storage/historias'
import { generarBiblia } from '@/core/ai/saga'
import { traducirErrorClaude } from '@/core/ai/claude'
import { Boton } from '@/components/ui/Boton'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { vibrar } from '@/core/natives/plataforma'
import { ESTRUCTURAS, GENEROS_MUSICALES, IDIOMAS, MODELOS_CLAUDE, MOODS, VOZ_CANTANTE } from '@/types'

// ═══════════════════════════════════════════════════════════
// 📖 NUEVA HISTORIA (FASE 21) — nombre + premisa + el sonido
// de sus canciones. Al crear, la IA arma la BIBLIA (personajes,
// tono y arco): la memoria maestra que leerá en cada capítulo.
// Si la biblia falla, la saga se crea igual (biblia = premisa)
// y se puede escribir a mano después editándola en la saga.
// ═══════════════════════════════════════════════════════════

interface Props {
  abierto: boolean
  onCerrar: () => void
  alCrear: (h: Historia) => void
}

export function ModalNuevaHistoria({ abierto, onCerrar, alCrear }: Props) {
  const { mostrar } = useToast()
  const ajustes = leerAjustes()

  const [nombre, setNombre] = useState('')
  const [premisa, setPremisa] = useState('')
  const [genero, setGenero] = useState<string>(GENEROS_MUSICALES[0])
  const [idioma, setIdioma] = useState<string>(IDIOMAS[0])
  const [mood, setMood] = useState<string>(MOODS[1])
  const [voz, setVoz] = useState<string>(VOZ_CANTANTE[0])
  const [estructura, setEstructura] = useState<string>('estandar')
  const [modeloIA, setModeloIA] = useState<string>(ajustes.modeloIA)
  const [creando, setCreando] = useState(false)

  const claseInput =
    'h-11 w-full rounded-xl border border-neutral-300 bg-transparent px-3 text-sm outline-none transition-colors focus:border-acento dark:border-neutral-700'

  async function crear() {
    const nombreLimpio = nombre.trim()
    const premisaLimpia = premisa.trim()
    if (!nombreLimpio || !premisaLimpia || creando) {
      if (!creando) mostrar('Ponéle nombre a tu historia y contame la premisa', 'info', 3200)
      return
    }
    vibrar()
    setCreando(true)
    // 1) la saga ya existe — con la premisa de biblia por si la IA falla
    const h = crearHistoria({
      nombre: nombreLimpio,
      premisa: premisaLimpia,
      genero,
      idioma,
      mood,
      voz,
      estructura,
    })
    // 2) la IA arma la biblia (la memoria maestra)
    try {
      const biblia = await generarBiblia({
        token: ajustes.tokenIA.trim(),
        modelo: modeloIA,
        premisa: premisaLimpia,
        genero,
      })
      if (biblia) {
        h.biblia = biblia
        actualizarHistoria(h)
      }
      mostrar('¡Historia creada! Ya podés escribir el capítulo 1 📖', 'ok')
    } catch (e) {
      const msg = e instanceof Error ? traducirErrorClaude(e.message) : 'Falló la IA'
      mostrar(`Historia creada — la biblia quedó como tu premisa (${msg}). Podés escribirla a mano en la saga.`, 'info', 6500)
    } finally {
      setCreando(false)
      setNombre('')
      setPremisa('')
      onCerrar()
      alCrear(h)
    }
  }

  return (
    <Modal abierto={abierto} onCerrar={creando ? () => {} : onCerrar} titulo="📖 Nueva historia">
      <div className="space-y-3">
        <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
          Una historia es un álbum que se cuenta en varias canciones. Contás la premisa UNA vez, y la IA se va a acordar de
          ella (y de lo que pase en cada canción) para escribir la siguiente.
        </p>
        <input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Nombre de tu historia — Ej: El repartidor y la chica del mercado"
          maxLength={80}
          className={claseInput}
        />
        <textarea
          value={premisa}
          onChange={(e) => setPremisa(e.target.value)}
          placeholder={
            'Contame la historia:\n\n«Un repartidor conoce a una chica en un delivery…»\n\nPersonajes, cómo empieza, hacia dónde va. Mientras más clara la premisa, mejor la memoria.'
          }
          rows={6}
          maxLength={5000}
          className="min-h-[120px] w-full resize-y rounded-xl border border-neutral-300 bg-transparent p-3 text-sm leading-relaxed outline-none transition-colors placeholder:text-neutral-400 focus:border-acento dark:border-neutral-700"
        />
        <p className={`mt-1 text-right text-[10px] ${premisa.length >= 4800 ? 'font-bold text-amber-500' : 'text-neutral-400'}`}>
          {premisa.length > 0 ? `${premisa.length} / 5000 caracteres` : 'hasta 5000 caracteres — contá la historia completa'}
        </p>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">Género de sus canciones</span>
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
          <span className="mb-1.5 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">Emoción general</span>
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
                {v}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            Estructura de cada capítulo
          </span>
          <div className="grid grid-cols-2 gap-2">
            {ESTRUCTURAS.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => setEstructura(e.id)}
                aria-pressed={estructura === e.id}
                title={e.detalle}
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

        {/* Modelo de IA — mismo selector de Crear */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-neutral-500 dark:text-neutral-400">Modelo de IA</span>
          <div className="grid grid-cols-3 gap-2">
            {MODELOS_CLAUDE.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setModeloIA(m.id)}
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

        <Boton className="w-full" icono={<BookHeart className="h-4 w-4" />} onClick={() => void crear()} cargando={creando}>
          {creando ? 'Creando la historia y armando su biblia…' : 'Crear historia'}
        </Boton>
        {creando && (
          <p className="flex items-center gap-1.5 text-[11px] text-neutral-400">
            <Loader2 className="h-3 w-3 animate-spin" /> La IA está creando personajes, tono y arco para tu saga…
          </p>
        )}
      </div>
    </Modal>
  )
}
