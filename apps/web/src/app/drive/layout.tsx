import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Drive 🏁 JustUS",
  description: "Drive and race together, in a 911 Turbo S or an M4 Competition.",
  // Opened from the Home Screen of an iPhone or iPad, it fills the whole screen
  manifest: "/drive/app.webmanifest",
  icons: { icon: "/drive/icon-192.png", apple: "/drive/icon-180.png" },
  appleWebApp: { capable: true, title: "Drive", statusBarStyle: "black-translucent" },
};

// Fingers steer here, so they must not zoom the page
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: "cover", themeColor: "#0b0d12" };

export default function DriveLayout({ children }: { children: React.ReactNode }) {
  return children;
}
