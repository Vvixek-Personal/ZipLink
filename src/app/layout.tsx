import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./ziplink.css";
import "./globals.css";

const description =
  "Safely extract ZIP archives into unlisted, expiring share pages with browsable files and a deterministic context.md.";

export const metadata: Metadata = {
  title: "ZipLink — Secure file sharing",
  description,
  openGraph: {
    title: "ZipLink — Secure file sharing",
    description,
    type: "website",
  },
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#f7f8fc",
};

const themeScript = `(function () {
  try {
    var saved = localStorage.getItem('ziplink-theme');
    var mode = saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'light';
    var isDark = mode === 'dark' || (mode === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', isDark);
  } catch (e) {}
})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;450;500;550;600;650;700&family=JetBrains+Mono:wght@400;500&family=Manrope:wght@400;500;600;650;700;750;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
