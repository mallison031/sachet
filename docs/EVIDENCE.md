# Evidence

Real output from real testnet runs only.

Every session here was sold by the streamed piece, the unit Sachet used until 27 Dec 2026, unless its section says otherwise.

## A live bill signed by both sides, 28 Dec 2026

One question in the web app on the live site, at phone size, answered by `openai/gpt-oss-20b`. It went through a relay on our own computer. We ran this ourselves. The bill is `sample-statement.json`.

Channel `CC3D6GANBXEGJJFH5IYYBNBECDG7XYCHYPTCT7PCNI2PFWY7MVZ2UFNC`:

| Step | Transaction |
|---|---|
| Open, 10,000,000 stroops deposited | [`19733708fd6aa2bec10175fb93b17953c5d6b1421701ad8295715e6d4d7083b4`](https://stellar.expert/explorer/testnet/tx/19733708fd6aa2bec10175fb93b17953c5d6b1421701ad8295715e6d4d7083b4) |
| Close, 29,975 paid and 9,970,025 returned | [`c3e206ae6eb840c567a4e2982489a12bef1b0de785cf0a3397a93777149ba65f`](https://stellar.expert/explorer/testnet/tx/c3e206ae6eb840c567a4e2982489a12bef1b0de785cf0a3397a93777149ba65f) |

Four payments of 64, 64, 64 and 7 characters, plus the 25,000 stroop opening charge. The seller signed all four pieces. The buyer's app counted 199 characters, with Yoruba, Japanese and an emoji among them, and the bill says 199. All eight checks passed.

**With the free money service blocked:** we made Friendbot hang on purpose for this run. The page gave up on it after 20 seconds, and the live server got the money instead. The session was open 38 seconds after we pressed the button.

**Closing costs more than it did.** The network fee was between 22,682 and 22,717 stroops in all 12 closings on this page up to 27 Dec at 21:31 UTC, between 22,918 and 23,149 later that evening, and 25,364 here. We have not looked into why.

## A seller caught cheating, with proof, 27 Dec 2026

`pnpm example-seller --live --cheat` runs our own small seller of translated phrases, which adds two characters to the count of one phrase on purpose. We ran this ourselves, with free test money.

Channel `CBQY5BGNTDO2Q4ZR6F4BGLYNM4UHIPMGAAKOTBD2LMQBVSLILCGO53KN`:

| Step | Transaction |
|---|---|
| Open, 10,000,000 stroops deposited | [`bb9c91cab7b581e28e2d43bfc25c19e44af7d7b10a6fed2a16b94e42d2810009`](https://stellar.expert/explorer/testnet/tx/bb9c91cab7b581e28e2d43bfc25c19e44af7d7b10a6fed2a16b94e42d2810009) |
| Close, 25,850 paid and 9,974,150 returned | [`c65e5d818d544c02fd6e2a619985470f75f861dd0bd41ef8c164edcf48213ea0`](https://stellar.expert/explorer/testnet/tx/c65e5d818d544c02fd6e2a619985470f75f861dd0bd41ef8c164edcf48213ea0) |

The third piece was "Bonne nuit", which has 10 characters. The seller billed 12 and signed that. The buyer stopped, and never asked for the fourth phrase. The seller's bill passes all eight checks, because its sums and signatures are right. The proof, `sample-proof.json`, shows the lie. We ran `pnpm verify` on four versions of it:

| Version | Result |
|---|---|
| As saved | `PROVEN`, 12 characters billed for a piece that holds 10 |
| Count changed to 14 | `NOT PROVEN`, this account did not sign this piece with this count |
| One letter of the text removed | `NOT PROVEN`, this is not the text the seller signed for |
| Another seller named | `NOT PROVEN`, wrong signature, and the channel pays another account |

The same command without `--cheat` sold all four phrases. Its bill, signed by both sides, passed every check.

| Step | Transaction |
|---|---|
| Open | [`ad2e8f94b7d119d8cf6f950f89349ef1f30f1f449c25228f35075f6c520535d9`](https://stellar.expert/explorer/testnet/tx/ad2e8f94b7d119d8cf6f950f89349ef1f30f1f449c25228f35075f6c520535d9) |
| Close, 26,025 paid and 9,973,975 returned | [`9491d020579e4c57e92acf55c75d7996fe1ff5eeaa1301b060e89d2d9b89d8dc`](https://stellar.expert/explorer/testnet/tx/9491d020579e4c57e92acf55c75d7996fe1ff5eeaa1301b060e89d2d9b89d8dc) |

**In the web app:** we also opened the chat against a seller changed to send two characters fewer than it billed, on our own computer. The page stopped after that piece, kept the proof through a reload, and gave the change back. The saved proof passed `pnpm verify`. Closed in [`8dc2b4b48b33ee8d20a49b9f9eaa87076fee3d8270a46741881fff8b08a2f386`](https://stellar.expert/explorer/testnet/tx/8dc2b4b48b33ee8d20a49b9f9eaa87076fee3d8270a46741881fff8b08a2f386).

## How many payment channels others open, 21 to 27 Dec 2026

`pnpm channels` counts the public events of the one-way channel contract, from anyone's builds of it. We ran it on 27 Dec 2026 at about 22:12 UTC:

```
One-way payment channels opened on Stellar testnet, 2026-12-21T00:32 to 2026-12-27T22:12 UTC
  3,868 channels
  746 accounts they were opened to
  1,839 accounts that opened them
  2,304 where the receiver was paid
```

At least 37 of them were ours. Anyone can open a channel on testnet, so many are probably tests and automated runs, and we do not know who is behind them. Stellar's public server keeps about seven days, so a later count covers other days.

## The first bill charged by the character, 27 Dec 2026

One question with `pnpm chat` on the live site, answered by `openai/gpt-oss-20b`, just after the change went live. It went through a relay on our own computer. We ran this ourselves. The bill was `sample-statement.json` until 28 Dec 2026 and is in this repo's history.

Channel `CDBIP3KHZ3YPXZVQ6NIO5M2T4EQ4ANPZHNBGKLOTPXFZNTKU3QLPMV3O`:

| Step | Transaction |
|---|---|
| Open, 10,000,000 stroops deposited | [`39e757543dfb7d6ce5101140729843b91180996c1b341c635254ef02114576ad`](https://stellar.expert/explorer/testnet/tx/39e757543dfb7d6ce5101140729843b91180996c1b341c635254ef02114576ad) |
| Close, 30,775 paid and 9,969,225 returned | [`60bbcc2c9fda335670bef0af54cf394cd1df07613f600ec0809592907ce75c26`](https://stellar.expert/explorer/testnet/tx/60bbcc2c9fda335670bef0af54cf394cd1df07613f600ec0809592907ce75c26) |

Four payments of 64, 64, 64 and 39 characters, plus the 25,000 stroop opening charge. The buyer's app counted 231 characters, with Japanese and an emoji among them, and the bill says 231. It passed every check.

## The session in the demo video, 27 Dec 2026

One question on the live site, answered by `openai/gpt-oss-20b` and filmed through a relay on our own computer. We ran this ourselves. The seller billed 337 characters in 6 payments and the buyer's app counted 337. It paid 0.0033425 XLM, got 0.9966575 back and passed every check. Closed in [`8fb574906e00a22d3e2e440b460b33365c0951835374c10eeaa1252f957634f3`](https://stellar.expert/explorer/testnet/tx/8fb574906e00a22d3e2e440b460b33365c0951835374c10eeaa1252f957634f3).

An earlier take of the same scene billed and counted 306 characters, and closed in [`f3b710b08b9e4a1cb78d8a2e27f8a3d5fbefcb08814d817c5bb04d3c7f409e6b`](https://stellar.expert/explorer/testnet/tx/f3b710b08b9e4a1cb78d8a2e27f8a3d5fbefcb08814d817c5bb04d3c7f409e6b). We did not use it, because the recording showed extra mouse pointers.

The video's first scenes use the bill checker page, with the sample bill it had on 27 Dec. The forged bill and the seller who bills 12 characters for 10 are made up on purpose, and the video says so.

## Practice bank top-ups, 27 Dec 2026

Stellar's official test cash-in service plays the bank. No real money or naira is involved, and it keeps 10% as a practice fee. We used made-up details. We ran these ourselves.

| Test | Transaction |
|---|---|
| A script, before the button existed: 1 asked for, 0.9 test XLM arrived | [`8d32c518b7c27facc0656c862bb3abe49b8db6f3ee5e0722c095ee5796f6d7f3`](https://stellar.expert/explorer/testnet/tx/8d32c518b7c27facc0656c862bb3abe49b8db6f3ee5e0722c095ee5796f6d7f3) |
| The button in the app, on our own computer: 5 asked for, 4.5 test XLM arrived | [`4e39e228c7b0ff5e0c651b23001e6f856e080785abaca663b080089dc0b1acac`](https://stellar.expert/explorer/testnet/tx/4e39e228c7b0ff5e0c651b23001e6f856e080785abaca663b080089dc0b1acac) |

A paid chat with the same version of the app closed in [`557a70a61c21c1e321f51ac6e2a2afd719b7c575afa9511aadade798fb75504f`](https://stellar.expert/explorer/testnet/tx/557a70a61c21c1e321f51ac6e2a2afd719b7c575afa9511aadade798fb75504f) and passed every check. It used another test wallet. The wallet topped up in the app also locked a deposit for real, 40 seconds after its money arrived, in [`4662d64990023e5a1364adcf70b3617019c353df0d6498bb9def320862ad3553`](https://stellar.expert/explorer/testnet/tx/4662d64990023e5a1364adcf70b3617019c353df0d6498bb9def320862ad3553). We did not finish that session, so a whole chat paid from a topped-up wallet has only been covered by a test with a pretend chain.

## A real AI app pays through `pnpm proxy`, 27 Dec 2026

The app was [`llm`](https://github.com/simonw/llm) 0.38, an open-source command-line tool made by someone else. It was not changed, only given the proxy's address, model name and key. It used the live site through a relay on our own computer, charged by the character, with answers from `openai/gpt-oss-20b`. We ran this ourselves.

It asked a question about a tailor's profit, asked a follow-up that needed the first answer, and summarised `docs/BILL_FORMAT.md`.

Channel `CAA3WSWMY4NPDE22EPVYZF2Q6MK4DQ2CILURHQWS5ZF5A7PAZ5DQAVLK`:

| Step | Transaction |
|---|---|
| Open, 10,000,000 stroops deposited | [`ab570e124a908bbf0844f126a316232b3b167e8f240862ef41dc610d7ed281b2`](https://stellar.expert/explorer/testnet/tx/ab570e124a908bbf0844f126a316232b3b167e8f240862ef41dc610d7ed281b2) |
| Close, 42,775 paid and 9,957,225 returned | [`db328a90ad0146d8b81f9f068fb9e37b51869d3079dbdd0978a122c1641b71f7`](https://stellar.expert/explorer/testnet/tx/db328a90ad0146d8b81f9f068fb9e37b51869d3079dbdd0978a122c1641b71f7) |

The answers were 106, 51 and 554 characters, sold in 12 payments. `llm` keeps its own history, so we compared that with the bill using a separate script. All 12 character counts and all 12 text hashes were the same. The bill passed `pnpm verify`.

An earlier try the same day bought nothing, because our `llm` settings left out `api_key_name` and the proxy refused the key. That session closed with nothing paid.

## The first bill with a signed price list, 25 Dec 2026

One terminal question, answered by Qwen 2.5 0.5B on Ollama. The bill is `piece-statement.json`, called `sample-statement.json` until 27 Dec 2026.

Channel `CAV5WPN33YWPKAH4O6MJ6QLT6PHPBTCA2FWQYWPYG7XN7UNQSK4CLXDL`:

| Step | Transaction |
|---|---|
| Open, 10,000,000 stroops deposited | `8162b9e8d6152392e32cb90ab3b02cb52637888539d1c5a466d03fb1d08d7014` |
| Close, 26,800 paid and 9,973,200 returned | `7c0be00ef973b1f362f0cb3acd8261fee18f504607f712f452d3fb63a4554266` |

18 pieces, plus the 25,000 stroop opening charge. We ran `pnpm verify` on four versions of the bill:

| Version | Result |
|---|---|
| As issued | `PASS  The statement matches the chain` |
| Half the price and twice the pieces | `FAIL  The buyer signed this price list` |
| Total paid lowered by 1,000 | `FAIL  Totals add up` and `FAIL  Closing transaction matches the chain` |
| Half the price, twice the pieces, signature removed | `PASS  The payments match the chain, but the prices are not proven` |

## The public chat in a browser, 26 Dec 2026

Two questions in the web app on Render, paid from its free test wallet and answered by `openai/gpt-oss-20b` on Groq. The browser reached Render through a small relay on our computer, because our network could not reach one of its servers. We ran this ourselves, so it is not user testing.

- Deposit 1 XLM. Paid 0.01066 XLM in 52 payments. Returned 0.98934 XLM.
- Closed: [`234cbaa642b3f0b1ee95e4c0a1ea81a864d302c9e70ac078ca197f4f16c91442`](https://stellar.expert/explorer/testnet/tx/234cbaa642b3f0b1ee95e4c0a1ea81a864d302c9e70ac078ca197f4f16c91442)
- Opening took 14.5 seconds. The first text came after about 1.2 seconds. Closing and checking the bill took 4.6 seconds.
- The first answer held a table. The second question needed the first one to make sense, and was answered.
- The bill passed every check.

### A long chat on an iPhone simulator, and how much text a piece holds

Eleven questions in one session on the live site, on 27 Dec 2026, in Safari on Xcode's iPhone 18 Pro simulator, through a relay on our own computer. We ran this ourselves. One question was sent half typed by mistake, and the model refused it.

- Deposit 1 XLM. Paid 0.05956 XLM in 361 payments. Returned 0.94044 XLM.
- Closed: [`48e47bae447f3a88c8a48536b22bae6f37b19007110d2c70c5831b28a18d4562`](https://stellar.expert/explorer/testnet/tx/48e47bae447f3a88c8a48536b22bae6f37b19007110d2c70c5831b28a18d4562)
- The bill passed every check.
- The 5,706 pieces held 21,920 characters, or 3.8 each. Answer by answer it was between 2.9 and 4.4. The lowest were a loan sum and an advert in English, Pidgin and Yoruba.
- This is one model and one chat. It shows what is normal here, not that every seller is honest.

### The session in the first demo video, replaced on 27 Dec 2026

One suggested question on the same live site, filmed on 26 Dec 2026 through the same kind of relay. We ran this ourselves too. The video speeds up the waits for opening and closing, and nothing else.

- Deposit 1 XLM. Paid 0.00382 XLM in 9 payments. Returned 0.99618 XLM.
- Closed: [`331b6cea43284b221bcf13f3b25dcb7dfde6a7de5a3fb2a0959101e71f3f043c`](https://stellar.expert/explorer/testnet/tx/331b6cea43284b221bcf13f3b25dcb7dfde6a7de5a3fb2a0959101e71f3f043c)
- Opening took 13.4 seconds, and closing with the bill check 10.7 seconds.
- The bill passed every check.

### A short terminal chat on the live site, 27 Dec 2026

One question with `pnpm chat`, through the same kind of relay, just after a new version went live. We ran this ourselves.

- Deposit 1 XLM. Paid 0.00315 XLM in 5 payments for 65 pieces. Returned 0.99685 XLM.
- Closed: [`96f3f3644ae11623d513a51b171301f4b25afa7d179a8035be407ede82bd09dc`](https://stellar.expert/explorer/testnet/tx/96f3f3644ae11623d513a51b171301f4b25afa7d179a8035be407ede82bd09dc)
- The bill passed every check.

## A dropped connection, 26 Dec 2026

Two questions in the web app on our own computer, with the stand-in model. A relay lost the reply to the first payment and cut the reply to the third one halfway.

- Deposit 1 XLM. Paid 0.00314 XLM in 4 payments. Returned 0.99686 XLM.
- Closed: [`f7d6fe7e85f59a13f8284fddbb317be350110e2294a9ae323715efe78b96899e`](https://stellar.expert/explorer/testnet/tx/f7d6fe7e85f59a13f8284fddbb317be350110e2294a9ae323715efe78b96899e)
- Both answers arrived complete, nothing was paid twice, and the bill passed every check.

## A session on a public server, 26 Dec 2026

The gateway ran on Render's free plan, with `openai/gpt-oss-20b` on Groq. A script paid through its public address, from a throwaway wallet. The network we tested from could not reach one of Render's servers, so the script used another one for the same address.

- Deposit 1 XLM. Paid 0.0029 XLM in 3 payments. Returned 0.9971 XLM.
- Opened: [`a62fc9e8116c3ad183fc14f4b65dcf58312ee810f6979a769b1bcada35ddd6db`](https://stellar.expert/explorer/testnet/tx/a62fc9e8116c3ad183fc14f4b65dcf58312ee810f6979a769b1bcada35ddd6db)
- Closed: [`9ad9b02793674ae803a08d79526bf480cb10aa33076788aa42aa4cb92820ba95`](https://stellar.expert/explorer/testnet/tx/9ad9b02793674ae803a08d79526bf480cb10aa33076788aa42aa4cb92820ba95)
- The first text came after 1.4 seconds, and the whole answer after 2.2 seconds.
- The bill passed every check. A copy with one piece count changed failed.
- The question was a sum about selling eggs, and the answer was right.

## Sessions with a real model, 23 Dec 2026

Answers came from `qwen2.5:0.5b` on Ollama 0.40.23, on the same laptop. Each session deposited 10,000,000 stroops, and both statements passed the verifier.

| Session | Channel | Paid | Close |
|---|---|---|---|
| Terminal, two questions | `CDCWIBKKFE455I2WXPMVAVHGIJCHSS6PFJJ4ZVVDRCQYWGW3IPM3225O` | 5,000 | `954f59d7e4b13dc626afc024da30d669d7ca1a2059bc946f0cd79d1d2c9b3076` |
| Web app, two questions | `CBLQSBO7MFDZWN4HKLKFYAF4LN6HJXG55A6XV2I25MMFELBC2NSYHTZJ` | 29,800 | `30f6dbd0a5643269a7810c28c36379e34cee2d6bdf2ed9331fc9a30d10942a8e` |

In the web app, "Stop paying" was pressed after 6 payments. One payment already under way finished, and no more followed.

In a separate answer sent straight to the model, we counted 161 pieces and the model reported 162 output tokens. This is one sample.

## Sessions with the stand-in model, 23 Dec 2026

The payments are real testnet transactions. The answers came from the stand-in model, which repeats a fixed text. Each session deposited 10,000,000 stroops.

| Session | Channel | Paid | Close |
|---|---|---|---|
| Script, `pnpm e2e --live` | `CCLSB7RVHO6L3W33AKRICQB65NHJ527CT6LUXD4VBPCFRMBLENE4CXOO` | 3,200 | `c70f5ce9b829a5c6ae553ca82c6c18a5825f9571a81e681e47c7c625d8b9c434` |
| Web app, with a page reload between two questions | `CDS2JOATJ6UTKAB4ZV7LQVKME5EQ4FE555MBVIRON76J4OE7OII765MF` | 6,400 | `a20c105a8483aaf567ae2e2b2018c8a28e0879dc928897b54fa9ddc0d1e4a191` |
| Terminal, `pnpm chat` | `CAGL3JW5LDEMTM7JCQNK6HBHH5XGPY64RPS3A5M2VIUJ7NOXDPNKBIK3` | 6,400 | `239b8d0b06f27c90117ff2e178fc91a8229f956baf593a0c9fb1d93cb9bb6615` |

All three statements passed the verifier.

`pnpm recovery-check --live`:

- The buyer started closing alone. The gateway noticed, closed first in `48758c1ced72ed2bf03f7c7036bc9caece1676ab1ff140a14fb4055cfffb1106` and kept the 3,200 stroops it had earned.
- With no gateway involved, the buyer took a whole deposit back in `135e4d0f90696160253067212cc55e43bc44615e514f66750f052a8556c3ba36`. After the network fee, 9,993,379 of 10,000,000 stroops came back.

Outage test in the web app: the gateway was stopped after a paid answer, and the buyer started recovery from the page. When the gateway came back, it closed the session in `614fb47443777a7f8393d2209ca0f9d63a10eb28c6a665c054c612f23e2d23f6`, and the browser verified the bill.

## Sessions that close themselves, 24 Dec 2026

Stand-in model, 10,000,000 stroops deposited in each, 3,200 paid and 9,996,800 returned. Both statements passed the verifier.

| Session | Channel | Close |
|---|---|---|
| Left idle. The gateway closed it, with the limit set to 20 seconds for the test | `CB6H6OGAMCBTJRM4XXR7BI6RJLGNYRCSJ36Z64IYSDSMIHWRSKCZS23N` | `dd8968e1335f2f0ab0fd77bfaed34bc9adfa08c842a9e808d09f3b0be20640f3` |
| Terminal chat, Ctrl+C pressed during the answer | `CCFCOZSLNYN75KXXFDHLJL4D57K6MMWBCJDG66ND23ARWQI73FQC46X3` | `712b490c5a2adf3adf011fa2b7b43229f5ef5d30f6372af8447b1360ddf73eeb` |

After the idle close, the buyer asked again, was told the session had closed, and still got the bill. The answer had only two pieces and the second was already under way when Ctrl+C was pressed, so this run shows the close but not an answer being cut short. A test covers that.

## A session bought through `pnpm proxy`, 25 Dec 2026

Two requests in the OpenAI format, sent with `curl`, one normal and one streamed with `max_tokens` set to 32. Answers came from Qwen 2.5 0.5B on Ollama. A request with a wrong key was refused.

Channel `CCJQK3F7SRAJ4MEPGQ6J6KWX53YJDAAPZBYBOXLZ7ATCQFU5RPTFCF55`:

| Step | Transaction |
|---|---|
| Open, 10,000,000 stroops deposited | `1c1ce1751a25621d35c405817c7e1a28baed919d64f797b25fc7aadae459f213` |
| Close, 30,100 paid and 9,969,900 returned | `6dcc4ea5b3cec05bc656f3c617a842d21f3b74f42e4e25e9ddbe3fa297388832` |

The answers were 19 and 32 pieces, so 5,100 stroops plus the 25,000 opening charge. The second stopped at the limit the request set. The closing fee was 22,697 stroops and opening cost 149,115. The bill passed `pnpm verify`, and a copy with a changed total failed.

## A web app session with a signed price list, 25 Dec 2026

One question in the web app, paid from its free test wallet and answered by Qwen 2.5 0.5B on Ollama. The page was served by `pnpm start --public` and opened on the same computer. It was reloaded before closing, and nothing was lost.

Channel `CCJJLMBSELNW3IPA4J56YNFDE7ATRPMMXJ5DK4RLBMFML3EASYSUEYWZ`:

| Step | Transaction |
|---|---|
| Open, 10,000,000 stroops deposited | `c40ecc913544fa6bd734d643a243c4a8692b2d872901e5ecf8911e17c09e4769` |
| Close, 30,100 paid and 9,969,900 returned | `d8fa0c6cef99ef43c5a5a958539e6d9bb3c86e40a07e74fdc8002e9d32fd4c54` |

Four payments for 51 pieces, plus the 25,000 stroop opening charge. The page said the bill matches, and so did `pnpm verify`. A copy with half the price and twice the pieces failed.

## A web app session through a public tunnel, 25 Dec 2026

`pnpm start --public` behind a Cloudflare quick tunnel, opened at its public https address in a browser on the same computer. The computer was on a phone hotspot. The model was `qwen2.5:0.5b`.

- Deposit 1 XLM from a free test wallet. Paid 0.00287 XLM for 37 pieces in 3 payments. Returned 0.99713 XLM.
- Closed: [`e66f65dc4854d7d1295e9972d0f651b6f37f81f28983cf8a0c784d181f3a5e8e`](https://stellar.expert/explorer/testnet/tx/e66f65dc4854d7d1295e9972d0f651b6f37f81f28983cf8a0c784d181f3a5e8e)
- The payments arrived 2.8, 4.0 and 4.9 seconds after asking, so the tunnel passed the answer on as it came.
- Every check on the bill passed in the browser.
- The page's main script took about 22 seconds to load the first time.
- The model's answer about the moon's phases was wrong.

## The proxy carries on after an idle close, 25 Dec 2026

The gateway ran with its idle limit set to 20 seconds for the test. We sent one request with `curl`, waited until the gateway closed the idle session, then sent another. Answers came from Qwen 2.5 0.5B. The second session deposited exactly what the first returned.

| | First session | Second session |
|---|---|---|
| Channel | `CAFPG4LC4FAPQITVK6HBD4DEJIPCV3LZLF7DCJLTPFI44RTCRV2PSSK3` | `CBU5Q4V6ASTESC762DO62KWYSKRBAVKVXLMSWCSOCPHGHFRT5P4EDWVK` |
| Open | `8cbef53e3e4ecf1ec7aeca09807b1148201fdb5e1f3b5d35bdb606bdfcb0ad73` | `837d66861f95e7295347691dd6fd3fdeef2dbb9f447c43da2d44b20901299cc4` |
| Close | `8f17ce2cc75692e2a988adf8d7e0cb38ad547bec0e2f320e16b299f26587e26c` | `6c220e761000b9e21c26671ace63d3a9a995f58ca06f1176778d8f4b371e3034` |
| Deposit in stroops | 10,000,000 | 9,972,400 |
| Paid | 27,600 for 26 pieces and the opening charge | 27,500 for 25 pieces and the opening charge |
| Returned | 9,972,400 | 9,944,900 |

Both bills passed `pnpm verify`. A copy of the second with a changed total failed.

## A deposit from a connected wallet, 25 Dec 2026

The project's owner paid from their own Albedo wallet in the web app, with answers from the stand-in model. This is not user testing.

Channel `CAKY6QDYTPHM3PWWSWGDUWCEZ7FHPWZBV5ASYESJ4W3C7MSRUKKB6ELL`:

| Step | Transaction |
|---|---|
| Open, 10,000,000 stroops deposited by the wallet | `bf08eda5bd9bbc72efd0de4e0fb3c615a619367095b786ddb1ed580f2d29de0f` |
| Close, 28,200 paid and 9,971,800 returned to the same wallet | `5f4073b539857cc98b39486292f1cfb27c84fab20f9736b7246e129b40eba2db` |

Two payments, 32 pieces, plus the 25,000 stroop opening charge. The gateway paid a closing fee of 22,697 stroops, and the wallet paid 149,115 to open. Horizon showed both transfers. The bill passed `pnpm verify`, and a changed copy failed.

## A session with the opening charge, 24 Dec 2026

Terminal chat with the stand-in model, 10,000,000 stroops deposited, on channel `CBNYUKERFIVMBZ7JB5C7HZQ35JZ6PBJNOFGFW2U2PN2FPR3GX34TN5L5`. The two payments were 26,600 (1,600 plus the 25,000 charge) and 1,600. It closed in `d14e35a89ff251830646365af1de516cfeddffd2982a94102efcf6ff225f33a6`, and the statement passed the verifier.

The gateway earned 28,200 stroops and paid a 22,697 closing fee, so it kept 5,503. The two sessions earlier that day, before the charge existed, each earned 3,200 and lost money on the same fee.

## Verified statement, 23 Dec 2026

Command: `pnpm spike --live`, started 08:41 UTC. The statement it wrote is `spike-statement.json`, called `sample-statement.json` until 25 Dec 2026. It has no signed price list, so the checker now adds a note about that.
Channel `CBM5H3OTKKXPGFQZ4R3OS6WVCJLFLXGMWWSDQF4CZJAPIH3A7SXKSZR5`, 25 vouchers, 250,000 stroops paid and 9,750,000 refunded.
The text and units are simulated. The payments are real testnet transactions.

- Open: `17544783dfdf11b23b27b5c54ae303a271baf71217e48f06e6bdc64a3fb573ea`
- Close: `3f4724d5060a56fcbf2da628db27eb31e95f6cd10c85638ed193954f8323790e`

`pnpm verify` on it, as printed that day (exit code 0):

```
ok    Chunks and vouchers are complete and in order
ok    Chunk prices match the price list
ok    Vouchers match the running total
ok    Voucher signatures are valid
ok    Totals add up
ok    Closing transaction matches the chain
PASS  The statement matches the chain
```

Same statement with the last chunk and voucher removed and the totals adjusted to agree (exit code 1):

```
ok    Chunks and vouchers are complete and in order
ok    Chunk prices match the price list
ok    Vouchers match the running total
ok    Voucher signatures are valid
ok    Totals add up
FAIL  Closing transaction matches the chain
      It closed at 250000, the statement says 240000
      It used a different signature from the last voucher
      Token transfers do not match the payment and refund
FAIL  Do not trust this statement
```

The same run also recovered a second deposit without the recipient, on channel `CBOS272DJCTSZ5U2DXB72S6S5CYELULWX3PY5TBYJ6QXXICGOLEXAB7J`: refund `c690ad816da5346841838c69ac763f7e7891ff8326bbaf1d60d3d3871df038b9`.

## First full spike, 23 Dec 2026

Command: `pnpm spike --live`. Full raw output, including the closing transaction XDR: `spike-result.json`.
Wasm SHA-256: `d6cc3924d6ac0abb1f0847d8b9a844700711a510901c3dba5242a4f65dd7a735`

Paid session on channel `CCLLD3AZRX2U6QIQYSTF22WL7ZFAO2BU76KDYPTU6DVZHSNWWNO7K4BX`:

| Step | Transaction |
|---|---|
| Upload contract | `41e5d8c794debb8f605764958f702758d51df6372c9b8c828bc077530d2809af` |
| Open, 10,000,000 stroops deposited | `cf76520b9dc4ba39f42025c0a7da3348575a2fe106f1370e06ca1e747bcd01ce` |
| Close, 250,000 paid and 9,750,000 refunded | `04ce0591ac381f73adf66a0feea5092828d0b4c40d5baa91d25549c8494eec18` |

25 vouchers of 10,000 stroops were accepted. A replayed and an underpaid voucher were rejected.

Refund without the recipient, on channel `CB3S2OPUX62UZHET6K7MLYFQX2E7ZYQ3U6332OWGBESGIVS6CB3UIWAK`:

| Step | Transaction |
|---|---|
| Open | `7a55f60054fb78afb1501b7aa0892a1fec219e7b5f927217fc1a4d75508b3df7` |
| `close_start` | `9dd391ceb3589c3d7dfd48006d6cebd4c7899353db4c810e4e7d2251a4ac6703` |
| `refund` | `382d37c188c7a8a6012a25b1a9564f5099aa34eb76d7b60048e66ca69a83c10c` |

A refund before the waiting period was simulated and refused with contract error 3.
Horizon reported all six transactions as successful, and showed the same payout and refund amounts.

## Earlier runs the same day

Two runs stopped before closing. Their channels stay open with 1 test XLM each. Their keys were never saved.

- `CAYPRE2BGSIW2PH24URZAODG5ST56U6Y3FP4XEBZESQWILJUAICTJWNB`: a valid fourth voucher got a 402. The reason was not captured and it did not happen again, so the cause is unknown.
- `CA3EWEDKOE2GRQKXRTGZ7HV452HUE772MNSHGTT3FIPGNLHWN5CBZT6F`: a bug in the spike script, since fixed.
