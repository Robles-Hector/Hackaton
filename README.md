# RutaSegura SD

Aplicación web de gestión de riesgos para **Santo Domingo de los Tsáchilas (Ecuador)**. Reúne tres módulos en una sola web:

1. **Mapa y rutas** (Héctor): reportes ciudadanos en tiempo real con foto, puntos seguros y cálculo de ruta de evacuación que evita calles reportadas y zonas inundadas.
2. **Simulador** (Leonel): simulación de zonas inundables según milímetros de lluvia y pronóstico de Open-Meteo.
3. **Verificar rumor** (Maigua): verificación con IA de mensajes/rumores y alertas automatizadas con n8n + Telegram.

## Requisitos

- Node.js 20+
- npm

## Instalación y ejecución rápida

1. Copiar el archivo de variables de entorno:
   ```bash
   cp .env.example .env
   ```
   Agregar `ORS_API_KEY` (clave gratuita de [OpenRouteService](https://openrouteservice.org/)) en `.env`. Si no está configurada, el backend usa una ruta de respaldo en línea recta para que la demo nunca falle.

2. Instalar dependencias (raíz, backend y frontend):
   ```bash
   npm run install:all
   ```

3. Levantar backend (`:3000`) y frontend (`:5173`) con un solo comando:
   ```bash
   npm run dev
   ```

4. Abrir en el navegador: `http://localhost:5173`

## Estructura y archivos por responsable

- **Héctor**: `backend/src/server.js`, `backend/src/db.js`, `backend/data/puntos-seguros.json`, `frontend/src/App.jsx`, `frontend/src/components/MapaRutas.jsx`
- **Leonel**: `backend/src/modulos/simulador.js`, `backend/data/zonas.geojson`, `frontend/src/components/Simulador.jsx`
- **Maigua**: `backend/src/ia.js`, `backend/src/modulos/verificador.js`, `backend/data/comunicados.json`, `frontend/src/components/Verificador.jsx`, carpeta `n8n/`

> Nota: El backend usa CommonJS (`require` / `module.exports`) y comparte la conexión SQLite exportada desde `backend/src/db.js`.

## Contrato de la API

| Ruta | Responsable | Recibe | Devuelve |
| --- | --- | --- | --- |
| `GET /api/reportes` | Héctor | Nada | Reportes de las últimas 24 h |
| `POST /api/reportes` | Héctor | `multipart/form-data`: `foto`, `tipo`, `descripcion`, `lat`, `lng` | Reporte creado + evento Socket.IO `nuevo_reporte` |
| `GET /api/puntos-seguros` | Héctor | Nada | `[{ id, nombre, lat, lng }]` |
| `POST /api/ruta` | Héctor | `{ origen: { lat, lng } }` | `{ destino, ruta (GeoJSON), distancia_m, duracion_s, aviso }` |
| `GET /api/simulador/zonas` | Leonel | `?lluvia_mm=80` | GeoJSON con zonas afectadas y `nivel` |
| `GET /api/simulador/pronostico` | Leonel | Nada | `{ lluvia_24h_mm, fecha, aviso }` |
| `POST /api/verificar` | Maigua | `{ texto }` | `{ veredicto, explicacion, fuentes }` |
