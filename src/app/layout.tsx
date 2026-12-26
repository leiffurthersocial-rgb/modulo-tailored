import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { getProfile } from "@/lib/data/site";

export const metadata: Metadata = {
  title: { default: "modulo: tailored", template: "%s, modulo: tailored" },
  description: "Clothes on a body built from my own measurements.",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false, noimageindex: true } },
};
export const viewport: Viewport = { themeColor: "#dfe4e6" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const { profile } = getProfile();
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-tape focus:p-3">Skip to content</a>
        <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-4 sm:px-8">
          <Link href="/" className="whitespace-nowrap text-[1.05rem] font-semibold tracking-tight [font-stretch:115%] sm:text-lg sm:[font-stretch:125%]">modulo: tailored</Link>
          <nav className="flex gap-3.5 text-[0.95rem] sm:gap-5">
            <Link href="/" className="underline-offset-4 hover:underline">Closet</Link>
            <Link href="/compare" className="underline-offset-4 hover:underline">Compare</Link>
            <Link href="/profile" className="underline-offset-4 hover:underline">Profile</Link>
          </nav>
        </header>
        {profile.isExample && (
          <p className="bg-tape px-4 py-2 text-sm sm:px-8">
            These are example measurements. Put yours in <code className="font-sans font-semibold">data/profile.json</code> to see your own fit.
          </p>
        )}
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
