'use client';

import { Menu } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Logo } from '@/components/shared/logo';
import { CONTENT_ID, SkipLink } from '@/components/shared/skip-link';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { LogoutButton } from '@/features/auth/logout-button';
import { fa } from '@/messages/fa';
import { AdminNav } from './admin-nav';

/** The frame of every admin page: dark sidebar (a drawer on phones and tablets), top bar and content. */
export function AdminShell({ userName, children }: { userName: string; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="flex min-h-dvh lg:p-3">
      <SkipLink />
      <aside className="bg-foreground text-background sticky top-3 hidden h-[calc(100dvh-1.5rem)] w-60 shrink-0 flex-col gap-8 overflow-y-auto rounded-3xl p-4 lg:flex">
        <div className="px-2 pt-2"><Logo /></div>
        <AdminNav />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center gap-2 px-4 lg:px-8">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="-ms-2 lg:hidden" aria-label={fa.common.actions.openMenu}>
                <Menu className="size-5" aria-hidden />
              </Button>
            </SheetTrigger>
            {/* "left" is the start side in the shadcn code, which is the right side in Persian. */}
            <SheetContent side="left" className="bg-foreground text-background w-72 gap-4 overflow-y-auto border-0 p-4">
              <SheetHeader className="p-2">
                <SheetTitle className="text-background"><Logo /></SheetTitle>
                <SheetDescription className="sr-only">{fa.common.adminPanel}</SheetDescription>
              </SheetHeader>
              <AdminNav onNavigate={() => setMenuOpen(false)} />
            </SheetContent>
          </Sheet>
          <span className="bg-highlight text-highlight-foreground rounded-full px-3 py-1 text-xs font-bold">{fa.common.adminPanel}</span>
          <div className="ms-auto flex min-w-0 items-center gap-2 text-sm">
            <bdi className="truncate font-semibold">{userName}</bdi>
            <LogoutButton />
          </div>
        </header>
        <main id={CONTENT_ID} tabIndex={-1} className="flex-1 outline-none space-y-5 px-4 pt-2 pb-10 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
