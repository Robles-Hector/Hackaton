// Pestaña "Simulador" (Leonel)
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap
} from 'react-leaflet';
import L from 'leaflet';

const CENTRO = [-0.2537, -79.1719];

const COLORES = {
  bajo: {
    borde: '#d97706',
    relleno: '#facc15',
    badgeBg: '#fef9c3',
    badgeText: '#854d0e',
    etiqueta: 'Riesgo bajo',
    detalle: 'Acumulación inicial'
  },
  medio: {
    borde: '#ea580c',
    relleno: '#fb923c',
    badgeBg: '#ffedd5',
    badgeText: '#9a3412',
    etiqueta: 'Riesgo medio',
    detalle: 'Encharcamiento fuerte'
  },
  alto: {
    borde: '#b91c1c',
    relleno: '#ef4444',
    badgeBg: '#fee2e2',
    badgeText: '#991b1b',
    etiqueta: 'Riesgo alto',
    detalle: 'Posible desbordamiento'
  }
};

const ESCENARIOS = [
  { nombre: 'Sin lluvia', icono: '☀️', mm: 0 },
  { nombre: 'Lluvia ligera', icono: '🌦️', mm: 40 },
  { nombre: 'Lluvia moderada', icono: '🌧️', mm: 75 },
  { nombre: 'Tormenta fuerte', icono: '⛈️', mm: 115 },
  { nombre: 'Emergencia extrema', icono: '🌊', mm: 165 }
];

const iconoPuntoSeguro = L.divIcon({
  className: '',
  html: '<div class="pin-seguro" title="Punto seguro">✓</div>',
  iconSize: [26, 26],
  iconAnchor: [13, 13],
  popupAnchor: [0, -13]
});

function puntoEnPoligono(lng, lat, geometry) {
  const anillos =
    geometry?.type === 'Polygon'
      ? [geometry.coordinates?.[0]]
      : geometry?.type === 'MultiPolygon'
        ? geometry.coordinates.map((p) => p?.[0])
        : [];

  for (const anillo of anillos) {
    if (!Array.isArray(anillo)) continue;
    let dentro = false;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const xi = anillo[i][0];
      const yi = anillo[i][1];
      const xj = anillo[j][0];
      const yj = anillo[j][1];
      const intersecta =
        yi > lat !== yj > lat &&
        lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
      if (intersecta) dentro = !dentro;
    }
    if (dentro) return true;
  }
  return false;
}

function EnfocarZona({ zonaEnfocada }) {
  const map = useMap();
  useEffect(() => {
    if (!zonaEnfocada) return;
    try {
      const capa = L.geoJSON(zonaEnfocada);
      const bounds = capa.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [55, 55], maxZoom: 15 });
      }
    } catch {
      // Mantiene vista actual
    }
  }, [zonaEnfocada, map]);
  return null;
}

function resumenCiudadano(lluvia, afectadas, resumen) {
  if (lluvia === 0 || afectadas.length === 0) {
    return {
      titulo: 'Sin sectores afectados en este escenario',
      texto:
        'Con la lluvia configurada ningún sector referencial supera su umbral estimado. Mantén siempre precaución cerca de ríos y esteros.',
      clase: 'sim-estado-ok'
    };
  }
  if ((resumen?.alto || 0) > 0) {
    return {
      titulo: `Alerta preventiva: ${resumen.alto} sector(es) en riesgo alto`,
      texto:
        'Varios sectores ribereños y bajos podrían presentar acumulación severa de agua. Evita cruzar calles anegadas y utiliza la pestaña "Mapa y rutas" para llegar a un punto seguro.',
      clase: 'sim-estado-alto'
    };
  }
  if ((resumen?.medio || 0) > 0) {
    return {
      titulo: `Precaución: ${resumen.medio} sector(es) en riesgo medio`,
      texto:
        'Posibles encharcamientos importantes en sectores vulnerables. Planifica rutas alternas y revisa los reportes ciudadanos activos.',
      clase: 'sim-estado-medio'
    };
  }
  return {
    titulo: `Vigilancia preventiva: ${afectadas.length} sector(es) en riesgo bajo`,
    texto:
      'Acumulación inicial de agua en zonas bajas. Revisa los reportes en vivo antes de circular por estos sectores.',
    clase: 'sim-estado-bajo'
  };
}

export default function Simulador() {
  const [lluvia, setLluvia] = useState(75);
  const [origenEscenario, setOrigenEscenario] = useState('Escenario simulado: Lluvia moderada (75 mm)');
  const [zonas, setZonas] = useState(null);
  const [errorZonas, setErrorZonas] = useState('');
  const [pronostico, setPronostico] = useState(null);
  const [avisoPronostico, setAvisoPronostico] = useState('');
  const [cargando, setCargando] = useState(false);

  // Relación con el resto de la plataforma (reportes ciudadanos y puntos seguros)
  const [reportes, setReportes] = useState([]);
  const [puntosSeguros, setPuntosSeguros] = useState([]);
  const [mostrarReportes, setMostrarReportes] = useState(true);
  const [mostrarPuntosSeguros, setMostrarPuntosSeguros] = useState(true);
  const [zonaEnfocada, setZonaEnfocada] = useState(null);

  const ultimoPedido = useRef(0);

  // Carga reportes ciudadanos recientes y puntos seguros para relacionarlos con las zonas simuladas
  useEffect(() => {
    const controller = new AbortController();
    async function cargarCapasMapa() {
      try {
        const [rRep, rPts] = await Promise.all([
          fetch('/api/reportes', { signal: controller.signal }),
          fetch('/api/puntos-seguros', { signal: controller.signal })
        ]);
        if (rRep.ok) setReportes(await rRep.json());
        if (rPts.ok) setPuntosSeguros(await rPts.json());
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.warn('No se pudieron cargar capas complementarias en Simulador:', err.message);
        }
      }
    }
    cargarCapasMapa();
    return () => controller.abort();
  }, []);

  // Pide las zonas cada vez que cambia la barra o el escenario, con debounce y AbortController
  useEffect(() => {
    const id = ++ultimoPedido.current;
    const controller = new AbortController();
    const espera = setTimeout(async () => {
      try {
        const r = await fetch(`/api/simulador/zonas?lluvia_mm=${lluvia}`, {
          signal: controller.signal
        });
        if (!r.ok) throw new Error();
        const datos = await r.json();
        if (id !== ultimoPedido.current) return;
        setZonas(datos);
        setErrorZonas('');
      } catch (err) {
        if (err.name === 'AbortError') return;
        if (id === ultimoPedido.current) {
          setErrorZonas('No se pudieron cargar las zonas. Revisa que el backend esté encendido.');
        }
      }
    }, 180);

    return () => {
      clearTimeout(espera);
      controller.abort();
    };
  }, [lluvia]);

  async function usarLluviaDeHoy() {
    setCargando(true);
    setAvisoPronostico('');
    try {
      const r = await fetch('/api/simulador/pronostico');
      const datos = await r.json();
      setPronostico(datos);
      const valor = Math.min(200, Math.max(0, Math.round(datos.lluvia_24h_mm)));
      setLluvia(valor);
      setOrigenEscenario(`Pronóstico real de hoy (Open-Meteo: ${datos.lluvia_24h_mm} mm)`);
      if (datos.aviso) setAvisoPronostico(datos.aviso);
    } catch {
      setAvisoPronostico('No se pudo obtener el pronóstico real. Usa los escenarios o mueve la barra a mano.');
    } finally {
      setCargando(false);
    }
  }

  function seleccionarEscenario(escenario) {
    setLluvia(escenario.mm);
    setOrigenEscenario(`Escenario simulado: ${escenario.nombre} (${escenario.mm} mm)`);
  }

  const afectadas = zonas?.features ?? [];
  const total = zonas?.total_zonas ?? 0;
  const resumen = zonas?.resumen ?? { alto: 0, medio: 0, bajo: 0 };

  const reportesEnRiesgo = useMemo(() => {
    if (!afectadas.length || !reportes.length) return [];
    return reportes.filter((rep) =>
      afectadas.some((feat) => puntoEnPoligono(rep.lng, rep.lat, feat.geometry))
    );
  }, [afectadas, reportes]);

  const claveMapa = `${lluvia}|${afectadas.map((f) => f.properties.id + f.properties.nivel).join('|')}`;
  const mensajeEstado = resumenCiudadano(lluvia, afectadas, resumen);
  const porcentajeLluvia = Math.min(100, Math.round((lluvia / 200) * 100));

  // Halo exterior azul agua suave para dar aspecto orgánico de escorrentía/inundación
  function estiloHaloAgua(feature) {
    const nivel = feature.properties.nivel;
    return {
      color: '#0284c7',
      weight: nivel === 'alto' ? 14 : nivel === 'medio' ? 10 : 7,
      opacity: nivel === 'alto' ? 0.24 : 0.16,
      fillColor: '#0ea5e9',
      fillOpacity: 0.12,
      lineJoin: 'round',
      lineCap: 'round',
      interactive: false
    };
  }

  // Contorno principal de riesgo con bordes redondeados y animación suave en riesgo alto
  function estiloZona(feature) {
    const nivel = feature.properties.nivel;
    const exceso = Number(feature.properties.exceso_mm) || 0;
    const paleta = COLORES[nivel] || { borde: '#64748b', relleno: '#94a3b8' };
    const opacidad = Math.min(0.68, 0.28 + (exceso / 120) * 0.4);

    return {
      color: paleta.borde,
      fillColor: paleta.relleno,
      fillOpacity: opacidad,
      weight: nivel === 'alto' ? 2.6 : 1.8,
      dashArray: nivel === 'bajo' ? '6 4' : undefined,
      lineJoin: 'round',
      lineCap: 'round',
      className: `sim-zona-svg sim-zona-${nivel}`
    };
  }

  function alCrearZona(feature, capa) {
    const p = feature.properties;
    const paleta = COLORES[p.nivel] || COLORES.bajo;
    const htmlPopup = `
      <div style="min-width:205px;line-height:1.45">
        <div style="font-weight:700;font-size:14px;color:#0f172a;margin-bottom:3px">${p.nombre}</div>
        <div style="font-size:12px;color:#0369a1;font-weight:600;margin-bottom:5px">💧 ${p.cuerpo_agua || 'Drenaje urbano'}</div>
        <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${paleta.badgeBg};color:${paleta.badgeText};text-transform:uppercase">
          ${paleta.etiqueta} (+${p.exceso_mm} mm)
        </span>
        <div style="font-size:11.5px;color:#64748b;margin-top:4px">Umbral estimado: ${p.umbral_mm} mm en 24 h</div>
        <p style="margin:6px 0 4px;font-size:12px;color:#334155">${p.descripcion ?? ''}</p>
        ${p.recomendacion ? `<p style="margin:4px 0 0;font-size:12px;color:#1e3a8a"><strong>Recomendación:</strong> ${p.recomendacion}</p>` : ''}
      </div>
    `;
    capa.bindPopup(htmlPopup);
    capa.bindTooltip(
      `<strong>${p.nombre}</strong> · ${paleta.etiqueta} (+${p.exceso_mm} mm)`,
      { sticky: true, direction: 'top', opacity: 0.94 }
    );
  }

  return (
    <div className="sim-contenedor">
      {/* Aviso explícito de modelo referencial (no es predicción oficial) */}
      <div className="sim-aviso-oficial" role="note">
        <strong>Simulación referencial (no es una predicción oficial):</strong> Los polígonos y
        umbrales de lluvia son estimaciones preventivas para visualizar posibles escenarios de
        acumulación de agua en Santo Domingo. Consulta siempre al <strong>INAMHI</strong> y a la{' '}
        <strong>Secretaría de Gestión de Riesgos</strong>.
      </div>

      {/* Panel de control moderno */}
      <section className="sim-panel">
        <div className="sim-panel-top">
          <div className="sim-medidor">
            <span className="sim-valor-mm">{lluvia}</span>
            <div>
              <div className="sim-unidad">mm de lluvia en 24 h</div>
              <div className="sim-origen-pill">{origenEscenario}</div>
            </div>
          </div>

          <button
            type="button"
            className="sim-btn-meteo"
            onClick={usarLluviaDeHoy}
            disabled={cargando}
          >
            {cargando ? 'Consultando...' : '🌧️ Lluvia real de hoy (Open-Meteo)'}
          </button>
        </div>

        {/* Barra visual de intensidad de agua + slider */}
        <div className="sim-slider-bloque">
          <div className="sim-barra-progreso" aria-hidden="true">
            <div
              className="sim-barra-relleno"
              style={{ width: `${porcentajeLluvia}%` }}
            />
          </div>
          <input
            type="range"
            min="0"
            max="200"
            step="1"
            value={lluvia}
            onChange={(e) => {
              setLluvia(Number(e.target.value));
              setOrigenEscenario('Escenario simulado manualmente');
            }}
            className="sim-range"
            aria-label="Lluvia acumulada en 24 horas en milímetros"
          />
          <div className="sim-escala">
            <span>0 mm</span>
            <span>50 mm</span>
            <span>100 mm</span>
            <span>150 mm</span>
            <span>200 mm</span>
          </div>
        </div>

        {/* Botones de escenarios rápidos */}
        <div className="sim-escenarios">
          {ESCENARIOS.map((esc) => {
            const activo = lluvia === esc.mm;
            return (
              <button
                key={esc.nombre}
                type="button"
                className={`sim-escenario-btn ${activo ? 'activo' : ''}`}
                onClick={() => seleccionarEscenario(esc)}
              >
                <span>{esc.icono}</span>
                <span>{esc.nombre}</span>
                <small>{esc.mm} mm</small>
              </button>
            );
          })}
        </div>

        {pronostico && !pronostico.aviso && (
          <div className="sim-meteo-dato">
            Pronóstico real del <strong>{pronostico.fecha}</strong>:{' '}
            <strong>{pronostico.lluvia_24h_mm} mm</strong> (Open-Meteo)
          </div>
        )}
        {avisoPronostico && <p className="sim-aviso-warn">{avisoPronostico}</p>}
      </section>

      {/* Tarjetas resumen KPI + interpretación ciudadana */}
      <div className="sim-resumen-grid">
        <div className={`sim-estado-card ${mensajeEstado.clase}`}>
          <div className="sim-estado-titulo">
            {mensajeEstado.titulo} ({afectadas.length}/{total} sectores)
          </div>
          <p className="sim-estado-texto">{mensajeEstado.texto}</p>
          {reportes.length > 0 && (
            <p className="sim-estado-extra">
              Mapa en vivo: {reportes.length} reporte(s) ciudadano(s) en 24 h (
              {reportesEnRiesgo.length} dentro de zonas simuladas).
            </p>
          )}
        </div>

        <div className="sim-kpis">
          <div className="sim-kpi kpi-alto">
            <strong>{resumen.alto}</strong>
            <span>Riesgo alto</span>
          </div>
          <div className="sim-kpi kpi-medio">
            <strong>{resumen.medio}</strong>
            <span>Riesgo medio</span>
          </div>
          <div className="sim-kpi kpi-bajo">
            <strong>{resumen.bajo}</strong>
            <span>Riesgo bajo</span>
          </div>
        </div>
      </div>

      {errorZonas && <p className="sim-error">{errorZonas}</p>}

      {/* Controles de capas */}
      <div className="sim-capas-bar">
        <label>
          <input
            type="checkbox"
            checked={mostrarReportes}
            onChange={(e) => setMostrarReportes(e.target.checked)}
          />
          Reportes ciudadanos ({reportes.length})
        </label>
        <label>
          <input
            type="checkbox"
            checked={mostrarPuntosSeguros}
            onChange={(e) => setMostrarPuntosSeguros(e.target.checked)}
          />
          Puntos seguros ({puntosSeguros.length})
        </label>
      </div>

      {/* Mapa interactivo con HUD flotante y contornos orgánicos de agua */}
      <div className="sim-mapa-marco">
        <div className="sim-hud-flotante" aria-live="polite">
          <span>💧 {lluvia} mm</span>
          <span>·</span>
          <span>
            {afectadas.length} de {total} sectores activos
          </span>
        </div>

        <MapContainer center={CENTRO} zoom={13} style={{ height: '100%', width: '100%' }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <EnfocarZona zonaEnfocada={zonaEnfocada} />

          {/* Capa 1: Halo de agua translúcido y suave */}
          {afectadas.length > 0 && (
            <GeoJSON
              key={`halo-${claveMapa}`}
              data={zonas}
              style={estiloHaloAgua}
            />
          )}

          {/* Capa 2: Contorno orgánico interactivo con nivel de riesgo */}
          {afectadas.length > 0 && (
            <GeoJSON
              key={`zona-${claveMapa}`}
              data={zonas}
              style={estiloZona}
              onEachFeature={alCrearZona}
            />
          )}

          {/* Puntos seguros integrados */}
          {mostrarPuntosSeguros &&
            puntosSeguros.map((punto) => (
              <Marker
                key={`sim-seguro-${punto.id}`}
                position={[punto.lat, punto.lng]}
                icon={iconoPuntoSeguro}
              >
                <Popup>
                  <strong>{punto.nombre}</strong>
                  <br />
                  <span style={{ color: '#15803d', fontWeight: 600 }}>Punto seguro</span>
                </Popup>
              </Marker>
            ))}

          {/* Reportes ciudadanos integrados */}
          {mostrarReportes &&
            reportes.map((rep) => (
              <CircleMarker
                key={`sim-rep-${rep.id}`}
                center={[rep.lat, rep.lng]}
                radius={8}
                pathOptions={{
                  color: '#7f1d1d',
                  weight: 2,
                  fillColor: '#dc2626',
                  fillOpacity: 0.85
                }}
              >
                <Popup>
                  <strong>Reporte ciudadano: {rep.tipo}</strong>
                  {rep.descripcion && <p style={{ margin: '4px 0' }}>{rep.descripcion}</p>}
                  <small>{rep.verificado ? 'Verificado por IA' : 'Sin verificar'}</small>
                </Popup>
              </CircleMarker>
            ))}
        </MapContainer>
      </div>

      {/* Leyenda clara de niveles */}
      <div className="sim-leyenda">
        {Object.entries(COLORES).map(([nivel, info]) => (
          <span key={nivel} className="sim-leyenda-item">
            <span
              className="sim-leyenda-muestra"
              style={{ background: info.relleno, borderColor: info.borde }}
            />
            <strong>{info.etiqueta}:</strong> {info.detalle}
          </span>
        ))}
      </div>

      {/* Lista priorizada de zonas de mayor riesgo */}
      {afectadas.length > 0 && (
        <section className="sim-lista-panel">
          <h3>Zonas ordenadas por mayor riesgo (toca un sector para ubicarlo en el mapa)</h3>
          <div className="sim-lista-grid">
            {afectadas.map((f) => {
              const p = f.properties;
              const paleta = COLORES[p.nivel] || COLORES.bajo;
              return (
                <button
                  key={p.id || p.nombre}
                  type="button"
                  className="sim-zona-item"
                  style={{ borderLeftColor: paleta.borde }}
                  onClick={() => setZonaEnfocada(f)}
                >
                  <div className="sim-zona-item-top">
                    <strong>{p.nombre}</strong>
                    <span
                      className="sim-zona-badge"
                      style={{ background: paleta.badgeBg, color: paleta.badgeText }}
                    >
                      {paleta.etiqueta} (+{p.exceso_mm} mm)
                    </span>
                  </div>
                  <div className="sim-zona-meta">
                    💧 {p.cuerpo_agua || 'Drenaje urbano'} · Umbral estimado: {p.umbral_mm} mm
                  </div>
                  <div className="sim-zona-rec">{p.recomendacion || p.descripcion}</div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
