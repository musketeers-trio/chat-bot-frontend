"use client";

import { useMemo, useSyncExternalStore } from "react";

/**
 * The company's logo, kept in this browser for now (a backend field would replace it).
 * Stored as a small data URL so it can be drawn on the building's sign.
 */
const KEY = "cb.logo.v1.";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const read = (id: string): string => {
  try {
    return localStorage.getItem(KEY + id) ?? "";
  } catch {
    return "";
  }
};

export function useCompanyLogo(companyId: string): string {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => read(companyId),
    () => "",
  );
}

export const MAX_LOGO_BYTES = 4 * 1024 * 1024;

/** Shrinks the picture to at most 512px on its long side and saves it. Resolves with an error message, or null when it worked. */
export function saveCompanyLogo(companyId: string, file: File): Promise<string | null> {
  return new Promise((resolve) => {
    if (!/^image\/(png|jpe?g|webp|svg\+xml)$/.test(file.type)) return resolve("Usa una imagen PNG, JPG, WebP o SVG.");
    if (file.size > MAX_LOGO_BYTES) return resolve("La imagen pesa más de 4 MB. Prueba con una más liviana.");
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 512 / Math.max(img.width || 1, img.height || 1));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round((img.width || 512) * k));
      c.height = Math.max(1, Math.round((img.height || 512) * k));
      c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      try {
        localStorage.setItem(KEY + companyId, c.toDataURL("image/png"));
        emit();
        resolve(null);
      } catch {
        resolve("No se pudo guardar el logo en este navegador.");
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve("No pudimos leer esa imagen.");
    };
    img.src = url;
  });
}

export function removeCompanyLogo(companyId: string) {
  try {
    localStorage.removeItem(KEY + companyId);
  } catch {}
  emit();
}

/** Where one app's logo lives. */
export const appLogoId = (companyId: string, appId: string) => `${companyId}:${appId}`;

/** The logos of several apps at once ("" when an app has none), in the same order as `ids`. */
export function useLogos(ids: string[]): string[] {
  const joined = JSON.stringify(ids);
  const snap = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify((JSON.parse(joined) as string[]).map((id) => (id ? read(id) : ""))),
    () => "[]",
  );
  return useMemo(() => JSON.parse(snap) as string[], [snap]);
}
