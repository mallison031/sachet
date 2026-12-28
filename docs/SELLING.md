# Sell AI from your own computer

For someone with a computer that can run a small model: a campus tech club, a cyber cafe, a developer. You set the price. Buyers pay you directly on Stellar, piece by piece, and no payment company sits in between.

**This is testnet only.** You can try all of it today, but the money is free test money.

## 1. Run a model
Install [Ollama](https://ollama.com) and get a model. This one is about 400 MB:
```
ollama pull qwen2.5:0.5b
```
A bigger model gives better answers and needs a stronger computer. Check that the model's license allows you to sell its answers.

## 2. Start Sachet
```
pnpm install
pnpm start
```
Try it at http://127.0.0.1:5173. The first start makes your keys in `.env`. Keep that file private: whoever has it can take what you earn.

## 3. Set your price
In `.env`:

| Setting | Meaning | Now |
|---|---|---|
| `PRICE_PER_1K_UNITS_BASE` | Price of 1,000 characters of answer. 10,000,000 is 1 XLM | `25000`, or 0.0025 XLM |
| `OPENING_FEE_BASE` | Added once to a buyer's first payment, to cover your closing fee | `25000`, or 0.0025 XLM |
| `CHUNK_UNITS` | Characters sold in one payment. 64 at most, because buyers refuse more | `64` |
| `MAX_OPEN_SESSIONS` | Most buyers at once | `200` |

**If your `.env` is from before 28 Dec 2026,** it still says `100000` and `16`, for the older and bigger unit. Change both to the numbers above, or you charge four times too much.

Restart after a change. Buyers sign your price list when they open a session, so an open session keeps its old prices.

The price now is for testing. It was not worked out from electricity, a computer or a hosted model. Work out yours before charging anyone.

You pay a network fee each time a session closes. It was about 0.00227 XLM in our runs until 27 Dec 2026 and 0.0025364 XLM on 28 Dec. If it keeps rising, raise `OPENING_FEE_BASE` with it. If a buyer opens a session and asks nothing, you pay it and earn nothing.

Your key also signs every piece you sell: the count, a fingerprint of the text and the price. Buyers' apps refuse a seller who does not sign, and a buyer keeps your signature as proof of what you billed.

## 4. Let other people in
```
pnpm start --public
```
This serves the web app and the gateway from one address, `http://127.0.0.1:8787`. In a second terminal, point a tunnel at it. Cloudflare's [quick tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/) needs no account:
```
cloudflared tunnel --url http://127.0.0.1:8787
```
It prints an https address you can send to people. They can chat from a phone.

Before you share it:
- **It stops when your computer sleeps or you close the terminal,** and the address is new every time. Cloudflare says quick tunnels are for testing, with no promise that they stay up.
- **Anyone with the address can use your model.** Sachet does not check what people ask. Share it with people you know, and stop it when they are done.
- Ask buyers to close their session before you stop. If you stop first, they can still take back the unspent money themselves, after a wait of about an hour.
- Use `--public` only behind a tunnel. It trusts the tunnel to say who each visitor is, for the rate limit.

We ran one session through a Cloudflare quick tunnel on 25 Dec 2026, from a browser on the same computer. See [EVIDENCE.md](EVIDENCE.md). Over a phone hotspot, the page took about 22 seconds to load the first time. The gateway now compresses the page's scripts, from 994 KB to 245 KB for the largest. We have not timed that through a tunnel yet.

To keep it running while your computer is off, see [HOSTING.md](HOSTING.md).

## What you cannot do yet
- Take real money.
- Sell more than one model from one gateway.
- Prove to buyers which model answered. The bill proves the prices they agreed to and what they paid, not the model.
