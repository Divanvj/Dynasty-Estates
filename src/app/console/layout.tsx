import type { Metadata } from "next";
import localFont from "next/font/local";

import ConsoleShell from "./_components/console-shell";
import "./aurora.css";

export const metadata: Metadata = {
  title: "Developer console",
  robots: { index: false, follow: false },
};

// The console's own fonts (Aurora Glass, design 2026-12-04), self-hosted
// variable fonts (./fonts/README.md). Loaded here only, so the public site
// keeps its font and does not download these.
const display = localFont({ src: "./fonts/sora.woff2", weight: "300 700", display: "swap", variable: "--font-display" });
const ui = localFont({ src: "./fonts/plus-jakarta-sans.woff2", weight: "400 700", display: "swap", variable: "--font-ui" });
const code = localFont({ src: "./fonts/jetbrains-mono.woff2", weight: "400 600", display: "swap", variable: "--font-code" });

/**
 * The developer console. Access is decided server-side on every API call
 * (src/lib/server/console-auth.ts); the shell only mirrors that answer.
 */
export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return <ConsoleShell fontClassName={`${display.variable} ${ui.variable} ${code.variable}`}>{children}</ConsoleShell>;
}
