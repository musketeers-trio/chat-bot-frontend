# chat-bot-frontend

Frontend prototype of the chatbot: an animated assistant character ("Maker") you can talk to by text or voice. Next.js 16 (App Router), React 19, Tailwind 4. No UI libraries: the character and effects are CSS + a single animation loop.

The backend lives in [`musketeers-trio/chat-bot`](https://github.com/musketeers-trio/chat-bot). Until it is connected, replies come from a local mock.

## Run it

```bash
npm install
cp .env.example .env.local   # optional, see below
npm run dev                  # http://localhost:3000
```

Use Chrome or Edge for voice (speech recognition and the glass lens effect).

## Environment

| Variable | Purpose |
| --- | --- |
| `AUTH_SECRET` | **Required.** Encrypts the session cookie (`openssl rand -base64 32`). |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Optional "Continuar con Google". |
| `NEXT_PUBLIC_API_URL` | Backend base URL. Empty = mock replies and demo login. |
| `AVATAR_IMAGE_MODEL` | Optional. Image-editing model for "Generar con IA" in Avatares (default `gpt-image-1`). Uses `OPENAI_API_KEY`; each face is a paid generation. |
| `DOT_PREVIEW_MODEL` | Model for the test chat in the Dots panel (default `gpt-4o-mini`; uses `OPENAI_API_KEY`). Without a key the panel shows a demo reply. |
| `ELEVENLABS_TTS_MODEL` | ElevenLabs model (`ELEVENLABS_MODEL` is the older name). |
| `ELEVENLABS_API_KEY` | Neural voice (server-side only). Needs "Text to speech" and "Voices: read". |
| `ELEVENLABS_VOICE_ID` | Optional default voice. Free plans can't use library voices via API; the app falls back to an account voice. |
| `OPENAI_API_KEY` | Alternative voice provider (`gpt-4o-mini-tts`, announced shutdown 2027-01-06). |

Without any voice key the browser's voice is used.

## What's inside

- `/` chat: text and hands-free voice mode, streaming replies, suggestions, local history (localStorage), light/dark.
- `/login`, `/registro`: Auth.js sign-in (email + password, optional Google). Roles: `super` and `company`.
- `/empresa/...` company console: profile, assistants and the 3D **office** (`console/office`), **team and roles**, **Dots** (embeddable helpers with allowed sites), **avatars** (catalog or uploaded prototypes, with emotions), brand knowledge (beta), integrations, flows, skills, API logs, activity, support, change password.
- `/admin/...` super-admin console: companies (create one already approved), per-company **Oficina** and **Gestión** (team, Dots, avatars), activity, knowledge beta per company.
- `/personalizar` studio: name, texts, suggested questions, accent color, header style, character shape/color/accessory, speaking style, voice, "Hola Maker" wake word.
- `src/components/character` the character (eyes follow the pointer, mouth follows the real audio level, moods).
- `src/lib/api.ts` backend client following the team API standard (`/api/v1`, `{ data, meta }` / `{ error, meta }`). **TODO:** confirm the chat endpoint path with the backend team.
- `src/app/api/tts` prototype voice proxy (keeps provider keys on the server). Production voice should move to the backend.

## Backend status

Most console features are simulated in the browser (`localStorage`) until the backend exists. `docs/backend-pending.md` lists every endpoint the frontend expects; `docs/knowledge-contract.md` defines the brand-knowledge API.

## Auth (Auth.js / NextAuth v5)

- The session is an **encrypted, signed `httpOnly` cookie** (`src/auth.ts`, route `src/app/api/auth/[...nextauth]`). Nothing about the session is kept in `localStorage`, and page scripts cannot read or edit it.
- `AUTH_SECRET` is **required** (`openssl rand -base64 32`). Different per environment, never committed. Put it in `.env.local` and in Vercel → Environment Variables.
- `src/proxy.ts` (Next 16's replacement for `middleware.ts`) sends visitors without a valid cookie to `/login` before the page loads. `RequireSession` adds the role and company-status rules in the UI.
- With `NEXT_PUBLIC_API_URL`, `authorize` calls `POST /api/v1/auth/login` on the backend and keeps `{email, company, role}` in the cookie. Without it, a local demo stand-in is used (not security).
- This is only identity. The backend must still check session, role and tenant status on every API call.

## Notes

- Settings and history are stored per browser. Shared or per-company settings need backend storage.
- The wake word uses the browser's speech recognition (in Chrome, audio is processed by Google). It is opt-in and shows an indicator while listening.
