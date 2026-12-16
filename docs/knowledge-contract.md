# Conocimiento de marca (BETA): contrato de API

Estado: propuesta del frontend para el equipo de backend. El frontend ya implementa el flujo completo con
datos locales y aprendizaje simulado (`src/lib/knowledge.ts`); al conectar estos endpoints, ese módulo
cambia de fuente sin tocar las pantallas.

Sigue el estándar de la API (ADR 0009): rutas bajo `/api/v1`, éxito `{ data, meta }`, error `{ error, meta }`.

## Qué hace

Una empresa conecta fuentes (sitio web, CRM, documentos, Drive o Notion). El backend las lee, extrae un
**perfil de marca** (propuesta de valor, público, tono, mensajes clave, qué evitar) y genera **sugerencias**
(reglas, respuestas, contenidos). El perfil se inyecta en el prompt del asistente para que Maker hable como la
empresa. El super admin activa la beta por empresa.

## Acceso

| Quién | Puede |
| --- | --- |
| Empresa aprobada con la beta activa | Ver y gestionar solo sus fuentes, su perfil y sus sugerencias |
| Empresa sin la beta | `403 feature_disabled` en todo `/knowledge` |
| Super admin | Activar o desactivar la beta y ver el resumen de todas las empresas |

El tenant sale siempre de la sesión, nunca del cuerpo de la petición.

## Modelos

```jsonc
// Source
{
  "id": "src_9x2",
  "kind": "web" | "crm" | "docs" | "drive",
  "label": "acme.co",              // URL, proveedor o nombre de archivo(s)
  "provider": "hubspot" | "salesforce" | "pipedrive" | "google_drive" | "notion" | null,
  "status": "queued" | "learning" | "ready" | "error",
  "progress": 0.43,                // 0..1 mientras status = learning
  "items": 35,                     // páginas, registros o archivos leídos
  "error": null | { "code": "unreachable", "message": "No pudimos abrir acme.co" },
  "created_at": "2026-12-13T19:20:00Z",
  "learned_at": "2026-12-13T19:20:07Z" | null
}

// Profile
{
  "value_prop": "string",
  "audience": "string",
  "tone": ["Cercano", "Claro"],
  "messages": ["string"],
  "avoid": ["string"],
  "reviewed": false,               // true cuando la empresa lo corrigió o confirmó
  "updated_at": "ISO-8601",
  "sources": ["src_9x2"]           // de qué fuentes salió
}

// Suggestion
{
  "id": "sug_1",
  "kind": "regla" | "respuesta" | "contenido",
  "title": "string",
  "body": "string",
  "rule": "string" | null,         // solo kind = regla: la línea que se agrega a las reglas
  "from": "web" | "crm" | "docs" | "drive",
  "status": "new" | "applied" | "dismissed",
  "created_at": "ISO-8601"
}
```

## Empresa

| Método y ruta | Uso |
| --- | --- |
| `GET /api/v1/knowledge` | `{ enabled, sources[], profile \| null, suggestions[] }` (solo `status = new`) |
| `POST /api/v1/knowledge/sources` | Sitio web: `{ "kind": "web", "url": "https://acme.co" }` → `201 Source` con `status: queued` |
| `POST /api/v1/knowledge/sources/upload` | Documentos: `multipart/form-data`, campo `files[]` (pdf, pptx, key, docx, txt, md; máx. 20 MB c/u) → `201 Source` |
| `GET /api/v1/knowledge/oauth/{provider}/start` | CRM, Drive o Notion: `{ "url": "https://…" }` para redirigir al permiso del proveedor (solo lectura) |
| `GET /api/v1/knowledge/oauth/{provider}/callback` | Lo llama el proveedor; crea la Source y redirige a `/empresa/conocimiento` |
| `POST /api/v1/knowledge/sources/{id}/relearn` | Vuelve a leer la fuente |
| `DELETE /api/v1/knowledge/sources/{id}` | Quita la fuente y borra lo que se guardó de ella; revoca el token OAuth |
| `PATCH /api/v1/knowledge/profile` | La empresa corrige campos: `{ "value_prop": "…" }` → `Profile` con `reviewed: true` |
| `POST /api/v1/knowledge/suggestions/{id}/apply` | Aplica. Si `kind = regla`, agrega `rule` a `rules.extra` de la empresa (sin duplicar) |
| `POST /api/v1/knowledge/suggestions/{id}/dismiss` | Descarta |

Progreso: el frontend consulta `GET /api/v1/knowledge` cada 2 s mientras alguna fuente esté en
`queued` o `learning` (o el backend puede ofrecer SSE en `GET /api/v1/knowledge/events`).

## Super admin

| Método y ruta | Uso |
| --- | --- |
| `GET /api/v1/admin/knowledge` | Por empresa activa: `{ company_id, company_name, enabled, sources: { web, crm, docs, drive }, learning, profile_ready, updated_at }` |
| `PATCH /api/v1/admin/companies/{id}/features` | `{ "knowledge_beta": true }`. Apagarla oculta la sección pero no borra datos |

## Errores

| Código | HTTP | Cuándo |
| --- | --- | --- |
| `feature_disabled` | 403 | La empresa no tiene la beta |
| `invalid_url` | 422 | URL mal formada o no pública |
| `unreachable` | 200 en la Source (`status: error`) | El sitio no respondió o bloquea la lectura (robots.txt) |
| `file_type` / `file_too_large` | 422 | Archivo no admitido o mayor al límite |
| `oauth_denied` | redirect con `?error=oauth_denied` | La persona canceló el permiso |

## Seguridad y privacidad

- **Aislamiento:** fuentes, perfiles y embeddings llevan `tenant_id` y nunca se mezclan entre empresas (regla global de la plataforma).
- **OAuth:** solo lectura, tokens cifrados en reposo, revocados al quitar la fuente.
- **CRM:** se aprenden patrones (temas frecuentes, lenguaje), nunca datos personales de contactos. No se guardan nombres, correos ni teléfonos de clientes.
- **Sitios web:** respetar `robots.txt`, límite de páginas por fuente y de profundidad.
- **Archivos:** se borran los originales tras extraer el texto (o a los 30 días como máximo).
- **Logs:** no registrar el contenido leído, solo metadatos (fuente, páginas, duración, errores).

## Uso en el chat

Al responder, el backend agrega al prompt del sistema un bloque con el perfil (`value_prop`, `audience`,
`tone`, `messages`, `avoid`), después de las reglas globales y antes de las reglas de la empresa. Si
`reviewed = false`, se usa igual pero conviene avisar a la empresa en su panel. Una sugerencia aplicada
de tipo `respuesta` o `contenido` se guarda como conocimiento recuperable (RAG) de esa empresa.
