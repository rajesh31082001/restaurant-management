import type { ReactNode } from 'react';

export function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <div className="mx-auto min-h-screen max-w-2xl pb-28">{children}</div>
    </div>
  );
}
