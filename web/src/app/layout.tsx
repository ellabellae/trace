import type { Metadata } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { Logo } from "@/components/logo";
import { NavTabs } from "@/components/nav-tabs";
import { ROLE_LABEL } from "@/lib/rules";
import { currentSession } from "@/lib/session";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Trace",
  description: "A shared workspace for a pharmaceutical site's deviations.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await currentSession();
  return (
    <html lang="en" className={`${inter.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        {session && (
          <header className="border-b border-line bg-surface print:border-0">
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-5 gap-y-2 px-5 py-2">
              <Link href="/" className="flex items-center gap-2 text-base font-semibold tracking-tight">
                <Logo />
                Trace
              </Link>
              <span className="rounded border border-dashed border-muted/60 px-1.5 py-0.5 text-xs text-muted">Simulated site</span>
              <NavTabs />
              <form action={signOut} className="ml-auto flex items-center gap-3 text-sm print:hidden">
                <span>
                  <span className="font-medium">{session.person.name}</span>
                  <span className="text-muted">, {ROLE_LABEL[session.role]}</span>
                </span>
                <button type="submit" className="rounded border border-line px-2 py-0.5 text-muted hover:bg-paper hover:text-ink">
                  Switch person
                </button>
              </form>
            </div>
          </header>
        )}
        <main className="mx-auto max-w-[1600px] px-5 py-5">{children}</main>
      </body>
    </html>
  );
}
