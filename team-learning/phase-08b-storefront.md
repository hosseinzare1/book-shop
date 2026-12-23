# Phase 8b — The shop opens: from browsing to a paid order

> Read [the Phase 8a note](phase-08-frontend.md) first. It explains the BFF, cookies and tokens. Account pages (order list, tracking, profile) follow in Phase 8c.

## What we built

A visitor can now buy a book on the website, without Swagger:

**Home → search and filters → book page → cart → login or registration → address and test card → confirmation**

Registration was not in the original plan. We added it because the only ready-made account is the admin's, so a new visitor could look at books but never buy one.

## Three ideas worth understanding

### 1. The address bar remembers

Search for "harry", tick "in stock only" and go to page 2. All of it is in the address: `/books?q=harry&inStock=true&page=2`. That is why refresh, the back button and a link sent to a friend all show the same list. We call this **URL state**.

### 2. The cart is a shopping list, not a price list

The cart is saved in your browser (`localStorage`), so it survives a refresh and the login. It contains only *which* books and *how many*. Titles, prices and stock are asked again every time. An old cart can therefore never show an old price. The price you pay is decided by Order Service, never by the browser.

### 3. Never charge twice

Imagine you press "pay" and the internet drops. Did the shop get your order? Pressing again could buy everything twice. So each order carries a unique ticket number, the **idempotency key**. If the same ticket arrives twice, Order Service returns the first order instead of making a second one.

| What happened | What the page does |
|---|---|
| Card declined | Keeps your order. You choose another card and pay **the same** order. |
| You change the address or cart after that | Starts a new order. The old one took no money and holds no stock. |
| No answer at all | Locks the form and offers "check the result again", with the same ticket. |

One limit: the page forgets the ticket when you reload it. If the answer was lost, press "check the result again" before you reload.

## See it working

```bash
make up
```

1. Open <http://localhost:8000> in Chrome, Edge or Firefox. Search for a book, filter, open one and add it to the cart.
2. Go to the cart, change the quantity and continue. You are sent to the login page. Choose registration and create an account with an invented email.
3. You are back at the checkout and the cart is still full. Fill in the address. Persian digits work too.
4. Choose the card that is declined and pay. Read the message.
5. Choose the successful card and pay again. The confirmation page opens.
6. Open Mailpit at <http://localhost:8025>. You find a welcome email, one about the failed payment and one for the confirmed order.

A robot can do the same in a few seconds:

```bash
pnpm install
make e2e-web
```

This is a **smoke test**: it opens a real browser and checks only that the most important path works. If it breaks, nobody can buy, whatever the other tests say. GitHub runs it on every pull request that can change the running system.

## What to check when reviewing the PR

- Refresh on a filtered catalog page. Is it the same list?
- Put a book in the cart, log in, look again. Is it still there?
- After a declined card and a good card: is there one order or two? In Phase 8c you will see this in the order list. Until then the smoke test checks it.
- Is any English error text visible? Are all prices in Toman?
- Make the window narrow (375 px). Nothing should scroll sideways.

## A mistake we found by running it

The "in stock only" box flipped back for a moment after each click, because it waited for the address bar to change first. All unit tests were green. The robot in the real browser refused to continue, and it was right.

## A prompt to try

> Build the ticket purchase page of a cinema website: choose seats, log in, pay with a test card. The selection must survive the login. List every way the payment request can end, including "no answer", and say for each one whether a second click may create a second booking. Show me that list before you write code. Then write a test for each row and one browser test for the whole purchase.
