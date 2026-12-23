import { useState, useRef, FormEvent } from 'react'

// Asistente técnico de KAVANA WAREHOUSE: chat que responde con la documentación
// real del proyecto (README, DECISIONS, ADRs, docs técnicos).
// Reutilizado en el widget flotante del login y en la página /asistente.
const API_ASSISTANT = '/api/v1/assistant'

// Preguntas rápidas: lo que suele preguntar un CTO o un reclutador. Cada una
// tiene respuesta directa en docs/PREGUNTAS_FRECUENTES.md.
export const PREGUNTAS_RAPIDAS: { tema: string; preguntas: string[] }[] = [
  { tema: 'Producto', preguntas: [
    '¿Qué es Kavana Warehouse y qué problema resuelve?',
    '¿Qué escenarios enseña la demo?',
    '¿Quién lo ha hecho y qué papel tuvo la IA?',
  ] },
  { tema: 'Arquitectura', preguntas: [
    '¿Qué stack usa?',
    '¿Por qué un monolito y no microservicios?',
    '¿Cómo se calculan los costes y las mermas?',
  ] },
  { tema: 'Seguridad', preguntas: [
    '¿Cómo se aísla a cada empresa (multi-tenant)?',
    '¿Cómo funciona la autenticación?',
  ] },
  { tema: 'Calidad y despliegue', preguntas: [
    '¿Cuántos tests tiene y qué cubren?',
    '¿Cuánto cuesta mantenerlo?',
    '¿Escala?',
    '¿Qué falta o qué haría después?',
  ] },
]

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
    setQ(prompt ? '' : '')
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
              Pregunta lo que quieras sobre el proyecto (arquitectura, decisiones, seguridad, costes...).
            </div>
            {PREGUNTAS_RAPIDAS.map(({ tema, preguntas }) => (
              <div key={tema} style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 4 }}>{tema}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {preguntas.map((s) => (
                    <button key={s} type="button" onClick={() => enviar(undefined, s)} style={estiloChip}>{s}</button>
                  ))}
                </div>
              </div>
            ))}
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
              {PREGUNTAS_RAPIDAS.flatMap(({ preguntas }) => preguntas).map((s) => (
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
        title="Asistente técnico: pregunta sobre el código de Kavana Warehouse"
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
            <div style={{ fontWeight: 900, fontSize: 14 }}>💬 Asistente técnico de Kavana Warehouse</div>
            <div style={{ fontSize: 11, color: 'var(--gray-500)', marginTop: 2 }}>
              Responde con la documentación, ADRs y decisiones reales del proyecto.
            </div>
          </div>
          <AssistantChat />
        </div>
      )}
    </>
  )
}
