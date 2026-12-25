# Team tasks — how Parisa and Mahdieh work on BookShop

Start with the [M1 handoff](m1-handoff.md) for your first task and the checkout walkthrough.

Hossein builds most of BookShop with Claude Code. Two parts are owned by teammates:

| Who | Track | Brief | Starts when |
|---|---|---|---|
| **Mahdieh** | Track M — Payment simulation & API (Go) | [mahdieh-payment.md](mahdieh-payment.md) | **Done** (M1 to M4). Only the warm-up row M0 is open |
| **Parisa** | Track P — Admin panel: Books & Orders (Next.js) | [parisa-admin-panel.md](parisa-admin-panel.md) | **Ready.** Phase 8a is merged, start with P1 |

Both tracks build on code that already works and already contains an example to copy. You never start from an empty folder. Background on why the work is split this way: [ROADMAP §7](../../ROADMAP.md#7-team-organization--workflow).

Each brief has a **Status** line at the top. **Draft** means the paths and names are provisional; Hossein finalizes them when the base is ready and changes the status to **Ready**. Start a track only when its brief says **Ready**. The warm-up task (M0 / P0) can be done any time.

---

## 1. One-time setup

1. Accept the GitHub invitation to `hosseinzare1/book-shop` (private).
2. Install the tools in [`docs/runbooks/setup.md`](../runbooks/setup.md) for your track (the **Who** column names you).
3. Install **Cursor** and sign in. Open the repo folder in Cursor.
4. In a terminal inside the repo:

   ```bash
   pnpm install   # installs the git hook that checks commit messages
   make up        # starts the stack (first run downloads images — be patient)
   make verify    # expect "0 failed"
   ```

5. Read, in this order: the repo `README.md`, `AGENTS.md`, your brief, and the [learning guide](../../team-learning/README.md).

## 2. The loop for every task

1. **Update and branch** from the latest `main`:

   ```bash
   git switch main && git pull
   git switch -c feat/<scope>-<short-task-name>   # e.g. feat/payment-simulation-engine
   ```

2. **Read the task** in your brief: goal, allowed files, steps, acceptance criteria.
3. **Ask Cursor to plan first.** Paste the task's **Agent prompt** into Cursor's agent chat. Read the plan. If it wants to touch files outside **Allowed files**, tell it not to and ask Hossein if it's really needed.
4. **Let it implement, then run things yourself.** Run the task's **How to test** steps. If it wasn't run, it isn't done.
5. **Ask for an explanation:** *"Explain what you changed and why in 5 bullet points."* You should be able to explain your PR in the review.
6. **Commit** in small steps with Conventional Commits. The hook rejects bad messages.

   ```text
   feat(payment): add flaky simulation mode
   test(payment): cover magic card outcomes
   feat(web): add admin books list page
   ```

   Scopes: `payment` for Mahdieh, `web` for Parisa, `docs` for documentation, `scripts` for chaos scripts.
7. **Push and open a PR** using the template. Fill in **How to test** and paste evidence: command output for Mahdieh, screenshots for Parisa. Request review from **Hossein**.
8. **Address review comments** on the same branch. Hossein merges.
9. Tick your task in [ROADMAP §13](../../ROADMAP.md#13-progress-tracker) in the same PR.

## 3. Rules (also in `AGENTS.md`, so Cursor follows them)

- Stay inside your task's **allowed files**. Shared things belong to Hossein: shared UI components, the API client, protos, DB migrations of core tables, CI workflows, `docker-compose.yml`. If you need a change there, ask in your PR.
- Never commit secrets. `.env` is gitignored for a reason; use `.env.example` placeholders only.
- Don't change API contracts (`proto/`, `docs/api/`) by hand. Generated OpenAPI files are updated by the export command named in your brief.
- One task = one PR, ideally under ~400 changed lines.
- Tests must pass locally before you push. CI must be green before review.
- The phase notes are tracked. Hossein updates them with each phase.

## 4. When you're stuck

1. Paste the **exact** error and the command you ran into Cursor: *"I ran `X` and got this. Find the root cause and explain it before fixing."*
2. Check the reference code your brief points to. Your task almost always mirrors it.
3. Still stuck after ~30 minutes? Push your branch, open a **draft PR**, and ask Hossein with a short description of what you tried.

## 5. What "done" means for a task

- Every acceptance criterion in the brief holds, checked by running it.
- Tests and lint pass locally and in CI.
- PR template filled in, with evidence.
- Hossein approved and merged it.
