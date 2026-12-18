const express = require('express');

/**
 * Módulo de Simulador de Inundaciones (responsable: Leonel).
 * Montado en /api/simulador desde backend/src/server.js.
 *
 * Endpoints del contrato que implementará Leonel:
 * - GET /api/simulador/zonas?lluvia_mm=80
 *   Devuelve GeoJSON FeatureCollection con las zonas afectadas y properties.nivel ("bajo" | "medio" | "alto").
 * - GET /api/simulador/pronostico
 *   Devuelve { lluvia_24h_mm, fecha, aviso }.
 */
const router = express.Router();

router.get('/zonas', (req, res) => {
  res.json({
    type: 'FeatureCollection',
    features: []
  });
});

router.get('/pronostico', (req, res) => {
  res.json({
    lluvia_24h_mm: 0,
    fecha: new Date().toISOString().slice(0, 10),
    aviso: 'Simulador pendiente de implementación (Leonel).'
  });
});

module.exports = router;
