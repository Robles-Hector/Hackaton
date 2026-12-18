import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
  useMapEvents
} from 'react-leaflet';
import L from 'leaflet';
import { io } from 'socket.io-client';

// Centro de Santo Domingo de los Tsáchilas, Ecuador
const CENTRO_SD = { lat: -0.2537, lng: -79.1719 };

const ETIQUETAS_TIPO = {
  inundacion: 'Inundación',
  bloqueo: 'Bloqueo de vía',
  deslave: 'Deslave',
  otro: 'Otro incidente'
};

// Ícono verde para los puntos seguros
const iconoPuntoSeguro = L.divIcon({
  className: '',
  html: '<div class="pin-seguro" title="Punto seguro">✓</div>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -14]
});

function estiloReporte(gravedad) {
  if (gravedad === 'alta') {
    return {
      radius: 13,
      color: '#7f1d1d',
      weight: 2.5,
      fillColor: '#dc2626',
      fillOpacity: 0.85
    };
  }
  if (gravedad === 'media') {
    return {
      radius: 10,
      color: '#991b1b',
      weight: 2,
      fillColor: '#ef4444',
      fillOpacity: 0.65
    };
  }
  return {
    radius: 8,
    color: '#b91c1c',
    weight: 1.5,
    fillColor: '#f87171',
    fillOpacity: 0.55
  };
}

function formatearDistancia(metros) {
  if (!Number.isFinite(metros)) return '-';
  if (metros >= 1000) return `${(metros / 1000).toFixed(2)} km`;
  return `${Math.round(metros)} m`;
}

function formatearDuracion(segundos) {
  if (!Number.isFinite(segundos)) return '-';
  const minutos = Math.max(1, Math.round(segundos / 60));
  return `${minutos} min a pie`;
}

function formatearHora(fechaIso) {
  if (!fechaIso) return '';
  try {
    return new Date(fechaIso).toLocaleTimeString('es-EC', {
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return fechaIso;
  }
}

// Recentra el mapa una vez cuando llega el GPS del navegador
function CentrarEnUbicacion({ posicion, activar }) {
  const map = useMap();
  useEffect(() => {
    if (activar && posicion) {
      map.setView([posicion.lat, posicion.lng], 15, { animate: true });
    }
  }, [activar, posicion, map]);
  return null;
}

// Permite tocar el mapa para mover el punto de referencia (útil en pruebas y demo)
function SelectorUbicacionMapa({ onSeleccionar }) {
  useMapEvents({
    click(e) {
      onSeleccionar({ lat: e.latlng.lat, lng: e.latlng.lng });
    }
  });
  return null;
}

export default function MapaRutas() {
  const [ubicacion, setUbicacion] = useState(CENTRO_SD);
  const [gpsCentrado, setGpsCentrado] = useState(false);
  const [reportes, setReportes] = useState([]);
  const [puntosSeguros, setPuntosSeguros] = useState([]);

  // Estado de la ruta segura dibujada
  const [rutaData, setRutaData] = useState(null);
  const [rutaVersion, setRutaVersion] = useState(0);
  const [calculandoRuta, setCalculandoRuta] = useState(false);

  // Banner flotante de avisos en tiempo real
  const [banner, setBanner] = useState(null);

  // Estado del formulario "Reportar aquí"
  const [modalAbierto, setModalAbierto] = useState(false);
  const [tipo, setTipo] = useState('inundacion');
  const [descripcion, setDescripcion] = useState('');
  const [foto, setFoto] = useState(null);
  const [fotoPreview, setFotoPreview] = useState(null);
  const [enviandoReporte, setEnviandoReporte] = useState(false);

  // Referencias para acceder al estado actualizado dentro del listener de Socket.IO
  const ubicacionRef = useRef(ubicacion);
  const rutaActivaRef = useRef(false);
  const timerBannerRef = useRef(null);

  useEffect(() => {
    ubicacionRef.current = ubicacion;
  }, [ubicacion]);

  useEffect(() => {
    rutaActivaRef.current = Boolean(rutaData);
  }, [rutaData]);

  const mostrarBanner = useCallback((texto, tipoBanner = 'info', duracionMs = 4500) => {
    setBanner({ texto, tipo: tipoBanner });
    if (timerBannerRef.current) clearTimeout(timerBannerRef.current);
    timerBannerRef.current = setTimeout(() => setBanner(null), duracionMs);
  }, []);

  // Limpia el timer del banner al desmontar
  useEffect(() => {
    return () => {
      if (timerBannerRef.current) clearTimeout(timerBannerRef.current);
    };
  }, []);

  // Pide ubicación del navegador; si falla o se niega, mantiene el centro de Santo Domingo
  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUbicacion({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude
        });
        setGpsCentrado(true);
      },
      () => {
        // Sin permiso GPS: se queda en el centro de Santo Domingo
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  }, []);

  // Carga reportes recientes y puntos seguros al iniciar
  useEffect(() => {
    async function cargarDatosIniciales() {
      try {
        const [respReportes, respPuntos] = await Promise.all([
          fetch('/api/reportes'),
          fetch('/api/puntos-seguros')
        ]);
        if (respReportes.ok) {
          setReportes(await respReportes.json());
        }
        if (respPuntos.ok) {
          setPuntosSeguros(await respPuntos.json());
        }
      } catch (err) {
        console.error('Error cargando datos iniciales:', err);
        mostrarBanner('No se pudo conectar con el servidor.', 'error');
      }
    }
    cargarDatosIniciales();
  }, [mostrarBanner]);

  // Calcula la ruta segura hacia el punto seguro más cercano
  const calcularRuta = useCallback(
    async (origenParam, esRecalculo = false) => {
      const origen = origenParam || ubicacionRef.current;
      setCalculandoRuta(true);
      try {
        const resp = await fetch('/api/ruta', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ origen })
        });
        if (!resp.ok) throw new Error('Error calculando ruta');

        const data = await resp.json();
        setRutaData(data);
        setRutaVersion((v) => v + 1);

        if (esRecalculo) {
          mostrarBanner('Ruta actualizada por un nuevo reporte', 'info', 6000);
        }
      } catch (err) {
        console.error('Error al calcular ruta:', err);
        mostrarBanner('No se pudo calcular la ruta segura.', 'error');
      } finally {
        setCalculandoRuta(false);
      }
    },
    [mostrarBanner]
  );

  // Conexión Socket.IO para recibir nuevos reportes en vivo y recalcular ruta
  useEffect(() => {
    const socket = io();

    socket.on('nuevo_reporte', (reporteNuevo) => {
      setReportes((prev) => {
        const yaExiste = prev.some((r) => r.id === reporteNuevo.id);
        if (yaExiste) return prev;
        return [reporteNuevo, ...prev];
      });

      if (rutaActivaRef.current) {
        calcularRuta(ubicacionRef.current, true);
      } else {
        mostrarBanner(
          `Nuevo reporte: ${ETIQUETAS_TIPO[reporteNuevo.tipo] || reporteNuevo.tipo}`,
          'info'
        );
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [calcularRuta, mostrarBanner]);

  // Maneja la selección de foto y su vista previa
  const handleCambioFoto = (e) => {
    const archivo = e.target.files?.[0] || null;
    setFoto(archivo);
    if (fotoPreview) URL.revokeObjectURL(fotoPreview);
    setFotoPreview(archivo ? URL.createObjectURL(archivo) : null);
  };

  const cerrarModal = () => {
    setModalAbierto(false);
    setDescripcion('');
    setTipo('inundacion');
    setFoto(null);
    if (fotoPreview) URL.revokeObjectURL(fotoPreview);
    setFotoPreview(null);
  };

  const enviarReporte = async (e) => {
    e.preventDefault();
    setEnviandoReporte(true);
    try {
      const formData = new FormData();
      formData.append('tipo', tipo);
      formData.append('descripcion', descripcion);
      formData.append('lat', String(ubicacion.lat));
      formData.append('lng', String(ubicacion.lng));
      if (foto) {
        formData.append('foto', foto);
      }

      const resp = await fetch('/api/reportes', {
        method: 'POST',
        body: formData
      });
      if (!resp.ok) throw new Error('Error al enviar el reporte');

      cerrarModal();
      mostrarBanner('Reporte enviado correctamente.', 'exito');
    } catch (err) {
      console.error('Error enviando reporte:', err);
      mostrarBanner('No se pudo enviar el reporte. Intenta de nuevo.', 'error');
    } finally {
      setEnviandoReporte(false);
    }
  };

  return (
    <div className="mapa-vista">
      {banner && (
        <div className={`banner-alerta ${banner.tipo}`} role="status">
          {banner.texto}
        </div>
      )}

      <div className="mapa-contenedor">
        <MapContainer
          center={[CENTRO_SD.lat, CENTRO_SD.lng]}
          zoom={14}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <CentrarEnUbicacion posicion={ubicacion} activar={gpsCentrado} />
          <SelectorUbicacionMapa
            onSeleccionar={(pos) => {
              setGpsCentrado(false);
              setUbicacion(pos);
            }}
          />

          {/* Ubicación actual del usuario */}
          <CircleMarker
            center={[ubicacion.lat, ubicacion.lng]}
            radius={9}
            pathOptions={{
              color: '#ffffff',
              weight: 3,
              fillColor: '#2563eb',
              fillOpacity: 1
            }}
          >
            <Popup>
              <strong>Tu ubicación</strong>
              <br />
              <small>Toca cualquier punto del mapa si quieres moverla.</small>
            </Popup>
          </CircleMarker>

          {/* Puntos seguros en verde */}
          {puntosSeguros.map((punto) => (
            <Marker
              key={`seguro-${punto.id}`}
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

          {/* Reportes ciudadanos en rojo */}
          {reportes.map((rep) => (
            <CircleMarker
              key={`reporte-${rep.id}`}
              center={[rep.lat, rep.lng]}
              pathOptions={estiloReporte(rep.gravedad)}
            >
              <Popup>
                <div className="popup-reporte">
                  {rep.foto && (
                    <img src={rep.foto} alt={`Foto de ${rep.tipo}`} loading="lazy" />
                  )}
                  <div className="popup-titulo">
                    {ETIQUETAS_TIPO[rep.tipo] || rep.tipo}
                  </div>
                  <div className="popup-badges">
                    <span
                      className={`badge ${
                        rep.verificado ? 'badge-verificado' : 'badge-pendiente'
                      }`}
                    >
                      {rep.verificado ? 'Verificado por IA' : 'Sin verificar'}
                    </span>
                    {rep.gravedad && (
                      <span className={`badge badge-${rep.gravedad}`}>
                        Gravedad {rep.gravedad}
                      </span>
                    )}
                  </div>
                  {rep.descripcion && <p className="popup-desc">{rep.descripcion}</p>}
                  <div className="popup-hora">Reportado: {formatearHora(rep.fecha)}</div>
                </div>
              </Popup>
            </CircleMarker>
          ))}

          {/* Ruta segura dibujada en azul */}
          {rutaData?.ruta && (
            <GeoJSON
              key={`ruta-${rutaVersion}`}
              data={rutaData.ruta}
              style={{ color: '#2563eb', weight: 5, opacity: 0.9 }}
            />
          )}
        </MapContainer>
      </div>

      {/* Tarjeta resumen de la ruta segura */}
      {rutaData && (
        <div className="ruta-tarjeta">
          <div className="ruta-tarjeta-header">
            <div className="ruta-destino">Destino: {rutaData.destino?.nombre}</div>
            <button
              type="button"
              className="btn-cerrar-sm"
              onClick={() => setRutaData(null)}
            >
              Cerrar
            </button>
          </div>
          <div className="ruta-metricas">
            <span>Distancia: {formatearDistancia(rutaData.distancia_m)}</span>
            <span>Tiempo: {formatearDuracion(rutaData.duracion_s)}</span>
          </div>
          {rutaData.aviso && <div className="ruta-aviso">{rutaData.aviso}</div>}
        </div>
      )}

      {/* Botones principales */}
      <div className="barra-acciones">
        <button
          type="button"
          className="btn btn-reportar"
          onClick={() => setModalAbierto(true)}
        >
          Reportar aquí
        </button>
        <button
          type="button"
          className="btn btn-ruta"
          disabled={calculandoRuta}
          onClick={() => calcularRuta(ubicacion, false)}
        >
          {calculandoRuta ? 'Calculando...' : 'Ruta segura'}
        </button>
      </div>

      {/* Modal para crear reporte con foto */}
      {modalAbierto && (
        <div className="modal-fondo" onClick={cerrarModal}>
          <div className="modal-caja" onClick={(e) => e.stopPropagation()}>
            <div className="modal-titulo">
              <h2>Nuevo reporte</h2>
              <button type="button" className="btn-cerrar-sm" onClick={cerrarModal}>
                ✕
              </button>
            </div>

            <form onSubmit={enviarReporte}>
              <div className="campo">
                <label htmlFor="tipo-reporte">Tipo de incidente</label>
                <select
                  id="tipo-reporte"
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value)}
                >
                  <option value="inundacion">Inundación</option>
                  <option value="bloqueo">Bloqueo de vía</option>
                  <option value="deslave">Deslave</option>
                  <option value="otro">Otro</option>
                </select>
              </div>

              <div className="campo">
                <label htmlFor="desc-reporte">Descripción</label>
                <textarea
                  id="desc-reporte"
                  placeholder="Ej. Agua hasta la rodilla en la Av. Tsáchila..."
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                />
              </div>

              <div className="campo">
                <label htmlFor="foto-reporte">Foto (abre la cámara en celular)</label>
                <input
                  id="foto-reporte"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleCambioFoto}
                />
                {fotoPreview && (
                  <img
                    src={fotoPreview}
                    alt="Vista previa de la foto"
                    className="preview-foto"
                  />
                )}
              </div>

              <p className="coords-hint">
                Ubicación: {ubicacion.lat.toFixed(5)}, {ubicacion.lng.toFixed(5)}
              </p>

              <div className="modal-acciones">
                <button
                  type="button"
                  className="btn btn-secundario"
                  onClick={cerrarModal}
                  disabled={enviandoReporte}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-reportar"
                  disabled={enviandoReporte}
                >
                  {enviandoReporte ? 'Enviando...' : 'Enviar reporte'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
