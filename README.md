# Sachet

![Sachet's chat screen. Each payment for the answer hangs in a strip on the right.](docs/web-app.jpg)

[Download the 48-second demo video](https://github.com/mallison031/sachet/raw/main/video/sachet-demo.mp4) (6 MB). Its app screens use sample data.

Pay-as-you-go AI chat on Stellar. Put down a small deposit, pay for each piece of an answer as it arrives, and take back what you do not use. No card and no account.

In Nigeria, small sachets sell because people can buy just what they need today. Sachet sells AI the same way.

When you finish, you get a bill you can check yourself. Your own browser or terminal checks every payment signature and compares the total with the closing transaction on Stellar.

Everything here runs on **Stellar testnet with free test XLM**.

**Try the main idea now, with nothing to install:** open **https://mallison031.github.io/sachet/** and check a real bill, then a forged one. In the forged bill every price is doubled and all the sums still add up. The buyer's signatures and Stellar's record give it away. This page only checks bills. To chat and pay, run Sachet as below.

## Who it is for

People who use AI now and then and have no international card, such as students and freelancers in Nigeria. Scripts and agents can buy answers the same way, without an account.

## How to run

You need Node 22.23.4 or newer and pnpm 11.

```
pnpm install
pnpm start
```

The first install took about 80 seconds on our laptop, because it builds the payment SDK.

`pnpm start` is the only command that starts the demo. You do not need to set any environment variables. All of them are listed in `.env.example`.

Open **http://127.0.0.1:5173**. The first start creates keys in `.env`, funds a test account and checks that the channel contract is on testnet.

If port 8787 is taken, set `PORT` in `.env` to another number. `pnpm chat` then needs `GATEWAY_URL=http://127.0.0.1:` and that number in front.

If `pnpm install` has to compile the SQLite driver, you also need Python and a C++ compiler. This happened on Node 26.

### Use a real model

If [Ollama](https://ollama.com) is running on your computer, `pnpm start` uses the smallest chat model you have installed, and says which one. It never picks a model that runs in Ollama's cloud. We tested a small model of about 400 MB:

```
ollama pull qwen2.5:0.5b
```

Without Ollama, a **stand-in model** answers. It repeats the same fixed text, so you can test payments without installing a model. `pnpm start --stand-in` always uses it.

For any other OpenAI-compatible server, set `UPSTREAM_BASE_URL` and `UPSTREAM_MODEL` in `.env` and restart.

A model on another machine also needs `HOSTED_UNIT_CAP`, a hard lifetime limit.

### Pay from your own wallet

The web app starts with a free test wallet, so you need nothing to try it. You can also pay the deposit from your own Stellar wallet, and the change goes straight back to it:

- **Varial** (was Freighter), a browser extension. Switch it to Test Net first.
- **Albedo**, which opens in a window. There is nothing to install.

Your wallet approves the deposit once. After that, a key made in your browser signs the small payments. It can never spend more than the deposit. One full live session on testnet was paid from Albedo, and the change came back to it. See [docs/EVIDENCE.md](docs/EVIDENCE.md). Varial has only been tested with a pretend wallet so far.

### Use the terminal

With `pnpm start` running, open a second terminal:

```
pnpm chat
pnpm verify sachet-statement.json
```

Type `/close` or press Ctrl+C to finish. Both close the session and return your change. `pnpm chat` also accepts piped questions, so scripts and agents can use it. To check a real bill without running anything else, use `pnpm verify docs/sample-statement.json`.

## How it works

1. Your own wallet, or a test wallet made in your browser, locks a deposit in a one-way payment channel on Stellar.
2. The gateway reads the next piece of the answer from the model and asks for its price. It sends no text yet.
3. Your browser signs a voucher for the new running total. This happens off chain, so it costs no network fee.
4. The gateway checks and saves the voucher, then sends the text.
5. Closing sends one transaction. The gateway gets the last total and you get the rest.

A session needs two transactions from you and the gateway together, however many pieces you buy.

| Folder | What is in it |
|---|---|
| `apps/web` | Web app |
| `apps/gateway` | Sells the answers, stores vouchers in SQLite, closes channels |
| `packages/core` | Prices, voucher signatures, statements and the verifier |
| `packages/cli` | `chat` and `verify`, plus the client the web app shares |
| `contracts/one-way-channel` | Stellar's official contract, not modified |

## What has been proven

One web app session on testnet, with answers from a real model (Qwen 2.5 0.5B):

- Channel contract: [`CBLQSBO7MFDZWN4HKLKFYAF4LN6HJXG55A6XV2I25MMFELBC2NSYHTZJ`](https://stellar.expert/explorer/testnet/contract/CBLQSBO7MFDZWN4HKLKFYAF4LN6HJXG55A6XV2I25MMFELBC2NSYHTZJ)
- Opened in [`c937ae32…`](https://stellar.expert/explorer/testnet/tx/c937ae327bf0abf92fdecbde480955eaa5475cf42e3984b677dea4374cc0af1d)
- Closed in [`30f6dbd0…`](https://stellar.expert/explorer/testnet/tx/30f6dbd0a5643269a7810c28c36379e34cee2d6bdf2ed9331fc9a30d10942a8e)

The rest are in [docs/EVIDENCE.md](docs/EVIDENCE.md). They cover:

- Full sessions from the web app, the terminal and a script, with bills that verify.
- A changed bill fails the check.
- If the buyer starts closing alone, the gateway still collects exactly what it earned.
- If there is no gateway at all, the buyer gets the deposit back.

Checking a voucher took a median of 3 ms, or more than a second with the SDK's default chain read. See [docs/LATENCY.md](docs/LATENCY.md) for how it was measured.

## Limits

The main ones are below. The rest are in [docs/LIMITS.md](docs/LIMITS.md).

- The first payment in a session includes an opening charge of 0.0025 XLM, because closing a channel on Stellar costs the gateway a fee. A very short chat costs mostly that. Set `OPENING_FEE_BASE` to change it.
- The bill proves prices, payments and signatures. It **cannot** prove which model answered or that pieces were counted honestly.
- A piece is one streamed update from the model. This is often one token, but not always. In one test answer, 161 pieces matched 162 tokens reported by the model.
- The channel contract has not been audited.
- Getting money onto Stellar in Nigeria is still hard, and Sachet does not solve that. Naira amounts use a fixed, dated rate and are only a guide.
- Only one small real model has been tested. Its answers can be wrong.
- No one outside the project has used it yet.

## Checks

```
pnpm check                    lint, types and tests
pnpm e2e --live               real session through the running gateway
pnpm recovery-check --live    both ways a buyer gets money back
```

The last two send real testnet transactions from throwaway accounts.

## Related work

Paying for AI by the token is not a new idea. Stellar's MPP channel demo, Trickle, Sip, MeterTab, Leash Orbit Mou, Tollstream and ToPayXLM all work on it or something close. Sachet focuses on a bill the buyer can check and on people without an international card.

## Provenance

The code was written for Stellar Hacks: Full Orbit, with help from AI coding tools. No code was copied from the projects above. `contracts/one-way-channel` is Stellar's contract, unmodified, under its own Apache 2.0 license. See its [VENDORED.md](contracts/one-way-channel/VENDORED.md). `@stellar/mpp` is pinned to an unreleased commit because the published version depends on an older Stellar SDK that upstream reports cannot read current testnet ledgers.

Everything else is under the [MIT license](LICENSE).
