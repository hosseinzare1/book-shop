# MongoDB databases

Two databases on one MongoDB 9 server (single node, no replica set), one user each with `readWrite` on its own database only. Documents use the UUID string as `_id`. Indexes are created by each service at startup. Field names are `camelCase`.

## product_db

Owner: **Product Service** (Mongoose). User `product_svc`.

<!-- diagram: schema-product-db -->
```mermaid
erDiagram
    books }o--|{ categories : "categories[] holds slugs"
    books ||--o{ reservations : "items[].bookId"

    books {
        string _id PK "UUIDv7"
        string isbn UK "ISBN-13"
        string openLibraryId "nullable"
        string title
        string slug UK
        array authors "string[]"
        string description "nullable"
        array categories "category slugs"
        string publisher "nullable"
        int publishedYear "nullable"
        string language "ISO 639-1"
        int pages "nullable"
        object price "amountMinor (rials), currency IRR"
        object stock "available, reserved"
        int soldCount "copies in committed orders"
        string coverUrl "nullable"
        date deletedAt "soft delete, nullable"
        date createdAt
        date updatedAt
    }
    categories {
        string _id PK "slug, e.g. science-fiction"
        string name "Persian, e.g. علمی‌تخیلی"
        int sortOrder
    }
    reservations {
        string _id PK "orderId"
        array items "bookId, quantity"
        string status "RESERVED | COMMITTED | RELEASED"
        date expiresAt "createdAt + 5 min"
        date createdAt
        date updatedAt
    }
```

### books

```json
{
  "_id": "0193f8a2-6c1e-7d3a-9b2f-4e5d6c7b8a90",
  "isbn": "9780441172719",
  "openLibraryId": "OL893415W",
  "title": "Dune",
  "slug": "dune",
  "authors": ["Frank Herbert"],
  "description": "A desert planet, a noble family and the spice that controls the universe.",
  "categories": ["science-fiction"],
  "publisher": "Ace Books",
  "publishedYear": 1965,
  "language": "en",
  "pages": 896,
  "price": { "amountMinor": 4500000, "currency": "IRR" },
  "stock": { "available": 12, "reserved": 1 },
  "soldCount": 34,
  "coverUrl": "https://covers.openlibrary.org/b/isbn/9780441172719-L.jpg",
  "deletedAt": null,
  "createdAt": { "$date": "2026-12-08T14:03:00.123Z" },
  "updatedAt": { "$date": "2026-12-08T14:03:00.123Z" }
}
```

| Index | Purpose |
|---|---|
| `{ isbn: 1 }` unique | one record per edition (`409 isbn-taken`) |
| `{ slug: 1 }` unique | readable URLs |
| text `{ title: 10, authors: 5, description: 1 }`, `default_language: "english"` | `q=` full-text search, weighted (title matters most) |
| `{ categories: 1, "price.amountMinor": 1 }` | category filter + price filter/sort |
| `{ authors: 1 }` | author filter |
| `{ "price.amountMinor": 1 }` | price sort without a category |
| `{ createdAt: -1 }` | default sort `newest` |
| `{ soldCount: -1, _id: -1 }` | sort `bestselling` |

Every catalog query adds `deletedAt: null`. Validation (Mongoose schema + JSON Schema validator on the collection): `price.amountMinor > 0`, `price.currency = "IRR"`, `stock.available >= 0`, `stock.reserved >= 0`, `soldCount >= 0`.

`soldCount` is not required: a book stored before it existed has none, the API reports 0, and `make seed` fills it in once from the `COMMITTED` reservations ([ADR-0022](../adr/0022-sold-count-and-order-statistics.md)). The collection validator is only set when the collection is created, so an existing database keeps its old validator.

The sort `stock_asc` (fewest copies left) has no index: the catalog is small and only admins use it.

### Stock without multi-document transactions

Each stock change is one **atomic conditional update** on one document, so MongoDB can stay a single node:

```js
// ReserveStock, per item: succeeds only if enough copies are available
db.books.findOneAndUpdate(
  { _id: bookId, deletedAt: null, "stock.available": { $gte: qty } },
  { $inc: { "stock.available": -qty, "stock.reserved": qty } }
)
// CommitStock:  { $inc: { "stock.reserved": -qty, soldCount: qty } }
// ReleaseStock: { $inc: { "stock.reserved": -qty, "stock.available": qty } }   (from RESERVED)
//               { $inc: { "stock.available": qty, soldCount: -qty } }         (from COMMITTED;
//                 only stock.available if the sale was never counted)
// Admin adjust: filter "stock.available": { $gte: -delta } when delta < 0, then { $inc: { "stock.available": delta } }
```

If one item of an order fails, the items already reserved in that call are released again (local compensation). The `reservations` document makes all stock calls idempotent by order ID.

### categories

A small fixed list seeded together with the books (about 10 entries). `GET /categories` returns them in `sortOrder` with a `bookCount` (counted from non-deleted books, cached). Books store slugs only, so the Persian name lives in one place.

### reservations

| Index | Purpose |
|---|---|
| `_id` = order ID | idempotency: one reservation per order |
| `{ status: 1, expiresAt: 1 }` | the sweeper (every minute) finds `RESERVED` reservations past `expiresAt` and releases them |

## notification_db

Owner: **Notification Service** (Mongoose). User `notification_svc`.

<!-- diagram: schema-notification-db -->
```mermaid
erDiagram
    notifications {
        string _id PK "UUIDv7"
        string eventId "envelope id"
        string eventType "user.registered, order.*"
        string userId
        string orderId "nullable"
        string channel "email | sms"
        string recipient "email or phone"
        string template "welcome, order-confirmed, ..."
        string subject "Persian, null for SMS"
        string status "SENT | RETRYING | FAILED"
        int attempts "1-5 (+ admin resends)"
        string error "nullable, last error"
        date sentAt "nullable"
        date createdAt "TTL 90 days"
        date updatedAt
        date lockedUntil "internal lease, nullable"
        object event "internal, removed when SENT"
    }
```

```json
{
  "_id": "0193f8e0-3333-7ccc-8ddd-eeeeffff0003",
  "eventId": "0193f8d0-0002-7000-8000-000000000002",
  "eventType": "order.confirmed",
  "userId": "0193f8a2-6c1e-7d3a-9b2f-4e5d6c7b8a90",
  "orderId": "0193f8b0-1111-7aaa-8bbb-ccccdddd0001",
  "channel": "email",
  "recipient": "sara@example.com",
  "template": "order-confirmed",
  "subject": "سفارش شما ثبت شد",
  "status": "SENT",
  "attempts": 1,
  "error": null,
  "sentAt": { "$date": "2026-12-08T14:05:13.010Z" },
  "createdAt": { "$date": "2026-12-08T14:05:12.900Z" },
  "updatedAt": { "$date": "2026-12-08T14:05:13.010Z" },
  "lockedUntil": null
}
```

| Index | Purpose |
|---|---|
| `{ eventId: 1, channel: 1 }` unique | **idempotent consumer**: a redelivered event finds its record and is not sent again |
| `{ userId: 1, createdAt: -1 }` | `GET /notifications/me` |
| `{ status: 1, channel: 1, createdAt: -1 }` | admin filters |
| `{ createdAt: 1 }` TTL `expireAfterSeconds: 7776000` | delete records after 90 days |

The message body is not stored; only the subject, for the history list. Two fields are internal and never returned by the API ([ADR-0017](../adr/0017-notification-delivery.md)):

- `lockedUntil`: until when one worker owns the notification. It stops two copies of an event from being sent at the same time.
- `event`: the original event, so that an admin can resend. It is removed as soon as the notification is `SENT`.

## Redis cache keys

Owned by Product Service. Cache-aside: read the cache, on a miss read MongoDB and fill the cache. Every admin write deletes the affected keys.

| Key | Value | TTL | Deleted when |
|---|---|---|---|
| `book:{id}` | book JSON | 10 min | the book is updated, deleted or its stock changes |
| `books:list:{sha1 of normalized query}` | first 3 pages of search/list results | 60 s | any book write (`books:list:*` keys are tracked in a set and deleted together) |
| `categories` | categories with counts | 5 min | a book's categories change, or a book is created/deleted |

Stock in a cached list can be up to 60 s old; the real check is always `ReserveStock`.
