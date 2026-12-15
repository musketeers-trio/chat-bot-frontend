# Contrato: entrar con Google

El frontend ya está listo. Falta **un endpoint** en el backend. Hasta que exista, el botón de Google no se muestra (se enciende solo cuando `AUTH_GOOGLE_ID` y `AUTH_GOOGLE_SECRET` están en el entorno), y si alguien llegara a usarlo ve "Entrar con Google aún no está disponible".

## Cómo funciona

1. La persona elige "Continuar con Google". Google verifica su correo y el frontend (servidor) exige `email_verified = true`.
2. El servidor del frontend llama al backend con la API key (igual que `/auth/login`). El navegador nunca ve la key.
3. El backend responde quién es esa persona. El frontend guarda esa identidad en su cookie cifrada (`id`, `company`, `role`), igual que con contraseña.

## Endpoint

`POST /api/v1/auth/google` (Bearer `API_KEY`, sin `X-User-Id`)

```json
{ "email": "ana@acme.co", "name": "Ana Pérez" }
```

El correo ya viene **verificado por Google**. Solo se debe aceptar con la API key del servidor del frontend; nunca desde un navegador.

### Respuesta 200 (misma forma que `/auth/login`)

```json
{ "data": { "user": { "id": "…", "email": "ana@acme.co", "role": "company" },
            "company": { "name": "Acme" } }, "meta": { "request_id": "…" } }
```

### Reglas que decide el backend

- **Usuario existente** con ese correo: devolverlo tal cual (rol incluido). No cambia su contraseña.
- **Correo desconocido**: crear la empresa en estado **pendiente** y su usuario admin **sin contraseña** (como `/auth/register`), nombre de empresa = `name` o, si falta, el dominio del correo. Así "Registrarme con Google" y "Continuar con Google" hacen lo mismo. Si prefieren no crear cuentas por aquí, respondan 404 y el frontend mostrará "aún no está disponible".
- **Idempotente por correo**: el frontend puede llamarlo dos veces seguidas en un mismo inicio de sesión (validar y emitir la sesión). No debe duplicar empresas.
- **Cuenta suspendida o rechazada**: mismo trato que en `/auth/login`. 401/403 → el frontend muestra "Esa cuenta no tiene acceso".
- Un usuario creado así tiene `password` nulo: `/auth/login` con contraseña debe responder 401 (no 500). Puede poner una desde "Cambiar contraseña" solo si está definido el flujo.
- Dejar entrada en el registro de actividad ("entró con Google").
- Rate limit: 429.

### Códigos que entiende el frontend

| Código | Resultado en pantalla |
| --- | --- |
| 200 | sesión iniciada |
| 401 / 403 | "Esa cuenta no tiene acceso" |
| 404 / 501 | "Entrar con Google aún no está disponible" |
| otro | "No pudimos entrar con Google" |

## Para activarlo (cuando el endpoint exista)

1. En Google Cloud Console, crear un cliente OAuth (tipo web). Redirect URI: `https://<dominio-del-frontend>/api/auth/callback/google`.
2. En Vercel, variables de entorno: `AUTH_GOOGLE_ID` y `AUTH_GOOGLE_SECRET`. **Usar un secreto nuevo**: el anterior se compartió en un chat y debe rotarse.
3. Redeploy. El botón aparece solo.
