import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { ShopFooter } from '@/components/shop/shop-footer';
import { ShopHeader } from '@/components/shop/shop-header';
import { useCart } from '@/features/cart/cart-store';
import { Home } from '@/features/catalog/home';
import { fa } from '@/messages/fa';
import { book, problem } from './shop-data';

vi.mock('next/navigation', () => ({
  usePathname: () => '/books',
  useSearchParams: () => new URLSearchParams('q=dune'),
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}));
// The real one needs the router of a running Next.js app.
vi.mock('next/form', () => ({ default: (props: React.ComponentProps<'form'>) => <form {...props} /> }));

const t = fa.shop;
let requests: URL[];
let books: (url: URL) => Response;

beforeEach(() => {
  requests = [];
  books = (url) => Response.json({ items: [book(url.searchParams.get('category') ?? 'new')], page: 1, limit: 12, total: 1 });
  vi.stubGlobal('fetch', vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    requests.push(url);
    if (!url.pathname.endsWith('/categories')) return books(url);
    return Response.json({
      items: [
        { slug: 'fantasy', name: 'فانتزی', bookCount: 38 },
        { slug: 'empty', name: 'خالی', bookCount: 0 },
        { slug: 'history', name: 'تاریخ', bookCount: 5 },
      ],
    });
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  useCart.getState().clear();
});

it('shows new books, every category that has books, and one book in full', async () => {
  render(<Home />, { wrapper: Providers });
  expect(screen.getByRole('heading', { level: 1, name: t.home.title })).toBeInTheDocument();
  const shelf = await screen.findByRole('region', { name: t.home.newest });
  expect(await within(shelf).findByRole('link', { name: /Book new/ })).toHaveAttribute('href', '/books/new');
  expect(within(shelf).getByRole('link', { name: /دیدن همه/ })).toHaveAttribute('href', '/books');
  const categories = await screen.findByRole('navigation', { name: t.home.categories });
  expect(await within(categories).findByRole('link', { name: /۳۸ کتاب/ })).toHaveAttribute('href', '/books?category=fantasy');
  expect(within(categories).queryByText('خالی')).not.toBeInTheDocument();
  expect(await screen.findByRole('link', { name: t.home.spotlightLink })).toHaveAttribute('href', '/books/fantasy');
  expect(screen.getByRole('link', { name: new RegExp(t.home.budgetTile + '.*۱۰۰٬۰۰۰') })).toHaveAttribute('href', '/books?sort=price_asc');
  // The colour blocks and the sections below share their books, so each list is loaded once.
  const lists = requests.filter((url) => url.pathname.endsWith('/books')).map((url) => url.search);
  expect(new Set(lists).size).toBe(lists.length);
});

it('shows best sellers only when something was sold', async () => {
  const { unmount } = render(<Home />, { wrapper: Providers });
  await screen.findByRole('region', { name: t.home.newest });
  await waitFor(() => expect(requests.some((url) => url.searchParams.get('sort') === 'bestselling')).toBe(true));
  expect(screen.queryByRole('region', { name: t.home.bestSellers })).not.toBeInTheDocument();
  unmount();

  books = () => Response.json({ items: [{ ...book('sold'), soldCount: 3 }, book('unsold')], page: 1, limit: 12, total: 2 });
  render(<Home />, { wrapper: Providers });
  const shelf = within(await screen.findByRole('region', { name: t.home.bestSellers }));
  expect(shelf.getByRole('link', { name: /Book sold/ })).toBeInTheDocument();
  expect(shelf.queryByRole('link', { name: /Book unsold/ })).not.toBeInTheDocument();
});

it('changes the books with the category buttons and adds one to the cart from its card', async () => {
  render(<Home />, { wrapper: Providers });
  const explore = within(await screen.findByRole('region', { name: t.home.explore }));
  expect(await explore.findByRole('link', { name: /Book fantasy/ })).toBeInTheDocument();
  await userEvent.click(explore.getByRole('button', { name: 'تاریخ' }));
  expect(explore.getByRole('button', { name: 'تاریخ' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(await explore.findByRole('button', { name: t.book.quickAdd('Book history') }));
  expect(useCart.getState().items).toEqual([{ bookId: 'history', quantity: 1 }]);
});

it('lists the authors once for screen readers and keyboards, although they are drawn twice', async () => {
  books = () =>
    Response.json({
      items: ['A', 'B', 'C', 'D', 'E'].map((name) => ({ ...book(name), authors: [`Author ${name}`] })),
      page: 1, limit: 12, total: 5,
    });
  render(<Home />, { wrapper: Providers });
  const authors = within(await screen.findByRole('region', { name: t.home.authors }));
  expect(authors.getAllByRole('link')).toHaveLength(5);
  expect(authors.getByRole('link', { name: 'Author A' })).toHaveAttribute('href', '/books?q=Author%20A');
});

it('hides an empty shelf and offers a retry for a failed one', async () => {
  books = (url) =>
    url.searchParams.get('sort') === 'newest'
      ? Response.json({ items: [], page: 1, limit: 12, total: 0 })
      : problem('validation-error', 422);
  render(<Home />, { wrapper: Providers });
  expect((await screen.findAllByRole('button', { name: fa.common.actions.retry })).length).toBeGreaterThan(0);
  await waitFor(() => expect(screen.queryByRole('region', { name: t.home.newest })).not.toBeInTheDocument());
});

it('header of a visitor: search text, login that comes back, cart count and categories', async () => {
  useCart.getState().setQuantity('a', 3);
  render(<ShopHeader user={null} />, { wrapper: Providers });
  expect(screen.getByRole('searchbox')).toHaveValue('dune');
  expect(screen.getByRole('link', { name: t.header.login })).toHaveAttribute('href', '/login?next=%2Fbooks%3Fq%3Ddune');
  expect(screen.getByRole('link', { name: t.header.cart('۳') })).toHaveAttribute('href', '/cart');
  await userEvent.click(screen.getByRole('button', { name: t.home.categories }));
  expect(await screen.findByRole('menuitem', { name: 'فانتزی' })).toHaveAttribute('href', '/books?category=fantasy');
});

it('header of an admin: account pages, admin panel and logout, also in the phone menu', async () => {
  render(<ShopHeader user={{ name: 'Sara', isAdmin: true }} />, { wrapper: Providers });
  await userEvent.click(screen.getByRole('button', { name: new RegExp(fa.account.menu) }));
  expect(screen.getByRole('menuitem', { name: fa.common.adminPanel })).toHaveAttribute('href', '/admin');
  expect(screen.getByRole('menuitem', { name: fa.account.orders.title })).toHaveAttribute('href', '/orders');
  expect(screen.getByRole('menuitem', { name: fa.common.actions.logout })).toBeInTheDocument();
  await userEvent.keyboard('{Escape}');

  await userEvent.click(screen.getByRole('button', { name: fa.common.actions.openMenu }));
  const menu = within(await screen.findByRole('dialog'));
  expect(menu.getByRole('link', { name: fa.common.adminPanel })).toHaveAttribute('href', '/admin');
  expect(menu.queryByRole('link', { name: t.header.login })).not.toBeInTheDocument();
  // jsdom cannot open pages, so stop the click there.
  const link = menu.getByRole('link', { name: t.header.books });
  link.addEventListener('click', (event) => event.preventDefault());
  await userEvent.click(link);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('footer links to the categories and names the source of the book data', async () => {
  render(<ShopFooter />, { wrapper: Providers });
  expect(await screen.findByRole('link', { name: 'تاریخ' })).toHaveAttribute('href', '/books?category=history');
  expect(screen.getByText(t.footer)).toBeInTheDocument();
});
