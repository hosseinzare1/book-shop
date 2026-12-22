import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { UsersList } from '@/features/admin-users/users-list';
import type { User } from '@/lib/api/types';
import { problemMessages } from '@/messages/fa/errors';

/** A small stand-in for the Next.js router: it reads the address bar, like the real one. */
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  const listeners = new Set<() => void>();
  const pushState = window.history.pushState.bind(window.history);
  window.history.pushState = (...args) => {
    pushState(...args);
    listeners.forEach((listener) => listener());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    usePathname: () => window.location.pathname,
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)),
  };
});

const user = (id: string, role: User['role']): User => ({
  id,
  role,
  email: `${id}@example.com`,
  fullName: `Name ${id}`,
  phone: '+989121234567',
  createdAt: '2026-12-22T10:00:00.000Z',
  updatedAt: '2026-12-22T10:00:00.000Z',
});

const requests: Request[] = [];
let saraRole: User['role'];
let roleResponse: () => Response;

beforeEach(() => {
  requests.length = 0;
  saraRole = 'customer';
  roleResponse = () => {
    saraRole = 'admin';
    return Response.json(user('sara', 'admin'));
  };
  window.history.replaceState(null, '', '/admin/users?page=2');
  vi.stubGlobal('fetch', async (request: Request) => {
    requests.push(request);
    if (request.method === 'PATCH') return roleResponse();
    return Response.json({ items: [user('me', 'admin'), user('sara', saraRole)], page: 2, limit: 20, total: 45 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const renderPage = () => render(<UsersList currentUserId="me" />, { wrapper: Providers });
const lastUrl = () => new URL(requests.at(-1)!.url);

it('loads the page from the URL, and a search goes back to page 1', async () => {
  renderPage();
  expect(await screen.findByText('sara@example.com')).toBeInTheDocument();
  expect(lastUrl().pathname + lastUrl().search).toBe('/bff/api/admin/users?page=2&limit=20');
  expect(screen.getAllByText('۱ دی ۱۴۰۵')).toHaveLength(2);

  await userEvent.type(screen.getByRole('searchbox'), 'sara');
  await waitFor(() => expect(window.location.search).toBe('?q=sara'));
  await waitFor(() => expect(lastUrl().search).toBe('?q=sara&page=1&limit=20'));

  await userEvent.click(screen.getByRole('button', { name: 'بعدی' }));
  expect(window.location.search).toBe('?q=sara&page=3');
});

it('changes a role after confirmation and reloads the list', async () => {
  renderPage();
  const row = (await screen.findByText('sara@example.com')).closest('tr')!;
  // Your own row has no button.
  expect(within(screen.getByText('me@example.com').closest('tr')!).queryByRole('button')).toBeNull();

  await userEvent.click(within(row).getByRole('button', { name: 'مدیر کردن' }));
  expect(requests).toHaveLength(1);

  // The dialog must never offer the opposite change after the list refreshes.
  let offeredOpposite = false;
  const observer = new MutationObserver(() => {
    const dialog = screen.queryByRole('alertdialog');
    if (dialog && within(dialog).queryByText('برداشتن نقش مدیر')) offeredOpposite = true;
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'مدیر کردن' }));

  expect(await screen.findByText('نقش کاربر تغییر کرد.')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  observer.disconnect();
  expect(offeredOpposite).toBe(false);
  expect(within(row).getByRole('button', { name: 'برداشتن نقش مدیر' })).toBeInTheDocument();
  expect(requests[1]!.method).toBe('PATCH');
  expect(new URL(requests[1]!.url).pathname).toBe('/bff/api/admin/users/sara/role');
  expect(await requests[1]!.clone().json()).toEqual({ role: 'admin' });
  expect(requests[2]!.method).toBe('GET');
});

it('shows the Persian message when the API refuses', async () => {
  roleResponse = () =>
    Response.json({ type: 'https://bookshop.example/problems/cannot-change-own-role', title: 'No', status: 409 }, { status: 409 });
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: 'مدیر کردن' }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'مدیر کردن' }));
  expect(await screen.findByText(problemMessages['cannot-change-own-role']!)).toBeInTheDocument();
});
