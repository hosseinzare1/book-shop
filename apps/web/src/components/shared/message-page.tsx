import Link from 'next/link';
import { Button } from '@/components/ui/button';

/** A full page with one message and one link. */
export function MessagePage({
  title,
  description,
  link,
}: {
  title: string;
  description: string;
  link: { href: string; label: string };
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="font-display text-3xl font-extrabold md:text-4xl">{title}</h1>
      <p className="text-muted-foreground">{description}</p>
      <Button asChild>
        <Link href={link.href} prefetch={false}>{link.label}</Link>
      </Button>
    </main>
  );
}
