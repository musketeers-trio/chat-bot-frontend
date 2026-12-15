/**
 * Costumes for the "Orbe" character: each one swaps the whole look at once
 * (body material, visor, eye shape, head pieces), like a skin.
 */
export type Costume = "liquido" | "burbuja" | "heroe" | "dino" | "mago" | "chef" | "buzo" | "sombra" | "hechicera";
export type CharacterKind = "clasico" | "orbe";

export const COSTUMES: { id: Costume; label: string; swatch: string; stage: string }[] = [
  {
    id: "liquido",
    label: "Líquido",
    swatch: "radial-gradient(circle at 35% 30%, #5a70ff, #2234ee 55%, #1422c4)",
    stage: "linear-gradient(160deg, #eef0f5, #e2e7f6 55%, #ebe6f6)",
  },
  {
    id: "burbuja",
    label: "Burbuja",
    swatch: "conic-gradient(from 200deg, #ff8fc8, #ffc27a, #7ee8ff, #9b7bff, #ff8fc8)",
    stage: "linear-gradient(160deg, #eef1fb, #dfe6f6 55%, #e9e3f7)",
  },
  {
    id: "heroe",
    label: "Héroe",
    swatch: "linear-gradient(135deg, #19e3c2 0 50%, #ff7a6b 50%)",
    stage: "linear-gradient(165deg, #8fd3ff, #a9b8ff 45%, #ffb7a1 100%)",
  },
  {
    id: "dino",
    label: "Dino",
    swatch: "radial-gradient(circle at 35% 30%, #c8f7a8, #5fcf6b 60%, #2f8f4e)",
    stage: "linear-gradient(160deg, #eaffb8, #a8efc9 50%, #7fd8d0)",
  },
  {
    id: "mago",
    label: "Mago",
    swatch: "radial-gradient(circle at 35% 30%, #a58bff, #4b2fb0 60%, #1d1250)",
    stage: "linear-gradient(170deg, #1b1a4a, #3b2a8a 50%, #7b5cd6)",
  },
  {
    id: "chef",
    label: "Chef",
    swatch: "radial-gradient(circle at 35% 30%, #fffaf2, #ffe0c2 60%, #f2b58a)",
    stage: "linear-gradient(165deg, #fff3c9, #ffd9b8 50%, #ffc0a8)",
  },
  {
    id: "buzo",
    label: "Buzo",
    swatch: "radial-gradient(circle at 35% 30%, #d9fdff, #5ed6f0 55%, #2b7fd1)",
    stage: "linear-gradient(180deg, #4fd1e8, #2a86d6 55%, #1a3f9a)",
  },
  {
    id: "sombra",
    label: "Sombra",
    swatch: "radial-gradient(circle at 35% 30%, #6a6188, #221d36 60%, #0a0912)",
    stage: "linear-gradient(170deg, #2b2540, #3d2f5c 45%, #8a4a3a 100%)",
  },
  {
    id: "hechicera",
    label: "Hechicera",
    swatch: "radial-gradient(circle at 35% 30%, #f2fffd, #7fe3d8 55%, #2a8f9e)",
    stage: "linear-gradient(165deg, #c9f6ff, #b9c8ff 50%, #f7c3ee 100%)",
  },
];
