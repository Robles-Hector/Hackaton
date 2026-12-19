import { useState } from 'react';
import './Verificador.css';

const RESULTADOS = {
  confiable: { etiqueta: 'Respaldado por una fuente', icono: '✓', clase: 'resultado-confiable' },
  dudoso: { etiqueta: 'No se puede confirmar', icono: '?', clase: 'resultado-dudoso' },
  falso: { etiqueta: 'Contradicho por una fuente', icono: '!', clase: 'resultado-falso' }
};

const EJEMPLOS = [
  'En redes sociales están diciendo que varias vías de Santo Domingo están cerradas por inundaciones. ¿Es cierto?',
  'Compartan esta alerta: mañana habrá una evacuación obligatoria en toda la ciudad.',
  'Se informa que existe una alerta meteorológica para la provincia. ¿Dónde puedo comprobarla?'
];

export default function Verificador() {
  const [texto, setTexto] = useState('');
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [foto, setFoto] = useState(null);
  const [tipoFoto, setTipoFoto] = useState('inundacion');
  const [resultadoFoto, setResultadoFoto] = useState(null);
  const [errorFoto, setErrorFoto] = useState('');
  const [cargandoFoto, setCargandoFoto] = useState(false);

  async function verificar(event) {
    event.preventDefault();
    setError('');
    setResultado(null);
    setCargando(true);
    try {
      const respuesta = await fetch('/api/verificar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: texto.trim() })
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) throw new Error(datos.error || 'No se pudo analizar el mensaje.');
      setResultado(datos);
    } catch (err) {
      setError(err.message || 'No se pudo conectar con el servidor.');
    } finally {
      setCargando(false);
    }
  }

  async function analizarFoto(event) {
    event.preventDefault();
    setErrorFoto('');
    setResultadoFoto(null);
    setCargandoFoto(true);
    try {
      const formData = new FormData();
      formData.append('foto', foto);
      formData.append('tipo', tipoFoto);
      const respuesta = await fetch('/api/ia/foto', { method: 'POST', body: formData });
      const datos = await respuesta.json();
      if (!respuesta.ok) throw new Error(datos.error || 'No se pudo analizar la fotografía.');
      setResultadoFoto(datos);
    } catch (err) {
      setErrorFoto(err.message || 'No se pudo conectar con el servidor.');
    } finally {
      setCargandoFoto(false);
    }
  }

  const estado = resultado ? RESULTADOS[resultado.veredicto] || RESULTADOS.dudoso : null;

  return (
    <section className="verificador">
      <div className="verificador-cabecera">
        <div className="verificador-etiqueta">RUTASEGURA SD · INFORMACIÓN CIUDADANA</div>
        <h2>Inteligencia de emergencias</h2>
        <p>Verifica mensajes y analiza fotografías para apoyar —no reemplazar— la validación de las autoridades.</p>
      </div>

      <div className="maigua-seccion">
        <h3>Verificador de rumores</h3>
        <div className="verificador-panel">
          <form onSubmit={verificar}>
            <label htmlFor="mensaje-rumor">Pega el mensaje que deseas comprobar</label>
            <textarea id="mensaje-rumor" value={texto} onChange={(event) => setTexto(event.target.value)}
              placeholder="Ej.: Están compartiendo que una vía de Santo Domingo está cerrada por una inundación..."
              minLength={12} maxLength={3000} required />
            <div className="verificador-controles">
              <span>{texto.length}/3000 caracteres</span>
              <button className="btn btn-ruta" type="submit" disabled={cargando || texto.trim().length < 12}>
                {cargando ? 'Comprobando…' : 'Comprobar mensaje'}
              </button>
            </div>
          </form>
          <div className="verificador-ejemplos">
            <span>Probar con un ejemplo:</span>
            <div>{EJEMPLOS.map((ejemplo, indice) => (
              <button type="button" key={indice} onClick={() => { setTexto(ejemplo); setResultado(null); setError(''); }}>
                Ejemplo {indice + 1}
              </button>
            ))}</div>
          </div>
        </div>

        {error && <div className="verificador-error" role="alert">{error}</div>}
        {resultado && (
          <article className={`verificador-resultado ${estado.clase}`} aria-live="polite">
            <div className="verificador-resultado-cabecera">
              <span className="verificador-resultado-icono">{estado.icono}</span>
              <div><small>RESULTADO DE LA COMPROBACIÓN</small><h3>{estado.etiqueta}</h3></div>
            </div>
            <p>{resultado.explicacion}</p>
            {resultado.fuentes?.length > 0 && (
              <div className="verificador-lista-fuentes">
                <strong>Comunicados utilizados</strong>
                {resultado.fuentes.map((fuente, indice) => (
                  <a href={fuente.url} target="_blank" rel="noreferrer" key={`${fuente.url}-${indice}`}>
                    {fuente.nombre || fuente.entidad || 'Fuente oficial'} — {fuente.titulo || 'Ver comunicado'}
                  </a>
                ))}
              </div>
            )}
            {resultado.fuentes_consulta?.length > 0 && (
              <div className="verificador-lista-fuentes">
                <strong>Consulta también las fuentes institucionales</strong>
                {resultado.fuentes_consulta.map((fuente) => (
                  <a href={fuente.url} target="_blank" rel="noreferrer" key={fuente.url}>{fuente.nombre} ↗</a>
                ))}
              </div>
            )}
            <div className="verificador-nota">
              Este resultado es orientativo. La ausencia de un comunicado en el sistema no demuestra que un hecho sea falso.
            </div>
          </article>
        )}
      </div>

      <div className="maigua-seccion">
        <h3>Análisis de fotografías</h3>
        <div className="verificador-panel">
          <form onSubmit={analizarFoto} className="foto-form">
            <div>
              <label htmlFor="tipo-foto">Tipo declarado</label>
              <select id="tipo-foto" value={tipoFoto} onChange={(event) => setTipoFoto(event.target.value)}>
                <option value="inundacion">Inundación</option>
                <option value="deslave">Deslave</option>
                <option value="bloqueo">Bloqueo</option>
                <option value="otro">Otro</option>
              </select>
            </div>
            <div>
              <label htmlFor="foto-rumor">Fotografía</label>
              <input id="foto-rumor" type="file" accept="image/jpeg,image/png,image/webp" required
                onChange={(event) => { setFoto(event.target.files?.[0] || null); setResultadoFoto(null); setErrorFoto(''); }} />
            </div>
            <button className="btn btn-ruta" type="submit" disabled={!foto || cargandoFoto}>
              {cargandoFoto ? 'Analizando…' : 'Analizar fotografía'}
            </button>
          </form>
        </div>
        {errorFoto && <div className="verificador-error" role="alert">{errorFoto}</div>}
        {resultadoFoto && (
          <article className="verificador-resultado foto-resultado" aria-live="polite">
            <div className="foto-resultado-grid">
              <div>
                <small>COMPATIBILIDAD VISUAL</small>
                <h3>{resultadoFoto.verificado ? 'Compatible con el incidente declarado' : 'No confirmado visualmente'}</h3>
              </div>
              <div className={`gravedad-card gravedad-${resultadoFoto.gravedad || 'pendiente'}`}>
                <small>GRAVEDAD VISUAL</small>
                <strong>{resultadoFoto.gravedad ? resultadoFoto.gravedad.toUpperCase() : 'NO DISPONIBLE'}</strong>
              </div>
            </div>
            <p>{resultadoFoto.explicacion}</p>
            <div className="verificador-nota">
              El análisis describe elementos visibles. No certifica autenticidad, fecha, ubicación ni pertenencia a Santo Domingo.
            </div>
          </article>
        )}
      </div>

      <aside className="verificador-aviso">
        <strong>Importante:</strong> no difundas cadenas sin comprobar. En una emergencia, sigue las instrucciones de las autoridades.
      </aside>
    </section>
  );
}
