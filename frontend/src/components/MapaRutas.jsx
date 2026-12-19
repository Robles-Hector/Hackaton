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
  socavon: 'Socavón',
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

// Ícono naranja/ámbar para socavones documentados
const iconoSocavon = L.divIcon({
  className: '',
  html: '<div class="pin-socavon" title="Socavón documentado">⚠</div>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -14]
});

// Ícono azul-oscuro/alerta para zonas inundables documentadas
const iconoInundacionCritica = L.divIcon({
  className: '',
  html: '<div class="pin-inundacion-critica" title="Zona inundable documentada">≈</div>',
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

// Recentra el mapa cuando se solicita ubicar al usuario
function CentrarEnUbicacion({ posicion, activar }) {
  const map = useMap();
  useEffect(() => {
    if (activar && posicion) {
      map.setView([posicion.lat, posicion.lng], 15, { animate: true });
    }
  }, [activar, posicion, map]);
  return null;
}

// Encuadra automáticamente la ruta real trazada por calles
function AjustarVistaRuta({ ruta, version }) {
  const map = useMap();
  useEffect(() => {
    if (!ruta) return;
    try {
      const capa = L.geoJSON(ruta);
      const bounds = capa.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [50, 70], maxZoom: 16 });
      }
    } catch {
      // Si la geometría no es encuadrable, mantiene la vista actual
    }
  }, [ruta, version, map]);
  return null;
}

// Permite tocar el mapa para mover el punto de origen o de reporte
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
  const [gpsCentrado, setGpsCentrado] = useState(0);
  const [reportes, setReportes] = useState([]);
  const [puntosSeguros, setPuntosSeguros] = useState([]);
  const [puntosCriticos, setPuntosCriticos] = useState([]);
  const [destinoSeleccionado, setDestinoSeleccionado] = useState('auto');

  // Estado de la ruta segura dibujada
  const [rutaData, setRutaData] = useState(null);
  const [rutaVersion, setRutaVersion] = useState(0);
  const [calculandoRuta, setCalculandoRuta] = useState(false);
  const [errorRuta, setErrorRuta] = useState('');

  // Banner flotante de avisos en tiempo real
  const [banner, setBanner] = useState(null);

  // Estado del formulario "Reportar aquí"
  const [modalAbierto, setModalAbierto] = useState(false);
  const [tipo, setTipo] = useState('inundacion');
  const [descripcion, setDescripcion] = useState('');
  const [foto, setFoto] = useState(null);
  const [fotoPreview, setFotoPreview] = useState(null);
  const [enviandoReporte, setEnviandoReporte] = useState(false);

  // Referencias para acceder al estado actualizado dentro de Socket.IO
  const ubicacionRef = useRef(ubicacion);
  const destinoRef = useRef(destinoSeleccionado);
  const rutaActivaRef = useRef(false);
  const timerBannerRef = useRef(null);
  const montadoRef = useRef(true);

  useEffect(() => {
    ubicacionRef.current = ubicacion;
  }, [ubicacion]);

  useEffect(() => {
    destinoRef.current = destinoSeleccionado;
  }, [destinoSeleccionado]);

  useEffect(() => {
    rutaActivaRef.current = Boolean(rutaData);
  }, [rutaData]);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      if (timerBannerRef.current) clearTimeout(timerBannerRef.current);
    };
  }, []);

  const mostrarBanner = useCallback((texto, tipoBanner = 'info', duracionMs = 4500) => {
    setBanner({ texto, tipo: tipoBanner });
    if (timerBannerRef.current) clearTimeout(timerBannerRef.current);
    timerBannerRef.current = setTimeout(() => {
      if (montadoRef.current) setBanner(null);
    }, duracionMs);
  }, []);

  const pedirUbicacionGPS = useCallback(
    (mostrarAvisoError = false) => {
      if (!navigator.geolocation) {
        if (mostrarAvisoError) {
          mostrarBanner('Tu navegador no soporta GPS; usando centro de Santo Domingo.', 'info');
        }
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!montadoRef.current) return;
          setUbicacion({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude
          });
          setGpsCentrado((v) => v + 1);
        },
        () => {
          if (mostrarAvisoError && montadoRef.current) {
            mostrarBanner('No se pudo obtener tu GPS. Puedes tocar cualquier calle en el mapa.', 'info');
          }
        },
        { enableHighAccuracy: true, timeout: 7000 }
      );
    },
    [mostrarBanner]
  );

  // Solicita GPS al montar
  useEffect(() => {
    pedirUbicacionGPS(false);
  }, [pedirUbicacionGPS]);

  // Carga reportes recientes, puntos seguros y puntos críticos documentados al iniciar
  useEffect(() => {
    const controller = new AbortController();
    async function cargarDatosIniciales() {
      try {
        const [respReportes, respPuntos, respCriticos] = await Promise.all([
          fetch('/api/reportes', { signal: controller.signal }),
          fetch('/api/puntos-seguros', { signal: controller.signal }),
          fetch('/api/puntos-criticos', { signal: controller.signal })
        ]);
        if (!montadoRef.current) return;
        if (respReportes.ok) {
          setReportes(await respReportes.json());
        }
        if (respPuntos.ok) {
          setPuntosSeguros(await respPuntos.json());
        }
        if (respCriticos.ok) {
          setPuntosCriticos(await respCriticos.json());
        }
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('Error cargando datos iniciales:', err);
        mostrarBanner('No se pudo conectar con el servidor.', 'error');
      }
    }
    cargarDatosIniciales();
    return () => controller.abort();
  }, [mostrarBanner]);

  // Calcula la ruta segura real por calles hacia el destino elegido o el punto seguro más cercano
  const calcularRuta = useCallback(
    async (origenParam, esRecalculo = false, destinoOverride = undefined) => {
      const origen = origenParam || ubicacionRef.current;
      const destinoActual = destinoOverride !== undefined ? destinoOverride : destinoRef.current;

      setCalculandoRuta(true);
      setErrorRuta('');
      try {
        const payload = { origen };
        if (destinoActual && destinoActual !== 'auto') {
          payload.destinoId = Number(destinoActual);
        }

        const resp = await fetch('/api/ruta', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await resp.json().catch(() => ({}));

        if (!resp.ok) {
          setRutaData(null);
          const mensajeError =
            data.error ||
            'El servicio externo de rutas no está disponible en este momento.';
          setErrorRuta(mensajeError);
          mostrarBanner(mensajeError, 'error', 6500);
          return;
        }

        if (!montadoRef.current) return;
        setRutaData(data);
        setRutaVersion((v) => v + 1);

        if (esRecalculo) {
          mostrarBanner('Ruta actualizada por un nuevo reporte', 'info', 6000);
        }
      } catch (err) {
        console.error('Error al calcular ruta:', err);
        if (!montadoRef.current) return;
        setRutaData(null);
        const mensajeError =
          'No se pudo conectar con el servicio de rutas. Verifica tu conexión e intenta nuevamente.';
        setErrorRuta(mensajeError);
        mostrarBanner(mensajeError, 'error', 6500);
      } finally {
        if (montadoRef.current) setCalculandoRuta(false);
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
      mostrarBanner('Reporte enviado y visible en el mapa.', 'exito');
    } catch (err) {
      console.error('Error enviando reporte:', err);
      mostrarBanner('No se pudo enviar el reporte. Intenta de nuevo.', 'error');
    } finally {
      if (montadoRef.current) setEnviandoReporte(false);
    }
  };

  return (
    <div className="mapa-vista">
      {/* Barra superior compacta de destino seguro y ubicación */}
      <div className="barra-destino">
        <label htmlFor="selector-destino" className="barra-destino-label">
          Destino seguro:
        </label>
        <select
          id="selector-destino"
          className="barra-destino-select"
          value={destinoSeleccionado}
          onChange={(e) => {
            const nuevoDestino = e.target.value;
            setDestinoSeleccionado(nuevoDestino);
            if (rutaData) {
              calcularRuta(ubicacion, false, nuevoDestino);
            }
          }}
        >
          <option value="auto">Punto seguro más cercano (automático)</option>
          {puntosSeguros.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.nombre}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn-gps"
          title="Volver a mi ubicación GPS"
          onClick={() => pedirUbicacionGPS(true)}
        >
          Mi GPS
        </button>
      </div>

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
          <AjustarVistaRuta ruta={rutaData?.ruta} version={rutaVersion} />
          <SelectorUbicacionMapa
            onSeleccionar={(pos) => {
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
              <strong>Tu punto de origen</strong>
              <br />
              <small>
                {ubicacion.lat.toFixed(5)}, {ubicacion.lng.toFixed(5)}
              </small>
              <br />
              <small>Toca cualquier calle del mapa si quieres moverlo.</small>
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
                <div className="popup-seguro">
                  <strong>{punto.nombre}</strong>
                  <div style={{ color: '#15803d', fontWeight: 600, margin: '2px 0 6px' }}>
                    Punto seguro
                  </div>
                  <button
                    type="button"
                    className="btn-popup-ruta"
                    onClick={() => {
                      setDestinoSeleccionado(String(punto.id));
                      calcularRuta(ubicacion, false, String(punto.id));
                    }}
                  >
                    Calcular ruta hasta aquí
                  </button>
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Puntos críticos documentados (socavones e inundaciones registradas) */}
          {puntosCriticos.map((punto) => (
            <Marker
              key={`critico-${punto.id}`}
              position={[punto.lat, punto.lng]}
              icon={punto.tipo === 'socavon' ? iconoSocavon : iconoInundacionCritica}
            >
              <Popup>
                <div className="popup-reporte">
                  <div className="popup-titulo">{punto.nombre}</div>
                  <div className="popup-badges">
                    <span className="badge badge-documentado">
                      {ETIQUETAS_TIPO[punto.tipo] || punto.tipo} documentado
                    </span>
                    {punto.gravedad && (
                      <span className={`badge badge-${punto.gravedad}`}>
                        Riesgo {punto.gravedad}
                      </span>
                    )}
                  </div>
                  {punto.sector && (
                    <div className="popup-hora" style={{ marginBottom: 4 }}>
                      Sector: {punto.sector}
                    </div>
                  )}
                  <p className="popup-desc">{punto.descripcion}</p>
                  <div className="popup-hora">
                    Registro: {punto.fecha_registro} · Fuente:{' '}
                    {punto.url ? (
                      <a href={punto.url} target="_blank" rel="noreferrer">
                        {punto.fuente} ↗
                      </a>
                    ) : (
                      punto.fuente
                    )}
                  </div>
                </div>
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

          {/* Ruta segura real dibujada por calles en azul */}
          {rutaData?.ruta && (
            <GeoJSON
              key={`ruta-${rutaVersion}`}
              data={rutaData.ruta}
              style={{ color: '#2563eb', weight: 5, opacity: 0.92 }}
            />
          )}
        </MapContainer>
      </div>

      {/* Tarjeta de error explícito si falla el servicio de rutas (sin línea recta falsa) */}
      {errorRuta && !rutaData && (
        <div className="ruta-tarjeta ruta-tarjeta-error" role="alert">
          <div className="ruta-tarjeta-header">
            <div className="ruta-destino" style={{ color: '#991b1b' }}>
              No se pudo calcular la ruta real
            </div>
            <button
              type="button"
              className="btn-cerrar-sm"
              onClick={() => setErrorRuta('')}
            >
              Cerrar
            </button>
          </div>
          <p style={{ fontSize: '0.84rem', color: '#7f1d1d', lineHeight: 1.4 }}>{errorRuta}</p>
        </div>
      )}

      {/* Tarjeta resumen de la ruta segura real */}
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
            <span>
              <strong>Distancia:</strong> {formatearDistancia(rutaData.distancia_m)}
            </span>
            <span>
              <strong>Tiempo:</strong> {formatearDuracion(rutaData.duracion_s)}
            </span>
          </div>
          {rutaData.proveedor && (
            <div className="ruta-proveedor">Trazado por calles: {rutaData.proveedor}</div>
          )}
          {rutaData.aviso && <div className="ruta-aviso">{rutaData.aviso}</div>}
        </div>
      )}

      {/* Leyenda rápida de marcadores */}
      <div className="leyenda-mapa" aria-label="Leyenda del mapa">
        <span>
          <i className="leyenda-dot dot-seguro" /> Punto seguro
        </span>
        <span>
          <i className="leyenda-dot dot-socavon" /> Socavón
        </span>
        <span>
          <i className="leyenda-dot dot-inundacion" /> Zona inundable
        </span>
        <span>
          <i className="leyenda-dot dot-reporte" /> Reporte en vivo
        </span>
      </div>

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
                  <option value="socavon">Socavón</option>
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
