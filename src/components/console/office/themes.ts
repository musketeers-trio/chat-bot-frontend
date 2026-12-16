import type { Env } from "@/lib/assistants";

/** Colors of each scenery: the plate, the furniture, the pool and the café. The props are in OfficeScene. */
export type Theme = {
  base: string;
  stud: string;
  desk: string;
  leg: string;
  chair: string;
  /** The blocks of the floors below, when one floor is shown on top of a tower */
  tower: string;
  /** A layer of earth under the plate */
  under?: string;
  pool: string;
  poolRim: string;
  /** The water glows (the moon's pool) */
  glow?: boolean;
  counter: string;
  awning: string;
};

export const THEME: Record<Env, Theme> = {
  coworking: { base: "#d9bf98", stud: "#e5cfae", desk: "#f7f3ea", leg: "#6b4a2b", chair: "#2d9c8f", tower: "#bfa57e", pool: "#5bc8f5", poolRim: "#f1e8d6", counter: "#b0743c", awning: "#2d9c8f" },
  loft: { base: "#9b8f84", stud: "#aca095", desk: "#3a2f28", leg: "#1f1a17", chair: "#e0703a", tower: "#7d7268", pool: "#4fb6e8", poolRim: "#d8cfc4", counter: "#7a4f26", awning: "#e0703a" },
  parque: { base: "#6fc25a", stud: "#82d46d", desk: "#c99a62", leg: "#7a4f26", chair: "#3f8f4a", tower: "#8a5a2b", under: "#8a5a2b", pool: "#4aa3df", poolRim: "#d9d3c4", counter: "#a8743c", awning: "#e05a3a" },
  oficina: { base: "#8d96a6", stud: "#9ea7b6", desk: "#f3f5f9", leg: "#4b5563", chair: "#2f3a4d", tower: "#6f7888", pool: "#5bc8f5", poolRim: "#e6eaf0", counter: "#b0743c", awning: "#2d6cdf" },
  campo: { base: "#5cb94a", stud: "#72cd5c", desk: "#cf9457", leg: "#7a4f26", chair: "#7a4f26", tower: "#8a5a2b", under: "#8a5a2b", pool: "#4aa3df", poolRim: "#9aa0a8", counter: "#a8743c", awning: "#c2392b" },
  espacio: { base: "#3d4468", stud: "#4d5680", desk: "#c7d0e6", leg: "#4b5563", chair: "#6d28d9", tower: "#2d3350", pool: "#b45cff", poolRim: "#475569", glow: true, counter: "#7c3aed", awning: "#06b6d4" },
  playa: { base: "#ecd58f", stud: "#f4e3a8", desk: "#d6a85c", leg: "#8a5a2b", chair: "#2d9cdb", tower: "#cdb36d", pool: "#22b8cf", poolRim: "#f7ecc4", counter: "#c8914a", awning: "#ef4444" },
  nieve: { base: "#dbe9f5", stud: "#eef6fd", desk: "#b98a5a", leg: "#6b4a2b", chair: "#b4421a", tower: "#b9cfe2", pool: "#38d9c4", poolRim: "#cfe3f1", counter: "#9a5a2b", awning: "#b91c1c" },
  selva: { base: "#2f8a45", stud: "#3ea657", desk: "#a87a45", leg: "#5b3a1e", chair: "#14532d", tower: "#6b4a2b", under: "#6b4a2b", pool: "#2dd4bf", poolRim: "#8b8f7a", counter: "#a8743c", awning: "#16a34a" },
  desierto: { base: "#e8c882", stud: "#f1d79a", desk: "#c98d55", leg: "#7a4f26", chair: "#b4501a", tower: "#c9a560", pool: "#38bdf8", poolRim: "#a3865a", counter: "#b0743c", awning: "#dc2626" },
  navidad: { base: "#e8f1fa", stud: "#ffffff", desk: "#b98a5a", leg: "#6b4a2b", chair: "#b91c1c", tower: "#bcd0e4", pool: "#a5f3fc", poolRim: "#ffffff", counter: "#9a5a2b", awning: "#dc2626" },
  mar: { base: "#3a9cc2", stud: "#52b5dc", desk: "#f5e6c8", leg: "#8a6a3b", chair: "#0e7490", tower: "#2b7fa3", pool: "#a78bfa", poolRim: "#cfe9f2", glow: true, counter: "#b0743c", awning: "#f472b6" },
  castillo: { base: "#9aa3b2", stud: "#b0b8c6", desk: "#8a5a2b", leg: "#4a3018", chair: "#7c1d1d", tower: "#7a8393", pool: "#3b82f6", poolRim: "#6b7280", counter: "#7a4f26", awning: "#7c3aed" },
  neon: { base: "#241d45", stud: "#3a2f6b", desk: "#312a5c", leg: "#0f0c24", chair: "#d946ef", tower: "#1a1535", pool: "#22d3ee", poolRim: "#6d28d9", glow: true, counter: "#4c1d95", awning: "#ec4899" },
  dulces: { base: "#f6a5c0", stud: "#ffc2d6", desk: "#fff1f5", leg: "#e86a92", chair: "#7dd3fc", tower: "#e684a6", pool: "#ff7aa8", poolRim: "#fff1f6", counter: "#fbcfe8", awning: "#f472b6" },
};
