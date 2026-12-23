// =============================================================================
// KAVANA WAREHOUSE API — Asistente técnico (RAG) tests
// Run: npm test
// =============================================================================
const request = require('supertest');
const app = require('../app');

describe('POST /api/v1/assistant', () => {
  it('400 con pregunta demasiado corta', async () => {
    const res = await request(app)
      .post('/api/v1/assistant')
      .send({ question: 'hol' });
    expect(res.status).toBe(400);
  });

  it('400 sin pregunta', async () => {
    const res = await request(app).post('/api/v1/assistant').send({});
    expect(res.status).toBe(400);
  });

  it('500 sin OPENROUTER_API_KEY (el asistente no inventa respuestas sin configurar)', async () => {
    const saved = process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    try {
      const res = await request(app)
        .post('/api/v1/assistant')
        .send({ question: '¿Qué problema resuelve Kavana Warehouse?' });
      expect(res.status).toBe(500);
      expect(res.body.error).toBeTruthy();
    } finally {
      if (saved) process.env.OPENROUTER_API_KEY = saved;
    }
  });
});

describe('assistantService corpus', () => {
  it('indexa la documentación real del repo (chunks y fuentes > 0)', () => {
    const { estadisticasCorpus } = require('../services/assistantService');
    const stats = estadisticasCorpus();
    expect(stats.chunks).toBeGreaterThan(10);
    expect(stats.fuentes).toBeGreaterThanOrEqual(3);
  });

  it('no indexa plantillas en el corpus', () => {
    const { cargarCorpus } = require('../services/assistantService');
    const corpus = cargarCorpus();
    const fuentes = new Set(corpus.map((c) => c.fuente));
    expect([...fuentes].some((f) => f.toLowerCase().includes('template'))).toBe(false);
  });
});

describe('Preguntas rápidas del chat', () => {
  // T-215: cada botón del panel (AssistantChat.tsx) lleva su respuesta escrita y no llama a la API.
  const fs = require('fs');
  const path = require('path');
  const chat = fs.readFileSync(path.join(__dirname, '../../dashboard/src/components/AssistantChat.tsx'), 'utf8');
  const lista = JSON.parse(chat.split('PREGUNTAS_RAPIDAS: { pregunta: string; respuesta: string }[] = ')[1].split(/\r?\n\r?\nconst normalizar/)[0]);

  it('hay preguntas rápidas en el chat', () => {
    expect(lista.length).toBeGreaterThanOrEqual(5);
  });

  it.each(lista)('"$pregunta" tiene respuesta escrita', ({ pregunta, respuesta }) => {
    expect(pregunta.startsWith('¿')).toBe(true);
    expect(respuesta.length).toBeGreaterThan(60);
  });
});
