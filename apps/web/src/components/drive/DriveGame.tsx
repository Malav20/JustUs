"use client";
import { useEffect, useRef } from "react";
import { startDrive } from "@/drive/engine";
export default function DriveGame() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { let gone=false, stop=()=>{}; startDrive(canvas.current!, { id: "0aaa", name: "x", choice: { car: (new URLSearchParams(location.search).get("car") || "porsche") as "porsche", paint: "isle-of-man" }, settings: { help: "sport", isManual: false, view: "behind" }, isTouch: false, isPhone: false, volume: 0, onProgress() {} }).then((d)=>{ if(gone) d.dispose(); else stop=()=>d.dispose(); }); return ()=>{gone=true;stop();}; }, []);
  return <div className="fixed inset-0"><canvas ref={canvas} className="h-full w-full touch-none" /></div>;
}
