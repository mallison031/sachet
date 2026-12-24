# DoraHacks submission draft

**Name:** Sachet

**One line:** Pay-as-you-go AI chat on Stellar, with a bill you can check yourself.

**Description**

In Nigeria, small sachets sell because people can buy just what they need today. AI subscriptions work the other way: a monthly price and an international card.

Sachet lets you put down a small deposit, pay for each piece of an answer as it arrives, and take back what you do not use. It uses Stellar's MPP payment channels, so a whole session needs only an opening and a closing transaction.

When you finish, your browser checks the bill itself. It checks every price and payment signature, then compares the total with the closing transaction on Stellar. If the gateway disappears, you can take back the money you did not spend.

**What works:** web app, terminal chat, gateway, bill checker and deposit recovery, all run on testnet.

**On-chain proof (Stellar testnet), from one web app session:**

- Channel contract: https://stellar.expert/explorer/testnet/contract/CBLQSBO7MFDZWN4HKLKFYAF4LN6HJXG55A6XV2I25MMFELBC2NSYHTZJ
- Opened: https://stellar.expert/explorer/testnet/tx/c937ae327bf0abf92fdecbde480955eaa5475cf42e3984b677dea4374cc0af1d
- Closed: https://stellar.expert/explorer/testnet/tx/30f6dbd0a5643269a7810c28c36379e34cee2d6bdf2ed9331fc9a30d10942a8e
- All other sessions and recovery tests: https://github.com/mallison031/sachet/blob/main/docs/EVIDENCE.md

**What does not yet:** it is testnet only and uses test XLM. The default model is a stand-in that repeats fixed text, so judges can run it without a download. Real answers were tested with one small model, Qwen 2.5 0.5B on Ollama. The bill cannot prove which model answered. Nobody outside the project has used it yet.

**Run it:** `pnpm install`, then `pnpm start`, then open http://localhost:5173.

**Repository:** https://github.com/mallison031/sachet
