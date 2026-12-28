# ARCHITECTURE: Sachet

Read `ARCHITECTURE_ESSENTIALS.md` first. This file is the detail. Items marked VERIFY must be proven by experiment or the official docs before you rely on them.

## 1. Goals and non-goals

Goals: a working AI chat paid by the character on Stellar testnet using the official MPP channel intent, with integer-exact billing, a bill both sides sign that anyone can verify, and proof for the buyer when a seller overcharges.

Non-goals: provider marketplace, routing, on-chain disputes, custom contracts, real fiat handling.

## 2. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript (strict), Node 22.23.4 or newer | The official SDK is JavaScript. One language across gateway, web and CLI. |
| Package manager | pnpm workspaces | Simple monorepo. |
| Gateway | Express | Matches the official channel guide, so fewer surprises. |
| Payments | `@stellar/mpp` (channel subpaths), `mppx`, `@stellar/stellar-sdk` | Official. `@stellar/mpp` 0.7.1 needs stellar-sdk 15, which upstream reports cannot read Protocol 30 ledger headers. Testnet runs Protocol 30. We pin unreleased upstream commit `59a6c8d`, which has the fix, with stellar-sdk 17 and mppx 0.13. |
| Channel contract | Official `one-way-channel` Soroban contract, vendored unmodified | Do not write a new contract. |
| Contract tooling | stellar-cli (version matching the contract's SDK) | Build and deploy the vendored contract. VERIFY. |
| Persistence | SQLite with `better-sqlite3` | The server must keep the highest voucher across restarts. |
| Web | React and Vite | Fast to build and run. |
| Upstream model | Any OpenAI-compatible endpoint. `pnpm start` uses a small local model when Ollama is running, else a stand-in that repeats fixed text. Hosted option behind a hard spending cap. | Judges can run it for free. |
| Tests | Vitest | Pricing and voucher logic. |
| Lint | ESLint | Consistent code. |
| CI | GitHub Actions | lint, typecheck, test. |
| Optional | HyperFrames in `video/` | Demo video, kept out of the build. |

## 3. System overview

```
 Browser or CLI                    Gateway                         Stellar testnet
 --------------                    -------                         ---------------
 funder wallet (testnet) ---open--> deploy channel via contract ---> one-way-channel
 commitment keypair (ed25519)                                         (deposit locked)

 send prompt ------------------->  start upstream generation (paused)
 <------ 402 for chunk 1 --------  price(chunk) in token base units
 sign voucher (cumulative) ------>  verify signature, store highest
 <------ chunk 1 text + receipt -  release N units
 ...repeat per chunk...

 close ------------------------->  close(highest amount, signature) --> transfer to server,
 <------ statement + tx hash ----                                       refund remainder
```

## 4. Packages (pnpm workspace)

| Package | Responsibility |
|---|---|
| `packages/core` | Types, pricing math, signatures, statements, proofs, verification, and `createBill` for other sellers. No network code: callers pass in functions that read Stellar. |
| `apps/gateway` | Express server, upstream model adapter, voucher store, session lifecycle, close. |
| `apps/web` | Chat UI, session controls, live meter, statement download. |
| `packages/cli` | Agent command line client and the `verify` command. |
| `contracts/one-way-channel` | Vendored official contract, with license and a `VENDORED.md` giving source and commit. Unmodified. |

## 5. The payment loop

Design A (P0): every chunk is one ordinary paid request through the SDK's 402 flow.

1. Client sends the prompt to `POST /v1/sessions/:id/chat`. The server opens the upstream stream when the first chunk is requested and reads it a chunk at a time.
2. Client requests the next chunk from `POST /v1/sessions/:id/chunk`. The server reads that chunk from the model first, because the last one may be short, then answers 402 with its price. It sends no text yet.
3. The SDK on the client signs a new cumulative commitment and retries. The server verifies and stores it.
4. The server returns the next N units of text, a receipt, and its own signature on what it billed.
5. The client counts the text and checks that signature. If the count is too high, or the signature is missing or wrong, it buys nothing more in that session. A signed claim with a count that is too high is kept as proof.
6. Repeat until the model finishes, the client closes, or the deposit is exhausted.

Design B (fallback if latency is too high): one SSE stream with vouchers sent through a separate endpoint. Only build this if the spike shows Design A is too slow. It needs a custom voucher format, so avoid it if possible.

Chunk size is a setting (default 64 characters). Larger chunks reduce round trips and raise the worst-case loss for either side. 64 is the most, enforced by the buyer's client and not only by the gateway. Measure and report.

Who risks what: the server releases a chunk only after its voucher arrives, so it never delivers unpaid text. It can lose the cost of generating one unpaid chunk per answer, and allows five unpaid answers in a row. Its earnings are still at risk until it closes. The funder can call `close_start`, wait out the refund period, then call `refund`, which returns the entire remaining balance, including money the server earned but did not collect. The gateway looks for started closes every 15 seconds and closes with its highest voucher. It refuses channels with a refund wait under 720 ledgers, about an hour. The buyer risks at most one paid chunk that is not delivered, or is billed for more than it holds.

Idle rule: if a chunk is not requested within a timeout (default 30 seconds), the server aborts the upstream stream and keeps the session open for close. After `IDLE_CLOSE_MS` without a payment (default one hour) and with no answer in progress, the gateway closes the session with its highest voucher, or at zero if nothing was paid. It checks again under the session lock, so it never closes on a buyer who has just asked.

## 6. Money math

- All amounts are `bigint` in the channel asset's base units. No floats anywhere in billing.
- One unit is one character (Unicode code point) of the answer. Both sides count it with `countCharacters` in `packages/core/src/terms.ts`.
- `price_per_1k_units` is stored in base units per 1,000 units.
- Chunk price = ceil(units_in_chunk x price_per_1k_units / 1000). Round up per chunk. Document this in the README.
- The first payment in a session also carries a flat opening charge, `OPENING_FEE_BASE`, default 25,000. It covers the network fee for closing the channel, which was 22,697 stroops on 24 Dec 2026 and 25,364 on 28 Dec. It is fixed when the session is registered. A session with no payments is not charged.
- Cumulative amount in a voucher = sum of chunk prices so far. The server accepts a voucher only if it equals the expected cumulative amount exactly. It rejects lower, equal-but-replayed and higher values. The SDK alone accepts a voucher above the expected amount, so the gateway needs its own exact-match check.
- Display conversion to naira is `display only`: a static rate with a date, formatted to two decimals, never used for billing.

## 7. Data models

```ts
type Session = {
  id: string;                 // uuid
  channelId: string;          // C... contract address
  funder: string;             // G... address
  recipient: string;          // server G... address
  commitmentPubkey: string;   // 64-char hex ed25519
  asset: string;              // token contract address or "native"
  depositBase: bigint;
  priceList: PriceList;
  chunkUnits: number;
  status: "open" | "closing" | "closed" | "failed";
  openedTx?: string;
  closedTx?: string;
  termsSignatureHex?: string; // buyer's signature over the price list, missing before 25 Dec 2026
  createdAt: string;          // RFC 3339
};

type PriceList = {
  model: string;
  pricePer1kUnitsBase: bigint;
  openingFeeBase?: bigint; // missing on sessions from before 24 Dec 2026, means zero
  unitDefinition: string;     // the same fixed words for buyer and gateway
  ngnPerUsd?: { rate: string; asOf: string; note: "indicative" };
};

type Chunk = {
  sessionId: string;
  seq: number;
  units: number;
  textSha256: string;         // hash of the delivered text
  priceBase: bigint;
  cumulativeBase: bigint;
};

type Voucher = {
  sessionId: string;
  seq: number;                // matches Chunk.seq
  cumulativeBase: bigint;
  signatureHex: string;
  receivedAt: string;
};

// Statement, Chunk and Voucher are defined by the schema in packages/core/src/types.ts.
// A statement holds: schemaVersion, session, chunks, vouchers,
// totals { units, paidBase, refundedBase }, close { txHash } and generatedAt.
// Its session part leaves out status, and asset is always a contract address.
```

In statement JSON, every `bigint` is written as a decimal string, because JSON cannot hold `bigint` values.

SQLite tables: `sessions`, `chunks`, `vouchers`. The `vouchers` table always keeps the highest voucher per session, plus the full history. Write the voucher before releasing the chunk it pays for.

## 8. Statement verification

`sachet verify statement.json` does the following:

1. Check the schema version and that sequence numbers are contiguous.
2. Recompute each chunk price from its units and the price list, with the opening charge on the first chunk only. Compare. Then check the buyer's signature over the price list, chunk size, model name, channel and opening transaction. A bill without one gets a note, not a failure.
3. Recompute cumulative totals. Compare with each voucher.
4. Verify each voucher signature against the commitment public key. The bytes can be built locally: the contract README documents them as the XDR of a map with `amount`, `channel`, `domain` and `network`. The live contract accepted a signature over these bytes on 23 Dec 2026.
5. When any line carries a seller signature, check that every line has a valid one, by the account the channel pays. A bill with none gets a note, not a failure, because bills from before 28 Dec 2026 are like that.
6. Read the closing transaction from testnet Horizon. The public RPC keeps only about 7 days of history (120,960 ledgers, checked 23 Dec 2026), while Horizon served history back to ledger 128 on the same day. Check that it closed this channel with the last voucher's signature, that the amount paid to the recipient equals the highest voucher and that the remainder returned to the funder matches.
7. Print a pass or fail report. Exit code 0 on pass, 1 on any mismatch, 2 when the file or the chain could not be read.

The buyer's own apps add one more check, `checkReceived` in `packages/core`: each billed piece must have the same units, price and SHA-256 as the piece that arrived, and as many units as the text has characters. It needs the delivered text, which statements leave out, so `sachet verify` cannot run it.

The buyer's client makes the same count after each payment, and stops before the next one if it differs.

### Seller signatures and proofs

- The seller signs one line of text per chunk with SEP-53, Stellar's standard for messages, using the recipient's key. The line holds the format name, network, channel, unit definition, sequence number, units, text hash, price and running total. See `pieceMessage` in `packages/core/src/piece-signature.ts`.
- SEP-53 hashes the message with its own prefix, so this signature can never be used as a transaction. The signature over the same line is always the same, so the gateway signs again when it writes the bill and stores nothing extra.
- A proof (`packages/core/src/proof.ts`) is one signed line plus the text of that chunk. `checkProof` passes only when the seller signed the line, the text has the signed hash, the text holds fewer characters than the line claims, and Stellar says the channel pays that account.
- The channel's own `to()` function names that account. When the channel is too old to read, the closing transaction in the proof does. Only its first transfer counts, and only for the closing amount, because the buyer's change leaves the same channel.

What the statement cannot prove: the unit counts without the delivered text (a proof can, for one chunk), the prices when the bill has no signed price list, that the right model produced the text, or that the delivered text was good. Say so in the README.

## 9. Gateway API

| Route | Purpose |
|---|---|
| `GET /v1/config` | What a client needs before opening a channel: recipient, token, contract hash, price, limits and how the seller signs. |
| `POST /v1/test-money` | Asks Friendbot to fund a buyer's test wallet, for buyers whose network cannot reach it. Five a minute for each visitor. |
| `POST /v1/sessions` | Register a funded channel with its opening transaction a signature over a zero voucher and a signature over the price list. Refused with `terms_changed` when the prices differ from the gateway's. Returns the price list. Repeating it returns the same session. |
| `POST /v1/sessions/:id/chat` | Submit a prompt and begin the paused generation. |
| `POST /v1/sessions/:id/chunk` | Paid request that returns the next chunk. Uses the MPP 402 flow. |
| `GET /v1/sessions/:id/last-chunk` | The last paid chunk of the current answer again, free, for when the connection dropped before it arrived. Kept in memory only. |
| `POST /v1/sessions/:id/close` | Close the channel with the highest voucher. Returns the statement, or none if nothing was paid. |
| `GET /v1/sessions/:id/statement` | Statement JSON, after close. |
| `GET /healthz` | Liveness. |
| `GET /` | The built web app, only when `WEB_DIR` is set. |

The OpenAI-compatible route is not on the gateway. `pnpm proxy` offers it on the buyer's own computer, because the buyer's key signs the payments and must not leave it. When the gateway closes an idle session, the proxy opens the next one with only the unspent money, so one deposit caps all of them.

The session id is the only credential on these routes, so clients must keep it private.

Errors use a typed JSON body `{ code, message }`. No stack traces in responses.

## 10. Channel setup

1. Deploy the vendored contract directly with the repo's script, with the commitment public key, the recipient (gateway account), the asset, the deposit and the refund waiting period (in ledgers). No factory is required: the contract has a constructor, and the SDK's own end to end script deploys it directly.
2. The funder is a testnet account: either a throwaway key made in the browser, or the buyer's own wallet, which approves the opening transaction. The contract sends the remainder back to the funder, so change returns to that wallet. A wallet's answer is refused unless it is the exact transaction it was given, and the signed transaction is saved before sending so a reload cannot deposit twice. P1 adds a passkey smart account for the funder. The commitment key must be ed25519, so a passkey cannot sign vouchers directly. Use a separate session key held in the browser for vouchers.
3. Close is submitted by the gateway, using its own funded testnet account as fee payer. Use the SDK's `closeWithLatestCommitment()`, which closes with the highest stored voucher. The client close credential must be strictly above the last voucher, so it cannot close at the same amount.

Refund path if the recipient never closes: the funder calls `close_start`, waits the refund waiting period, then calls `refund`. Proven on testnet on 23 Dec 2026, see `docs/EVIDENCE.md`.

## 11. Security and privacy

- Testnet only. Never mainnet funds in this project.
- No secrets in the repo. Keys come from environment variables or a local `.env` that is gitignored. Provide `.env.example`.
- The commitment secret never leaves the client.
- The client signs at most the agreed price of one full chunk at a time. It allows the opening charge on top only when the gateway says nothing has been paid yet. The SDK signs from the lower of the gateway's total and its own, so a gateway that lies about this gains nothing. It stops if a price does not match the pieces it received, or if a bill is for another session.
- Prompts are sent to the configured upstream model. State clearly in the README who sees them. The default local model sends nothing outside the machine.
- Rate limits and caps: maximum deposit, maximum units per request, maximum prompt length, maximum session spend, request timeouts.
- Do not log prompt text by default.

## 12. Testing strategy

- Unit tests: pricing and rounding (including edge cases), voucher acceptance rules (lower, equal, replay, exact), statement build and verify, tamper detection.
- Integration tests against a mocked upstream model and a mocked channel adapter.
- Live testnet tests are marked and skipped in CI. Run them by hand and paste real results into `docs/EVIDENCE.md`.
- A load check: one session with at least 200 chunks to measure latency and confirm no drift.

## 13. Decisions log

| Decision | Alternatives rejected | Reason |
|---|---|---|
| Pin `@stellar/mpp` to commit `59a6c8d` (23 Dec 2026) | Published 0.7.1, waiting for a release | 0.7.1 depends on an SDK that upstream reports fails on Protocol 30. Move to a release when one ships. |
| Official MPP channel intent and contract | Custom channel contract | Less risk, and the rules reward working product. |
| Per-chunk requests through the SDK (Design A) | Custom SSE voucher protocol first | Use the SDK as designed. Switch only if measured latency forces it. |
| Verifiable statement as the differentiator | Provider marketplace | Marketplace faces OpenRouter and the token-count trust problem. |
| Integer math and round-up per chunk | Floats or per-token rounding | Exactness and simple verification. |
| SQLite persistence | In-memory store (the guide's example) | A restart must not lose the highest voucher. |
| Local model default | Hosted model | Judges can run it free. |
| Hosted model cap for each day, corrected to real usage | A lifetime cap that keeps every reservation | One heavy user could close the chat for good. The worst case is still reserved first, so the cap stays hard. |
| Express | Hono | Matches the official guide. |
| No chain read per voucher, background check instead | The SDK default | It added over a second per chunk, see `docs/LATENCY.md`. |
| Accept only the vendored contract's exact wasm | Trust the channel's own answers | Other code could accept vouchers and never pay. |
| Zero voucher signature to register | Accept any channel address | Proves the buyer holds the key, and lets an unused channel be closed and refunded. |
| Horizon for statement checks | Soroban RPC | Horizon keeps older history. |
| `generatedAt` is an input to the statement builder | Reading the clock inside it | The same input always gives the same statement. |
| Send a paid chunk again after a dropped connection | Let the buyer lose it | Phones lose their connection, and an honest seller would look like a cheat on the bill. The client signs nothing more while a paid chunk is missing. |
| Buyer signs the price list with the session key | Trust the price list on the bill | Vouchers sign only totals, so a bill with half the price and twice the pieces still added up. The bytes are JSON text, so they can never pass as a voucher. |
| Charge by the character | By the streamed piece, or by the model's tokens | The buyer can count characters without trusting anyone. Pieces depend on how the seller cuts the text, and tokens on which tokenizer it says it used. A session that agreed to the older unit is refused, because its price does not fit. |
| Naira as display only | Real fiat flows | No custody, no KYC, honest scope. |
| The seller signs every chunk (27 Dec 2026) | Only the buyer's app counts, a seller bond on chain | Counting alone stops the loss but convinces nobody else. Another project already counts from the received text. A bond needs a new contract, which we rule out |
| Seller signatures use the recipient's key and SEP-53 | A separate signing key, raw Ed25519 like the vouchers | The channel already names the recipient, so nobody has to trust a second key. SEP-53 cannot collide with a transaction, and other tools can check it |
| Other sellers install a package from our own page (27 Dec 2026) | npm, a copied folder | npm needs an account that only the owner can open. A copied folder never gets fixes |
