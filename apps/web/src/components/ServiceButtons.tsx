"use client";

import { SERVICES } from "@/lib/party";

export function ServiceButtons({ onOpen }: { onOpen: (url: string) => void }) {
  return (
    <div className="space-y-3">
      {SERVICES.map((service) => (
        <button
          key={service.id}
          onClick={() => onOpen(service.url)}
          className="w-full min-h-[84px] flex items-center gap-4 px-5 rounded-2xl bg-[#12141F] hover:bg-[#1A1D2C] active:bg-[#1A1D2C] border border-white/15 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300"
        >
          <span
            className="w-12 h-12 shrink-0 rounded-xl flex items-center justify-center"
            style={{ backgroundColor: service.color }}
          >
            <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white" aria-hidden="true">
              <path d="M7 4.5v15l12.5-7.5z" />
            </svg>
          </span>
          <span className="text-xl font-bold text-white">{service.name}</span>
        </button>
      ))}
    </div>
  );
}
