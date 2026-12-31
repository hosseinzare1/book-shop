# Phase 12 — How much can the shop take?

> The results are in two reports: [testing](../docs/reports/testing.md) and [load testing](../docs/reports/load-testing.md). This note explains how to read them.

## Two different questions

| Question | Kind of test |
|---|---|
| Does it do the **right thing**? | unit, integration, end-to-end and browser tests |
| Does it still work when **many people** come at once? | load tests |

A shop can pass every normal test and still fall over on the first day of a sale. A load test plays that day before it happens.

## Coverage, and what it does not say

**Coverage** is the share of the code that runs during the tests. 97% sounds nearly perfect. But a test can run a line without checking its result, and the missing 3% can be the most important lines.

So we did not try to reach 100%. We read the lines that no test touched and asked: *would it hurt if this were wrong?* Three times the answer was yes. One example: no test had ever saved the admin's book form, where the price changes from toman to rials. A mistake there makes every book ten times too cheap.

CI now stops a change that pushes Order below 75% or Payment below 80%.

## What k6 does

k6 is a program that behaves like many visitors. A small script says what one visitor does:

- `browse-search.js` reads lists, searches and opens books
- `checkout.js` buys books, and cancels all its orders afterwards
- `spike.js` is a quiet shop, then suddenly twenty times as many visitors

```bash
make up
make load-test s=browse-search
```

Then open the `.html` file whose name k6 prints. It shows the run as graphs.

## How to read k6 output

```text
http_req_duration{scenario:browse}
✓ 'p(95)<500' p(95)=3.69ms
http_req_failed{scenario:browse}
✓ 'rate<0.01' rate=0.00%
```

| Word | Meaning |
|---|---|
| `http_req_duration` | how long one answer took |
| `med` | the middle: half of the answers were faster |
| `p(95)` | 95 of 100 answers were faster than this. The other 5 customers waited longer |
| `max` | the slowest single answer. Often just bad luck |
| `http_req_failed` | share of requests that ended with an error |
| `✓` / `✗` | our limit was kept / was broken |
| `dropped_iterations` | requests that k6 could not send in time, because all its visitors were still waiting. **More than a few means the shop was overloaded** |
| `scenario:browse` | only the measured part, without preparation and the first 15 seconds |

Read them in this order:

1. **Errors.** Fast errors are not success. With many errors, the times mean nothing.
2. **`dropped_iterations`.** If it is high, the real problem is bigger than the times show.
3. **`p(95)`**, not the average. One customer who waits 10 seconds disappears in an average.

## A fair comparison

We wanted to know: does the cache help? Does the autoscaler help? Does the circuit breaker help? Each question needs two runs, and only **one thing** may differ between them. Our rules:

- The same number of requests per second in both runs, whether the shop is fast or slow.
- The first 15 seconds do not count. A cold start is slow for everyone.
- Every run at least three times, in turns: A, B, A, B, A, B. If another program slows the computer down for a minute, it does not hit only A.
- The report shows the middle result, and the lowest and the highest one. If the ranges overlap a lot, we cannot claim a difference. This happened once: we ran three more of each before we wrote anything down.
- A run counts only if the computer was quiet. The rule looks at the other programs, never at the result. Otherwise it is easy to throw away the runs one does not like.

**Everything runs on one laptop**, also k6 itself. So our numbers compare two setups. They do not say how many customers a real server can handle.

## What we found

| Question | Answer |
|---|---|
| Does the **cache** help? | Yes. The database gets a few hundred queries instead of about 71,000, and the slow answers are about ten times faster. The shop also works without it |
| Does the **autoscaler** help? | Yes. One copy alone was overloaded and between 7 and 49 of 100 requests failed. With 2 to 4 copies, none failed. New copies need about a minute, so we never start with only one |
| Do **retries** help? | Yes. Half of the payment calls failed, and still 88 of 100 customers could pay |
| Does the **circuit breaker** help? | Yes, when payment is almost dead: customers get a clear answer in 30 ms instead of waiting more than a second. But it also refuses a few customers who would have been lucky |

**One real weakness.** Imagine a book shop where ten people ask for the same book, and ten employees walk to the storage room, one for each person. That was our catalog when the cache was missing: many visitors, the same page, and a database read for each of them. Now one employee goes and brings the answer for all ten. Without the cache, the slow answers fell from 225 ms to 28 ms.

We also learned that our first idea about it was wrong. We expected far fewer database reads. The number stayed almost the same. The change helps only in the bad moments, when everybody waits at once. We know this because we counted.

## What to check when you review the pull request

1. Run `make up`, then `make load-test s=browse-search`. After about a minute and a half you see green `✓` lines. Open the `.html` file.
2. Run `make load-test s=checkout`. The output says `cancelled … test orders, 0 still open`.
3. Open the [report](../docs/reports/load-testing.md). Pick one number and find it in the `.txt` file of that run.
4. Look for failed limits. They must be in the report too. A report with only green results is suspicious.

Your numbers will differ from ours. Your computer is another one.

## How you would ask an AI for this

> Write a k6 script that sends 100 requests per second to the book list, search and book pages for 60 seconds. Do not measure the first 15 seconds. Limits: 95% under 500 ms, fewer than 1% errors. Then run it with Redis on and with Redis stopped, three times each, in turns. Change nothing else. Show the middle, lowest and highest value. If a limit fails, keep the result and find the cause. Do not change the limit.

The important parts are the last five sentences. Without them, an AI, like a person, likes to show you one good run.
