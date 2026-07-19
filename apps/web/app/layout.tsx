import './globals.css';
import type { Metadata } from 'next';
import Link from 'next/link';
import { RoleSwitcher } from '../components/RoleSwitcher';

export const metadata: Metadata = {
  title: 'PV Platform — Case Review',
  description: 'Pharmacovigilance case review dashboard',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
            <div className="flex items-center gap-6">
              <Link href="/cases" className="text-lg font-bold text-brand-700">
                🛡️ PV Platform
              </Link>
              <nav className="flex gap-4 text-sm font-medium text-slate-600">
                <Link href="/cases" className="hover:text-brand-700">
                  Cases
                </Link>
                <Link href="/signals" className="hover:text-brand-700">
                  Signals
                </Link>
              </nav>
            </div>
            <RoleSwitcher />
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
        <footer className="mx-auto max-w-6xl px-4 py-8 text-center text-xs text-slate-400">
          Reference architecture — not a validated GxP system. Regulatory submission is human-gated.
        </footer>
      </body>
    </html>
  );
}
