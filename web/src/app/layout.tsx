import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { SeatSwitcher } from "@/components/seat-switcher";
import { currentSeat, seatPerson } from "@/lib/seat";
import { getSite } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Trace",
  description: "A workspace for investigating pharmaceutical manufacturing deviations.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [{ seat }, investigator, qa, site] = await Promise.all([
    currentSeat(),
    seatPerson("investigator"),
    seatPerson("qa"),
    getSite(),
  ]);
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <header className="border-b border-line bg-surface">
          <div className="mx-auto flex max-w-7xl items-center gap-4 px-6 py-2.5">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              Trace
            </Link>
            <span className="rounded border border-dashed border-muted/60 px-1.5 py-0.5 text-xs text-muted">
              Simulated site{site.placeholder ? ", placeholder records" : ""}
            </span>
            <div className="ml-auto">
              <SeatSwitcher seat={seat} people={{ investigator, qa }} />
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
