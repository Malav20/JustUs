"use client";

import dynamic from "next/dynamic";

// The 3D code is large and needs a browser, so it loads only here
const DriveGame = dynamic(() => import("@/components/drive/DriveGame"), {
  ssr: false,
  loading: () => <p className="fixed inset-0 grid place-items-center text-base text-slate-300">Opening the garage…</p>,
});

export default function DrivePage() {
  return <DriveGame />;
}
