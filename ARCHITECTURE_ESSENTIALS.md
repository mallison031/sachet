# ARCHITECTURE ESSENTIALS: Sachet

Quick reference for agents. Detail is in `ARCHITECTURE.md`. If they disagree, ask the human.

## What it is
- Pay-per-token AI chat on Stellar testnet using the official MPP channel (session) intent and the official one-way-channel contract.
- Differentiators: card-less, naira-priced display, and a downloadable statement that a verifier checks against the chain.
- It is the SECOND option. Bellcheck is first. Build only one.

## Stack
- TypeScript strict, Node 22+, pnpm workspaces.
- Express gateway. React and Vite web. SQLite (`better-sqlite3`). Vitest.
- `@stellar/mpp`, `mppx`, `@stellar/stellar-sdk`.
- Upstream model: OpenAI-compatible. Default local (Ollama). Hosted only with a hard cap.

## Packages
- `packages/core`: types, pricing, statements, verification.
- `apps/gateway`: server, voucher store, session lifecycle.
- `apps/web`: chat and live meter.
- `packages/cli`: agent client and `verify`.
- `contracts/one-way-channel`: vendored, unmodified.

## Payment loop
- Each chunk (default 16 units) is one paid request through the SDK's 402 flow.
- The server releases a chunk only after the cumulative voucher covers it.
- Voucher is written to SQLite before the chunk is released.
- Close: server submits the highest voucher. Remainder refunds to the funder.
- The funder can start a close and reclaim everything after the waiting period. The gateway must watch for this and close first.

## Non-negotiables
- Money is `bigint` base units. No floats in billing. Round up per chunk.
- Accept a voucher only if its cumulative amount exactly equals the expected total. The SDK allows overpayment, so check this ourselves.
- Never write a custom channel contract. Never modify the vendored one.
- Testnet only. No secrets in the repo. Never log prompt text by default.
- Caps everywhere: deposit, units per request, prompt length, session spend, timeouts.
- Naira values are display only, dated and labeled indicative.
- `docs/EVIDENCE.md` holds only real channel IDs and tx hashes. Never invent one.

## Verify before coding
Answered from source, still to be proven on testnet:
- Direct channel deploy works without the factory.
- Commitment bytes can be computed locally.
- If the server never closes, the funder uses `close_start`, waits, then `refund`.

Still open:
- Which `@stellar/mpp` version to use. See `ARCHITECTURE.md` section 2.
- What one streamed delta means for the chosen model.

## Scope guard
- No marketplace, routing, disputes, bonding, moderation tooling, real fiat.
- Do not copy code from Trickle, Sip, MeterTab, Leash Orbit Mou or the official demo.
