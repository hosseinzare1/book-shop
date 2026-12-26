import type { ReactNode } from 'react';

/** A card with an optional title. Also the frame for the loading and error states of a page without a table. */
export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="bg-card space-y-3 rounded-lg border p-4">
      {title && <h2 className="font-bold">{title}</h2>}
      {children}
    </section>
  );
}
