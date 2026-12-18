/**
 * Stub de funciones de IA (responsable: Maigua).
 * Héctor llama a analizarFoto(rutaFoto, tipo) al crear un reporte.
 * Maigua reemplazará este archivo con la integración real de la API de IA.
 */

/**
 * Analiza la foto de un reporte para verificar si coincide con lo reportado.
 * @param {string|null} rutaFoto Ruta absoluta del archivo de imagen en disco.
 * @param {string} tipo Tipo de reporte: inundacion | bloqueo | deslave | otro.
 * @returns {Promise<{ verificado: boolean, gravedad: 'baja'|'media'|'alta'|null }>}
 */
async function analizarFoto(rutaFoto, tipo) {
  return {
    verificado: false,
    gravedad: null
  };
}

module.exports = {
  analizarFoto
};
