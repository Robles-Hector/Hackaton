/**
 * Integración de IA de RutaSegura SD (Maigua).
 * Compatible con Node.js 20+ y API Chat Completions compatible con OpenAI.
 *
 * La IA solo analiza lo que aparece en una imagen. No puede certificar fecha,
 * ubicación ni autenticidad de una fotografía.
 */

const fs = require('fs');
const path = require('path');

const API_URL =
  process.env.IA_API_URL || 'https://api.openai.com/v1/chat/completions';
const MODEL = process.env.IA_MODELO || 'gpt-4o-mini';
const claveConfigurada = String(process.env.IA_API_KEY || '').trim();
const API_KEY =
  !claveConfigurada ||
  /^(tu[_-]?api[_-]?key|your[_-]?api[_-]?key|changeme|placeholder)$/i.test(claveConfigurada)
    ? null
    : claveConfigurada;

function extraerJson(content) {
  if (typeof content !== 'string') {
    throw new Error('La respuesta de IA no contiene texto.');
  }

  const limpio = content
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  try {
    return JSON.parse(limpio);
  } catch {
    const inicio = limpio.indexOf('{');
    const fin = limpio.lastIndexOf('}');
    if (inicio >= 0 && fin > inicio) {
      return JSON.parse(limpio.slice(inicio, fin + 1));
    }
    throw new Error('La IA devolvió una respuesta JSON inválida.');
  }
}

async function consultarIA(messages) {
  if (!API_KEY) {
    throw new Error('Falta configurar IA_API_KEY en el archivo .env.');
  }

  const respuesta = await fetch(API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      temperature: 0.1,
      response_format: { type: 'json_object' }
    }),
    signal: AbortSignal.timeout(25000)
  });

  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => '');
    throw new Error(
      `El proveedor de IA respondió ${respuesta.status}: ${detalle.slice(0, 250)}`
    );
  }

  const datos = await respuesta.json();
  const contenido = datos?.choices?.[0]?.message?.content;
  return extraerJson(contenido);
}

/**
 * Analiza una imagen de un reporte ciudadano.
 * @param {string|null} rutaFoto Ruta absoluta del archivo subido.
 * @param {string} tipo inundacion|bloqueo|deslave|otro
 */
async function analizarFoto(rutaFoto, tipo) {
  if (!rutaFoto || !fs.existsSync(rutaFoto)) {
    return {
      verificado: false,
      gravedad: null,
      explicacion: 'No se recibió una fotografía válida.'
    };
  }

  if (!API_KEY) {
    return {
      verificado: false,
      gravedad: null,
      explicacion: 'Análisis visual pendiente: configura IA_API_KEY en el servidor.'
    };
  }

  const extension = path.extname(rutaFoto).toLowerCase();
  const mimePorExtension = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp'
  };
  const mime = mimePorExtension[extension];

  if (!mime) {
    return {
      verificado: false,
      gravedad: null,
      explicacion: 'Formato no admitido. Utiliza JPG, PNG o WEBP.'
    };
  }

  const imagenBase64 = fs.readFileSync(rutaFoto).toString('base64');

  const resultado = await consultarIA([
    {
      role: 'system',
      content: [
        'Eres un asistente visual de apoyo para reportes de gestión de riesgos.',
        'Analiza solo los elementos visibles en la fotografía.',
        'No afirmes que la foto es reciente, auténtica ni que pertenece a Santo Domingo.',
        'No deduzcas coordenadas ni identidades.',
        'Determina si el contenido visible es compatible con el tipo de incidente indicado.',
        'La gravedad es baja, media o alta solo como estimación visual; si no hay evidencia clara usa null.',
        'Devuelve exclusivamente JSON con las propiedades:',
        '{"coincide":boolean,"gravedad":"baja|media|alta|null","explicacion":"texto breve"}'
      ].join(' ')
    },
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: `Tipo de incidente declarado por el ciudadano: ${tipo}. Evalúa si la imagen muestra evidencia visual compatible.`
        },
        {
          type: 'image_url',
          image_url: {
            url: `data:${mime};base64,${imagenBase64}`,
            detail: 'low'
          }
        }
      ]
    }
  ]);

  const gravedades = new Set(['baja', 'media', 'alta']);
  const gravedad = gravedades.has(String(resultado.gravedad).toLowerCase())
    ? String(resultado.gravedad).toLowerCase()
    : null;

  return {
    verificado: Boolean(resultado.coincide),
    gravedad,
    explicacion: String(
      resultado.explicacion || 'La imagen fue analizada, pero no se obtuvo una conclusión clara.'
    ).slice(0, 500)
  };
}

/**
 * Verifica un rumor contra comunicados oficiales cargados localmente.
 * No clasifica un rumor como verdadero/falso si no existe evidencia concreta.
 */
async function verificarTexto(texto, comunicados = []) {
  const comunicadosValidos = Array.isArray(comunicados)
    ? comunicados.filter((c) => c && c.titulo && c.resumen && c.url)
    : [];

  if (comunicadosValidos.length === 0) {
    if (!API_KEY) {
      return {
        veredicto: 'dudoso',
        explicacion:
          'No hay comunicados oficiales específicos cargados y el servicio de IA no está configurado. El mensaje no puede confirmarse; consulta las fuentes institucionales antes de compartirlo.',
        fuentes: [],
        modo: 'sin_ia_ni_comunicados'
      };
    }

    // La IA puede explicar qué afirmación contiene el rumor, pero nunca
    // marcarlo como verdadero o falso sin evidencia oficial cargada.
    const orientacion = await consultarIA([
      {
        role: 'system',
        content: [
          'Eres un asistente de verificación de información de emergencias.',
          'No se han proporcionado comunicados oficiales para contrastar el mensaje.',
          'Por esta razón, SIEMPRE devuelve veredicto "dudoso".',
          'No utilices conocimiento general para afirmar que el hecho ocurrió o no ocurrió.',
          'Explica brevemente qué afirmación contiene el mensaje y qué dato debe confirmarse con una autoridad.',
          'No inventes enlaces, fechas ni fuentes.',
          'Devuelve JSON: {"veredicto":"dudoso","explicacion":"máximo 500 caracteres","fuentes":[]}.'
        ].join(' ')
      },
      {
        role: 'user',
        content: `MENSAJE NO CONFIRMADO:\n${texto}`
      }
    ]);

    return {
      veredicto: 'dudoso',
      explicacion: String(
        orientacion.explicacion ||
        'No hay comunicados oficiales específicos cargados para contrastar este mensaje. Consulta las fuentes institucionales antes de compartirlo.'
      ).slice(0, 700),
      fuentes: [],
      modo: 'ia_sin_comunicados'
    };
  }

  if (!API_KEY) {
    return {
      veredicto: 'dudoso',
      explicacion:
        'Hay comunicados disponibles, pero el análisis automático no está habilitado. Configura IA_API_KEY y contrasta directamente las fuentes.',
      fuentes: comunicadosValidos.slice(0, 5).map((c) => ({
        nombre: c.entidad,
        titulo: c.titulo,
        fecha: c.fecha,
        url: c.url
      })),
      modo: 'sin_ia'
    };
  }

  const contexto = comunicadosValidos.map((c) => ({
    entidad: c.entidad,
    titulo: c.titulo,
    fecha: c.fecha,
    resumen: c.resumen,
    url: c.url
  }));

  const resultado = await consultarIA([
    {
      role: 'system',
      content: [
        'Eres un verificador prudente de rumores sobre emergencias en Santo Domingo de los Tsáchilas, Ecuador.',
        'Compara el mensaje únicamente con los comunicados oficiales entregados en el contexto.',
        'No inventes fuentes, fechas, hechos ni declaraciones.',
        'Usa "confiable" solo si un comunicado respalda directamente el mensaje.',
        'Usa "falso" solo si un comunicado contradice explícitamente el mensaje.',
        'En cualquier otro caso usa "dudoso".',
        'No interpretes ausencia de información como prueba de falsedad.',
        'Devuelve JSON: {"veredicto":"confiable|dudoso|falso","explicacion":"máximo 500 caracteres","fuentes":[{"nombre":"entidad","titulo":"título","url":"URL"}]}.'
      ].join(' ')
    },
    {
      role: 'user',
      content:
        `MENSAJE A VERIFICAR:\n${texto}\n\nCOMUNICADOS OFICIALES DISPONIBLES:\n${JSON.stringify(contexto)}`
    }
  ]);

  const opciones = new Set(['confiable', 'dudoso', 'falso']);
  const veredicto = opciones.has(resultado.veredicto)
    ? resultado.veredicto
    : 'dudoso';

  const urlsPermitidas = new Set(comunicadosValidos.map((c) => c.url));
  const fuentes = Array.isArray(resultado.fuentes)
    ? resultado.fuentes
        .filter((f) => f && urlsPermitidas.has(f.url))
        .slice(0, 5)
    : [];

  return {
    veredicto,
    explicacion: String(
      resultado.explicacion || 'No existe evidencia suficiente para emitir un veredicto.'
    ).slice(0, 700),
    fuentes,
    modo: 'ia'
  };
}

module.exports = { analizarFoto, verificarTexto };
