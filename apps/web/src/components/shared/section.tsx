import type { ReactNode } from 'react';

/** A card with an optional title. Also the frame for the loading and error states of a page without a table. */
export function Section({ title, actions, children }: { title?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-card min-w-0 space-y-5 rounded-3xl p-5 md:p-7">
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="font-display text-xl font-extrabold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
