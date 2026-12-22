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
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-muted-foreground">{description}</p>
      <Button asChild>
        <Link href={link.href} prefetch={false}>{link.label}</Link>
      </Button>
    </main>
  );
}
