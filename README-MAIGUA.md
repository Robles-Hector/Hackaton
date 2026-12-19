# Módulo Maigua - RutaSegura SD

Este documento describe el módulo de inteligencia artificial, verificación de rumores y automatización desarrollado dentro del proyecto existente. No reemplaza los módulos de Héctor ni Leonel.

## Funcionalidades

- Verificación de mensajes contra comunicados oficiales cargados en `backend/data/comunicados.json`.
- Clasificación prudente: `confiable`, `dudoso` o `falso`.
- Fuentes oficiales institucionales y explicación del resultado.
- Análisis visual independiente en `POST /api/ia/foto`.
- Integración del análisis visual con `POST /api/reportes`.
- Conservación del reporte original si falla el análisis de IA.
- Consulta puntual de reportes en `GET /api/reportes/:id`.
- Interfaz responsive para rumores y fotografías.
- Flujos n8n para alertas de reportes y verificación por Telegram.

## Endpoints Maigua

### Verificar rumor

`POST /api/verificar`

```json
{"texto":"Mensaje recibido por WhatsApp o redes sociales"}
```

### Analizar fotografía

`POST /api/ia/foto` como `multipart/form-data`:

- `foto`: JPG, PNG o WEBP, máximo 10 MB.
- `tipo`: `inundacion`, `deslave`, `bloqueo` u `otro`.

Devuelve compatibilidad visual, gravedad (`baja`, `media`, `alta` o `null`) y explicación.

### Reportes con IA

`POST /api/reportes` acepta los campos existentes más `foto`. La respuesta conserva los datos originales y puede incluir `analisis_ia`.

## Configuración de IA

Copiar `backend/.env.example` como `backend/.env` y configurar únicamente en ese archivo; nunca en React ni en archivos versionados:

```env
IA_API_URL=https://api.openai.com/v1/chat/completions
IA_MODELO=gpt-4o-mini
IA_API_KEY=CLAVE_CONFIGURADA_EN_EL_SERVIDOR
```

Puede utilizarse otro proveedor compatible con Chat Completions, ajustando `IA_API_URL` y el modelo.

Sin clave, el sistema responde de forma segura: rumores como `dudoso` y análisis visual pendiente. No clasifica como falso por ausencia de evidencia.

El backend carga primero el `.env` raíz y después `backend/.env`, y este último tiene precedencia. `backend/.env` está excluido por `.gitignore`.

## Comunicados oficiales

`backend/data/comunicados.json` contiene portales oficiales, pero no comunicados inventados. Para habilitar contrastes reales, agregue únicamente publicaciones oficiales verificadas al arreglo `comunicados`, con:

```json
{
  "entidad": "Institución",
  "titulo": "Título exacto",
  "fecha": "AAAA-MM-DD",
  "resumen": "Resumen fiel",
  "url": "https://dominio-oficial..."
}
```

Fuentes institucionales base:

- Gestión de Riesgos Ecuador: https://www.gestionderiesgos.gob.ec/
- INAMHI: https://www.inamhi.gob.ec/
- Prefectura de Santo Domingo de los Tsáchilas: https://www.gptsachila.gob.ec/

No deben agregarse rumores, enlaces no oficiales ni contenido sin verificar.

## n8n

Importar desde n8n:

- `n8n/01-alerta-reporte.json`.
- `n8n/02-verificar-mensaje-telegram.json`.

### Credenciales y variables

Crear credenciales Telegram API para el Trigger y el nodo Telegram.

Variables/entorno utilizadas:

- `TELEGRAM_BOT_TOKEN`: token del bot para el flujo HTTP de alertas.
- `TELEGRAM_CHAT_ID`: chat o canal destinatario.
- `RUTASEGURA_BACKEND_URL`: URL pública o local del backend, por ejemplo `http://localhost:3000`.

En el backend, configurar el webhook:

```env
N8N_WEBHOOK_REPORTE=https://N8N/WEBHOOK/REAL
```

Para Docker/n8n: si n8n no puede alcanzar `localhost`, configure `RUTASEGURA_BACKEND_URL` y la URL HTTP de Telegram según la red. Los ejemplos `host.docker.internal` dependen de la instalación.

## Pruebas locales

Verificar rumor sin evidencia:

```bash
curl.exe -X POST http://localhost:3000/api/verificar -H "Content-Type: application/json" -d "{\"texto\":\"Dicen que todas las vias de Santo Domingo estan cerradas por una inundacion\"}"
```

Analizar fotografía:

```bash
curl.exe -X POST http://localhost:3000/api/ia/foto -F "tipo=inundacion" -F "foto=@C:\ruta\foto.jpg"
```

Consultar un reporte:

```bash
curl.exe http://localhost:3000/api/reportes/1
```

Iniciar:

```powershell
npm run dev
```

## Limitaciones y criterios

- La IA no certifica autenticidad, antigüedad, procedencia ni ubicación de una fotografía.
- Sin comunicados específicos no existe evidencia suficiente y el resultado debe ser `dudoso`.
- Ausencia de publicación no debe interpretarse como falsedad.
- Las pruebas con proveedor externo requieren credenciales válidas.
- Las pruebas respaldadas/contradichas requieren comunicados oficiales reales cargados por el responsable; no se inventaron para esta entrega.
- Telegram requiere bot, credenciales y chat configurados.

## Archivos principales

Modificados:

- `backend/src/server.js`
- `frontend/src/components/Verificador.jsx`
- `frontend/src/components/Verificador.css`
- `n8n/01-alerta-reporte.json`
- `n8n/02-verificar-mensaje-telegram.json`
- `README-MAIGUA.md`

Existentes utilizados sin modificar funcionalmente:

- `backend/src/ia.js`
- `backend/src/modulos/verificador.js`
- `backend/data/comunicados.json`
- `backend/src/db.js`
