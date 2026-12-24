import type { Metadata, Viewport } from "next";
import "./globals.css";
import { GAME } from "../lib/config";

export const metadata: Metadata = {
  title: GAME.name,
  description: "Found a home in the colonies of the ring above Elysium (Heliopolis, Astropolis, Neapolis, Kallipolis, Thalassa) and earn Montra's top tokens: MONTRA, EACCAT, BLOB, CHAMELEON and LiquidV. Launched on Montra.",
  twitter: { card: "summary", ...(GAME.xHandle ? { site: GAME.xHandle } : {}) },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#14252d",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        {/* Apply the saved theme (day by default) before anything paints. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('resonance.theme');document.documentElement.dataset.theme=t==='dark'?'dark':'light'}catch(e){document.documentElement.dataset.theme='light'}",
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
