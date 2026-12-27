import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: "Paw Island 🐾 JustUS" };

// Fingers move the camera here, so they must not zoom the page
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: "cover", themeColor: "#7fc3ea" };

export default function CatsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
