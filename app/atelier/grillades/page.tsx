"use client";
import { useEffect, useRef } from "react";
import { mountSetLab } from "@/scene/set-lab";
import { createGrilladesSet } from "@/scene/sets/grillades";

export default function Page() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => mountSetLab(ref.current!, createGrilladesSet), []);
  return <canvas ref={ref} style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh" }} />;
}
