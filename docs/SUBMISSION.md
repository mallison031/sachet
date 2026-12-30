# DoraHacks submission draft

**Name:** Sachet

**One line:** A bill for AI that both sides sign. If the seller pads the count, you hold the proof.

**Description**

AI is often billed by the token, and the seller does the counting. A 2026 paper (https://arxiv.org/abs/2605.30040) found that a dishonest seller could add about 50% to that count without being caught, even when the buyer sees all the text.

With Sachet you lock a small deposit on Stellar and pay for each piece of an answer as it arrives. Your app counts every character, and the seller signs every piece. If the seller bills 12 characters for 10, your app stops paying, and you hold proof, signed by the seller, that anyone can check.

Every line of the bill holds a fingerprint (SHA-256) of the text it charges for, signed by the seller. The text itself stays private. If a seller pads the count, your app stops, so you lose at most one payment.

**Try it, with nothing to install and free test money: https://sachet-bill.vercel.app**

- **Watch the film** on that page. It is under a minute.
- **Check a real proof of overcharging.** We made our own test seller cheat. Its bill adds up and every signature on it is good. Only the proof shows the lie.
- **Check a real bill, then a forged one** whose sums all add up. If either side did not sign a bill, the page says so.
- **Chat and get your own bill** at https://sachet-bill.vercel.app/chat with no account or wallet. The first visit can take a minute. Groq runs the model, so do not type anything private.

**Who it is for:** anyone who sells in small pieces over Stellar payment channels, and their buyers. From 21 to 27 December 2026, 3,868 such channels were opened on testnet, to 746 accounts. Many are probably tests, and `pnpm channels` counts them again. When one of those payments goes through, the receipt in Stellar's payment library says that it worked, and when. It does not say what was bought, how it was counted or at what price. Our bill does.

**What others can use today:**

- **One small package:** `npm install https://sachet-bill.vercel.app/sachet-bill.tgz`. It adds the bill to any service that already takes these payments. A test sells through Stellar's own payment library with none of our gateway's code. `docs/BILL_FORMAT.md` shows the few lines. No seller outside this project uses it yet.
- **`pnpm proxy`** lets an existing AI app pay through Sachet. We ran it with `llm`, an open-source command-line AI app. All 12 payments on the bill matched the answers the app had saved.

**How it uses Stellar**

- A whole session needs only an opening and a closing transaction, through an MPP payment channel. Each piece in between is paid with a signed message.
- The buyer signs the price list and every payment. The seller signs every piece with SEP-53, Stellar's standard for messages, using the account that gets paid. The browser checks every signature, and the total against the closing transaction.
- You can pay from your own Stellar wallet, approve once, and get the change back in it. If the seller disappears, you can take back the money you did not spend.

**The chat is the working example.** It suits people who need AI a few days a month, such as a student in exam week. In Nigeria, small sachets sell because people can buy just what they need today. At our test prices, 8 days of use cost about ₦60. ChatGPT has a plan reported at ₦7,000 a month. A real seller would charge more, and the README shows the working. If a free plan covers you, or you use AI every day, the chat is not for you.

**Built with**

- **Stellar:** the one-way channel contract, unmodified, plus `@stellar/mpp`, `@stellar/stellar-sdk`, Horizon and the Soroban RPC.
- **App:** TypeScript, React and Vite for the web app. Express and SQLite for the server that sells the answers.
- **AI:** any OpenAI-compatible model. The public chat uses `openai/gpt-oss-20b`, run by Groq.

**Proof on Stellar testnet**

- Our test seller, made to cheat on purpose. Its proof is `docs/sample-proof.json` and its channel was opened: https://stellar.expert/explorer/testnet/tx/bb9c91cab7b581e28e2d43bfc25c19e44af7d7b10a6fed2a16b94e42d2810009 and closed: https://stellar.expert/explorer/testnet/tx/c65e5d818d544c02fd6e2a619985470f75f861dd0bd41ef8c164edcf48213ea0
- The sample bill, from the live chat and signed by both sides, used the channel contract https://stellar.expert/explorer/testnet/contract/CC3D6GANBXEGJJFH5IYYBNBECDG7XYCHYPTCT7PCNI2PFWY7MVZ2UFNC and was opened: https://stellar.expert/explorer/testnet/tx/19733708fd6aa2bec10175fb93b17953c5d6b1421701ad8295715e6d4d7083b4 and closed: https://stellar.expert/explorer/testnet/tx/c3e206ae6eb840c567a4e2982489a12bef1b0de785cf0a3397a93777149ba65f
- The AI app `llm` paying through the proxy, closed: https://stellar.expert/explorer/testnet/tx/db328a90ad0146d8b81f9f068fb9e37b51869d3079dbdd0978a122c1641b71f7
- A session paid from an Albedo wallet, closed: https://stellar.expert/explorer/testnet/tx/5f4073b539857cc98b39486292f1cfb27c84fab20f9736b7246e129b40eba2db
- All other sessions and recovery tests: https://github.com/mallison031/sachet/blob/main/docs/EVIDENCE.md

**What it does not do yet**

- It runs on testnet only, and the channel contract has not been audited.
- It cannot take naira. It has a practice bank top-up that uses Stellar's cash-in standard with test money. `docs/NAIRA.md` names a company that says it turns naira into USDC on Stellar, and lists what is still missing.
- Neither the bill nor the proof can show which model answered, or that the answer is good. A proof does not get your money back.
- 105 scripted buyers pass in our tests, on a pretend chain. We have not run a planned test with people outside the project.

All limits: https://github.com/mallison031/sachet/blob/main/docs/LIMITS.md

**Repository:** https://github.com/mallison031/sachet

**To run it,** clone it, then `docker compose up` and open http://localhost:8787 in your browser. Or `pnpm install`, then `pnpm start`, and open http://127.0.0.1:5173 in your browser. That way needs Node 22.23.4 or newer and pnpm 11.

**If the chat is offline:** the bill page has a recorded chat and needs no server. Or run it yourself. The checker has a second copy at https://mallison031.github.io/sachet/

**Longer iPhone video (12 MB download, recorded on an iPhone simulator, before we charged by the character):** https://github.com/mallison031/sachet/raw/main/video/sachet-iphone-chat.mp4
