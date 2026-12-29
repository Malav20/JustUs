import type { Metadata } from "next";
import { CallKeeper } from "@/components/call/CallKeeper";
import "./globals.css";

export const metadata: Metadata = {
  title: "JustUS ❤️ • Strawberry & Lion's Private World",
  description: "Movie nights, games and a video call that stays with you, crafted with love for Strawberry (Rutwa) & Lion (Malav). Forever our favorite dates.",
  applicationName: "JustUS • Malav & Rutwa",
  authors: [{ name: "Malav & Rutwa" }],
  keywords: ["JustUS", "Strawberry and Lion", "Rutwa and Malav", "Watch Party", "Games for Two", "Movie Nights", "Video Call"],
  openGraph: {
    title: "JustUS ❤️ • Strawberry & Lion's Private World",
    description: "Where Princess & her Mango watch movies, play games and talk face to face, from wherever they are.",
    siteName: "JustUS • Malav & Rutwa",
    type: "website",
  },
  icons: {
    icon: "/favicon.png",
    shortcut: "/favicon.png",
    apple: "/logo.png",
  },
  twitter: {
    card: "summary_large_image",
    title: "JustUS ❤️ • Strawberry & Lion's Private World",
    description: "Where Princess & her Mango watch movies, play games and talk face to face, from wherever they are.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#090A12] text-slate-100 antialiased selection:bg-rose-500 selection:text-white">
        {children}
        <CallKeeper />
      </body>
    </html>
  );
}
