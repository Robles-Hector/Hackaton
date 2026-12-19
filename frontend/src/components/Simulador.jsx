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
  bajo: { borde: '#ca8a04', relleno: '#facc15', etiqueta: 'Riesgo bajo (acumulación inicial)' },
  medio: { borde: '#ea580c', relleno: '#fb923c', etiqueta: 'Riesgo medio (encharcamiento alto)' },
  alto: { borde: '#991b1b', relleno: '#ef4444', etiqueta: 'Riesgo alto (posible desbordamiento)' }
};

const ESCENARIOS = [
  { nombre: 'Sin lluvia', mm: 0 },
  { nombre: 'Lluvia ligera', mm: 40 },
  { nombre: 'Lluvia moderada', mm: 75 },
  { nombre: 'Tormenta fuerte', mm: 115 },
  { nombre: 'Emergencia extrema', mm: 165 }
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
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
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
      fondo: '#f0fdf4',
      borde: '#bbf7d0',
      color: '#166534'
    };
  }
  if ((resumen?.alto || 0) > 0) {
    return {
      titulo: `Atención: ${resumen.alto} sector(es) en riesgo alto`,
      texto:
        'En este escenario simulado varias zonas bajas y cercanas a ríos podrían presentar acumulación severa de agua. Evita cruzar vías anegadas y revisa la pestaña "Mapa y rutas" para ubicar un punto seguro.',
      fondo: '#fef2f2',
      borde: '#fecaca',
      color: '#991b1b'
    };
  }
  if ((resumen?.medio || 0) > 0) {
    return {
      titulo: `Precaución: ${resumen.medio} sector(es) en riesgo medio`,
      texto:
        'Se esperan encharcamientos importantes en sectores vulnerables. Planifica rutas alternas y revisa reportes ciudadanos activos.',
      fondo: '#fff7ed',
      borde: '#fed7aa',
      color: '#9a3412'
    };
  }
  return {
    titulo: `Vigilancia preventiva: ${afectadas.length} sector(es) en riesgo bajo`,
    texto:
      'Acumulación inicial en zonas bajas. Verifica los reportes en vivo si vas a desplazarte por estos sectores.',
    fondo: '#fefce8',
    borde: '#fef08a',
    color: '#854d0e'
  };
}

export default function Simulador() {
  const [lluvia, setLluvia] = useState(75);
  const [origenEscenario, setOrigenEscenario] = useState('Escenario simulado manualmente');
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
    }, 200);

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

  // Relaciona reportes ciudadanos activos con las zonas inundadas del escenario actual
  const reportesEnRiesgo = useMemo(() => {
    if (!afectadas.length || !reportes.length) return [];
    return reportes.filter((rep) =>
      afectadas.some((feat) => puntoEnPoligono(rep.lng, rep.lat, feat.geometry))
    );
  }, [afectadas, reportes]);

  const claveMapa = `${lluvia}|${afectadas.map((f) => f.properties.id + f.properties.nivel).join('|')}`;
  const mensajeEstado = resumenCiudadano(lluvia, afectadas, resumen);

  // Representación visual coherente del agua: opacidad e intensidad suben con el exceso sobre el umbral
  function estiloZona(feature) {
    const nivel = feature.properties.nivel;
    const exceso = Number(feature.properties.exceso_mm) || 0;
    const paleta = COLORES[nivel] || { borde: '#64748b', relleno: '#94a3b8' };
    const opacidad = Math.min(0.75, 0.32 + (exceso / 120) * 0.43);

    return {
      color: paleta.borde,
      fillColor: paleta.relleno,
      fillOpacity: opacidad,
      weight: nivel === 'alto' ? 3 : 2
    };
  }

  function alCrearZona(feature, capa) {
    const p = feature.properties;
    const html = `
      <div style="min-width:190px;line-height:1.4">
        <strong>${p.nombre}</strong><br/>
        <span style="font-size:12px;color:#475569">Referencia hídrica: ${p.cuerpo_agua || 'Drenaje urbano'}</span><br/>
        <strong style="text-transform:uppercase;font-size:12px">Nivel: ${p.nivel}</strong>
        <span style="font-size:12px"> (+${p.exceso_mm} mm sobre umbral de ${p.umbral_mm} mm)</span><br/>
        <p style="margin:6px 0 4px;font-size:12px">${p.descripcion ?? ''}</p>
        ${p.recomendacion ? `<p style="margin:0;font-size:12px;color:#1e3a8a"><strong>Recomendación:</strong> ${p.recomendacion}</p>` : ''}
      </div>
    `;
    capa.bindPopup(html);
  }

  return (
    <div style={{ width: '100%', padding: '14px 14px 28px', maxWidth: 1020, margin: '0 auto' }}>
      {/* Aviso explícito de modelo referencial (no es una predicción oficial) */}
      <div
        role="note"
        style={{
          background: '#eff6ff',
          border: '1px solid #bfdbfe',
          color: '#1e3a8a',
          borderRadius: 10,
          padding: '10px 14px',
          marginBottom: 12,
          fontSize: '0.84rem',
          lineHeight: 1.45
        }}
      >
        <strong>Simulación referencial (no es una predicción oficial):</strong> Los polígonos y
        umbrales de lluvia son estimaciones preventivas para visualizar posibles escenarios de
        acumulación de agua en Santo Domingo. No reemplaza los pronósticos ni alertas oficiales del{' '}
        <strong>INAMHI</strong> o de la <strong>Secretaría de Gestión de Riesgos</strong>.
      </div>

      {/* Panel de control de escenarios y barra de lluvia */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 12,
          padding: 16,
          marginBottom: 12,
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.06)'
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            flexWrap: 'wrap',
            gap: 8
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 40, fontWeight: 800, color: '#0f172a', lineHeight: 1 }}>
              {lluvia}
            </span>
            <span style={{ fontSize: 16, fontWeight: 600, color: '#334155' }}>
              mm de lluvia en 24 h
            </span>
          </div>
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              background: '#f1f5f9',
              color: '#334155',
              padding: '4px 10px',
              borderRadius: 999
            }}
          >
            {origenEscenario}
          </span>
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
          style={{ width: '100%', margin: '12px 0' }}
          aria-label="Lluvia acumulada en 24 horas en milímetros"
        />

        {/* Botones de escenarios rápidos */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          {ESCENARIOS.map((esc) => {
            const activo = lluvia === esc.mm;
            return (
              <button
                key={esc.nombre}
                type="button"
                onClick={() => seleccionarEscenario(esc)}
                style={{
                  padding: '6px 11px',
                  borderRadius: 8,
                  border: activo ? '1px solid #1d4ed8' : '1px solid #cbd5e1',
                  background: activo ? '#1d4ed8' : '#f8fafc',
                  color: activo ? '#ffffff' : '#0f172a',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                {esc.nombre} ({esc.mm} mm)
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            onClick={usarLluviaDeHoy}
            disabled={cargando}
            style={{
              padding: '9px 15px',
              borderRadius: 8,
              border: 'none',
              background: '#0284c7',
              color: '#ffffff',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            {cargando ? 'Consultando Open-Meteo...' : 'Usar lluvia real de hoy (Open-Meteo)'}
          </button>

          {pronostico && !pronostico.aviso && (
            <span style={{ fontSize: 13, color: '#0f172a' }}>
              Dato real del {pronostico.fecha}: <strong>{pronostico.lluvia_24h_mm} mm</strong>{' '}
              (Open-Meteo)
            </span>
          )}
        </div>

        {avisoPronostico && (
          <p style={{ color: '#b45309', fontSize: 13, marginTop: 8 }}>{avisoPronostico}</p>
        )}
      </div>

      {/* Interpretación ciudadana clara del escenario actual */}
      <div
        style={{
          background: mensajeEstado.fondo,
          border: `1px solid ${mensajeEstado.borde}`,
          color: mensajeEstado.color,
          borderRadius: 10,
          padding: '10px 14px',
          marginBottom: 12
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>
          {mensajeEstado.titulo} ({afectadas.length} de {total} sectores referenciales)
        </div>
        <p style={{ fontSize: 13.5, lineHeight: 1.45, margin: 0 }}>{mensajeEstado.texto}</p>
        {reportes.length > 0 && (
          <p style={{ fontSize: 12.5, marginTop: 6, marginBottom: 0, fontWeight: 600 }}>
            Relación con el mapa en vivo: {reportes.length} reporte(s) ciudadano(s) activo(s) en las
            últimas 24 h ({reportesEnRiesgo.length} dentro de zonas simuladas con acumulación).
          </p>
        )}
      </div>

      {errorZonas && <p style={{ color: '#b91c1c', marginBottom: 8 }}>{errorZonas}</p>}

      {/* Controles de capas integradas con el mapa principal */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 16,
          alignItems: 'center',
          marginBottom: 8,
          fontSize: 13.5,
          color: '#334155'
        }}
      >
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={mostrarReportes}
            onChange={(e) => setMostrarReportes(e.target.checked)}
          />
          Mostrar reportes ciudadanos ({reportes.length})
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={mostrarPuntosSeguros}
            onChange={(e) => setMostrarPuntosSeguros(e.target.checked)}
          />
          Mostrar puntos seguros ({puntosSeguros.length})
        </label>
      </div>

      {/* Mapa interactivo del simulador */}
      <div
        style={{
          height: '52vh',
          minHeight: 340,
          width: '100%',
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid #cbd5e1'
        }}
      >
        <MapContainer center={CENTRO} zoom={13} style={{ height: '100%', width: '100%' }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <EnfocarZona zonaEnfocada={zonaEnfocada} />

          {afectadas.length > 0 && (
            <GeoJSON key={claveMapa} data={zonas} style={estiloZona} onEachFeature={alCrearZona} />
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

      {/* Leyenda clara de colores */}
      <div
        style={{
          display: 'flex',
          gap: 16,
          flexWrap: 'wrap',
          margin: '12px 0',
          fontSize: 13
        }}
      >
        {Object.entries(COLORES).map(([nivel, info]) => (
          <span key={nivel} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 15,
                height: 15,
                background: info.relleno,
                border: `2px solid ${info.borde}`,
                borderRadius: 4,
                display: 'inline-block'
              }}
            />
            {info.etiqueta}
          </span>
        ))}
      </div>

      {/* Lista priorizada de zonas de mayor riesgo */}
      {afectadas.length > 0 && (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 12,
            padding: 14,
            marginTop: 8
          }}
        >
          <h3 style={{ fontSize: 15, marginBottom: 10, color: '#0f172a' }}>
            Zonas ordenadas por mayor riesgo (toca una zona para ubicarla en el mapa)
          </h3>
          <div style={{ display: 'grid', gap: 8 }}>
            {afectadas.map((f) => {
              const p = f.properties;
              const paleta = COLORES[p.nivel] || COLORES.bajo;
              return (
                <button
                  key={p.id || p.nombre}
                  type="button"
                  onClick={() => setZonaEnfocada(f)}
                  style={{
                    textAlign: 'left',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderLeft: `5px solid ${paleta.borde}`,
                    borderRadius: 8,
                    padding: '10px 12px',
                    cursor: 'pointer'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap'
                    }}
                  >
                    <strong style={{ fontSize: 14, color: '#0f172a' }}>{p.nombre}</strong>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: paleta.relleno,
                        color: '#0f172a'
                      }}
                    >
                      Riesgo {p.nivel} (+{p.exceso_mm} mm)
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: '#475569', marginTop: 4 }}>
                    Umbral estimado: {p.umbral_mm} mm · {p.recomendacion || p.descripcion}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
