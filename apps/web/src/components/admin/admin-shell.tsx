'use client';

import { Menu } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Logo } from '@/components/shared/logo';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { LogoutButton } from '@/features/auth/logout-button';
import { fa } from '@/messages/fa';
import { AdminNav } from './admin-nav';

/** The frame of every admin page: sidebar (a drawer on phones), top bar and content. */
export function AdminShell({ userName, children }: { userName: string; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="flex min-h-dvh">
      <aside className="bg-card sticky top-0 hidden h-dvh w-52 shrink-0 overflow-y-auto border-e p-4 md:block">
        <div className="mb-6 px-1"><Logo /></div>
        <AdminNav />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-card flex h-14 items-center gap-2 border-b px-4">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label={fa.common.actions.openMenu}>
                <Menu aria-hidden />
              </Button>
            </SheetTrigger>
            {/* "left" is the start side in the shadcn code, which is the right side in Persian. */}
            <SheetContent side="left" className="w-64">
              <SheetHeader>
                <SheetTitle><Logo /></SheetTitle>
                <SheetDescription className="sr-only">{fa.common.adminPanel}</SheetDescription>
              </SheetHeader>
              <div className="px-4">
                <AdminNav onNavigate={() => setMenuOpen(false)} />
              </div>
            </SheetContent>
          </Sheet>
          <span className="text-muted-foreground hidden text-sm sm:inline">{fa.common.adminPanel}</span>
          <div className="ms-auto flex min-w-0 items-center gap-2 text-sm">
            <bdi className="truncate">{userName}</bdi>
            <LogoutButton />
          </div>
        </header>
        <main className="flex-1 space-y-5 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
