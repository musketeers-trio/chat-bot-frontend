# Logs: contrato frontend ↔ backend

La vista **Logs** (super admin y cada empresa) tiene dos pestañas.

## 1. Actividad (qué pasó en la cuenta)

- **Super admin**: usa `GET /log` (ya existe), con `{ id, at, text }`.
- **Empresa**: necesita `GET /api/v1/company/log` con la misma forma, **solo de su empresa** (aprobada, key creada, IA conectada, reglas cambiadas, perfil editado…). Hoy la consola recibe una lista vacía para la empresa. Si el endpoint no existe, la pestaña dice "Todavía no hay actividad" y no falla.
- Cada entrada es una frase en español, sin datos sensibles (nunca keys, ni contraseñas, ni texto de mensajes).

## 2. Uso de la API (cada llamada que hizo una app)

`GET /api/v1/logs/requests`, por el mismo proxy y sesión de la consola. Si responde 404/501 la pantalla dice "Los logs de uso aún no están disponibles" y ofrece ver datos de ejemplo (claramente rotulados).

### Quién ve qué

- **empresa**: solo llamadas de su `company_id` (el de la sesión; si manda otro por la URL, se ignora o responde 404, nunca datos ajenos).
- **super**: todas, y puede filtrar con `company_id`.

### Filtros (query string; el frontend solo envía estos)

| Parámetro | Valores | Nota |
| --- | --- | --- |
| `from` | ISO-8601 UTC | Inicio del periodo (el frontend usa 1 h, 24 h o 7 días). Máximo recomendado: 30 días. |
| `to` | ISO-8601 UTC | Opcional (por defecto, ahora). |
| `status` | `all` \| `ok` \| `error` \| `2xx`…`5xx` | `ok` = <400, `error` = ≥400. |
| `company_id` | id | Solo super. |
| `key_id` | id | Opcional. |
| `q` | texto corto (≤80) | Busca en ruta, `request_id` y `error_code`. Texto literal, nunca como patrón. |
| `limit` | 1–100 | El frontend pide 50. |
| `cursor` | opaco | De `next_cursor`. Orden: más reciente primero. |

### Respuesta 200

```json
{
  "data": {
    "items": [
      {
        "id": "…",
        "at": "2026-12-11T20:01:02.345Z",
        "company_id": "…",
        "company_name": "Acme",
        "key_label": "Web",
        "key_last4": "4f2a",
        "method": "POST",
        "path": "/conversations/{id}/messages",
        "status": 200,
        "latency_ms": 812,
        "input_tokens": 420,
        "output_tokens": 188,
        "provider": "openai",
        "model": "gpt-4o-mini",
        "error_code": "",
        "error_message": "",
        "request_id": "req_…"
      }
    ],
    "next_cursor": "opaque-or-null"
  }
}
```

- `path` es la **plantilla** de la ruta (`/conversations/{id}/messages`), no la URL con ids reales ni query string.
- `error_code` / `error_message`: los mismos del error que recibió la app (`rate_limited`, `invalid_key`, `provider_error`, …).
- `request_id` es el mismo que va en la respuesta a la app, para que soporte lo encuentre.
- El resumen (solicitudes, % de error, latencia p50/p95, tokens) lo calcula el frontend sobre las filas cargadas.

### Privacidad (obligatorio)

Los logs **no** guardan ni devuelven: el texto de los mensajes, las respuestas del modelo, headers de autorización, keys (completas ni parciales más allá de los últimos 4), ni IPs de usuarios finales. El frontend también lo dice en pantalla.

### Otros

- Retención sugerida: 30 días.
- Rate limit (429) razonable: la vista "En vivo" consulta cada 10 s.
- Índices por `(company_id, at desc)`.
