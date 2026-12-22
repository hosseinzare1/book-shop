# Phase 8 — The shop window: a website in front of the services

> This note covers **Phase 8a**: login, the admin panel frame and the Users page. Phases 8b (shop) and 8c (account pages) will add to it.

## What we built

Until now you talked to BookShop through Swagger. Now there is a website, in Persian and from right to left. An admin can log in, search the users and make someone an admin. The Books and Orders pages are empty frames that Parisa fills in Track P.

## How a web app talks to microservices

Think of a hotel with many departments: kitchen, laundry, housekeeping. Guests don't phone each department. They ask the **reception desk**, which knows whom to call and brings back one answer.

Our reception desk is a small server inside the web app. It is called a **BFF**, "backend for frontend". The browser only talks to addresses that start with `/bff`, and the BFF passes the question to User, Product, Order or Payment Service.

It has three jobs:

1. **Keep the key.** After login, User Service gives out two tokens, like key cards. The BFF keeps them away from the page.
2. **Check at the door.** It has a short list of allowed requests. If you are not an admin, an admin request stops here.
3. **Be honest when a department is closed.** If a service does not answer, you get a clear message and a retry button, not a blank page.

The service checks your key card again. Two checks are better than one if somebody makes a mistake.

## Cookies: a sealed envelope

A **cookie** is a small note that the browser stores and sends back with every request to the same site. We put the tokens in cookies with three settings:

| Setting | Meaning | Protects against |
|---|---|---|
| `httpOnly` | code on the page cannot read it: a sealed envelope | a malicious script stealing your login |
| `Secure` | sent only over an encrypted connection (your own computer is an exception) | someone listening on the network |
| `SameSite=Lax` | not sent when another website submits something to ours | another site acting in your name |

## Why you are not logged out every 15 minutes

The first token (the **access token**) works for 15 minutes. If it is stolen, it is soon useless. The second one (the **refresh token**) can be exchanged for a new pair, but only once.

When the first token has expired, the BFF makes the exchange before it answers. You notice nothing. This is a **silent refresh**. One detail took care: a page often sends several requests at the same moment. If each tried to use the single-use token, only the first would succeed and you would be logged out. So they wait for one shared exchange.

## Two languages

The services speak English and send short codes such as `isbn-taken`. The website has one list that turns each code into a Persian sentence. The same happens with prices (rials become Toman) and dates (UTC becomes the Jalali calendar in Tehran). The services never need to know Persian.

## See it working

```bash
make up
make verify
```

1. Open <http://localhost:3000/admin/users> in Chrome, Edge or Firefox. You are sent to the login page.
2. Try a wrong password and read the message. Then log in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`.
3. Search for a name, then refresh the page. The search is still there, because it is part of the address.
4. Open the developer tools (F12) → **Application** → **Cookies**. Find `bookshop_access` and look at its three settings. Delete it and refresh the page. You are still logged in: that was a silent refresh.
5. In the **Network** tab, every data request goes to `/bff/api/…`, never to port 4001.
6. Run `docker compose stop user-service` and search again. Read the error, run `docker compose start user-service` and press retry.
7. Register a customer in [User Swagger](http://localhost:4001/docs), log in with that account and open `/admin/users`.

## What to check when reviewing the PR

- Can a customer or a signed-out visitor see any admin page or admin data? Try the address directly.
- Is any English error text visible? Is any price shown in rials?
- Does a narrow window work? Only the table should scroll sideways.
- Could you copy the Users page for a new section by following the [web README](../apps/web/README.md#how-to-add-an-admin-page)?

## Mistakes we found by running it

- A wrong password reloaded the login page instead of showing a message. "Wrong password" and "session ended" both use status 401, so the page now looks at the exact error type.
- After a role change, the dialog offered the opposite change for a moment, because the list behind it had already refreshed. A second click would have undone the first.
- The build tried to copy a key file into the package. It was only the public key, but keys don't belong there, so we stopped it.

The type checker and the linter reported none of these. That is why we open the page and click.

## A prompt to try

> Build the login and one admin list page for a cinema booking site with Next.js. The browser must never see a token: keep tokens in httpOnly cookies and forward requests through a small server with a list of allowed paths. Check the admin role on the server. Explain what happens when five requests arrive just after the token expires, and write a test for it. Show me the plan first. Then log in as a customer and prove that the admin page and its data stay closed.
