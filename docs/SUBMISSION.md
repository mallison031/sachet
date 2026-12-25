# DoraHacks submission draft

**Name:** Sachet

**One line:** Pay-as-you-go AI chat on Stellar, with a bill you can check yourself.

**Description**

In Nigeria, small sachets sell because people can buy just what they need today. AI subscriptions work the other way: a monthly price and an international card.

Sachet lets you put down a small deposit, pay for each piece of an answer as it arrives, and take back what you do not use. It uses Stellar's MPP payment channels, so a whole session needs only an opening and a closing transaction.

You can pay the deposit from your own Stellar wallet, and the change goes straight back to it. The wallet approves the deposit once, so nothing pops up for each piece. If you have no wallet, Sachet makes a free test one for you.

Closing a channel costs the gateway a network fee, so your first payment includes a flat opening charge of 0.0025 XLM. You see it before you deposit, and you pay nothing if you ask nothing. In a live test on 24 Dec 2026, a short chat paid 0.00282 XLM in total and the closing fee was 0.0022697 XLM.

When you finish, your browser checks the bill itself. It checks every price and payment signature, then compares the total with the closing transaction on Stellar. It also compares the bill with the answer you received, so a piece that is missing, changed or never arrived shows up. Anyone else can check a bill too: the web app has a page for it that needs no wallet, session or gateway. If the gateway disappears, you can take back the money you did not spend.

**What works:** web app, terminal chat, gateway, bill checker and deposit recovery, all run on testnet.

**On-chain proof (Stellar testnet), from one web app session, before the opening charge was added:**

- Channel contract: https://stellar.expert/explorer/testnet/contract/CBLQSBO7MFDZWN4HKLKFYAF4LN6HJXG55A6XV2I25MMFELBC2NSYHTZJ
- Opened: https://stellar.expert/explorer/testnet/tx/c937ae327bf0abf92fdecbde480955eaa5475cf42e3984b677dea4374cc0af1d
- Closed: https://stellar.expert/explorer/testnet/tx/30f6dbd0a5643269a7810c28c36379e34cee2d6bdf2ed9331fc9a30d10942a8e
- A later terminal session with the opening charge, closed: https://stellar.expert/explorer/testnet/tx/d14e35a89ff251830646365af1de516cfeddffd2982a94102efcf6ff225f33a6
- A web app session paid from an Albedo wallet, with 0.99718 of 1 XLM returned to it, closed: https://stellar.expert/explorer/testnet/tx/5f4073b539857cc98b39486292f1cfb27c84fab20f9736b7246e129b40eba2db
- All other sessions and recovery tests: https://github.com/mallison031/sachet/blob/main/docs/EVIDENCE.md

**What does not yet:** it is testnet only and uses test XLM. If Ollama is running, `pnpm start` uses a model you already have. If not, a stand-in repeats fixed text, so nothing needs downloading. Real answers were tested with one small model, Qwen 2.5 0.5B on Ollama. The bill cannot prove which model answered. Albedo is the only wallet proven in a live session. Varial (formerly Freighter) can be connected too, but has only been tested with a pretend wallet. Nobody outside the project has used it yet. Scripted buyers test it on a fake chain, but they are not real users.

**Run it:** `pnpm install`, then `pnpm start`, then open http://127.0.0.1:5173. You need Node 22.23.4 or newer and pnpm 11. The live page below only checks bills, because the chat needs the gateway.

**Live page, nothing to install (see a real bill pass and a forged one fail):** https://mallison031.github.io/sachet/

**Demo video (downloads, 6 MB, 48 seconds, app screens use sample data, made before wallets could be connected):** https://github.com/mallison031/sachet/raw/main/video/sachet-demo.mp4

**Repository:** https://github.com/mallison031/sachet
