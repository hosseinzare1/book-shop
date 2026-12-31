import type { ReactNode } from 'react';

/** A card with an optional title. Also the frame for the loading and error states of a page without a table. */
export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="bg-card space-y-4 rounded-2xl border p-5 md:p-6">
      {title && <h2 className="font-display text-xl font-bold">{title}</h2>}
      {children}
    </section>
  );
}
