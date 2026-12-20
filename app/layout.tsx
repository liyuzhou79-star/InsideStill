import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Special Elite (Apache 2.0), self-hosted: builds kept failing on flaky
// fetches to fonts.gstatic.com, and bundling kills that dependency for
// Vercel too.
const specialElite = localFont({
  src: "./fonts/SpecialElite.woff2",
  variable: "--font-elite",
  weight: "400",
  display: "swap",
  // Turbopack dev fails decompressing this woff2 when computing the
  // size-adjusted fallback ("get_font_fallbacks ... compression error").
  // Skip it and declare fallbacks by hand — it's a decorative font.
  adjustFontFallback: false,
  fallback: ["Courier New", "monospace"],
});

export const metadata: Metadata = {
  // Absolute base so og:image/twitter:image resolve for social scrapers.
  title: "老屋惊魂（测试版）",
  description: "第一人称老屋恐怖逃脱测试版：找武器、躲藏、逃出去。",
  applicationName: "老屋惊魂",
  authors: [{ name: "Profexor (upstream, MIT)" }],
  creator: "Profexor",
  keywords: ["恐怖游戏", "逃脱", "老屋"],
};

export const viewport: Viewport = {
  themeColor: "#0a0905",
  colorScheme: "dark",
  // Game viewport: bleed under notches in fullscreen, no pinch/double-tap
  // zoom fighting the touch controls.
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};


export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className={`${specialElite.variable} h-full antialiased`}>
      <body className="h-full overflow-hidden bg-black text-zinc-200">
        {children}
      </body>
    </html>
  );
}
