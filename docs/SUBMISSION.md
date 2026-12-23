# DoraHacks submission draft

**Name:** Sachet

**One line:** Pay-as-you-go AI chat on Stellar, with a bill you can check yourself.

**Description**

In Nigeria, small sachets sell because people can buy just what they need today. AI subscriptions work the other way: a monthly price and an international card.

Sachet lets you put down a small deposit, pay for each piece of an answer as it arrives, and take back what you do not use. It uses Stellar's MPP payment channels, so a whole session needs only an opening and a closing transaction.

When you finish, your browser checks the bill itself. It checks every price and payment signature, then compares the total with the closing transaction on Stellar. If the gateway disappears, you can take back the money you did not spend.

**What works:** web app, terminal chat, gateway, bill checker and deposit recovery, all run on testnet. Hashes are in `docs/EVIDENCE.md`.

**What does not yet:** it is testnet only and uses test XLM. The default model is a stand-in that repeats fixed text, so judges can run it without a download. Real answers were tested with one small model, Qwen 2.5 0.5B on Ollama. The bill cannot prove which model answered. Nobody outside the project has used it yet.

**Run it:** `pnpm install`, then `pnpm start`, then open http://localhost:5173.

**Repository:** https://github.com/mallison031/sachet
