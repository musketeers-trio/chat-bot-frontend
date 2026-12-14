"use client";

import { OrthographicCamera } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Figure } from "./Minifig";
import { finishJob, nextJob, registerFactory, subscribeJobs, type Job } from "./snapshots";

/** Draws the job at the front of the queue and, one frame later, saves the picture. */
function Shooter({ job }: { job: Job | undefined }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const ready = useRef(false);
  // The figure is swapped by the 3D side a moment after this one; draw it, wait, draw again, and only then take the picture.
  useEffect(() => {
    ready.current = false;
    if (!job) return;
    const t1 = window.setTimeout(() => invalidate(), 80);
    const t2 = window.setTimeout(() => {
      ready.current = true;
      invalidate();
    }, 220);
    return () => (window.clearTimeout(t1), window.clearTimeout(t2));
  }, [job, invalidate]);
  useFrame(() => {
    if (!job || !ready.current) return;
    ready.current = false;
    finishJob(job.key, gl.domElement.toDataURL("image/png"));
  });
  return null;
}

/** A hidden scene, mounted once, that photographs each look in the same light and pose as the office. */
export default function AvatarFactory() {
  useEffect(() => registerFactory(), []);
  const job = useSyncExternalStore(subscribeJobs, nextJob, () => undefined);
  return (
    <div aria-hidden style={{ position: "fixed", left: -9999, top: 0, width: 192, height: 192, pointerEvents: "none" }}>
      <Canvas orthographic dpr={2} frameloop="demand" gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }}>
        <OrthographicCamera makeDefault position={[0, 1.38, 6]} zoom={215} near={0.1} far={30} onUpdate={(c) => c.lookAt(0, 1.38, 0)} />
        <ambientLight intensity={1.15} />
        <directionalLight position={[3, 6, 5]} intensity={1.6} />
        <Shooter job={job} />
        {job && (
          <group key={job.key} rotation={[0, 0.45, 0]}>
            <Figure L={job.look} initial={job.initial} />
          </group>
        )}
      </Canvas>
    </div>
  );
}
