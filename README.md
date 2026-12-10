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
- `src/lib/api.ts` backend client following the team API standard (`/api/v1`, `{ data, meta }` / `{ error, meta }`). **TODO:** confirm the chat endpoint path with the backend team.
- `src/app/api/tts` prototype voice proxy (keeps provider keys on the server). Production voice should move to the backend.

## Notes

- Settings and history are stored per browser. Shared or per-company settings need backend storage.
- The wake word uses the browser's speech recognition (in Chrome, audio is processed by Google). It is opt-in and shows an indicator while listening.
