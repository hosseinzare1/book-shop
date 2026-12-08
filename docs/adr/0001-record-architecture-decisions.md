# ADR-0001: Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-08
- **Phase:** 0

## Context

BookShop is built over many separate working sessions (one roadmap phase per session, see [ROADMAP §8](../../ROADMAP.md#8-how-to-run-a-phase-with-claude-code)). The assignment grades the *justification* of design choices (tech stack, database per service, communication style), and two teammates review the work without having been present for each decision. Decisions that only live in chat history or in someone's head get lost and are re-argued later.

## Decision

We keep Architecture Decision Records (ADRs) in `docs/adr/`, following Michael Nygard's lightweight format: **Context → Decision → Alternatives → Consequences**, one decision per file, numbered `NNNN-kebab-title.md`.

- Every phase that makes a significant or hard-to-reverse decision adds an ADR in the same PR.
- Accepted ADRs are immutable. A changed decision gets a new ADR that marks the old one as superseded.
- The index lives in [`docs/adr/README.md`](README.md); the template in [`template.md`](template.md).
- The ROADMAP §12 Decision Log stays the short summary; ADRs hold the reasoning.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Decisions only in ROADMAP.md | Too short to justify trade-offs; ROADMAP is a plan, not an audit trail. |
| Wiki / Google Docs | Lives outside the repository; not versioned with the code it explains; graders might not have access. |

## Consequences

- Graders and teammates find the "why" next to the code. The final report can cite ADRs instead of repeating them.
- Small extra cost per decision (one short file).
