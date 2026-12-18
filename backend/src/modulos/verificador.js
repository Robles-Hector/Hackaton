const express = require('express');

/**
 * Módulo Verificador de Rumores (responsable: Maigua).
 * Montado en /api/verificar desde backend/src/server.js.
 *
 * Endpoint del contrato que implementará Maigua:
 * - POST /api/verificar
 *   Recibe: { texto }
 *   Devuelve: { veredicto: 'confiable'|'dudoso'|'falso', explicacion, fuentes }
 */
const router = express.Router();

router.post('/', (req, res) => {
  res.json({
    veredicto: 'dudoso',
    explicacion: 'El módulo verificador con IA todavía está pendiente de implementación (Maigua).',
    fuentes: []
  });
});

module.exports = router;
