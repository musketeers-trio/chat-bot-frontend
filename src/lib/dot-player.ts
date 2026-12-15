"use client";

import type { EmotionId } from "./avatars";
import { splitEmotions } from "./emotion-tags";
import { speak } from "./speech";
import { startTalkingEnvelope } from "./voice-level";

export type PlayEvents = {
  onEmotion: (e: EmotionId) => void;
  /** Text revealed so far, without tags */
  onText: (shown: string) => void;
  onSpeaking: (v: boolean) => void;
};

/**
 * Plays a reply the way a Dot does: piece by piece, switching the face at each tag. With voice it
 * speaks each piece (ElevenLabs when the server has it, the browser's voice otherwise) and the
 * text appears in step with the audio; without voice it types the text and still moves the
 * avatar's mouth and body as if it were talking. Tags are never shown or spoken.
 */
export function playReply(raw: string, voice: boolean, ev: PlayEvents) {
  let stopped = false;
  let current: { cancel: () => void } | null = null;
  const segs = splitEmotions(raw);

  const promise = (async () => {
    ev.onSpeaking(true);
    let done = "";
    try {
      for (const s of segs) {
        if (stopped) break;
        if (s.emotion) ev.onEmotion(s.emotion);
        const base = done ? done + " " : "";
        if (voice) {
          const h = speak(s.text, { onProgress: (f) => ev.onText(base + s.text.slice(0, Math.ceil(s.text.length * f))) });
          current = h;
          await h.promise;
        } else {
          const env = startTalkingEnvelope();
          current = { cancel: () => env.stop() };
          for (let i = 1; i <= s.text.length && !stopped; i++) {
            ev.onText(base + s.text.slice(0, i));
            if (s.text[i - 1] === " ") env.pulse();
            await new Promise((r) => setTimeout(r, 42));
          }
          env.stop();
        }
        if (stopped) break;
        done = base + s.text;
        ev.onText(done);
      }
    } finally {
      current = null;
      ev.onSpeaking(false);
    }
  })();

  return {
    promise,
    cancel: () => {
      stopped = true;
      current?.cancel();
    },
  };
}
