"use client";

import dynamic from "next/dynamic";

// The 3D code is large and needs a browser, so it loads only here
const CatGame = dynamic(() => import("@/components/cats/CatGame"), {
  ssr: false,
  loading: () => <p className="fixed inset-0 grid place-items-center text-base text-slate-300">Waking up the cats…</p>,
});

export default function CatsPage() {
  return <CatGame />;
}
