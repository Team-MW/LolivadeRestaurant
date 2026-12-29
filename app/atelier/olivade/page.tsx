"use client";
import { useEffect, useRef } from "react";
import { mountSetLab } from "@/scene/set-lab";
import { createOlivadeSet } from "@/scene/sets/olivade";

export default function Page() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => mountSetLab(ref.current!, createOlivadeSet), []);
  return <canvas ref={ref} style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh" }} />;
}
