const express = require('express');
const fs = require('fs');
const path = require('path');
const { verificarTexto } = require('../ia');

const router = express.Router();
const COMUNICADOS_PATH = path.resolve(
  __dirname,
  '../../data/comunicados.json'
);

function leerComunicados() {
  try {
    const contenido = fs.readFileSync(COMUNICADOS_PATH, 'utf8');
    const datos = JSON.parse(contenido);
    return Array.isArray(datos.comunicados) ? datos.comunicados : [];
  } catch (error) {
    console.error('Error leyendo comunicados oficiales:', error.message);
    return [];
  }
}

router.post('/', async (req, res) => {
  const texto = String(req.body?.texto || '').trim();

  if (texto.length < 12) {
    return res.status(400).json({
      error: 'Escribe un mensaje de al menos 12 caracteres.'
    });
  }

  if (texto.length > 3000) {
    return res.status(413).json({
      error: 'El mensaje no puede superar los 3000 caracteres.'
    });
  }

  try {
    const comunicados = leerComunicados();
    const resultado = await verificarTexto(texto, comunicados);
    const catalogoFuentes = (() => {
      try {
        return JSON.parse(fs.readFileSync(COMUNICADOS_PATH, 'utf8')).fuentes || [];
      } catch {
        return [];
      }
    })();

    return res.json({
      ...resultado,
      fuentes_consulta: catalogoFuentes
    });
  } catch (error) {
    console.error('Error en POST /api/verificar:', error);
    return res.status(502).json({
      veredicto: 'dudoso',
      explicacion:
        'El servicio de verificación no está disponible. Comprueba el mensaje directamente en los canales oficiales.',
      fuentes: [],
      fuentes_consulta: [],
      error: 'No se pudo completar el análisis.'
    });
  }
});

module.exports = router;
