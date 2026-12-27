# DoraHacks submission draft

**Name:** Sachet

**One line:** A receipt for AI that you can check yourself, down to the character, on Stellar.

**Description**

AI is often billed by the token, and the seller does the counting. A 2026 paper (https://arxiv.org/abs/2605.30040) found that a dishonest seller could overstate the count by a lot without being caught.

Sachet gives the buyer a bill they can check. You put down a small deposit, pay for each piece of an answer as it arrives, and take back what you do not use. Your app counts every character you pay for. If a seller pads the count by even one, it stops before paying again.

**Try it, with nothing to install and free test money:**

- **Watch it first (51 seconds, 11 MB download):** https://github.com/mallison031/sachet/raw/main/video/sachet-demo.mp4. A real bill passes and a forged one fails, then a real chat is paid by the character.
- **Check a real bill, then catch a forged one whose sums all add up:** https://sachet-bill.vercel.app. It also replays a real paid chat, and shows a pretend seller billing 12 characters for 10 and being caught. It needs no server or AI, so it works even when the chat is down.
- **Chat and get your own bill:** https://sachet-bill.vercel.app/chat. No account or wallet needed. The first visit can take a minute. Groq runs the model, so do not type anything private.

**How it uses Stellar**

- A whole session needs only an opening and a closing transaction, through an MPP payment channel. Each piece in between is paid with a signed message.
- You sign the seller's price list when you open a session. When it ends, your browser checks that signature, every price and every payment, compares the bill with the text you received, and compares the total with the closing transaction on Stellar.
- You can pay from your own Stellar wallet, approve once, and get the change back in it. If the seller disappears, you can take back the money you did not spend.

**What others can use**

- **The bill format and checker** work for any seller who takes payment through the same channel contract, for AI or anything else sold in small pieces. `docs/BILL_FORMAT.md` shows how, with an example seller to copy and a one-file check that counts what a buyer receives. No seller outside the project uses them yet.
- **`pnpm proxy`** lets an existing AI app pay through Sachet. We ran it with `llm`, an open-source command-line AI app. All 12 payments on the bill matched the answers the app had saved.

**Who it is for:** developers who sell by the piece and want buyers to be able to check, and people who need AI a few days a month, such as a student in exam week. In Nigeria, small sachets sell because people can buy just what they need today. At our test prices, 8 days of use cost about ₦60. ChatGPT has a plan reported at ₦7,000 a month. A real seller would charge more, and the README shows the working. If a free plan covers you, or you use AI every day, the chat is not for you.

**Proof on Stellar testnet**

- Channel contract: https://stellar.expert/explorer/testnet/contract/CCJJLMBSELNW3IPA4J56YNFDE7ATRPMMXJ5DK4RLBMFML3EASYSUEYWZ
- The sample bill, from a live chat charged by the character, opened: https://stellar.expert/explorer/testnet/tx/39e757543dfb7d6ce5101140729843b91180996c1b341c635254ef02114576ad and closed: https://stellar.expert/explorer/testnet/tx/60bbcc2c9fda335670bef0af54cf394cd1df07613f600ec0809592907ce75c26
- The AI app `llm` paying through the proxy, closed: https://stellar.expert/explorer/testnet/tx/db328a90ad0146d8b81f9f068fb9e37b51869d3079dbdd0978a122c1641b71f7
- A session paid from an Albedo wallet, closed: https://stellar.expert/explorer/testnet/tx/5f4073b539857cc98b39486292f1cfb27c84fab20f9736b7246e129b40eba2db
- All other sessions and recovery tests: https://github.com/mallison031/sachet/blob/main/docs/EVIDENCE.md

**What it does not do yet**

- It runs on testnet only, and the channel contract has not been audited.
- It cannot take naira. It has a practice bank top-up that uses Stellar's cash-in standard with test money. `docs/NAIRA.md` names a company that says it turns naira into USDC on Stellar, and lists what is still missing.
- The bill cannot prove which model answered, or that the answer is good.
- 105 scripted buyers pass in our tests, on a pretend chain. We have not run a planned test with people outside the project.

All limits: https://github.com/mallison031/sachet/blob/main/docs/LIMITS.md

**Repository:** https://github.com/mallison031/sachet. To run it: `pnpm install`, then `pnpm start`. You need Node 22.23.4 or newer and pnpm 11.

**If the chat is offline:** use the bill checker, which has a recorded chat, or `pnpm start`. The checker has a second copy at https://mallison031.github.io/sachet/

**Longer iPhone video (12 MB download, recorded on an iPhone simulator, before we charged by the character):** https://github.com/mallison031/sachet/raw/main/video/sachet-iphone-chat.mp4
