# Soporte: contrato frontend ↔ backend

El frontend ya consume estos endpoints (vía `/api/backend/…`, mismo proxy y sesión que el resto de la consola).
Mientras el backend responda 404/501 en `GET support/tickets`, la pantalla muestra "Soporte aún no está disponible" y no falla.

Todas las respuestas usan el envoltorio `{ "data": … }` / `{ "error": … }` del resto de la consola.

## Quién ve qué

- **company**: solo los tickets de su `company_id` (el de la sesión, nunca uno enviado por el cliente).
- **super**: todos los tickets.
- `unread` se calcula para quien pregunta: para una empresa, hay una respuesta del equipo que no ha visto; para el equipo, hay un mensaje de la empresa que no ha visto.

## Ticket (forma que devuelve el backend)

```json
{
  "id": "…",
  "company_id": "…",
  "company_name": "Acme",
  "category": "ia | key | cuenta | otro",
  "subject": "string, 3–80",
  "status": "open | answered | resolved",
  "created_at": "ISO-8601",
  "updated_at": "ISO-8601",
  "unread": false,
  "context": { "status": "approved", "has_key": true, "has_ai": false },
  "messages": [{ "id": "…", "from": "company | team", "text": "string, 1–2000", "at": "ISO-8601" }]
}
```

`context` lo fija el backend al crear el ticket (y puede refrescarlo con cada mensaje de la empresa), nunca viene del cliente.

## Endpoints

| Método y ruta | Quién | Qué hace |
| --- | --- | --- |
| `GET support/tickets` | company, super | Lista (con mensajes), el más reciente primero. |
| `POST support/tickets` `{ category, subject, message }` | company | Crea el ticket con su primer mensaje. `status = open`. |
| `POST support/tickets/:id/messages` `{ text }` | company (suyos), super | Agrega un mensaje. Si escribe la empresa: `status = open` (también si estaba `resolved`: se reabre). Si escribe el equipo: `status = answered`. |
| `POST support/tickets/:id/resolve` `{}` | company (suyos), super | `status = resolved`. |
| `POST support/tickets/:id/read` `{}` | company (suyos), super | Marca como leído para quien llama (`unread = false`). |

## Reglas

- La empresa no puede tocar tickets de otra (404, no 403, para no revelar que existen).
- Límite de envío (p. ej. 10 mensajes/min por empresa) → 429.
- Validar longitudes (asunto 3–80, mensaje 1–2000) → 422.
- Cada ticket nuevo y cada respuesta del equipo deben quedar en el log de actividad.
- Los textos de los tickets son datos de usuario: el frontend los muestra como texto, nunca como HTML.
