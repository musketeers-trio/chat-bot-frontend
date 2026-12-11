import { connection } from "next/server";
import { auth } from "@/auth";
import { DEFAULT_VOICE } from "../voice-default";

/**
 * Voices to pick from, grouped:
 * - ElevenLabs: Latin American Spanish voices from the public library (women
 *   and men), plus the account's own voices. Library voices need a paid
 *   ElevenLabs plan to be used through the API; free accounts get a flag so
 *   the UI can say so (their previews still play).
 * - OpenAI: its fixed set.
 * Empty when no provider is configured (the browser's voices are listed on
 * the client).
 */

type VoiceOption = {
  id: string;
  name: string;
  description: string;
  previewUrl: string | null;
  library?: boolean;
};
type VoiceGroup = { title: string; voices: VoiceOption[] };

const OPENAI_VOICES = [
  "marin",
  "cedar",
  "coral",
  "sage",
  "shimmer",
  "ash",
  "ballad",
  "verse",
  "alloy",
  "echo",
];
const GENDER: Record<string, string> = { female: "Mujer", male: "Hombre" };

type LibVoice = {
  voice_id: string;
  name: string;
  gender?: string;
  accent?: string;
  descriptive?: string;
  preview_url?: string | null;
};

const short = (n: string) => n.split(" - ")[0].trim();

function describe(v: {
  gender?: string;
  descriptive?: string;
  accent?: string;
}) {
  return [
    GENDER[v.gender ?? ""] ?? v.gender,
    v.accent === "latin american" ? "Latina" : v.accent,
    v.descriptive,
  ]
    .filter(Boolean)
    .join(" · ");
}

export async function GET() {
  await connection(); // read env + provider at request time, never at build
  const meta = { request_id: null };
  if (!(await auth())?.user?.id) {
    return Response.json({ error: { code: "unauthenticated", message: "Inicia sesión para continuar." }, meta }, { status: 401 });
  }
  const key = process.env.ELEVENLABS_API_KEY;

  if (key) {
    const get = (url: string) =>
      fetch(url, { headers: { "xi-api-key": key }, cache: "no-store" }).catch(
        () => null,
      );
    const lib = (gender: string) =>
      get(
        `https://api.elevenlabs.io/v1/shared-voices?language=es&accent=latin%20american&gender=${gender}&page_size=12`,
      );

    const [female, male, own, sub] = await Promise.all([
      lib("female"),
      lib("male"),
      get("https://api.elevenlabs.io/v2/voices?page_size=50&sort=name"),
      get("https://api.elevenlabs.io/v1/user/subscription"),
    ]);

    if (own && (own.status === 401 || own.status === 403)) {
      return Response.json(
        {
          error: {
            code: "voices_forbidden",
            message:
              "La clave no tiene permiso para leer voces (Voces: lectura).",
          },
          meta,
        },
        { status: 502 },
      );
    }

    const libVoices = async (r: Response | null): Promise<LibVoice[]> =>
      r?.ok ? (((await r.json()) as { voices?: LibVoice[] }).voices ?? []) : [];
    const [f, m] = await Promise.all([libVoices(female), libVoices(male)]);

    // women and men interleaved, Gaby first
    const latin: VoiceOption[] = [
      {
        id: DEFAULT_VOICE,
        name: "Gaby",
        description: "Mujer · Latina · conversacional",
        previewUrl: null,
        library: true,
      },
    ];
    for (let i = 0; i < Math.max(f.length, m.length); i++) {
      for (const v of [f[i], m[i]]) {
        if (v && v.voice_id !== DEFAULT_VOICE)
          latin.push({
            id: v.voice_id,
            name: short(v.name),
            description: describe(v),
            previewUrl: v.preview_url ?? null,
            library: true,
          });
      }
    }

    const ownJson = own?.ok
      ? ((await own.json()) as {
          voices?: {
            voice_id: string;
            name: string;
            preview_url?: string | null;
            labels?: Record<string, string>;
          }[];
        })
      : { voices: [] };
    const account: VoiceOption[] = (ownJson.voices ?? []).map((v) => ({
      id: v.voice_id,
      name: short(v.name),
      description: describe({
        gender: v.labels?.gender,
        accent: v.labels?.accent,
        descriptive: v.labels?.descriptive,
      }),
      previewUrl: v.preview_url ?? null,
    }));

    const tier = sub?.ok
      ? ((await sub.json()) as { tier?: string }).tier
      : undefined;
    const libraryNeedsPaid = tier === "free";

    // Free plans can't use library voices over the API: only list voices that work
    const groups: VoiceGroup[] = libraryNeedsPaid
      ? [{ title: "Voces disponibles", voices: account }]
      : [
          { title: "Español latino", voices: latin },
          { title: "Tu cuenta", voices: account },
        ];
    return Response.json({
      data: { provider: "elevenlabs", groups, libraryNeedsPaid },
      meta,
    });
  }

  if (process.env.OPENAI_API_KEY) {
    const voices: VoiceOption[] = OPENAI_VOICES.map((v) => ({
      id: v,
      name: v[0].toUpperCase() + v.slice(1),
      description: "OpenAI",
      previewUrl: null,
    }));
    return Response.json({
      data: {
        provider: "openai",
        groups: [{ title: "OpenAI", voices }],
        libraryNeedsPaid: false,
      },
      meta,
    });
  }

  return Response.json({
    data: { provider: null, groups: [], libraryNeedsPaid: false },
    meta,
  });
}
