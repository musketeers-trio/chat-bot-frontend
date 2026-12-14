# chat-bot-frontend

Frontend prototype of the chatbot: an animated assistant character ("Musk") you can talk to by text or voice. Next.js 16 (App Router), React 19, Tailwind 4. No UI libraries: the character and effects are CSS + a single animation loop.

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
| `NEXT_PUBLIC_API_URL` | Backend base URL. Empty = mock replies. |
| `ELEVENLABS_API_KEY` | Neural voice (server-side only). Needs "Text to speech" and "Voices: read". |
| `ELEVENLABS_VOICE_ID` | Optional default voice. Free plans can't use library voices via API; the app falls back to an account voice. |
| `OPENAI_API_KEY` | Alternative voice provider (`gpt-4o-mini-tts`, announced shutdown 2027-01-06). |

Without any voice key the browser's voice is used.

## What's inside

- `/` chat: text and hands-free voice mode, streaming replies, suggestions, local history (localStorage), light/dark.
- `/personalizar` studio: name, texts, suggested questions, accent color, header style, character shape/color/accessory, speaking style, voice, "Hola Musk" wake word.
- `src/components/character` the character (eyes follow the pointer, mouth follows the real audio level, moods).
- `src/lib/api.ts` backend client following the team API standard (`/api/v1`, `{ data, meta }` / `{ error, meta }`). Chat paths are confirmed (backend `docs/frontend-integration.md`): the browser calls this app's `/api/chat` (start a run), `/api/chat/runs/:id/events` (SSE), `.../approvals` and `.../cancel`, which forward to `/api/v1/conversations/:id/messages` and `/api/v1/runs/:id/...` with the server-side key.
- Run events, approvals, cancel and history: `src/lib/run-events.ts` (pure reducer), `run-stream.ts` (transport with `Last-Event-ID` resume), `history.ts`. `npm test` runs their tests (`node --test`).
- `src/app/api/tts` prototype voice proxy (keeps provider keys on the server). Production voice should move to the backend.

## Auth (Auth.js / NextAuth v5)

- The session is an **encrypted, signed `httpOnly` cookie** (`src/auth.ts`, route `src/app/api/auth/[...nextauth]`). Nothing about the session is kept in `localStorage`, and page scripts cannot read or edit it.
- `AUTH_SECRET` is **required** (`openssl rand -base64 32`). Different per environment, never committed. Put it in `.env.local` and in Vercel → Environment Variables.
- `src/proxy.ts` (Next 16's replacement for `middleware.ts`) sends visitors without a valid cookie to `/login` before the page loads. `RequireSession` adds the role and company-status rules in the UI.
- With `NEXT_PUBLIC_API_URL`, `authorize` calls `POST /api/v1/auth/login` on the backend and keeps `{email, company, role}` in the cookie. Without it, a local demo stand-in is used (not security).
- This is only identity. The backend must still check session, role and tenant status on every API call.

## Notes

- Settings and history are stored per browser. Shared or per-company settings need backend storage.
- The wake word uses the browser's speech recognition (in Chrome, audio is processed by Google). It is opt-in and shows an indicator while listening.

## Manual script: approvals, reject, cancel

Needs the backend with a bot whose skill has `confirm` (see backend `docs/company-onboarding.md` §9.7), and `BACKEND_URL` / `BACKEND_API_KEY` set. Run `npm run dev`, sign in.

1. Ask for something that uses the skill. Expect a status line, then a card "Necesito tu confirmación" with the skill and its data. Nothing runs yet (backend log shows no skill call).
2. **Approve**: the card goes away, "Listo: <skill>" appears and the answer streams in the same turn.
3. Repeat and **Reject**: the line reads "No se pudo: <skill>" and the assistant answers that it was not done.
4. Repeat, then press **Stop** (card open, or mid-answer): the turn ends with "Respuesta detenida" and the partial text is kept. `GET /runs/:id` shows `cancelled`.
5. Start a long answer and switch conversations or reload: the run is NOT cancelled (`GET /runs/:id` keeps going); reopen the thread to see the answer.
6. Break the company's LLM key: expect "…el proveedor de IA rechazó su clave. Avisa al administrador". Lower the run limit: expect the limit message.
