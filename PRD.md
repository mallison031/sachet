# PRD: Sachet (working name)

Pay-per-token AI over Stellar MPP payment channels, built around people without international cards. Entry for Stellar Hacks: Full Orbit.

Status: built and running on testnet. **This is the plan we started from, not a description of the product.** `README.md` and `docs/LIMITS.md` say what exists.

What turned out differently, as of 28 Dec 2026:

- It uses test XLM, not USDC. The meter shows XLM and a naira guide.
- We have not yet run a planned test with people outside the project, so there is no `docs/USAGE.md`.
- Not built: charge-mode fallback, passkey sign-in and shared credit.
- The unit is one character of the answer, which any buyer can count, so there is no recounting with a tokenizer.
- The seller signs every piece too, and a buyer who is overcharged keeps proof.
- The SEP-24 demonstration exists, as a practice bank top-up with test money.
- Added: paying from the buyer's own wallet, an opening charge that covers the closing fee, a page where anyone can check a bill, and a package other sellers can add to their own service.
- The audience changed. ChatGPT now has a cheap plan payable in naira, so "no international card" is no longer the main reason. It is now people who need AI only some days. See `README.md`.
- `pnpm proxy` lets existing AI apps pay through Sachet, in place of the OpenAI-compatible route planned for the gateway.
- The demo video was made with HyperFrames, not Remotion.

Gate: the Day 1 spike (section 10) must show one real channel open, several signed vouchers and a close on testnet by midday 22 Dec. If it fails, fall back to per-message charge mode or stop.

Deadline: 29 Dec 2026, 20:00 UTC (21:00 WAT). Aim to submit on 28 Dec. Dates and rules come from third-party pages. Re-check them on the official DoraHacks page.

## 1. One-line pitch

Chat with an AI model and pay for exactly what you use, in small steps, with a deposit of a few dollars, no card and no account. Every session ends with a statement you can verify against the chain.

## 2. The problem

- AI is sold by the month or by prepaid credits with a card. People without an international card, people who use AI a little, and software agents are shut out.
- Aggregators exist. OpenRouter passes provider prices through with no markup and takes a fee on credit purchases: 5.5% on cards with a $0.80 minimum (16% effective on a $5 top-up), or 5% flat on crypto with no minimum. Source: third-party summaries of its pricing page, re-check.
- So the gap is not "AI cannot be paid for in small amounts". It is narrower: small amounts, no card, no account, no large prepaid balance, and a bill the user can check.
- Existing pay-per-token builds ask the user to trust the provider's token count. Sip's own README says so. Sachet makes the bill auditable instead.

## 3. Who it is for

Primary: a person who uses AI occasionally, holds no international card, and can fund a small USDC balance on Stellar. The builder's reference user is a Nigerian student or freelancer.

Secondary: a developer or agent that wants to pay an OpenAI-compatible endpoint per token without an account.

Honest limit: getting USDC onto Stellar is a real barrier. MoneyGram Ramps cash-in has a 15 USDC minimum (third-party guide, re-check), which is far above a $2 session. Several Nigerian Stellar projects are still only evaluating naira anchors. Checked again on 27 Dec 2026: Fonbnk lists naira bank transfers into USDC on Stellar from ₦1,408, with a BVN. We have not tried it. This product does not solve the on-ramp. It shows prices in naira and keeps funding simple, and the README says plainly what is simulated.

## 4. What we are building

1. Gateway: an OpenAI-compatible chat endpoint that streams a model's answer in paid chunks, using the official `@stellar/mpp` channel (session) intent. It stops when payment stops.
2. Web app: open a session, chat, watch a live meter in XLM and indicative naira, close, and get the unspent balance back.
3. Statement: a downloadable JSON and HTML statement for each session, listing chunks, units, prices, vouchers and the closing transaction. A verifier checks the signatures, recomputes the totals and reads the closing transaction from the chain.
4. Agent CLI: the same flow from a terminal so scripts and agents can pay the same way.
5. Evidence: real testnet channel IDs and transaction hashes for at least one full session.

## 5. Requirements

Must have (P0):

- Open a one-way channel on testnet using the vendored, unmodified one-way-channel contract, deposit funds, and close it with the highest voucher.
- Paid-chunk streaming: the next chunk is released only after a voucher covers it.
- Integer-only money math with a documented rounding rule.
- Persistent storage of the highest cumulative amount and its signature on the server, so a restart cannot lose the ability to close.
- Web chat with a live meter and a close button that shows the refund.
- Statement generation and a verifier command.
- Spending caps: maximum deposit, maximum tokens per request, maximum session spend.
- A small local or capped hosted model so judges can run it without cost.
- README with run steps, limits and provenance. CI with lint and tests.
- `docs/EVIDENCE.md` with real testnet data.

Should have (P1):

- Agent CLI.
- Charge-mode fallback (pay per message) switchable by one setting, clearly labeled as the less impressive mode.
- Naira display from a static, dated rate that is labeled indicative.
- Passkey sign-in for the funder account.
- Statement recount for open models using their tokenizer.
- Latency and cost measurements in the README.

Could have (P2):

- SEP-24 top-up demonstration against the SDF test anchor. It now also pays out native test XLM, so it can fund a session. Label it as a demonstration, because no real bank is involved.
- Shared credit: one funded channel with capped sub-keys for several users. Needs a smart-account design that is not yet worked out.
- Demo video built in Remotion.

Will not do:

- A marketplace of inference providers, model routing or reputation systems. OpenRouter already pools providers, and verifying outsiders' token counts is an unsolved problem.
- On-chain disputes or a bonded provider registry.
- Custom channel contracts. Reuse the official one unmodified.
- Real naira handling, KYC or custody of user funds.
- Moderation tooling beyond a disclosed policy and basic limits.

## 6. Judging criteria and how we answer them

Official weights (third-party summary, re-check): working product 30, innovation 25, market fit 25, code quality 20.

- Working product: a full session runs on testnet from a clean clone, with real hashes recorded.
- Innovation: the verifiable statement and the card-less, naira-priced experience. Metering itself is not new.
- Market fit: a defined user, an honest account of the on-ramp problem. Sessions by about five other people were planned and have not happened.
- Code quality: small packages, integer money math, tests around pricing and voucher logic, typed models.

Hard requirements to confirm: public GitHub repository with README and run instructions, testnet or mainnet deployment with contract IDs or transaction hashes, a run command or live link, and only work done between 14 and 29 December counts.

## 7. Related work (be honest about it)

| Project | What it does | Relation |
|---|---|---|
| Stellar's own MPP channel demo | Chat bot behind a 402 endpoint, credits burn per token, close settles on-chain | The reference. Do not copy it. |
| Trickle | Per-token gateway, agent vault, receipts contract, passkeys, OpenAI-compatible | The strongest rival. Covers much of the generic product. |
| Sip | Per-token AI with XLM, per-key limits, desktop app, x402 | Rival. Trusts the server's token count. |
| MeterTab | Per-chunk metered API streaming over MPP sessions | Rival. |
| Leash Orbit Mou | Pay-per-token agents with an on-chain spending policy | Rival. |
| Tollbooth | Developer tester for x402 and MPP payments | Adjacent tool. |

We will be the sixth or later build in a crowded space. We win only on execution, the verifiable statement and an honest user story. Do not claim "first" or "only".

## 8. Constraints and risks

- Technical: the session intent is newer than charge mode. One public entry reports MPP sessions only mock-tested. The official demo uses a factory-based session request that no published package defines. `@stellar/mpp` 0.7.1 requires stellar-sdk 15 (confirmed from its package data), which upstream reports cannot read Protocol 30 ledger headers. Testnet runs Protocol 30. Treat the rest as unverified until the spike.
- Latency: in `@stellar/mpp` 0.7.1 the client and the server each simulate `prepare_commitment` for every voucher. Unreleased upstream code builds the bytes locally. By default the server also reads channel state from the chain for each voucher. Measure it. Tune chunk size.
- Trust: if the server vanishes, the funder can call `close_start`, wait the refund period, then call `refund`. The same path lets a funder take back earned money if the server does not close in time. The contract is unaudited. State all of this in the README.
- Cost: model inference costs money. Default to a local model. Cap any hosted model.
- Legal and abuse: reselling access to a model raises licensing and moderation questions. Document them in the README roadmap. Do not solve them now.
- Provenance: write everything fresh in this repo. Do not copy Trickle, Sip, MeterTab, Leash Orbit Mou or the official demo. Vendoring the official contract unmodified is allowed with its license and a note.
- Time: about 7 days left and other deadlines on 23 and 31 December.

## 9. Success measures

- One full session on testnet with real channel ID, open hash and close hash.
- Verifier passes on that session and fails on a tampered statement.
- Median added latency per voucher is measured and stated.
- At least five real sessions by other people are summarized anonymously in `docs/USAGE.md`. Not met as of 25 Dec 2026.
- A judge runs the project in three commands or fewer.

## 10. Milestones and gate

| Date | Goal |
|---|---|
| 21 to 22 Dec | Spike: deploy a channel directly (no factory), deposit, sign three vouchers with the SDK, close, confirm refund. Measure latency. GATE at midday 22 Dec. |
| 22 to 23 Dec | Gateway with paid chunks and persistence. Pricing math and tests. |
| 24 to 25 Dec | Web app, live meter, close flow. |
| 26 Dec | Statement and verifier. Agent CLI. Naira display. |
| 27 Dec | Real-user sessions, evidence file, demo video. |
| 28 Dec | README, submission, clean-clone test. |
| 29 Dec | Buffer only. |

## 11. Open questions (resolve by experiment)

1. Can a channel be deployed directly with the one-way-channel scripts, without the factory the official demo uses? Yes, proven 23 Dec 2026.
2. Can the commitment bytes be computed locally, or must each voucher simulate `prepare_commitment`? They can be computed locally, proven 23 Dec 2026.
3. Does one HTTP request per chunk through the SDK's normal 402 flow work, or is a custom voucher endpoint needed? It works, proven 23 Dec 2026. Median 1,091 ms with the SDK's per-voucher chain read, 3 ms without. See `docs/LATENCY.md`.
4. Which token should the channel hold on testnet (native XLM contract, or a testnet USDC)? Built with native XLM, which needs no trustline or faucet beyond friendbot.
5. What happens to the funder's deposit if the server never closes? Proven 23 Dec 2026: the funder recovers it with `close_start`, a wait, then `refund`.
6. Which stellar-sdk and `@stellar/mpp` versions work together today? 0.7.1 pairs with stellar-sdk 15 and mppx 0.6, with the Protocol 30 problem above. Decided 23 Dec 2026: pin upstream commit `59a6c8d` with stellar-sdk 17.4 and mppx 0.13.4.
7. What is the billable unit: streamed delta, or upstream token count? Does the local model's stream give one token per delta? Decided 27 Dec 2026: neither. One unit is one character, because the buyer can count it.
8. Is the 20:00 UTC deadline and the provenance rule correct on the official page? Yes, checked 23 Dec 2026. The page shows 29 Dec 21:00 UTC+1, and only work done from 14 Dec is scored. A demo video is optional.

## 12. Sources to re-read

- developers.stellar.org: MPP on Stellar and the MPP Session Guide
- github.com/stellar-experimental/one-way-channel and stellar/stellar-mpp-sdk
- github.com/stellar-experimental/stellar-mpp-demo
- The DoraHacks Stellar Hacks: Full Orbit page
- OpenRouter pricing page and MoneyGram Ramps Stellar guide
