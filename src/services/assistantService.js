// =============================================================================
// Asistente técnico de KAVANA WAREHOUSE (RAG sobre la documentación real del repo)
// - Indexa en memoria README, DECISIONS, ADRs, docs técnicos y de despliegue.
// - Búsqueda TF-IDF simple (sin embeddings ni coste).
// - Llama a OpenRouter con modelos gratuitos: uno principal y un respaldo de
//   otro proveedor por si el principal falla o está limitado (429).
// - Regla de honestidad: solo responde con lo documentado; si no lo sabe, lo dice.
// =============================================================================
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../..');

// Modelos OpenRouter gratuitos: MODELO_PRO es el principal y MODELO_FREE el
// respaldo. Van en proveedores distintos (Google / Nvidia): un 429 del pool
// gratuito de uno no deja el asistente sin respuesta.
const MODELO_FREE = process.env.ASSISTANT_MODEL_FREE || 'nvidia/nemotron-3.5-lightning:free';
const MODELO_PRO = process.env.ASSISTANT_MODEL_PRO || 'google/gemma-4-31b-it:free';

// ---------------------------------------------------------------- indexado

function cargarCorpus() {
  const fuentes = [
    'docs/PREGUNTAS_FRECUENTES.md', // respuestas directas para CTOs y reclutadores
    'README.md',
    'DECISIONS.md',
    'docs/DECISIONES_ESTRATEGICAS.md',
    'docs/deployment.md',
  ];
  const adrDir = path.join(REPO_ROOT, 'docs/adr');
  const techDir = path.join(REPO_ROOT, 'docs/technical');
  for (const f of fs.readdirSync(adrDir).filter((f) => f.endsWith('.md') && !f.toLowerCase().includes('template')).sort()) fuentes.push(`docs/adr/${f}`);
  for (const f of fs.readdirSync(techDir).filter((f) => f.endsWith('.md') && !f.toLowerCase().includes('template')).sort()) fuentes.push(`docs/technical/${f}`);

  const chunks = [];
  for (const rel of fuentes) {
    const abs = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const texto = fs.readFileSync(abs, 'utf8');
    // Dividir por secciones (## / ###) para chunks temáticos con fuente clara
    const secciones = texto.split(/\n(?=#{1,3} )/);
    for (const sec of secciones) {
      const titulo = (sec.match(/^#{1,3} (.+)$/m) || [null, rel])[1];
      if (sec.trim().length < 60) continue; // saltar fragmentos vacíos
      chunks.push({ fuente: rel, titulo: titulo.trim(), texto: sec.trim().slice(0, 6000) });
    }
  }
  return chunks;
}

// ------------------------------------------------------------ TF-IDF simple

function tokenizar(texto) {
  return texto.toLowerCase()
    .replace(/[^a-záéíóúñü0-9]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

const STOPWORDS = new Set([]);

function construirIndice(chunks) {
  // idf por término
  const df = new Map();
  for (const c of chunks) {
    const tokens = new Set(tokenizar(c.texto));
    for (const t of tokens) df.set(t, (df.get(t) || 0) + 1);
  }
  const N = chunks.length;
  const idf = new Map();
  for (const [t, d] of df) idf.set(t, Math.log(1 + N / d));

  // vector tf-idf por chunk
  const vectores = chunks.map((c) => {
    const tf = new Map();
    for (const t of tokenizar(c.texto)) tf.set(t, (tf.get(t) || 0) + 1);
    const vec = new Map();
    for (const [t, n] of tf) vec.set(t, n * (idf.get(t) || 0));
    return vec;
  });
  return { chunks, vectores };
}

function similitud(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (const [t, v] of a) { dot += v * (b.get(t) || 0); na += v * v; }
  for (const v of b.values()) nb += v * v;
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function buscar(indice, pregunta, top = 6) {
  const qVec = new Map();
  for (const t of tokenizar(pregunta)) qVec.set(t, (qVec.get(t) || 0) + 1);
  const scored = indice.vectores
    .map((vec, i) => ({ i, score: similitud(qVec, vec) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, top);
  return scored.map(({ i, score }) => ({ ...indice.chunks[i], score }));
}

// ------------------------------------------------------------ complejidad

// Detectar preguntas que requieren razonamiento multi-paso o comparación.
function esCompleja(pregunta) {
  const q = pregunta.toLowerCase();
  const senales = [
    'compara', 'diferencia', 'por qué no', 'por que no', 'alternativas',
    'tradeoff', 'desventaja', 'ventaja', 'decidiste', 'elegiste', 'descartaste',
    'cómo resolverías', 'cómo harías', 'mejoraría', 'cambiarías', 'evolucionaría',
    'arquitectura', 'diseño', 'escalabilidad', 'seguridad', 'multi-tenant',
  ];
  return senales.some((s) => q.includes(s));
}

// ------------------------------------------------------------ saludos y respuestas naturales

function detectarSaludo(pregunta) {
  const texto = pregunta.trim().toLowerCase();
  const saludos = ['hola', 'buenas', 'buenos días', 'buenas tardes', 'buenas noches', 'qué tal', 'que tal', 'hello', 'hi'];
  const esSaludo = saludos.some(s => texto === s || texto.startsWith(s + ' ') || texto.endsWith(' ' + s));
  
  if (esSaludo) {
    return '¡Hola! Soy el asistente técnico de Kavana Warehouse, una herramienta de control de consumibles indirectos de planta (EPIs, discos, hilo de soldadura...) por sección. Puedes preguntarme sobre:\n\n' +
      '• **Qué es y para qué sirve** el proyecto (arquitectura, stack, problemas que resuelve)\n' +
      '• **Cómo funciona** el control de inventario, consumos, alertas de stock, presupuestos, mermas\n' +
      '• **Decisiones técnicas** documentadas en ADRs (por qué Prisma, arquitectura monolítica, etc.)\n' +
      '• **Cómo desplegarlo** o ejecutarlo en local (Docker, variables de entorno, CI/CD)\n' +
      '• **Detalles de dominio** (centros, productos, consumos, reportes)\n' +
      '• **Seguridad, tests y costes** (multi-tenant, autenticación, CI, despliegue a coste cero)\n\n' +
      '¿Sobre qué te gustaría saber más?';
  }
  return null;
}

function generarRespuestaSinResultados(pregunta) {
  const texto = pregunta.toLowerCase();
  
  // Sugerencias según tipo de pregunta
  if (texto.includes('precio') || texto.includes('coste') || texto.includes('licencia') || texto.includes('vender')) {
    return 'Esa información no está en la documentación técnica del proyecto. Kavana Warehouse es un proyecto de portfolio/demo abierto (MIT), no un producto comercial con precios publicados.\n\n' +
      'Puedo contarte sobre la arquitectura, el stack, cómo funciona el control de stock, o cómo desplegarlo tú mismo. ¿Te interesa algún aspecto técnico?';
  }
  
  if (texto.includes('jorge') || texto.includes('creador') || texto.includes('autor') || texto.includes('contacto')) {
    return 'Jorge Adán es el arquitecto y creador de Kavana Warehouse. Las decisiones de arquitectura, producto y dominio son suyas; la IA actuó como copiloto de implementación.\n\n' +
      'Si quieres contactar con él, su perfil está en el README del proyecto. Mientras tanto, puedo explicarte cualquier aspecto técnico del sistema de control de stock. ¿Por dónde empezamos?';
  }
  
  // Respuesta genérica con sugerencias basadas en lo que SÍ hay en docs
  return 'Perdón, no tengo esa información específica en la documentación del proyecto. Pero como conozco bien Kavana Warehouse, te sugiero estas preguntas que sí puedo responder con detalle:\n\n' +
    '• "¿Qué es Kavana Warehouse y qué problema resuelve?"\n' +
    '• "¿Por qué un monolito y no microservicios?"\n' +
    '• "¿Cómo se aísla a cada empresa (multi-tenant)?"\n' +
    '• "¿Cuántos tests tiene y qué cubren?"\n' +
    '• "¿Cuánto cuesta mantenerlo?"\n' +
    '• "¿Cómo se ejecuta en local?"\n\n' +
    '¿Te gustaría que profundice en alguno de estos temas o tienes otra pregunta?';
}

// ------------------------------------------------------------ LLM (OpenRouter)

// Base URL del proveedor (OpenRouter por defecto; DeepSeek: https://api.deepseek.com/v1)
const LLM_BASE_URL = process.env.LLM_BASE_URL || 'https://openrouter.ai/api/v1';

async function llamarOpenRouter(apiKey, model, systemPrompt, userPrompt) {
  const res = await fetch(`${LLM_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer': 'https://warehouse.kavanasystems.com',
      'X-Title': 'KAVANA Warehouse Assistant',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.3,
      max_tokens: 900,
      // Sin razonamiento: los modelos que "piensan" gastaban los 900 tokens en
      // el razonamiento y devolvían la respuesta vacía.
      reasoning: { enabled: false },
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenRouter ${res.status}: ${err.slice(0, 300)}`);
  }
  const data = await res.json();
  const contenido = data.choices?.[0]?.message?.content?.trim() || '';
  // Respuesta vacía = fallo: así entra el modelo de respaldo en vez de devolver nada
  if (!contenido) throw new Error(`OpenRouter ${model}: respuesta vacía`);
  return contenido;
}

// ------------------------------------------------------------ respuesta

async function responderPregunta(apiKey, pregunta) {
  if (!apiKey) throw new Error('API key de LLM no configurada (DEEPSEEK_API_KEY u OPENROUTER_API_KEY)');
  
  // Detectar saludos simples para responder de forma natural sin LLM
  const saludo = detectarSaludo(pregunta);
  if (saludo) {
    return {
      respuesta: saludo,
      fuentes: [],
      modelo: null,
    };
  }
  
  const indice = getIndice();
  const docs = buscar(indice, pregunta);

  if (docs.length === 0) {
    return {
      respuesta: generarRespuestaSinResultados(pregunta),
      fuentes: [],
      modelo: null,
    };
  }

  const contexto = docs
    .map((d) => `[FUENTE: ${d.fuente} — ${d.titulo}]\n${d.texto}`)
    .join('\n\n---\n\n');

  const systemPrompt = [
    "Eres el asistente de KAVANA Warehouse, un prototipo para saber cuánto gasta cada sección de planta en consumibles y dónde se pierde material.",
    'Nunca llames a Jorge ingeniero, programador ni desarrollador: di «Jorge» o «su autor».',
    "Quien pregunta suele ser un responsable de planta o un reclutador que valora el trabajo de Jorge, no un programador.",
    "Explica primero qué problema de planta resuelve y qué se puede hacer, con palabras llanas; da detalles técnicos solo si los piden.",
    "Jorge no se presenta como desarrollador: detecta el proceso, lo prototipa con IA y lo entrega para que un equipo técnico lo lleve a producción. Nunca digas que programó.",
    "Es un prototipo de portafolio, no está implantado en ninguna fábrica. Contesta en menos de 100 palabras y en español, salvo que pregunten en otro idioma.",
    "Reglas:",
    '- Responde en español, claro y directo, como lo explicaría su autor.',
    '- Si el contexto contiene información relevante, úsala para responder con tus palabras y apóyate en los datos.',
    '- Si hay un fragmento de docs/PREGUNTAS_FRECUENTES.md que responde a la pregunta, básate en él: es la respuesta revisada y con los datos al día. Si otro documento da una cifra distinta, manda la de PREGUNTAS_FRECUENTES. Si su título coincide con la pregunta, NUNCA digas que no tienes la información.',
    '- Las preguntas en primera persona ("¿qué harías?", "¿cómo evitas...?") se refieren al proyecto y a su autor, Jorge: responde con lo documentado.',
    '- No des cifras que no aparezcan tal cual en el contexto: ni sumes, ni repartas, ni estimes números.',
    '- Responde primero a lo que se pregunta en 2-3 frases y después da el detalle; quien pregunta suele ser un CTO o un reclutador con poco tiempo.',
    '- Si el contexto NO contiene información específica sobre la pregunta, pero puedes inferir algo razonable del contexto general del proyecto, hazlo y sé transparente sobre los límites.',
    '- Solo si ningún fragmento del contexto trata el tema de la pregunta, dilo en una frase ("Eso no está en la documentación del proyecto") y sugiere una pregunta parecida que sí puedas responder.',
    '- NUNCA inventes datos, métricas, nombres de archivos o decisiones que no estén en el contexto o que no puedan inferirse razonablemente.',
  ].join('\n');

  const userPrompt = [
    `PREGUNTA DEL VISITANTE:\n${pregunta}\n`,
    `CONTEXTO (documentación del proyecto):\n${contexto}`,
  ].join('\n\n');

  // Principal (MODELO_PRO) y, si falla, respaldo de otro proveedor (MODELO_FREE).
  // Red de seguridad: si el modelo dice que no lo sabe pero la guía de preguntas
  // frecuentes tiene una sección clara para la pregunta, se devuelve esa sección
  // (es la respuesta revisada) en vez de la negativa.
  let model = MODELO_PRO;
  let respuesta;
  try {
    respuesta = await llamarOpenRouter(apiKey, model, systemPrompt, userPrompt);
  } catch (err) {
    try {
      model = MODELO_FREE;
      respuesta = await llamarOpenRouter(apiKey, model, systemPrompt, userPrompt);
    } catch (err2) {
      throw new Error(`Fallo al llamar a OpenRouter: ${err2.message}`);
    }
  }

  const mejor = docs[0];
  if (pareceNegativa(respuesta) && mejor && mejor.fuente === FUENTE_FAQ && mejor.score >= UMBRAL_FAQ) {
    return { respuesta: mejor.texto.replace(/^#{1,3} .+\n+/, '').trim(), fuentes: [FUENTE_FAQ], modelo: 'preguntas-frecuentes' };
  }

  return {
    respuesta,
    fuentes: [...new Set(docs.map((d) => d.fuente))],
    modelo: model,
  };
}

const FUENTE_FAQ = 'docs/PREGUNTAS_FRECUENTES.md';
const UMBRAL_FAQ = 0.2; // similitud TF-IDF a partir de la cual la sección responde a la pregunta
function pareceNegativa(texto) {
  return /^(perdón|lo siento)?[,.]?\s*(no tengo|eso no está|no dispongo|no aparece)/i.test(texto.trim());
}

// ------------------------------------------------------------ singleton

let _indice = null;
function getIndice() {
  if (!_indice) _indice = construirIndice(cargarCorpus());
  return _indice;
}

function estadisticasCorpus() {
  const idx = getIndice();
  return { chunks: idx.chunks.length, fuentes: new Set(idx.chunks.map((c) => c.fuente)).size };
}

module.exports = { responderPregunta, estadisticasCorpus, cargarCorpus, buscar, esCompleja, getIndice };
