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

## Oficina de asistentes (sección "Oficina")

Hoy la empresa solo tiene un asistente. La pantalla `/empresa/oficina` deja crear varios, ponerlos en una oficina en 3D (12 escenarios; hasta 12 pisos, cada piso con hasta 6 áreas y cada área con 1 a 24 puestos), elegir en qué puesto se sienta cada uno, moverte tú por la oficina y recibir avisos de los asistentes, darles órdenes y ver el historial. **Todo vive en `localStorage` del navegador** (`cb.office.v1.<companyId>`, `cb.office.cfg.v1.<companyId>`, `cb.office.trace.v1.<companyId>`) y la pantalla lo avisa. Para que sea real hace falta:

| # | Endpoint sugerido | Para qué | Qué hace el frontend mientras no exista |
| --- | --- | --- | --- |
| 10 | `GET/POST /api/v1/company/assistants`, `PATCH/DELETE /api/v1/company/assistants/:id` | CRUD de asistentes: nombre, puesto, tarea, instrucciones, canal, tono, `voiceId`, `active`, puesto (`areaId` + `slot`), aspecto (`look`: peinado, ropa, pantalón, sombrero, gafas, audífonos, bufanda, logo) y lugar de descanso (`rest`: `cafe` \| `agua`) | Guarda en el navegador |
| 11 | `GET/PUT /api/v1/company/office` `{ env: "oficina" \| "campo" \| "playa" \| "selva" \| "desierto" \| "nieve" \| "navidad" \| "mar" \| "espacio" \| "dulces" \| "castillo" \| "neon", floors: [{ name, areas: [{ id, name, desks: 1..24 }], zones: ("cancha" \| "juegos" \| "jardin" \| "gym")[] }] (1..12 pisos, 1..6 áreas) }` | Escenario, pisos, áreas y puestos | Guarda en el navegador. Quitar un piso con asistentes los **mueve a puestos libres de abajo** (si no caben, no deja quitarlo); el backend debe hacer lo mismo y registrar el cambio de `desk` |
| 12 | `POST /api/v1/company/assistants/:id/orders` `{ text }` | Orden en texto libre ("conéctate a X"). Estados: `registrada` → `en_curso` → `hecha` \| `fallo`, con el motivo si falla | Solo queda **registrada** en el historial y la pantalla dice que nada la ejecuta aún |
| 13 | `GET /api/v1/company/assistants/:id/trace` y `GET /api/v1/company/trace` | Historial: quién (correo), qué, cuándo; cambios, contrataciones, bajas y órdenes con su estado | Historial local (máx. 300 eventos) |
| 14 | `GET /api/v1/company/notices`, `POST /api/v1/company/notices/:id/answer` `{ answer }`. Item: `{ id, assistantId, kind: "pregunta" \| "aprobacion" \| "aviso", text, options[], status: "abierto" \| "respondido", answer?, at }` | Lo que un asistente quiere decirle a la persona ("Te toca"): marca roja en 3D, dock, panel con filtros y Enter | **Simulado**: hay un botón "Simular avisos" y todo se marca como aviso de ejemplo. Las respuestas quedan en el historial local |
| 15 | Voz por asistente (`voiceId`) | Hoy la voz es global por empresa | El selector guarda `voiceId` en el asistente, sin efecto |

**Comportamiento "sin nada que hacer":** un asistente con órdenes abiertas (`registrada` o `en_curso`) se queda en su puesto; sin órdenes abiertas sale solo a las zonas comunes. Como el servidor aún no ejecuta órdenes, el frontend deja a la persona cerrarlas a mano ("Marcar como hecha", queda en el historial). Cuando exista el endpoint 12, el estado lo cambia el servidor y esa acción manual sobra.

El backend debe validar empresa y rol en cada llamada y limitar los asistentes por empresa a los puestos que existan (la interfaz ya no tiene tope fijo; el máximo teórico es 12 pisos × 6 áreas × 24 puestos). Reubicar a las personas al quitar o achicar áreas y pisos debe ser una sola operación atómica en el servidor. La posición de "Tú" caminando por la oficina es solo local y no se guarda; el aspecto de "Tú" (`look`) se guarda hoy en el navegador y debería ir al perfil de cada usuario. `rest` de un asistente acepta `cafe`, `agua` o una de las zonas extra del piso.

## Una cosa más que conviene arreglar

El registro usa **el correo como nombre de empresa** cuando la persona no escribe uno (en el panel de admin se ve un correo como título de empresa). Sugerencia: exigir `company` no vacío en `/auth/register` o mostrar un nombre derivado del dominio.

## Recordatorios de seguridad

- La API key (`BACKEND_API_KEY`) vive solo en el servidor del frontend. Nunca en `NEXT_PUBLIC_*`.
- La interfaz oculta cosas por rol, pero **eso no es seguridad**: el backend debe revisar sesión, rol y empresa en cada llamada.
- El secreto de Google OAuth que se pegó en un chat debe rotarse; el nuevo va solo en variables de entorno de Vercel.
