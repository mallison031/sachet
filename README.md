<img src="docs/logo.svg" width="96" alt="Sachet logo">

# Sachet

![Sachet's chat screen. Each payment for the answer hangs in a strip on the right. Sample data.](docs/web-app.jpg)

**A bill for AI that both sides sign.**

AI is often billed by the token, and the seller does the counting. A [2026 paper](https://arxiv.org/abs/2605.30040) found that a dishonest seller could add about 50% to that count without being caught, even when the buyer sees all the text.

With Sachet you lock a small deposit on Stellar and pay for each piece of an answer as it arrives. Your app counts every character, and **the seller signs every piece**. If the seller bills 12 characters for 10, your app stops paying, and you hold proof that anyone can check.

**See it in a minute, with nothing to install: https://sachet-bill.vercel.app** (the same page is [on GitHub](https://mallison031.github.io/sachet/))

- **Watch the film** on that page. It is under a minute.
- **Check a real proof of overcharging.** We made our own test seller bill 12 characters for 10. Its bill adds up and every signature on it is good. Only the proof shows the lie.
- **Check a real bill, then a forged one.** In the forged bill every price is doubled and all the sums still add up. The signatures and Stellar's record give it away.
- **Try the chat** at https://sachet-bill.vercel.app/chat. No account and no wallet needed.

Everything runs on **Stellar testnet with free test XLM**. Sachet does not make the AI model.

**Before you open the chat:** it runs on a free server that can sleep. A monitor visits it regularly to keep it awake, but if it does sleep, the first visit may take a minute or more. Everyone shares one free AI limit. If it is used up, the page says when to try again and you are not charged. The bill page needs no server, so it works even when the chat is down. Questions go to Groq, which runs the model, so do not type anything private.

## Who it is for

**Anyone who sells in small pieces over Stellar payment channels, and their buyers.** AI answers, translations, search results, API calls. When such a payment goes through, the receipt in Stellar's own payment library says that it worked, and when. It does not say what was bought, how it was counted or at what price. Sachet's bill does, and both sides sign it.

People are already using these channels. From 21 to 27 December 2026, 3,868 were opened on Stellar testnet, to 746 accounts. Anyone can open one, so many are probably tests. Run `pnpm channels` to count again.

**To add the bill to your own service,** install one small package. It works beside Stellar's payment library, and nothing here needs our server:

```
npm install https://sachet-bill.vercel.app/sachet-bill.tgz
```

[docs/BILL_FORMAT.md](docs/BILL_FORMAT.md) shows the few lines you need. No seller outside this project uses it yet.

**The AI chat is the working example.** It is for people who need AI a few days a month, such as a student in exam week, and do not want to pay for the whole month. In Nigeria, small sachets sell because people can buy just what they need today. Sachet sells AI the same way. We have not run a planned test with people outside the project yet.

**To sell AI yourself,** you need a computer that can run a model. You set a price and are paid directly. See [docs/SELLING.md](docs/SELLING.md).

**Who should not use the chat:** if a free plan covers you, use the free plan. If you use AI most days, a monthly plan is simpler and its answers are likely better.

### What it costs next to ChatGPT

| | ChatGPT free | ChatGPT Go | Sachet, at its test prices |
|---|---|---|---|
| Price | ₦0, with limits | ₦7,000 a month | About ₦0.40 for 1,000 characters, plus about ₦2.78 a session |
| 8 days of use in a month | ₦0 | ₦7,000 | About ₦60 |
| A month without use | ₦0 | ₦7,000, unless you cancel | ₦0 |
| Quality of answers | Likely better | Likely better | Depends on the seller's model. Our live chat uses `openai/gpt-oss-20b`, an open model |
| Real money | Yes | Yes | No, testnet only |
| A bill you can check | Not needed, it is free | Not needed, the price is flat | Yes |

How we worked this out, on 27 Dec 2026:

- ChatGPT Go was [reported at ₦7,000 a month, payable in naira](https://technext24.com/2025/10/17/chatgpt-naira-pricing/) in October 2025. [A competitor's page](https://www.zemith.com/en/learn/chatgpt-price-nigeria) listed the same price in December 2026. We did not check it with OpenAI.
- One day of use means one session and 11,400 characters, about ten medium answers. A session's fixed cost is the 0.0025 XLM opening charge and the 0.0149 XLM network fee one wallet paid to open. 1 XLM is taken as ₦159.49, the rate on 23 Dec 2026.
- **Our price is a test price, not a business.** It does not cover a computer or a strong hosted model. What matters is the room it leaves: for someone who uses AI 8 days a month, Sachet stays cheaper than Go until a seller charges about ₦76 for 1,000 characters.

### Why a checkable bill

That [2026 paper](https://arxiv.org/abs/2605.30040) tested three ways of auditing AI bills. All of them have to trust something the seller provides. When part of the text was hidden from the buyer, the seller could overcharge far more than 50%. With Sachet, hidden text is never charged for. You pay by the character, so your app counts the text itself. If the seller bills for even one character too many, your app stops before it pays again.

Catching it is only half the job. The seller signs every piece it sends, with the account that gets paid: the count, a fingerprint of the text and the price. So a seller who lies either signs the proof against itself, or sends no signature and loses the buyer after one payment.

## How to run

**With Docker,** one command:

```
docker compose up
```

Open **http://localhost:8787**. Answers are a fixed practice text, so you can test payments without a model. GitHub runs this on Linux, where a first start takes about two minutes. We have not run it on Windows or on a Mac.

**Without Docker,** you need Node 22.23.4 or newer and pnpm 11. We run it on macOS, and GitHub runs the tests and the web build on Linux.

```
pnpm install
pnpm start
```

The first install took about 80 seconds on our laptop, because it builds the payment SDK.

`pnpm start` is the only command that starts the demo. You do not need to set any environment variables. All of them are listed in `.env.example`.

Open **http://127.0.0.1:5173**. The first start makes a test account with free money, saves its keys in `.env` and checks that the channel contract is on testnet. Every later start checks the account again. If Stellar's free money service is down, it says so, and you can simply start again.

If port 5173 is taken, start with `WEB_PORT=5174 pnpm start` and open that port instead. If port 8787 is taken, set `PORT` in `.env` to another number. `pnpm chat` then needs `GATEWAY_URL=http://127.0.0.1:` and that number in front.

If `pnpm install` has to compile the SQLite driver, you also need Python and a C++ compiler. This happened on Node 26.

### Use a real model

If [Ollama](https://ollama.com) is running on your computer, `pnpm start` uses the smallest chat model you have installed, and says which one. It never picks a model that runs in Ollama's cloud. We tested a small model of about 400 MB:

```
ollama pull qwen2.5:0.5b
```

Without Ollama, a **stand-in model** answers. It repeats the same fixed text, so you can test payments without installing a model. `pnpm start --stand-in` always uses it.

For any other OpenAI-compatible server, set `UPSTREAM_BASE_URL` and `UPSTREAM_MODEL` in `.env` and restart.

A model on another machine also needs `HOSTED_UNIT_CAP`, a hard limit for each day. To put the whole chat on a server, see [docs/HOSTING.md](docs/HOSTING.md).

### Pay from your own wallet

The web app starts with a free test wallet, so you need nothing to try it. You can also pay the deposit from your own Stellar wallet, and the change goes straight back to it:

- **Varial** (was Freighter), a browser extension. Switch it to Test Net first.
- **Albedo**, which opens in a window. There is nothing to install.

Your wallet approves the deposit once. After that, a key made in your browser signs the small payments. It can never spend more than the deposit. One full live session on testnet was paid from Albedo, and the change came back to it. See [docs/EVIDENCE.md](docs/EVIDENCE.md). Varial has only been tested with a pretend wallet so far.

### Use your own AI app

`pnpm proxy` lets an app that can talk to an OpenAI-compatible server pay through Sachet:

```
pnpm proxy
```

It opens a session with 1 test XLM and prints an address, a key and a model name to enter in your app. The app cannot spend more than that deposit. Press Ctrl+C to close, get the change and save the bill.

The gateway closes a session after an hour without a payment. The next question then saves that bill and opens another session with only the money that was left. Each session has its own opening charge and its own bill file.

It handles text chat only, with no tools or images, and answers one request at a time. We ran it live on testnet with [`llm`](https://github.com/simonw/llm) 0.38, a command-line AI app. It asked a question, asked a follow-up and summarised a file, and every payment on the bill matched the answers `llm` had saved. Other apps have not been tested. See [docs/EVIDENCE.md](docs/EVIDENCE.md).

To use `llm`, add this to its `extra-openai-models.yaml`, then run `llm -m sachet --key <the key from pnpm proxy> "Your question"`:

```yaml
- model_id: sachet
  model_name: openai/gpt-oss-20b
  api_base: "http://127.0.0.1:8788/v1"
  api_key_name: sachet
```

Always include `-m sachet`, also with `-c` for a follow-up. Without it, `llm` can send the question to OpenAI instead.

### Put the chat online

`pnpm start --public` serves the page and the gateway from one address, ready for a tunnel, so people can chat from a phone. See [docs/SELLING.md](docs/SELLING.md).

### Use the terminal

With `pnpm start` running, open a second terminal:

```
pnpm chat
pnpm verify sachet-statement.json
```

Type `/close` or press Ctrl+C to finish. Both close the session and return your change. `pnpm chat` also accepts piped questions, so scripts and agents can use it. To check a real bill without running anything else, use `pnpm verify docs/sample-statement.json`.

## How it works

1. Your own wallet, or a test wallet made in your browser, locks a deposit in a one-way payment channel on Stellar.
2. The gateway reads the next piece of the answer from the model, up to 64 characters, and asks for its price. It sends no text yet.
3. Your browser signs a voucher for the new running total. This happens off chain, so it costs no network fee.
4. The gateway checks and saves the voucher, then sends the text with its own signature on what it billed. Your browser counts the characters and checks that signature before it pays for more.
5. Closing sends one transaction. The gateway gets the last total and you get the rest.

A session needs two transactions from you and the gateway together, however many pieces you buy.

| Folder | What is in it |
|---|---|
| `apps/web` | Web app |
| `apps/gateway` | Sells the answers, stores vouchers in SQLite, closes channels |
| `packages/core` | Prices, signatures, bills, proofs, the checker and the add-on for other sellers |
| `packages/cli` | `chat`, `proxy` and `verify`, plus the client the web app shares |
| `contracts/one-way-channel` | Stellar's official contract, not modified |

## What has been proven

Two sessions on testnet show the main claims. We ran both ourselves.

**A real chat, with a bill both sides signed.** One question on the live site on 28 Dec 2026, answered by `openai/gpt-oss-20b`. The seller billed 199 characters and the app counted 199.

- Channel contract: [`CC3D6GANBXEGJJFH5IYYBNBECDG7XYCHYPTCT7PCNI2PFWY7MVZ2UFNC`](https://stellar.expert/explorer/testnet/contract/CC3D6GANBXEGJJFH5IYYBNBECDG7XYCHYPTCT7PCNI2PFWY7MVZ2UFNC)
- Opened in [`19733708…`](https://stellar.expert/explorer/testnet/tx/19733708fd6aa2bec10175fb93b17953c5d6b1421701ad8295715e6d4d7083b4) and closed in [`c3e206ae…`](https://stellar.expert/explorer/testnet/tx/c3e206ae6eb840c567a4e2982489a12bef1b0de785cf0a3397a93777149ba65f)
- The bill: [`docs/sample-statement.json`](docs/sample-statement.json)

**A seller we made cheat on purpose.** It billed 12 characters for 10. The buyer stopped after that piece and kept proof that checks.

- Channel contract: [`CBQY5BGNTDO2Q4ZR6F4BGLYNM4UHIPMGAAKOTBD2LMQBVSLILCGO53KN`](https://stellar.expert/explorer/testnet/contract/CBQY5BGNTDO2Q4ZR6F4BGLYNM4UHIPMGAAKOTBD2LMQBVSLILCGO53KN)
- Opened in [`bb9c91ca…`](https://stellar.expert/explorer/testnet/tx/bb9c91cab7b581e28e2d43bfc25c19e44af7d7b10a6fed2a16b94e42d2810009) and closed in [`c65e5d81…`](https://stellar.expert/explorer/testnet/tx/c65e5d818d544c02fd6e2a619985470f75f861dd0bd41ef8c164edcf48213ea0)
- The proof: [`docs/sample-proof.json`](docs/sample-proof.json)

Check either file on the [bill page](https://sachet-bill.vercel.app), or with `pnpm verify <file>`.

The rest are in [docs/EVIDENCE.md](docs/EVIDENCE.md). They cover:

- Full sessions from the web app, the terminal and a script, with bills that verify.
- A changed bill fails the check.
- If the buyer starts closing alone, the gateway still collects exactly what it earned.
- If there is no gateway at all, the buyer gets the deposit back.

**Simulated, not real people:** the tests also run 105 scripted buyers through the real gateway and client, with a pretend chain and made-up answers. Some leave in the middle of an answer, spend the whole deposit, or press close twice. Every bill they get adds up. This shows the billing holds. It does not show that people understand Sachet or want it.

Checking a voucher took a median of 3 ms, or more than a second with the SDK's default chain read. See [docs/LATENCY.md](docs/LATENCY.md) for how it was measured.

## Limits

The main ones are below. The rest are in [docs/LIMITS.md](docs/LIMITS.md).

- The first payment in a session includes an opening charge of 0.0025 XLM, because closing a channel on Stellar costs the gateway a fee. A very short chat costs mostly that. Set `OPENING_FEE_BASE` to change it.
- The bill proves the prices you agreed to and what you paid. A proof file shows that the seller signed a wrong count. Neither can prove which model answered, that the answer is good, or that the seller did not make it longer than needed.
- A proof does not get your money back. You lose at most the one padded payment. At the current price that is 0.00016 XLM, or 0.00266 XLM if it is the first payment.
- A bill file does not hold the text, so on its own it cannot show a wrong count. Bills from before 25 Dec 2026 have no signed price list, and the checker says so.
- A character is one Unicode code point. An emoji or an accented Yoruba letter can be more than one. Spaces and formatting marks, such as the stars around bold text, count too.
- Until 27 Dec 2026 Sachet charged by the streamed piece, which a buyer could not count. The longer [iPhone video](https://github.com/mallison031/sachet/raw/main/video/sachet-iphone-chat.mp4) and the older bills in [docs/EVIDENCE.md](docs/EVIDENCE.md) show that unit.
- The channel contract has not been audited.
- You cannot pay in naira. Amounts are shown in naira first, at a fixed, dated rate that is only a guide. [docs/NAIRA.md](docs/NAIRA.md) names a company that says it turns naira into money in a Stellar wallet, and says what is still missing.
- Two real models have been tested: Qwen 2.5 0.5B on our own computer, and `openai/gpt-oss-20b` on Groq in the public chat. Their answers can be wrong.
- We have not yet run a planned test with people outside the project. [docs/TESTERS.md](docs/TESTERS.md) is the plan for it.

## Checks

```
pnpm check                    lint, types and tests
pnpm verify <file>            check a bill or a proof of overcharging
pnpm channels                 count the payment channels opened on testnet this week
pnpm example-seller --live    a seller that is not an AI chat. Add --cheat to see it caught
pnpm e2e --live               real session through the running gateway
pnpm recovery-check --live    both ways a buyer gets money back
```

Those with `--live` send real testnet transactions from throwaway accounts.

## Related work

Paying for AI by the token is not a new idea. Stellar's MPP channel demo, Trickle, Sip, MeterTab, Leash Orbit Mou, Tollstream and ToPayXLM all work on it or something close. Leash Orbit Mou also counts from the text the buyer receives. Sachet focuses on a bill both sides sign, proof the buyer can show to others, and a package other sellers can use.

## Provenance

The code was written for Stellar Hacks: Full Orbit, with help from AI coding tools. No code was copied from the projects above. `contracts/one-way-channel` is Stellar's contract, unmodified, under its own Apache 2.0 license. See its [VENDORED.md](contracts/one-way-channel/VENDORED.md). `@stellar/mpp` is pinned to an unreleased commit because the published version depends on an older Stellar SDK that upstream reports cannot read current testnet ledgers.

The Archivo font, in `video/assets/fonts` and in the web app, is under the [SIL Open Font License](video/assets/fonts/OFL.txt). The chat page and the video load Space Grotesk, DM Sans and JetBrains Mono from Google Fonts. The video's voice is a computer voice, made with Kokoro. Its music and clicks are made by `video/sound.py`.

The rest of the code and text is under the [MIT license](LICENSE).
