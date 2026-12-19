// Módulo del simulador de inundaciones (Leonel)
// Se monta en server.js como: app.use('/api/simulador', require('./modulos/simulador'));
const express = require('express');
const fs = require('fs');
const path = require('path');

const router = express.Router();

const RUTA_ZONAS = path.join(__dirname, '..', '..', 'data', 'zonas.geojson');
const LAT = -0.2537; // centro aproximado de Santo Domingo
const LNG = -79.1719;
const TREINTA_MIN = 30 * 60 * 1000;

let cachePronostico = null;
let horaCache = 0;

// Se lee el archivo en cada pedido para que los cambios en zonas.geojson
// se vean sin reiniciar el servidor
function leerZonas() {
  return JSON.parse(fs.readFileSync(RUTA_ZONAS, 'utf8'));
}

// Nivel según cuánto pasa la lluvia del umbral de la zona
function calcularNivel(lluvia, umbral) {
  const exceso = lluvia - umbral;
  if (exceso < 20) return 'bajo';
  if (exceso <= 50) return 'medio';
  return 'alto';
}

function fechaEcuador() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guayaquil' });
}

// GET /api/simulador/zonas?lluvia_mm=80
router.get('/zonas', (req, res) => {
  const lluvia = Number(req.query.lluvia_mm);
  if (!Number.isFinite(lluvia) || lluvia < 0) {
    return res.status(400).json({ error: 'lluvia_mm debe ser un número mayor o igual a 0' });
  }

  try {
    const zonas = leerZonas();
    const afectadas = zonas.features
      .filter((f) => lluvia >= Number(f.properties.umbral_mm))
      .map((f) => ({
        ...f,
        properties: {
          ...f.properties,
          nivel: calcularNivel(lluvia, Number(f.properties.umbral_mm)),
        },
      }));

    res.json({
      type: 'FeatureCollection',
      lluvia_mm: lluvia,
      total_zonas: zonas.features.length,
      features: afectadas,
    });
  } catch (error) {
    console.error('Error leyendo zonas.geojson:', error.message);
    res.status(500).json({ error: 'No se pudo leer zonas.geojson' });
  }
});

// GET /api/simulador/pronostico
router.get('/pronostico', async (req, res) => {
  const ahora = Date.now();
  if (cachePronostico && ahora - horaCache < TREINTA_MIN) {
    return res.json(cachePronostico);
  }

  try {
    const url =
      'https://api.open-meteo.com/v1/forecast' +
      `?latitude=${LAT}&longitude=${LNG}` +
      '&daily=precipitation_sum&timezone=America%2FGuayaquil&forecast_days=1';

    const respuesta = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!respuesta.ok) throw new Error(`Open-Meteo respondió ${respuesta.status}`);

    const datos = await respuesta.json();
    const lluvia = datos?.daily?.precipitation_sum?.[0];
    if (typeof lluvia !== 'number') throw new Error('La respuesta no trae la lluvia');

    cachePronostico = {
      lluvia_24h_mm: Math.round(lluvia * 10) / 10,
      fecha: datos.daily.time[0],
      aviso: null,
    };
    horaCache = ahora;
    res.json(cachePronostico);
  } catch (error) {
    console.error('Error del pronóstico:', error.message);
    // Respaldo para que la demo no se caiga
    res.json({
      lluvia_24h_mm: 0,
      fecha: fechaEcuador(),
      aviso: 'No se pudo obtener el pronóstico. Mueve la barra a mano.',
    });
  }
});

module.exports = router;
