// Pestaña "Simulador" (Leonel)
import { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

const CENTRO = [-0.2537, -79.1719];
const COLORES = { bajo: '#f6c344', medio: '#f08a24', alto: '#d62828' };

export default function Simulador() {
  const [lluvia, setLluvia] = useState(0);
  const [zonas, setZonas] = useState(null);
  const [errorZonas, setErrorZonas] = useState('');
  const [pronostico, setPronostico] = useState(null);
  const [avisoPronostico, setAvisoPronostico] = useState('');
  const [cargando, setCargando] = useState(false);
  const ultimoPedido = useRef(0);

  // Pide las zonas cada vez que cambia la barra, con un pequeño retraso
  useEffect(() => {
    const id = ++ultimoPedido.current;
    const espera = setTimeout(async () => {
      try {
        const r = await fetch(`/api/simulador/zonas?lluvia_mm=${lluvia}`);
        if (!r.ok) throw new Error();
        const datos = await r.json();
        if (id !== ultimoPedido.current) return; // ignora respuestas viejas
        setZonas(datos);
        setErrorZonas('');
      } catch {
        if (id === ultimoPedido.current) {
          setErrorZonas('No se pudieron cargar las zonas. Revisa que el backend esté encendido.');
        }
      }
    }, 250);
    return () => clearTimeout(espera);
  }, [lluvia]);

  async function usarLluviaDeHoy() {
    setCargando(true);
    setAvisoPronostico('');
    try {
      const r = await fetch('/api/simulador/pronostico');
      const datos = await r.json();
      setPronostico(datos);
      setLluvia(Math.min(200, Math.round(datos.lluvia_24h_mm)));
      if (datos.aviso) setAvisoPronostico(datos.aviso);
    } catch {
      setAvisoPronostico('No se pudo obtener el pronóstico. Mueve la barra a mano.');
    } finally {
      setCargando(false);
    }
  }

  const afectadas = zonas?.features ?? [];
  const total = zonas?.total_zonas ?? 0;
  // La clave obliga a redibujar las zonas cuando cambian
  const claveMapa = afectadas.map((f) => f.properties.id + f.properties.nivel).join('|');

  function estiloZona(feature) {
    const color = COLORES[feature.properties.nivel] || '#888';
    return { color, fillColor: color, fillOpacity: 0.45, weight: 2 };
  }

  function alCrearZona(feature, capa) {
    const p = feature.properties;
    capa.bindPopup(`<strong>${p.nombre}</strong><br/>Nivel: ${p.nivel}<br/>${p.descripcion ?? ''}`);
  }

  return (
    <div style={{ padding: 12, maxWidth: 900, margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      <h2 style={{ margin: '4px 0 12px' }}>Simulador de inundaciones</h2>

      <div style={{ background: '#f4f6f8', borderRadius: 12, padding: 16, marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 44, fontWeight: 700 }}>{lluvia}</span>
          <span style={{ fontSize: 18 }}>mm de lluvia en 24 horas</span>
        </div>

        <input
          type="range"
          min="0"
          max="200"
          step="1"
          value={lluvia}
          onChange={(e) => setLluvia(Number(e.target.value))}
          style={{ width: '100%', margin: '12px 0' }}
          aria-label="Lluvia en milímetros"
        />

        <button
          onClick={usarLluviaDeHoy}
          disabled={cargando}
          style={{
            padding: '10px 16px', borderRadius: 8, border: 'none',
            background: '#1d4ed8', color: 'white', fontSize: 16, cursor: 'pointer',
          }}
        >
          {cargando ? 'Consultando...' : 'Lluvia de hoy'}
        </button>
        {pronostico && !pronostico.aviso && (
          <span style={{ marginLeft: 10 }}>
            Pronóstico del {pronostico.fecha}: {pronostico.lluvia_24h_mm} mm
          </span>
        )}
        {avisoPronostico && <p style={{ color: '#b45309', marginBottom: 0 }}>{avisoPronostico}</p>}
      </div>

      <p style={{ fontSize: 18, margin: '8px 0' }}>
        Con <strong>{lluvia} mm</strong> de lluvia se afectarían{' '}
        <strong>{afectadas.length}</strong> de {total} zonas.
      </p>
      {errorZonas && <p style={{ color: '#b91c1c' }}>{errorZonas}</p>}

      <MapContainer center={CENTRO} zoom={13} style={{ height: '60vh', width: '100%', borderRadius: 12 }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {afectadas.length > 0 && (
          <GeoJSON key={claveMapa} data={zonas} style={estiloZona} onEachFeature={alCrearZona} />
        )}
      </MapContainer>

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', margin: '10px 0' }}>
        {Object.entries(COLORES).map(([nivel, color]) => (
          <span key={nivel} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 16, height: 16, background: color, borderRadius: 4, display: 'inline-block' }} />
            Nivel {nivel}
          </span>
        ))}
      </div>

      {afectadas.length > 0 && (
        <ul style={{ paddingLeft: 18 }}>
          {afectadas.map((f) => (
            <li key={f.properties.id}>
              {f.properties.nombre}: nivel {f.properties.nivel}
            </li>
          ))}
        </ul>
      )}

      <p style={{ fontSize: 13, color: '#555' }}>
        Modelo simplificado con umbrales estimados. Sirve para ver qué zonas se afectan primero, no es un
        pronóstico oficial.
      </p>
    </div>
  );
}
