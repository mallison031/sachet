# AGENTS.md: how to work in this repository

Project: Sachet, AI chat paid by the character over Stellar MPP payment channels, with a bill both sides sign. Entry for Stellar Hacks: Full Orbit. Deadline 29 Dec 2026, 20:00 UTC. Aim to submit on 28 Dec.

To run the demo: `pnpm install`, then `pnpm start`, then open http://127.0.0.1:5173.

## Read first, in this order
1. `ARCHITECTURE_ESSENTIALS.md` (one page)
2. `PRD.md` sections 4, 5 and 11
3. `ARCHITECTURE.md` only for the part you touch
4. `project_structure.md` before creating any file

## The human and the context
- Solo developer in Lagos with a few days and other deadlines. Keep steps small and finished. Report what is done and what is left.
- Judges run the project. A clean clone must work in three commands or fewer.
- Scoring: working product 30, innovation 25, market fit 25, code quality 20. Boring and correct beats clever and broken.

## Provenance (hackathon rule)
- Only work done during the window counts. Write everything fresh here.
- Do not copy code from the human's older projects or from other entries: Trickle, Sip, MeterTab, Leash Orbit Mou, Tollbooth, or Stellar's own demo repo. Read their public docs for ideas only.
- Vendoring the official one-way-channel contract unmodified is allowed. Keep its license and write `VENDORED.md` with the source and commit.
- Commit small and often. The history is evidence. The README provenance statement must stay.

## Honesty rules
- Never invent a contract ID, transaction hash, latency figure, test result or user quote. If you did not see it, say so.
- Never claim "first" or "only". Our research was limited.
- Mark simulated parts as simulated in the UI and README (naira rates, anchor demos).
- If the official docs or SDK differ from these files, stop and ask.

## Scope guard
Do not build: a provider marketplace, routing, reputation, bonding, on-chain disputes, custom contracts, real fiat handling, moderation tooling. Ask first if a task seems to need one.

## Working method
1. State a short plan (three to six lines).
2. Write the failing test first for pricing, voucher or statement logic.
3. Implement the smallest change that passes.
4. Run `pnpm check` (lint, typecheck, test).
5. Update docs in the same change when behavior or decisions change.
6. Commit. One logical change per commit.

## Code standards
- TypeScript strict. No `any` without a comment explaining why.
- Money is `bigint` base units. No floating point in billing code. Round up per chunk as documented.
- Money logic only in `packages/core/src/pricing.ts`.
- Write the voucher to SQLite before releasing the chunk it pays for.
- Validate all external input with a schema. Return typed errors, no stack traces to clients.
- Keep functions short and named for what they do. No dead code.
- Output and statements are deterministic for the same input.
- Do not log prompt text by default.

## Testing standards
- Unit tests for pricing edge cases (zero, one unit, exact multiples, rounding up), voucher acceptance (exact, lower, replay, higher) and statement tamper detection.
- Mock the upstream model and channel in integration tests.
- Live testnet checks are scripts behind a `--live` flag (`pnpm e2e`, `pnpm recovery-check`, `pnpm spike`). CI does not run them. Run them only when the human asks.

## Network and money safety
- Testnet only. Never mainnet.
- Do not run commands that spend testnet funds or deploy contracts unless asked.
- Never read, print or commit secret keys. Use environment variables and `.env.example`.
- Hosted model calls need a hard spending cap in config. Default to the local model.

## Evidence
- `docs/EVIDENCE.md` gets only real output from real runs, with the date. Paste, do not paraphrase.
- Measured latency goes in `docs/LATENCY.md` with the method used.

## Ethics and privacy
- Do not put private data in the repo. The agent environment may log prompts, so keep secrets and personal data out of chats.
- Real-user sessions are summarized anonymously in `docs/USAGE.md`, with consent. No names.

## Writing style
- Plain, direct sentences. No em dashes. Avoid padding and rule-of-three lists.
- Docs that state facts about the ecosystem say how sure we are.

## When to stop and ask
- The spike cannot open or close a channel.
- A SDK name, type or behavior differs from the docs here.
- A change adds a dependency, package or top-level folder.
- You are about to spend more than about two hours on one problem.

## Definition of done (project)
- `pnpm check` passes on a clean clone.
- A full session runs on testnet with real hashes in `docs/EVIDENCE.md`.
- The verifier passes the real statement and fails a tampered one.
- README covers run steps, limits, related work and provenance.
- Submission text matches what the code does.
