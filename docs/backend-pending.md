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

## Multiempresa: empresas, equipo, Dots y avatares (entregable 04)

Todo vive hoy en `localStorage`, con una clave por empresa (`cb.<módulo>.v1.<companyId>`) para que ninguna lea los datos de otra. En el servidor, el aislamiento es la regla: **`tenant_id` en cada fila, siempre tomado de la sesión, nunca del cuerpo ni de la URL**, y 404 (no 403) cuando algo pertenece a otra empresa.

| # | Endpoint sugerido | Para qué | Qué hace el frontend mientras no exista |
| --- | --- | --- | --- |
| 16 | `POST /api/v1/admin/companies` `{ name, domain, adminEmail, keyLabel? }` (solo super) | El super admin crea una empresa ya aprobada y, si pide `keyLabel`, emite su primera key (el secreto se devuelve una vez). Crea o invita al usuario administrador de `adminEmail`. 422 si el correo ya administra otra empresa o el nombre ya existe. | Crea la empresa en el navegador, aprobada |
| 17 | `GET/POST /api/v1/company/members`, `PATCH/DELETE /api/v1/company/members/:id` `{ name, email, kind: "empleado" \| "agente", role: "admin" \| "gestor" \| "lector", status: "invitado" \| "activo" \| "pausado" }` | Equipo de la empresa. Invitar manda un correo con enlace; `status` pasa a `activo` cuando la persona acepta. Un correo no se repite dentro de una empresa, pero sí puede estar en varias. El propietario no aparece aquí y no se puede quitar ni degradar. | Lista local; el estado se cambia a mano |
| 18 | Permisos por módulo | Cada miembro tiene `perms`: la lista de módulos a los que puede entrar (`oficina`, `dots`, `avatares`, `keys`, `reglas`, `conocimiento`, `logs`, `soporte`, `equipo`), mínimo uno. El rol es solo una plantilla que rellena `perms` al invitar; después se ajustan uno a uno. Al cambiar el rol, `perms` vuelve a los del rol. Quien tenga `equipo` puede invitar y cambiar módulos: el servidor no debe dejar que nadie dé módulos que él mismo no tiene. Plantillas: `admin`: todo. `gestor`: oficina, dots, avatares, reglas, conocimiento, logs, soporte. `lector`: logs y soporte. Matriz en `src/lib/team.ts` (`ROLES`). | La pantalla guarda el rol, pero nada lo hace cumplir: **el servidor debe revisar rol y empresa en cada llamada**. Hoy las personas del equipo no pueden iniciar sesión |
| 19 | `GET/POST /api/v1/company/dots`, `GET/PATCH/DELETE /api/v1/company/dots/:id` `{ name, platform, origins[], avatarId, greeting, instructions, color, position: "derecha" \| "izquierda", emotions, voice, active }` | CRUD de Dots. `key` (identificador público `dot_…`) lo genera el servidor. `origins`: hosts como `acme.co` o `*.acme.co`, máx. 10. Sin orígenes, el Dot no puede funcionar. Borrar un avatar deja `avatarId` vacío en los Dots que lo usaban. | Lista local |
| 20 | `GET /dot.js` (script) y `GET /api/v1/dots/:key/config` | Lo que carga el sitio de la empresa. **Debe comparar el `Origin` de la petición con `origins`** y responder 403 si no coincide (igual que el probador de la pantalla: exacto, o subdominio si empieza con `*.`; `acme.co.evil.com` y `xacme.co` no valen). Devuelve nombre, saludo, color, esquina y avatar, nunca las instrucciones. | El código de instalación se muestra pero el script no existe aún |
| 21 | `POST /api/v1/dots/:key/chat` | Conversación del Dot. Aplica las reglas de la empresa y, si `emotions`, devuelve el texto con etiquetas de emoción (ver «Emociones por etiquetas y voz»). CORS limitado a los `origins`, límite de uso por Dot y por `Origin`. | Sin efecto |
| 22 | `GET/POST /api/v1/company/avatars`, `PATCH/DELETE /api/v1/company/avatars/:id`, `PUT /api/v1/company/avatars/:id/emotions/:emotion` `{ enabled, triggers }`, `POST …/emotions/:emotion/image` (multipart) | Prototipos de avatar: `source: "catalogo"` (con `costume`) o `"subido"` (imagen PNG, con `auto`). Emociones: `neutral` (siempre activa), `feliz`, `sorprendido`, `pensativo`, `triste`, `molesto`. | Se guardan en el navegador |

**Imágenes de avatares.** Solo **PNG** (conviene fondo transparente). El navegador comprueba la firma del archivo, no la extensión, y lo reduce a 256 px como máximo (192 o 128 si sigue pesando mucho; tope ~160 KB). El servidor debe repetir esa comprobación por contenido, recodificar el PNG para quitar metadatos, limitar el tamaño y servirlo desde un dominio sin cookies. No aceptar JPG, WebP, GIF ni SVG.

**Adaptación automática a cada emoción.** Un avatar subido tiene `auto: true` por defecto. Con `auto`, el frontend viste la imagen base para cada emoción sin redibujarla: cambia color y movimiento y añade detalles alrededor (brillos al estar feliz, una lágrima al estar triste, un signo de admiración al sorprenderse, un gesto de enojo, una burbuja de pensamiento). Está en `src/components/console/AvatarFx.tsx` y `avatar-fx.css`. El widget `dot.js` debe pintar lo mismo (o recibir de la API las imágenes ya generadas). Si la empresa sube su propia imagen para una emoción, esa manda. Hace falta `auto` en el CRUD del endpoint 22.

**Expresión de la imagen base (`baseMood`).** Al subir un avatar la empresa indica qué cara tiene el personaje (neutral por defecto). Una emoción solo se muestra con la imagen base si es esa misma, si la imagen es neutral y `auto` está activo, o si la empresa subió una imagen propia para ella; si no, el avatar se queda en neutral. Así un personaje que ríe nunca se ve "triste". `detectEmotion` ya ignora las emociones sin cara disponible (`emotionReady` en `src/lib/avatars.ts`). El CRUD debe guardar `baseMood` y permitir **reemplazar la imagen base** de un avatar subido (`PUT /api/v1/company/avatars/:id/image`).

**Caras nuevas con IA.** Ya existe un prototipo en el servidor del frontend: `POST /api/avatars/emotions` (`src/app/api/avatars/emotions/route.ts`, lógica en `src/lib/avatar-gen.ts`). Recibe un PNG, la cara que tiene y la que se quiere, y llama a la API de edición de imágenes de OpenAI (`gpt-image-1`, configurable con `AVATAR_IMAGE_MODEL`) con un prompt fijo del servidor: cambia solo la expresión y conserva personaje, estilo, proporciones y fondo transparente. Pide sesión, limita a 20 por hora y persona, y nunca acepta texto libre del navegador. **Esto debe pasar al backend**: cuota y facturación por empresa, guardar el resultado y la imagen original, cola para no bloquear una petición de 10 a 60 s, y revisión de contenido. Endpoint sugerido: `POST /api/v1/company/avatars/:id/emotions/:emotion/generate`. Cada cara cuesta una generación de imagen. Pendiente de validar con una llave real: no se pudo probar contra el proveedor.

**Expresión de la imagen base (`baseMood`).** Al subir un avatar la empresa indica qué cara tiene el personaje (neutral por defecto). Una emoción solo se muestra con la imagen base si es esa misma, si la imagen es neutral y `auto` está activo, o si la empresa subió una imagen propia para ella; si no, el avatar se queda en neutral. Así un personaje que ríe nunca se ve "triste". `detectEmotion` ya ignora las emociones sin cara disponible (`emotionReady` en `src/lib/avatars.ts`). El CRUD debe guardar `baseMood` y permitir **reemplazar la imagen base** de un avatar subido (`PUT /api/v1/company/avatars/:id/image`).

**Caras nuevas con IA (opcional, futuro).** Lo anterior no cambia la expresión del personaje (un perro no sonríe de verdad). Para eso haría falta `POST /api/v1/company/avatars/:id/generate` que, con un modelo de edición de imágenes, genere una versión por emoción conservando la identidad del personaje (mismo animal, colores y rasgos) y las guarde como imágenes propias de cada emoción. Pendiente de decidir proveedor y costo por empresa.

**Emociones por etiquetas y voz (Dots).** Así cambia de cara un Dot y así habla, en vez de adivinar por palabras clave. Con `emotions: true`, el servidor agrega a las instrucciones del agente una frase que le pide escribir, antes de cada frase, la emoción entre corchetes: `[neutral] [feliz] [sorprendido] [pensativo] [triste] [molesto]` (el texto exacto está en `EMOTION_INSTRUCTION`, `src/lib/emotion-tags.ts`). Respuesta de ejemplo de `POST /api/v1/dots/:key/chat`: `"[feliz] ¡Claro! [pensativo] Déjame revisar… [sorprendido] ¡Ya llegó!"`. El widget (`dot.js`) hace lo mismo que `splitEmotions` + `playReply` (`src/lib/emotion-tags.ts`, `src/lib/dot-player.ts`): parte la respuesta en cada etiqueta, cambia la cara a la emoción de esa parte y **quita las etiquetas del texto visible y del audio** (sin esto, un modelo de voz que no sea v3 las leería en voz alta). Acepta nombres en español e inglés (`[laughs]`, `[sad]`…); cualquier otra etiqueta se descarta y deja la cara como está; una etiqueta a medio escribir al final del texto (streaming) se retiene. Si una respuesta no trae ninguna etiqueta, la cara se queda como estaba. Con `voice: true` el Dot habla: la voz sale de ElevenLabs desde el servidor (`xi-api-key` nunca llega al navegador; cuota y límite por Dot y por `Origin`), cada trozo se pide por separado para que la cara cambie en el momento justo, y el widget mueve el avatar al ritmo del audio (analiza su volumen). Hoy el prototipo usa la voz y el tono de los ajustes personales vía `/api/tts`; en producción conviene un `voiceId` por Dot. Con ElevenLabs v3 las etiquetas de audio (`[whispers]`, `[laughs]`) sí se pueden reenviar al TTS como instrucción de actuación; con los otros modelos hay que quitarlas.

**Movimiento del avatar y boca sincronizada.** Los avatares de imagen (PNG) tienen dos niveles de vida. (1) Sin costo: el frontend les da cuerpo (`LiveFace`, `src/components/console/AvatarFx.tsx`): respira, gira hacia el cursor, desvía la mirada solo cuando nadie lo mueve y rebota y se estira con el volumen de la voz. (2) Con IA: «Animación al hablar» genera hasta 4 cuadros del mismo personaje (`anim`: `closed`, `open`, `round`, `blink`; boca cerrada, abierta, en O y ojos cerrados) con la misma ruta de edición de imágenes de las emociones (`POST /api/avatars/emotions` con `frame` en vez de `emotion`; 4 generaciones por avatar, con costo). Al hablar, `FrameStack` cambia de cuadro según el volumen y la **forma de la vocal** del audio real: el prototipo mide el volumen (banda 300–3400 Hz, con la latencia de salida compensada) y la vocal con el centroide espectral (graves = o/u → boca en O; agudos = e/i → boca abierta). No hace falta nada extra de ElevenLabs para esto; si más adelante se quisiera sincronía por fonemas exactos, su endpoint `…/text-to-speech/:voice/with-timestamps` entrega el tiempo de cada carácter. Sin cuadros, el avatar solo respira y rebota; en silencio siempre se ve la imagen original. Los cuadros se guardan en `anim` (PNG, solo avatares subidos, se borran si se cambia la imagen base). En producción: `PUT/DELETE /api/v1/company/avatars/:id/frames/:frame` y `POST …/frames/:frame/generate`, con las mismas reglas de imagen (PNG por contenido, tope de tamaño) y cupo por empresa. `dot.js` debe replicar `FrameStack` y `LiveFace`. Respeta `prefers-reduced-motion`.

**Probar un Dot (panel).** La vista previa es un chat: la persona escribe y el Dot responde con etiquetas. Prototipo: `POST /api/dots/preview` (`src/app/api/dots/preview/route.ts`; necesita sesión, `OPENAI_API_KEY`, 80 pruebas por hora, `DOT_PREVIEW_MODEL`, por defecto `gpt-4o-mini`); arma el prompt en el servidor con el nombre, la plataforma y las instrucciones del Dot y añade `EMOTION_INSTRUCTION` si tiene emociones. Sin clave responde 501 y el panel muestra una respuesta de ejemplo (`src/lib/dot-mock.ts`) avisando que no es la del agente real. En producción es la misma conversación que `POST /api/v1/dots/:key/chat`.

**Detección de emociones.** Hoy es por palabras clave (`detectEmotion` en `src/lib/avatars.ts`: sin mayúsculas ni tildes, gana la emoción con más coincidencias, neutral si ninguna). El backend puede reemplazarla por un clasificador y devolver `emotion` en la respuesta del chat; la pantalla ya muestra cualquier emoción que reciba.

**Qué no hace todavía el frontend:** los asistentes de la Oficina y los Dots son cosas distintas. Los asistentes tienen su propio aspecto (`look`, en 3D) y los Dots usan los avatares de esta sección. Unificarlos es una decisión de producto pendiente.

## Keys: copiar de nuevo (decisión de producto)

La empresa quiere poder **copiar una key activa en cualquier momento**, no solo al crearla. El botón "Copiar" de Integraciones → Apps ya existe y llama a:

| # | Endpoint sugerido | Para qué | Qué hace el frontend mientras no exista |
| --- | --- | --- | --- |
| 15 | `GET /api/v1/console/keys/:id/secret` → `{ data: { secret } }` | Devolver el secreto completo de **una key activa** de la empresa que lo pide | Muestra "Tu servidor aún no permite recuperar esta key. Si la perdiste, crea una nueva." |

Ojo con la seguridad: para devolverla, el backend ya no puede guardar solo un hash; tiene que guardar el secreto **cifrado** (clave de cifrado fuera de la base de datos). Reglas mínimas: solo la empresa dueña y solo si la key está activa, 403/404 en cualquier otro caso, rate limit, y una línea en el log ("copió la key X"). Al revocar, borrar el secreto. En modo demo el secreto de las keys nuevas se guarda en este navegador (`cb.keysecrets.v1`) para que la prueba funcione.

## Una cosa más que conviene arreglar

El registro usa **el correo como nombre de empresa** cuando la persona no escribe uno (en el panel de admin se ve un correo como título de empresa). Sugerencia: exigir `company` no vacío en `/auth/register` o mostrar un nombre derivado del dominio.

## Recordatorios de seguridad

- La API key (`BACKEND_API_KEY`) vive solo en el servidor del frontend. Nunca en `NEXT_PUBLIC_*`.
- La interfaz oculta cosas por rol, pero **eso no es seguridad**: el backend debe revisar sesión, rol y empresa en cada llamada.
- El secreto de Google OAuth que se pegó en un chat debe rotarse; el nuevo va solo en variables de entorno de Vercel.

## Modo doble: backend o demo local

El frontend arranca en **modo backend** cuando existe `NEXT_PUBLIC_API_URL` (con `BACKEND_URL` y `BACKEND_API_KEY` en el servidor): login, registro, empresas, keys, log, ajustes, conversaciones, soporte y chat salen del backend y **nada de eso se guarda en el navegador**. Sin `NEXT_PUBLIC_API_URL` queda el **modo demo** (datos de ejemplo en `localStorage`), pensado para diseñar en local. La variable se lee al compilar: en Vercel debe estar definida para producción, o la web vuelve al modo demo.

Lo que el backend aún no tiene y el frontend ya llama o espera:

| # | Endpoint | Para qué | Mientras falte |
| --- | --- | --- | --- |
| 15 | `POST /api/v1/companies` (solo super) `{ name, domain, admin_email, ... }` | "Nueva empresa" desde el panel de administración, ya aprobada y con su admin | En modo backend devuelve "aún no disponible" y no crea nada |
| 16 | `PUT /api/v1/company/profile` (ver #1) | Perfil de empresa | Banner de error al guardar |
| 17 | Adjuntos del chat (imágenes y archivos) en `POST .../messages` | Enviar archivos al asistente | En modo backend el clip no se envía al servidor; solo funciona en demo |
| 18 | Guardar `startOpen` y `skillIds` de cada Dot | Dot abierto por defecto y skills asignadas | Solo se guardan en el navegador (demo) |

Antes de subir a producción: confirmar que `NEXT_PUBLIC_API_URL`, `BACKEND_URL`, `BACKEND_API_KEY` y `AUTH_SECRET` existen en Vercel y que el backend (Render) responde en `/api/v1/me`.

## Datos que hoy viven solo en el navegador (prototipo de la consola)

Hay que llevarlos al backend para que sobrevivan entre dispositivos y personas:

- **Oficinas por app**: `FloorCfg.appId` y `FloorCfg.env` (ambiente propio de cada oficina). Clave local `cb.office.cfg.v2.<companyId>`.
- **Logo de cada app**: se sube al crear la app (Conexión → Apps → Nueva app) y se guarda como imagen reducida (PNG, máx. 512 px) en `cb.logo.v1.<companyId>:<appId>`. Necesita un campo `logo` por app (subida de archivo + URL).
- **Skills por app** (`skillIds`), **reglas por skill** (`confirm`, `readOnly`, `extra`) y **posición de las skills en el lienzo** (`skillPos`): hoy en el store local de `appgraph`.
- La oficina muestra las skills y reglas de su app en modo solo lectura; se editan en Conexión.
