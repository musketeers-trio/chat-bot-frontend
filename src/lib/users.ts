"use client";

/** DEMO stand-in (this copy has no backend): the demo accounts keep no password, so this only checks the form. */
export type Outcome<T = undefined> = { ok: true; data: T } | { ok: false; message: string };

export async function changeMyPassword(current: string, next: string): Promise<Outcome> {
  await new Promise((r) => setTimeout(r, 600));
  if (!current) return { ok: false, message: "La contraseña actual no es correcta." };
  if (next.length < 8 || next.length > 128) return { ok: false, message: "La contraseña necesita entre 8 y 128 caracteres." };
  return { ok: true, data: undefined };
}
