"use client";
import { useEffect, useRef } from "react";

export default function Atelier() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let stop: (() => void) | undefined;
    import("@/scene/lab").then((m) => {
      if (ref.current) stop = m.mountLab(ref.current);
    });
    return () => stop?.();
  }, []);
  return <canvas ref={ref} style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh" }} />;
}
