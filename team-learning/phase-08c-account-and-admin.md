# Phase 8c — My account and the last admin pages

> Read [the Phase 8b note](phase-08b-storefront.md) first. It explains the checkout and why an order must never be paid twice.

## What we built

Until now the shop forgot you after the purchase. The emails already had a "follow your order" link, but the page behind it did not exist. Now a customer has four pages, in the menu next to their name:

| Page | What you can do |
|---|---|
| My orders (`/orders`) | see all your orders |
| One order (`/orders/…`) | see the books, the address and every step with its time; pay again after a failed payment; cancel |
| My profile (`/profile`) | change your name, phone and password; keep up to 10 addresses |
| My messages (`/notifications`) | see which emails and SMS the shop sent you |

At the checkout you can now choose a saved address instead of typing it again.

The admin panel got its last two sections:

| Page | What an admin can do |
|---|---|
| Notifications (`/admin/notifications`) | find every email and SMS, see why one failed, send a failed one again |
| Payments (`/admin/payments`) | switch the payment simulator, for example to "always fail", and back to normal with one click |

Then we compared all five admin sections, side by side, and removed the differences.

## Four ideas worth understanding

### 1. A link in an email is a promise

Notification Service writes `/orders/<number>` into each email. The website must have a page at exactly that address, today and next year, because nobody can change an email that was already sent. Two programs that never call each other still share a small contract: an address.

You are often logged out when you click such a link. The website sends you to the login page and **remembers where you wanted to go**. Without that, you would log in and land on the home page, looking for your order.

### 2. "Not found" instead of "forbidden"

Open the order of another customer, and the page says "not found". It does not say "this belongs to someone else". That answer would already tell a stranger that the order exists. Order Service makes this decision, not the website. A hidden button is no protection, because anybody can call an API directly.

### 3. After every answer, ask again

You press "pay again" and it fails. Is the order still waiting for a payment? Usually yes. But perhaps somebody else bought the last copy in the meantime, and the order is now rejected. Or your first click had worked, and only the answer was lost.

The page does not guess. After each answer, good or bad, it loads the order again and shows what Order Service saved.

### 4. "Accepted" is not "done"

When an admin sends an email again, Notification Service answers at once: "I will try". It does not wait for the mail server. That is polite, but the page does not know the result yet. So it asks again every three seconds until the answer is there, and then it stops. Asking forever would only create useless traffic.

## See it working

### As a customer

```bash
make up
```

The website is on <http://localhost:8000>. If your `.env` has another `GATEWAY_PORT`, use that number.

1. Register with an invented email, put a book in the cart and pay with the card that is **declined**.
2. Log out. Open Mailpit at <http://localhost:8025> and find the email about the failed payment.
3. Click its button. You are asked to log in, and then you see that order, not the home page.
4. Choose the successful card and pay again. The new steps appear in the timeline.
5. Open "my orders" in the menu next to your name. There is **one** order, not two.
6. Cancel the order. The timeline shows it, and the payment status says that the money was returned.
7. Log in as another customer (a private window is easiest) and open the same address. You see "not found".

`make e2e-web` does the same in a few seconds.

### As an admin

Log in with the admin account from the [README](../README.md).

1. Open Payments and choose "always fail" (همیشه ناموفق). The box at the top turns red.
2. Buy a book as a customer, in a private window, with the **successful** card. It is refused anyway.
3. Open Orders and filter by failed payment. The order is there.
4. Go back to Payments and click "back to normal". Then pay the order again as the customer. It works.
5. To see a failed email, run `docker compose pause mailpit`, register a new customer and wait about three minutes. Then run `docker compose unpause mailpit`, open Notifications, filter by failed (ارسال نشد) and send it again.

Always go back to "normal" at the end. The simulator changes payments for everybody.

## What to check when reviewing the PR

- Is there still one order after paying again?
- Copy the address of an order, log out and open it. Do you come back to it after the login?
- Change your password. Are you still logged in? Does the old password stop working?
- Save an address, then go to the checkout. Can you choose it?
- Is it always clear which mode the simulator is in?
- After a resend, does the status change without a reload?
- Make the window narrow (375 px). Only the tables may scroll sideways, not the page.

## Mistakes we found by looking

A wrong phone number on the profile page showed an English error from a library. The same field at the checkout was correct. The difference: on the profile the phone may be empty, and that small extra rule brought its own message. A test that expects the exact Persian sentence found it.

The new notifications table looked fine on a laptop. On a phone, one column became so narrow that each letter had its own line, and the page was 17,000 pixels long. No unit test can see that. Opening the page at 375 px can.

## A prompt to try

> Build the "my bookings" page of a cinema website. The confirmation email links to it, and the visitor may be logged out when they click. List everything the page can show: my booking, someone else's booking, a wrong address, a failed payment, a cancelled booking. Say for each one what the visitor sees and which service decides it. Show me the list before you write code.
