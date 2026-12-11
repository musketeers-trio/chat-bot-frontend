# Lo que el frontend ya espera del backend

Todo esto ya está construido y probado en el frontend (compila, tipos y lint). La interfaz **no se rompe** si algo falta: muestra un aviso claro. Cuando cada endpoint exista, empieza a funcionar sin tocar el frontend.

| # | Endpoint | Qué habilita | Si falta hoy | Detalle |
| --- | --- | --- | --- | --- |
| 1 | `PUT /api/v1/company/profile` `{ name, domain }` | Empresa edita su nombre y sitio web (Perfil) | Banner de error al guardar | Solo la empresa dueña (por sesión). La empresa **sigue activa** tras editar; deja entrada en el log de actividad. Validar `name` (1–120) y `domain` (host válido o vacío). 422 con mensaje legible. |
| 2 | `GET /api/v1/support/tickets` | Lista de solicitudes de soporte | Sección "Soporte aún no está disponible" | Empresa ve **solo las suyas**; super ve todas. 404 (no 403) para tickets de otra empresa. |
| 3 | `POST /api/v1/support/tickets` | Empresa abre una solicitud | idem | Contexto (empresa, usuario) lo pone el servidor, nunca el cliente. Rate limit 429. |
| 4 | `POST /api/v1/support/tickets/:id/messages` | Responder (empresa y super) | idem | Texto plano; el frontend lo muestra como texto, nunca HTML. |
| 5 | `POST /api/v1/support/tickets/:id/resolve` | Marcar resuelto | idem | Super siempre; empresa solo en sus tickets. |
| 6 | `POST /api/v1/support/tickets/:id/read` | Quitar el aviso de "sin leer" | idem | Por lado (empresa / super). |
| 7 | `POST /api/v1/auth/google` `{ email, name }` | Entrar/registrarse con Google | El botón no se muestra | Ver `docs/google-login-contract.md`. Idempotente por correo. |

| 8 | `GET /api/v1/logs/requests` | Pestaña "Uso de la API" (llamadas de las apps: estado, latencia, tokens) | "Los logs de uso aún no están disponibles" (con datos de ejemplo rotulados) | Ver `docs/logs-contract.md`. Empresa solo lo suyo; nunca contenido de mensajes ni keys. |
| 9 | `GET /api/v1/company/log` `[{ id, at, text }]` | Pestaña "Actividad" de la empresa | Lista vacía | Igual que `GET /log` pero solo de la empresa de la sesión. |

Formas exactas de los tickets (campos, estados, errores): `docs/support-contract.md`.

## Una cosa más que conviene arreglar

El registro usa **el correo como nombre de empresa** cuando la persona no escribe uno (en el panel de admin se ve un correo como título de empresa). Sugerencia: exigir `company` no vacío en `/auth/register` o mostrar un nombre derivado del dominio.

## Recordatorios de seguridad

- La API key (`BACKEND_API_KEY`) vive solo en el servidor del frontend. Nunca en `NEXT_PUBLIC_*`.
- La interfaz oculta cosas por rol, pero **eso no es seguridad**: el backend debe revisar sesión, rol y empresa en cada llamada.
- El secreto de Google OAuth que se pegó en un chat debe rotarse; el nuevo va solo en variables de entorno de Vercel.
