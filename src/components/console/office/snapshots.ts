"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Look } from "@/lib/assistants";

/**
 * Portraits of the block figures. One hidden 3D scene (AvatarFactory) draws each look once and hands back a small
 * picture, so a list of twenty assistants costs one WebGL context, not twenty.
 */

export type Job = { key: string; look: Look; initial: string };

const done = new Map<string, string>();
const queue: Job[] = [];
const asked = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
let factories = 0;

export const keyOf = (look: Look, initial: string) => JSON.stringify([look, initial]);

/** The factory registers while it is on screen; without one, nothing is queued and the flat drawing stays. */
export function registerFactory() {
  factories++;
  emit();
  return () => {
    factories--;
    emit();
  };
}
export const nextJob = (): Job | undefined => queue[0];
export function finishJob(key: string, url: string) {
  done.set(key, url);
  const i = queue.findIndex((j) => j.key === key);
  if (i >= 0) queue.splice(i, 1);
  emit();
}
export const subscribeJobs = subscribe;

export function useSnapshot(look: Look, initial: string): string | null {
  const key = keyOf(look, initial);
  const src = useSyncExternalStore(
    subscribe,
    () => done.get(key) ?? null,
    () => null,
  );
  const ready = useSyncExternalStore(
    subscribe,
    () => factories > 0,
    () => false,
  );
  useEffect(() => {
    if (!ready || done.has(key) || asked.has(key)) return;
    asked.add(key);
    queue.push({ key, look, initial });
    emit();
  }, [ready, key, look, initial]);
  return src;
}
