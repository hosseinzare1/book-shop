# Phase 8d — A new face for the shop

> The website worked, but it looked old and empty. This phase changed how it looks and feels, for customers and for admins. The rules behind it (orders, payments, stock) stayed the same.

## What we built

- **Home:** the first screen is a grid of colour blocks with real books, prices and all categories. Before, it was one sentence and one button.
- **Catalog:** filters for category, price and stock next to the books. On a phone they open in a drawer.
- **Book page:** large cover, clear price box, more books by the same author, similar books.
- **Buying:** a drawer shows the cart after "add to cart". The checkout has three numbered steps on one page.
- **Account:** one menu for orders, profile and messages. An order shows how far it has come.
- **Admin:** a dashboard with sales, orders waiting to be shipped, books that run out and best sellers. Orders have tabs for each status and a search.
- **Two new answers from the services:** Product Service counts sold copies, and Order Service adds up sales per day.

## Why it looked old, and how we found out

We did not start with colours. We first looked at the site as a visitor and measured it. The biggest problem was not a colour: **book covers took 1 to 5 seconds**, because they came from another website. Most of the time the shop was a page of grey boxes.

The first new design used cream paper and an elegant classic font. We built it, looked at it, and rejected it: it was still old and empty. That is normal. A design is a guess until somebody sees it on the screen, so it is cheaper to show one page early than ten pages late.

## Three ideas worth remembering

### Keep a copy close to you (a cache)

Think of a kitchen that buys bread from a bakery in another town. If it drives there for every guest, everybody waits. If it buys in the morning and keeps the bread on the shelf, only the first trip is slow.

Our web server now does this with covers. The first request fetches the picture and stores it. After that it takes about 20 milliseconds. `make warm-covers` makes all the trips before the first guest arrives.

### Show something useful while waiting

While a picture loads, you see a coloured cover with the title of the book. It also stays when a book has no picture. A visitor never sees an empty box.

### Count where it happens

Who knows how many copies were sold? Order Service has the orders, but Product Service already gets a message for every sale, because it manages the stock. So it counts there, in the same step that changes the stock. The two numbers cannot disagree. If an order is cancelled, the count goes down again.

## See it working

```bash
make up
make warm-covers   # once, about 2 minutes
```

1. Open <http://localhost:8000>. Make the window narrow and wide. Nothing should be cut off.
2. Go to a category, choose a price range, then use the back button. The filters go back too, because they are part of the address.
3. Add a book to the cart. Buy it with the "declined" test card first, then with the good one. There is still only one order.
4. Log in as admin (`ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`) and open the dashboard. The sale is in the chart and the book is in the best sellers.
5. Cancel the order and refresh the dashboard. Both numbers go down.
6. Press only the Tab and Enter keys. You can reach every button, and you always see where you are.

## What to check when reviewing the PRs

- Did any rule of the checkout change? Only the look should.
- Can you read every text on every colour block?
- Does a page work on a phone, with a very long English title, and with a book without a cover?
- Does the dashboard say something sensible in a shop without orders?

## How you would ask an AI to build something similar

Bad: "Make the website modern."

Better:

```text
Look at the running site on desktop and phone and tell me what makes it look old,
with measurements. Then propose one direction with colours, fonts and a plan in
steps. Build the home page first and show it to me before you change other pages.
Don't change the payment logic. After each step run the tests and look at the result
at 375, 768 and 1280 pixels.
```

Say what must **not** change, ask for one page first, and ask for proof.
