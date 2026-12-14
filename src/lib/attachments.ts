"use client";

import { uid, type Attachment } from "./conversations";

/**
 * Files people attach in the chat. Images are shrunk in the browser (smaller to send, and a
 * tiny preview to keep in the thread); plain-text files are read so their text can be sent;
 * other documents (PDF, Word, Excel, PowerPoint) travel as files for the backend to read.
 */

export const ACCEPT = "image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.md,.json";
export const MAX_FILES = 5;
export const MAX_BYTES = 10 * 1024 * 1024;

const TEXT_EXT = /\.(txt|md|csv|json)$/i;
const DOC_EXT = /\.(pdf|docx?|xlsx?|csv|pptx?|txt|md|json)$/i;

/** What goes to the API with the message (more than what the thread keeps). */
export type OutgoingFile = Attachment & {
  /** JPEG data URL, images only (max 1600 px) */
  data?: string;
  /** File text, for plain-text files up to 200 KB */
  text?: string;
};

export const fileSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export const fileExt = (name: string) => (name.split(".").pop() ?? "").toUpperCase().slice(0, 4);

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No pudimos abrir la imagen."));
    };
    img.src = url;
  });
}

function shrink(img: HTMLImageElement, max: number, quality: number) {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#fff"; // transparent PNGs get a white page, not black
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}

/** Checks and reads one file. Throws a friendly message when it can't be attached. */
export async function readFile(file: File): Promise<OutgoingFile> {
  if (file.size > MAX_BYTES) throw new Error(`«${file.name}» pesa más de 10 MB.`);
  const isImage = file.type.startsWith("image/");
  if (!isImage && !DOC_EXT.test(file.name)) throw new Error(`«${file.name}»: ese tipo de archivo aún no se puede adjuntar.`);
  const base: OutgoingFile = { id: uid(), kind: isImage ? "image" : "doc", name: file.name || "imagen.png", type: file.type, size: file.size };
  if (isImage) {
    const img = await loadImage(file);
    return { ...base, preview: shrink(img, 480, 0.78), data: shrink(img, 1600, 0.86) };
  }
  if (TEXT_EXT.test(file.name) && file.size <= 200 * 1024) return { ...base, text: await file.text() };
  return base;
}

/** What the thread keeps: no full image, no file text. */
export const toStored = ({ id, kind, name, type, size, preview }: OutgoingFile): Attachment => ({ id, kind, name, type, size, preview });
