# Load testing report (Part 6)

What BookShop does when many people come at once. All numbers come from real runs: Compose on [2026-12-26](../../tests/load/results/2026-12-26/), Minikube on [2026-12-27](../../tests/load/results/2026-12-27/). `tests/load/results/` has for each run an HTML page with graphs, the numbers as JSON, and k6's own summary. The other test levels are in the [testing report](testing.md).

## Short answer

| Question | Answer |
|---|---|
| Is the shop fast enough for normal traffic? | Yes on Compose: all limits kept, with p95 4 ms for the catalog and 47 ms for a checkout. On Minikube, one of six runs broke the p95 limit |
| Does the Redis cache help? | Yes. Without it, MongoDB gets about 71,000 queries instead of a few hundred, and p95 rises from 3 to 28 ms. The shop still works |
| Does the autoscaler help? | Yes. At 600 requests/s, one copy failed 8.5% of the requests; 2 to 4 copies failed none |
| What if payments fail under load? | Retries rescue most orders when half of the calls fail. When 90% fail, the circuit breaker answers most customers in about 30 ms instead of more than a second |
| What did we improve? | Requests for the same page now share one database read. With Redis stopped, p95 fell from **225 ms to 28 ms** |

**These numbers compare setups. They are not the capacity of a real server:** the load generator, all services and all databases share one laptop. The planned light run on the online server is missing, because there is no server yet (Phases 9b and 10).

## Setup

| | |
|---|---|
| Computer | Apple M1 Pro, 8 cores, 16 GB memory; Docker Desktop with 8 CPUs and about 8 GB |
| Compose | one container per service, at most one CPU's worth of JavaScript per Node.js service |
| Minikube | 4 CPUs, 6 GB; two copies of each service; product-service: half a CPU per copy, autoscaler 2 to 4 copies at 70% CPU |
| Load generator | k6 2.4.0 in a container (Compose) or a pod (Minikube), always through the Kong gateway |
| Data | the seeded catalog: 300 books, 5,507 copies |

**Limits:** 95% of the answers in less than 500 ms (p95), fewer than 1% failed requests. No limit was changed to make a run pass. (`smoke.js` only checks that the shop answers and allows 1 s.)

| Script | What it plays | Default |
|---|---|---|
| [`browse-search.js`](../../tests/load/browse-search.js) | visitors: 40% lists, 25% searches, 30% book pages, 5% categories | 100 requests/s, 60 s |
| [`checkout.js`](../../tests/load/checkout.js) | 20 customers buy one book each time: order, stock, payment, confirmation | 5 orders/s, 60 s |
| [`spike.js`](../../tests/load/spike.js) | a quiet catalog, then 20 times as many requests within 5 s | 50 → 1,000 → 50 requests/s |
| [`smoke.js`](../../tests/load/smoke.js) | a very small check that CI runs on every pull request | 5 visitors, 20 s |

**Rules that make the comparison fair**

- Requests arrive at a **fixed rate**. A slow shop does not get fewer requests than a fast one. k6 counts the requests it could not send because all 600 visitors were still waiting ("not sent").
- The first 15 seconds of `browse-search` and `checkout` warm up the shop and are not measured.
- Only one thing differs between two setups. Each setup ran at least three times, in turns. Tables show the middle result and, in brackets, the lowest and highest.
- **Quiet computer:** a program recorded every 6 seconds how much CPU everything outside Docker used. A run was repeated if this was above 170% (of 800%) in one of seven samples or more. This happened to 17 of 59 Compose runs and to 19 of 37 Minikube runs. The rule used only the CPU of other programs, never the result.
- Test customers register themselves, so the login limit of 20 per minute stayed as it is. `checkout.js` cancels all its orders at the end. The stock was the same before and after.

## Normal load

Default settings, three runs each:

| Script | Where | median | p95 | p99 | Failed | Limits kept |
|---|---|---|---|---|---|---|
| `browse-search`, 100 requests/s | Compose | 2 ms (2–2) | 4 ms (3–4) | 6 ms (6–8) | 0% | 3 of 3 |
| `browse-search`, 100 requests/s | Minikube | 2 ms (2–2) | 5 ms (4–1,048) | 48 ms (45–2,719) | 0% | **2 of 3** |
| `checkout`, 5 orders/s | Compose | 30 ms (29–30) | 47 ms (45–49) | 55 ms (53–57) | 0% | 3 of 3 |
| `checkout`, 5 orders/s | Minikube | 28 ms (28–31) | 106 ms (59–164) | 217 ms (190–1,238) | 0% | 3 of 3 |

All orders were confirmed. The `checkout` times are for the request that places the order; the payment simulator added no waiting time.

**One Minikube run broke the p95 limit** (`minikube-browse-1`: 1,048 ms, 54 requests not sent). We keep it. The other two runs with the same settings had 4 and 5 ms, so 100 requests/s are not too many. The run is a borderline case of our rule for a quiet computer: other programs were busy in 2 of its 18 samples, the most the rule allows. That is a likely cause, but we did not prove it.

"Sold out" (409) is a correct answer and is counted separately from errors. It did not happen in these runs.

The spike to 1,000 requests per second passed all three times on Compose: p95 3 ms (2–72), no errors. In one run 890 of 36,749 requests were not sent in time.

## Experiment 1: does the Redis cache help?

Compose, `browse-search` at 1,000 requests/s, six runs each. "Off" means that Redis was stopped.

| Redis | median | p95 | p99 | Failed | Not sent | MongoDB `find` queries per run |
|---|---|---|---|---|---|---|
| on | 1 ms (1–1) | 3 ms (2–12) | 14 ms (4–283) | 0% | 0 (0–2,468) | 146–344 (three runs counted) |
| off | 2 ms (2–2) | 28 ms (8–51) | 86 ms (27–142) | 0% | 0 (0–0) | 70,564–72,335 (three runs counted) |

- **The cache saves more than 99% of the database queries**: a few hundred instead of about 71,000 for 75,000 requests.
- The slow answers become about ten times faster. The median hardly changes, because MongoDB on the same laptop with 300 books is fast too. With a larger catalog or a database on another machine the difference would be bigger.
- **Without Redis the shop still works**: no errors, and p95 stays far below the limit.
- An earlier trial at 600 requests/s, before the quiet-computer rule existed, showed no clear difference (`cache-*-600-*`; p95 about 15 ms both ways; one disturbed run with 1,322 ms). The cache matters when the service is close to its limit.
- One of the six runs with Redis had a bad moment: slowest answer 3.5 s, 2,468 requests not sent. See the bottleneck below.

## Experiment 2: one copy or autoscaling?

Minikube, `browse-search` at 600 requests/s for 180 s, three runs each. One copy may use half a CPU. "Autoscaler" is our normal setting: 2 to 4 copies. (These runs still had the old liveness check, see bottleneck 3.)

| product-service | median | p95 | p99 | Failed | Not sent | Limits kept |
|---|---|---|---|---|---|---|
| one copy | 351 ms (99–372) | 849 ms (659–914) | 5,058 ms (4,635–13,476) | **8.5% (6.8–48.8)** | 5,749 (3,234–7,423) | 0 of 3 |
| autoscaler | 1 ms (1–2) | 210 ms (6–461) | 1,776 ms (75–2,219) | **0%** | 3,155 (0–5,087) | 3 of 3 |

- **The autoscaler keeps the shop usable.** The same traffic that breaks one copy causes no errors with 2 to 4 copies. The rate was chosen for this: in short trials, one copy answered 300 requests/s well (p95 60 ms) and was at its limit at 450 (p95 465 ms).
- **It needs about a minute.** Runs 1 and 3 started with two copies. All four were ready about 50 and 75 seconds after k6 started. A sudden rush is over before that, which is why the normal minimum is two copies and not one.
- **Run 2 had four copies from the beginning.** The autoscaler had already reacted to the one-copy run just before it. It shows the shop after scaling: p95 6 ms, nothing dropped.
- **The slow answers are not gone.** In runs 1 and 3, k6 could not send 3 to 4% of the requests in time, and in the last minute of run 3 the p95 was 1,118 ms although four copies were running. Minikube has 4 CPUs for the copies, Kong, the databases and k6 together, so more copies do not mean much more computer.

## Experiment 3: what if the payment service fails under load?

Compose, `checkout` at 5 orders/s, three runs each. The payment simulator needs 300 ms per payment in all three setups, and lets a share of the calls fail.

**Why these failure rates.** Order asks Payment up to three times, and its circuit breaker opens after five customers in a row got no answer:

- With **50%** failing calls, all three attempts fail for 0.5³ = 12.5% of the customers. Five in a row are very rare. This shows the **retries**.
- With **90%**, they fail for 0.9³ = 73%. Five in a row come quickly. This shows the **circuit breaker**.

| Payment | Confirmed | Checkout median | Checkout p95 | Failed slowly | Refused at once |
|---|---|---|---|---|---|
| normal | 100% (100–100) | 333 ms (331–334) | 348 ms (340–350) | 0 | 0 |
| 50% fail | 87.7% (87.0–87.7) | 675 ms (347–698) | 1,203 ms (1,178–1,206) | 37 (36–39) | 0 |
| 90% fail | 4.3% (0.0–5.6) | 32 ms (32–34) | 1,124 ms (550–1,189) | 34 (20–36) | 252 (250–280) |

Each run had about 300 measured checkouts.

- **Retries work.** Half of the payment calls failed, but almost 88% of the orders were paid, as calculated. The price is time: a checkout that fails after three attempts takes about 1.2 s.
- **The breaker works.** At 90%, about 84% of the customers got the clear answer "payment is not available" after about 30 ms, instead of waiting more than a second for the same answer. Payment got far fewer calls.
- **The breaker also has a cost.** Without it, about 27% of the orders would have been paid at 90% failures. With it, 0 to 6% were. It is made for a service that is down, not for one that works sometimes. This is acceptable here, because the customer keeps the order and can pay it again.
- **Both failure setups break our limits** (p95 and failed requests), and they should: payment was really broken. The breaker cannot make p95 good at 90%, because every 15 s it lets one customer test the service, and customers who arrive during this test wait for its result.

![Orders, payments and circuit breakers during the nine runs and three repeated ones](assets/load/payment-failures.png)

*Grafana, 22:01 to 22:28. The breaker "order-service → payment" opens only in the runs with 90%. Grey: the script cancels its orders.*

## Bottlenecks

**1. product-service has one JavaScript thread.** At 1,000 requests/s it used 100 to 160% CPU (Grafana, below), while the other BookShop services were idle. More copies help (experiment 2). Compose runs one.

**2. A short pause became a long one.** In a run with Redis **on**, the busy service once got the answers of Redis later than its 100 ms limit. After five of these, its breaker skipped Redis for 10 s, and all visitors read from MongoDB. The same popular pages were then read many times at the same moment. That made the service slower, more visitors waited, and more equal reads started. Result: p95 569 ms, on a quiet computer.

**3. Kubernetes restarted a copy because it was busy.** One overloaded copy fails requests in two ways. Kong's log and the state of the copy, recorded every few seconds, show both:

- The copy answers the **readiness** check too late. Kubernetes sends it no traffic for some seconds, and Kong answers 503. With only one copy, there is no other one to take over.
- Sometimes it also answers the **liveness** check too late, three times in a row. Kubernetes then restarts it, the waiting requests are lost, and the cold copy gets the full traffic again. In a trial this repeated about every 30 seconds.

A restart cannot cure overload. We made the liveness check of product-service more patient: 6 late answers of 5 s instead of 3 of 3 s. One copy, 600 requests/s, 180 s, three runs each, in turns (files `minikube-liveness-*`):

| Liveness check | Restarts per run | Failed | p95 |
|---|---|---|---|
| before | 3, 0, 0 | 24.7%, 8.6%, 8.6% | 704, 979, 1,055 ms |
| after | 0, 0, 0 | 6.7%, 5.1%, 12.4% | 666, 705, 1,109 ms |

The change is meant to prevent the worst case, the restart loop, and we did not see one after it. Three runs do not prove that it can never happen. **It does not make one copy fast enough:** runs without restarts are about as bad as before, and all six broke the limits. Only more copies solve that (experiment 2).

### Improvement: share one database read

Requests that need the same page at the same moment now wait for **one** read, instead of starting their own (`CacheService.load`, about 20 lines, [ADR-0013](../adr/0013-product-service-stock-and-cache.md)). A new test proves it: 20 equal requests at once caused 20 reads before, and fewer than 5 now.

Compose, `browse-search` at 1,000 requests/s with Redis **stopped**, six runs each:

| Version | median | p95 | p99 | Not sent | Runs with p95 above 500 ms |
|---|---|---|---|---|---|
| before | 3 ms (2–248) | 225 ms (12–787) | 437 ms (37–1,576) | 701 (0–8,879) | 2 of 6 |
| **after** | 2 ms (2–2) | **28 ms (8–51)** | 86 ms (27–142) | 0 (0–0) | 0 of 6 |

- Five of the six runs before the change were slower than every run after it. One was as fast.
- We planned three runs each. Their ranges overlapped, so we added three more of each and show all six.
- The rule for a quiet computer did not help the new version: it discarded 4 runs of the old version in this experiment, all of them above the limit, and 3 of the new version, all of them below it.
- **The total number of database reads hardly changed** (about 71,000 per run). The change prevents the pile-up when answers become slow. It does not save work in quiet times.
- With Redis on, normal runs are as fast as before (p95 2 to 3 ms). A bad moment is still possible: one of six runs had p95 12 ms and 2,468 requests not sent. The change does not remove its cause (bottleneck 1).

![Old and new version without Redis](assets/load/shared-read.png)

*Grafana, 22:35 to 22:49, Redis stopped. New version until 22:40, old version (three runs, one of them repeated later) until 22:45, new version again. Same load, no errors, but the response time of the old version climbs to about 1 s.*

## Other findings

- **Payment keeps a database connection while it works.** It has 8, so 8 payments can run at the same time. With 300 ms per payment that is about 26 per second. This is why experiment 3 uses 5 orders/s: more would have measured the connections, not the breaker. A real payment provider can take seconds, so this needs a change before real use.
- **Requests that are still running get an error when a service stops.** User, Product and Order close their database before they finish the open requests, so these end with 500. Kubernetes and Kong normally stop sending requests to a copy 5 seconds earlier, so customers rarely see it; an overloaded copy still has a queue. Notification Service already does it in the right order. The fix is small but touches three services, so it is not part of this phase.
- **15 unfinished orders.** During an early trial, the whole laptop stood still for some seconds (another program was building). Order could not reach its database, and 15 test orders stayed in `PENDING` or `STOCK_RESERVED`. They hold no copies and nothing was charged, but nobody can cancel or finish them. [ADR-0015](../adr/0015-order-checkout.md) accepts this for a crash; a job that cleans up old unfinished orders belongs in "future improvements". That trial is not part of the results.

## What the numbers do not say

- Nothing about a real server or many customers on slow networks. The website itself was not load tested, only its API.
- Three to six runs show large differences. They do not prove small ones.
- The catalog has 300 books. Search in MongoDB would be slower with many more.

## Repeat it

Close other programs first. Compose and Minikube do not fit in memory together.

```bash
make up && make monitoring
make load-test s=browse-search       # or checkout, spike
tests/load/experiments.sh cache      # about 9 minutes
tests/load/experiments.sh breaker    # about 18 minutes

make down && make k8s-up && make k8s-deploy
make k8s-load-test s=checkout
tests/load/experiments.sh autoscaling
```

`python3 tests/load/table.py tests/load/results/<date>/*.json` prints the tables. How to read k6's output: [learning note](../../team-learning/phase-12-testing.md#how-to-read-k6-output).
