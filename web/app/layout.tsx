import type { Metadata, Viewport } from "next";
import "./globals.css";
import { GAME } from "../lib/config";

export const metadata: Metadata = {
  title: GAME.name,
  description: "Build a tower in RESONANCE, a city on Sonic (Velocity, Echo, Harmonic, Pulse, Frequency), and earn your district's token from every trade of $RESONANCE. Launched on Bullshot.",
  twitter: { card: "summary", ...(GAME.xHandle ? { site: GAME.xHandle } : {}) },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#05070d",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        {/* Apply the saved theme (night by default) before anything paints. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('resonance.theme');document.documentElement.dataset.theme=t==='light'?'light':'dark'}catch(e){document.documentElement.dataset.theme='dark'}",
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;600;700&family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
