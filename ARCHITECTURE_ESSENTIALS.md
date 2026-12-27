# ARCHITECTURE ESSENTIALS: Sachet

Quick reference for agents. Detail is in `ARCHITECTURE.md`. If they disagree, ask the human.

## What it is
- Pay-per-token AI chat on Stellar testnet using the official MPP channel (session) intent and the official one-way-channel contract.
- Differentiators: a bill that buyer and seller both sign, proof the buyer can show when the seller pads the count, and a package other sellers can install.

## Stack
- TypeScript strict, Node 22.23.4+, pnpm workspaces.
- Express gateway. React and Vite web. SQLite (`better-sqlite3`). Vitest.
- `@stellar/mpp` pinned to unreleased commit `59a6c8d`, `mppx` 0.13, `@stellar/stellar-sdk` 17.
- Upstream model: OpenAI-compatible. Default local (Ollama). Hosted only with a hard cap.

## Packages
- `packages/core`: types, pricing, signatures, statements, proofs, verification, `createBill` for other sellers. No network code.
- `apps/gateway`: server, voucher store, session lifecycle.
- `apps/web`: chat and live meter.
- `packages/cli`: terminal chat, `verify`, and `proxy`, which lets AI apps pay from a session.
- `contracts/one-way-channel`: vendored, unmodified.

## Payment loop
- One unit is one character of the answer. The buyer's client counts it after each payment.
- Each chunk (default 64 units) is one paid request through the SDK's 402 flow.
- The server releases a chunk only after the cumulative voucher covers it.
- Voucher is written to SQLite before the chunk is released.
- The server signs each chunk's count, text hash and price with the recipient's key (SEP-53). A buyer who gets a wrong count or no signature buys nothing more, and keeps a signed wrong count as proof.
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
Proven on testnet on 23 Dec 2026, see `docs/EVIDENCE.md`:
- Direct channel deploy works without the factory.
- Commitment bytes can be computed locally.
- If the server never closes, the funder uses `close_start`, waits, then `refund`.

Still open:
- What one streamed delta means for the chosen model.

## Scope guard
- No marketplace, routing, disputes, bonding, moderation tooling, real fiat.
- Do not copy code from Trickle, Sip, MeterTab, Leash Orbit Mou or the official demo.
