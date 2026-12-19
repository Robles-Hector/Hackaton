# Activación rápida de n8n + Bot de Telegram (RutaSegura SD)

## 1. Crear el bot y grupo en Telegram (2 minutos)
1. Abre **@BotFather** en Telegram, envía `/newbot`, ponle nombre (ej. `RutaSegura SD Bot`) y copia el **`TELEGRAM_BOT_TOKEN`**.
2. Crea el grupo **"Alertas RutaSegura"** y agrega tu bot al grupo.
3. Escribe cualquier mensaje en el grupo y abre en el navegador:
   `https://api.telegram.org/bot<TU_TOKEN>/getUpdates`
   Copia el número de `chat.id` (negativo en grupos, ej. `-1001234567890`) como **`TELEGRAM_CHAT_ID`**.

## 2. Levantar n8n (Cloud o Docker local)
- **Opción A (n8n Cloud / licencia del evento):** ingresa a tu cuenta de n8n y configura las variables `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y `RUTASEGURA_BACKEND_URL` (tu URL pública de `cloudflared` o `ngrok`).
- **Opción B (Docker local en esta PC):**
  ```powershell
  # Agrega TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID en el .env de la raíz y corre:
  docker compose -f n8n/docker-compose.yml --env-file .env up -d
  ```
  Luego abre `http://localhost:5678`.

## 3. Importar y activar los 2 flujos
1. En n8n, haz clic en **Add Workflow → Import from File**:
   - `n8n/01-alerta-reporte.json` (alertas automáticas de reportes con gravedad media o alta).
   - `n8n/02-verificar-mensaje-telegram.json` (bot verificador de rumores por Telegram).
2. En `02-verificar-mensaje-telegram.json`, crea la credencial **Telegram API** con tu `TELEGRAM_BOT_TOKEN` y selecciónala en los nodos de Telegram.
3. Activa ambos flujos (**Active = ON**).
4. Copia la **Production Webhook URL** del nodo *Recibir reporte del backend* (`.../webhook/rutasegura-reporte`) y pégala en `.env` como:
   ```env
   N8N_WEBHOOK_REPORTE=https://tu-n8n/webhook/rutasegura-reporte
   ```
5. Reinicia `npm run dev` en el proyecto.

## 4. Prueba rápida del flujo de alertas
```powershell
curl.exe -X POST "http://localhost:5678/webhook/rutasegura-reporte" -H "Content-Type: application/json" -d "{\"id\":1,\"tipo\":\"inundacion\",\"gravedad\":\"alta\",\"descripcion\":\"Agua en Av. Tsáchila\",\"lat\":-0.25475,\"lng\":-79.16881}"
```
