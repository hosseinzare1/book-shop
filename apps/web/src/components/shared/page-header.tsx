import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

type PageHeaderProps = {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** The list this page belongs to. */
  back?: { href: string; label: string };
};

/** Title of an admin or account page. Put buttons such as "New book" in `actions`. */
export function PageHeader({ title, description, actions, back }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="text-muted-foreground hover:text-foreground mb-1 inline-flex min-h-8 items-center gap-1 text-sm font-semibold hover:underline">
            <ChevronRight className="size-4" aria-hidden />
            {back.label}
          </Link>
        )}
        <h1 className="font-display text-2xl font-extrabold md:text-3xl">{title}</h1>
        {description && <p className="text-muted-foreground mt-1 text-sm break-words">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
