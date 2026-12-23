import { useState, useRef, FormEvent } from 'react'

// Asistente técnico de KAVANA WAREHOUSE: chat que responde con la documentación
// real del proyecto (README, DECISIONS, ADRs, docs técnicos).
// Reutilizado en el widget flotante del login y en la página /asistente.
const API_ASSISTANT = '/api/v1/assistant'

// Preguntas a un clic con la respuesta ya escrita (T-215): no llaman a la API.
export const PREGUNTAS_RAPIDAS: { pregunta: string; respuesta: string }[] = [
 {
  "pregunta": "¿Qué gasto controla?",
  "respuesta": "El de los consumibles que no van dentro del producto pero se gastan cada día: guantes, discos de corte, hilo de soldadura, aceite, fleje. Lleva la cuenta por sección y avisa si, al ritmo del mes, una sección va a pasarse de presupuesto."
 },
 {
  "pregunta": "¿Cómo detecta dónde se pierde material?",
  "respuesta": "Un supervisor cuenta lo que hay de verdad en la estantería. La diferencia entre lo que dice el sistema y lo contado es la merma, valorada en euros. Lo que no se ha contado aparece como pendiente, no se da por bueno."
 },
 {
  "pregunta": "¿Qué puedo probar en la demo?",
  "respuesta": "Entra como oficina con un clic: verás el gasto de cada sección frente a su presupuesto, las mermas con su coste, los consumibles bajo mínimo y la propuesta de compra."
 },
 {
  "pregunta": "¿Los datos son reales?",
  "respuesta": "No. Es una planta metalúrgica inventada, Industrias Metálicas Demo, S.L., para poder probarlo sin datos de ninguna empresa."
 },
 {
  "pregunta": "¿Qué hizo Jorge?",
  "respuesta": "Jorge, con 8 años de operario en el metal, detectó el problema en planta, decidió cómo tenía que funcionar y dirigió el prototipo con IA, que escribió el código. No se presenta como programador: lo entrega para que un equipo técnico lo lleve a producción."
 }
]

const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')

const estiloChip: React.CSSProperties = {
  padding: '6px 10px', background: 'var(--gray-100)', border: '1px solid var(--gray-200)',
  borderRadius: 999, color: 'var(--gray-800)', cursor: 'pointer', fontSize: 12, textAlign: 'left',
}

interface Mensaje {
  role: 'user' | 'bot'
  text: string
  error?: boolean
}

export function AssistantChat() {
  const [q, setQ] = useState('')
  const [msgs, setMsgs] = useState<Mensaje[]>([])
  const [loading, setLoading] = useState(false)
  const [verRapidas, setVerRapidas] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  const enviar = async (e?: React.FormEvent, prompt?: string) => {
    if (e) e.preventDefault()
    const pregunta = (prompt || q).trim()
    if (!pregunta || loading) return
    setVerRapidas(false)
    setMsgs((m) => [...m, { role: 'user', text: pregunta }])
    setQ('')
    const fija = PREGUNTAS_RAPIDAS.find((p) => normalizar(p.pregunta) === normalizar(pregunta))
    if (fija) {
      setMsgs((m) => [...m, { role: 'bot', text: fija.respuesta }])
      return
    }
    setLoading(true)
    try {
      const res = await fetch(API_ASSISTANT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: pregunta }),
      })
      const data = await res.json()
      if (!res.ok) {
        setMsgs((m) => [...m, { role: 'bot', text: data.error || 'Algo falló, inténtalo de nuevo.', error: true }])
      } else {
        const fuentes = data.fuentes?.length ? `\n\n📄 ${data.fuentes.join(' · ')}` : ''
        setMsgs((m) => [...m, { role: 'bot', text: data.respuesta + fuentes }])
      }
    } catch {
      setMsgs((m) => [...m, { role: 'bot', text: 'No se pudo contactar con el asistente. Inténtalo de nuevo.', error: true }])
    }
    setLoading(false)
  }

  return (
    <>
      <div
        ref={boxRef}
        style={{ flex: 1, overflowY: 'auto', padding: 12, minHeight: 200, fontSize: 13, lineHeight: 1.5 }}
      >
        {msgs.length === 0 && (
          <div style={{ color: 'var(--gray-500)', fontSize: 12 }}>
            <div style={{ marginBottom: 10 }}>
              Toca una pregunta o escribe la tuya.
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {PREGUNTAS_RAPIDAS.map(({ pregunta }) => (
                <button key={pregunta} type="button" onClick={() => enviar(undefined, pregunta)} style={estiloChip}>{pregunta}</button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} style={{ marginBottom: 10, textAlign: m.role === 'user' ? 'right' : 'left' }}>
            <div
              style={{
                display: 'inline-block', maxWidth: '85%', padding: '8px 12px', borderRadius: 10,
                whiteSpace: 'pre-wrap', fontSize: 13,
                background: m.role === 'user' ? 'var(--primary)' : 'var(--gray-100)',
                color: m.role === 'user' ? '#fff' : 'var(--gray-800)',
                border: m.role === 'user' ? 'none' : '1px solid var(--gray-200)',
              }}
            >
              {m.text}
            </div>
          </div>
        ))}
        {loading && <div style={{ color: 'var(--gray-500)', fontSize: 12 }}>Pensando…</div>}
      </div>
      {msgs.length > 0 && (
        <div style={{ borderTop: '1px solid var(--gray-200)', padding: '6px 10px' }}>
          <button
            type="button"
            onClick={() => setVerRapidas((v) => !v)}
            aria-expanded={verRapidas}
            style={{ background: 'none', border: 'none', padding: 0, color: 'var(--primary)', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}
          >
            {verRapidas ? '▾' : '▸'} Preguntas rápidas
          </button>
          {verRapidas && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6, maxHeight: 140, overflowY: 'auto' }}>
              {PREGUNTAS_RAPIDAS.map(({ pregunta: s }) => (
                <button key={s} type="button" disabled={loading} onClick={() => enviar(undefined, s)} style={estiloChip}>{s}</button>
              ))}
            </div>
          )}
        </div>
      )}
      <form
        onSubmit={enviar}
        style={{ padding: 10, borderTop: '1px solid var(--gray-200)', display: 'flex', gap: 8 }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Pregunta sobre el proyecto…"
          maxLength={500}
          style={{
            flex: 1, padding: '10px 12px', background: 'var(--gray-100)',
            border: '1px solid var(--gray-200)', borderRadius: 8, color: 'var(--gray-800)', fontSize: 13,
          }}
        />
        <button
          type="submit"
          disabled={loading}
          style={{
            padding: '10px 16px', background: 'var(--primary)', color: '#fff',
            border: 'none', borderRadius: 8, fontWeight: 800, cursor: 'pointer',
          }}
        >
          →
        </button>
      </form>
    </>
  )
}

// Widget flotante del asistente, visible en la pantalla de login (sin credenciales).
export function AssistantWidget() {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label="Abrir asistente técnico"
        style={{
          position: 'fixed', right: 24, bottom: 24, zIndex: 1000, height: 56, padding: '0 20px',
          borderRadius: 999, border: '2px solid #fff', fontWeight: 700, background: 'var(--primary)', color: '#fff',
          fontSize: 16, cursor: 'pointer', boxShadow: '0 4px 16px rgba(0,0,0,.4)',
        }}
        title="Pregunta sobre Kavana Warehouse"
      >
        💬 Pregúntale a la IA
      </button>

      {open && (
        <div
          style={{
            position: 'fixed', right: 24, bottom: 96, zIndex: 1000, width: 380,
            maxWidth: 'calc(100vw - 48px)', maxHeight: '70vh', background: '#fff',
            border: '1px solid var(--gray-200)', borderRadius: 14, boxShadow: '0 8px 32px rgba(0,0,0,.5)',
            display: 'flex', flexDirection: 'column', overflow: 'hidden',
          }}
        >
          <div style={{ padding: '14px 16px', background: 'var(--gray-100)', borderBottom: '1px solid var(--gray-200)' }}>
            <div style={{ fontWeight: 900, fontSize: 14 }}>💬 Pregunta sobre Kavana Warehouse</div>
            <div style={{ fontSize: 11, color: 'var(--gray-500)', marginTop: 2 }}>
              Qué resuelve, qué puedes probar y quién lo ha hecho.
            </div>
          </div>
          <AssistantChat />
        </div>
      )}
    </>
  )
}
