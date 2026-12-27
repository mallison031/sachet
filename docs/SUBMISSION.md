# DoraHacks submission draft

**Name:** Sachet

**One line:** AI for the days you need it, paid by the piece on Stellar, with a bill you can check yourself.

**Description**

In Nigeria, small sachets sell because people can buy just what they need today. AI plans work the other way: you pay for the whole month.

**Who it is for:** people who need AI a few days a month, such as a student in exam week or a freelancer with one job on. ChatGPT now has a plan reported at ₦7,000 a month and payable in naira, so a missing card is no longer the main problem. Paying for 30 days to use 8 is. At our test prices those 8 days cost about ₦60. A real seller would charge more, and Sachet would stay cheaper until about ₦290 for 1,000 pieces. If a free plan covers you, or you use AI every day, Sachet is not for you. The README shows the working.

**Who sells:** anyone who can run a model, such as a campus tech club or a cyber cafe. `docs/SELLING.md` shows how.

Sachet lets you put down a small deposit, pay for each piece of an answer as it arrives, and take back what you do not use. It uses Stellar's MPP payment channels, so a whole session needs only an opening and a closing transaction.

You can pay the deposit from your own Stellar wallet, and the change goes straight back to it. The wallet approves the deposit once, so nothing pops up for each piece. If you have no wallet, Sachet makes a free test one for you.

Closing a channel costs the gateway a network fee, so your first payment includes a flat opening charge of 0.0025 XLM. You see it before you deposit, and you pay nothing if you ask nothing. In a live test on 24 Dec 2026, a short chat paid 0.00282 XLM in total and the closing fee was 0.0022697 XLM.

**Why the bill matters:** AI is often billed by the token, and the seller does the counting. A 2026 paper (https://arxiv.org/abs/2605.30040) found that a dishonest seller could overstate the count by a lot without being caught. With Sachet you see every piece you pay for, and hidden text is never charged for.

When you finish, your browser checks the bill itself. You sign the seller's price list when you open a session, so a bill with changed prices fails, even if all its sums add up. The browser checks that signature, every price and every payment signature, then compares the total with the closing transaction on Stellar. It also compares the bill with the answer you received, so a piece that is missing, changed or never arrived shows up. Anyone else can check a bill too: the web app has a page for it that needs no wallet, session or gateway. If the gateway disappears, you can take back the money you did not spend.

**What works:** a public chat anyone can open, the web app, terminal chat, gateway, bill checker and deposit recovery, all run on testnet. If the connection drops for a few seconds, the app gets the paid piece again and carries on. `pnpm proxy` lets existing AI apps that accept an OpenAI-compatible server pay through Sachet. It has been run live on testnet twice, with requests sent by `curl`. No particular app has been tested.

**On-chain proof (Stellar testnet), from one web app session with a signed price list:**

- Channel contract: https://stellar.expert/explorer/testnet/contract/CCJJLMBSELNW3IPA4J56YNFDE7ATRPMMXJ5DK4RLBMFML3EASYSUEYWZ
- Opened: https://stellar.expert/explorer/testnet/tx/c40ecc913544fa6bd734d643a243c4a8692b2d872901e5ecf8911e17c09e4769
- Closed: https://stellar.expert/explorer/testnet/tx/d8fa0c6cef99ef43c5a5a958539e6d9bb3c86e40a07e74fdc8002e9d32fd4c54
- A session on the public chat, with answers from `openai/gpt-oss-20b`, closed: https://stellar.expert/explorer/testnet/tx/234cbaa642b3f0b1ee95e4c0a1ea81a864d302c9e70ac078ca197f4f16c91442
- An earlier terminal session with the opening charge, closed: https://stellar.expert/explorer/testnet/tx/d14e35a89ff251830646365af1de516cfeddffd2982a94102efcf6ff225f33a6
- A web app session paid from an Albedo wallet, with 0.99718 of 1 XLM returned to it, closed: https://stellar.expert/explorer/testnet/tx/5f4073b539857cc98b39486292f1cfb27c84fab20f9736b7246e129b40eba2db
- A session bought through `pnpm proxy` with answers from Qwen 2.5 0.5B, closed: https://stellar.expert/explorer/testnet/tx/6dcc4ea5b3cec05bc656f3c617a842d21f3b74f42e4e25e9ddbe3fa297388832
- The sample bill on the live page, the first with a signed price list, closed: https://stellar.expert/explorer/testnet/tx/7c0be00ef973b1f362f0cb3acd8261fee18f504607f712f452d3fb63a4554266
- All other sessions and recovery tests: https://github.com/mallison031/sachet/blob/main/docs/EVIDENCE.md

**What does not yet:** it is testnet only and uses test XLM. It shows naira but cannot take it (`docs/NAIRA.md`). If Ollama is running, `pnpm start` uses a model you already have. If not, a stand-in repeats fixed text, so nothing needs downloading. Real answers were tested with two models: Qwen 2.5 0.5B on our own computer, and `openai/gpt-oss-20b` on Groq in the public chat. The bill cannot prove which model answered, or that text was split into pieces fairly. The app shows how much text each piece held, so a padded count is easier to notice. Albedo is the only wallet proven in a live session. Varial (formerly Freighter) can be connected too, but has only been tested with a pretend wallet. We have not yet run a planned test with people outside the project. Scripted buyers test it on a fake chain, but they are not real users.

**Run it:** `pnpm install`, then `pnpm start`, then open http://127.0.0.1:5173. You need Node 22.23.4 or newer and pnpm 11. Windows has not been tested. Or use the live chat below, with nothing to install.

**Live chat, with free test money and no wallet needed:** https://sachet-bill.vercel.app/chat. Answers come from `openai/gpt-oss-20b`, run by Groq, so do not type anything private. It runs on a free server that can sleep, so the first visit may take a minute or more. Everyone shares one free AI limit. If it is used up, the page says when to try again and you are not charged. If it is offline, use the bill checker below, the video, or `pnpm start`.

**Live bill checker, nothing to install (see a real bill pass and a forged one fail):** https://sachet-bill.vercel.app. If it does not open, the same page is at https://mallison031.github.io/sachet/

**Demo video (downloads, 10 MB, 48 seconds, with a computer voice; a real chat on the live site paid with test money, waits sped up):** https://github.com/mallison031/sachet/raw/main/video/sachet-demo.mp4

**Longer iPhone video (downloads, 12 MB, under 2 minutes, one live chat on an iPhone simulator with ten kinds of question, test money, waits sped up):** https://github.com/mallison031/sachet/raw/main/video/sachet-iphone-chat.mp4

**Repository:** https://github.com/mallison031/sachet
