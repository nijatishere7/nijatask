import type { ReactNode } from 'react';
import { ClipboardList } from 'lucide-react';
import { panelClass } from './ui';
import { Wordmark } from './Wordmark';

/** Shared frame for single-card pages such as sign-in and join */
export function AuthCard({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-ground text-ink flex flex-col items-center justify-center gap-5 sm:gap-6 p-4 safe-x">
      <div className="flex items-center gap-2.5 sm:gap-3">
        <ClipboardList className="size-8 sm:size-10 text-primary-ink" aria-hidden />
        <Wordmark className="text-3xl sm:text-4xl" />
      </div>
      <main className={`w-full max-w-md p-5 sm:p-8 ${panelClass}`}>
        <div className="mb-5 sm:mb-6">
          <h1 className="text-xl sm:text-2xl font-bold tracking-[-0.02em]">{title}</h1>
          {subtitle && <p className="text-sm text-muted mt-1.5">{subtitle}</p>}
        </div>
        {children}
      </main>
    </div>
  );
}
