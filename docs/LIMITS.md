# Limits

## What a proof of overcharging cannot do
- Get the money back. It shows that the seller signed a wrong count for one piece. Nothing on Stellar acts on it. The buyer has already paid for that piece: 0.00016 XLM at the current price, or 0.00266 XLM if it was the first payment.
- Say why. A mistake and a lie look the same.
- Exist without the seller's signature. A seller can send none, and then the app stops after that piece with nothing to show but its own word.
- Show who the seller is. It names the Stellar account that signed and that the channel pays, not a person or a company.
- Hide the text. The file holds the text of that one piece, up to 64 characters.

## What the bill cannot prove
- Which model answered. You sign the model name you were offered. That is what was agreed, not proof of what ran.
- Prices, on a bill without a signed price list. Bills from before 25 Dec 2026 are like this. If someone removes the signature, the checker shows the same warning. `pnpm verify` still exits with 0 in that case, so a script should read its last line.
- That a seller kept the answer short. The buyer's app counts every character it receives and stops if the bill says more. But a seller can still send a long answer, or add spaces and invisible characters. Those are counted correctly, and the buyer pays for them.
- The count, from the bill file alone. A bill does not hold the text, so a dishonest bill can pass every check. Our own cheating seller's bill does. The buyer's app counts each piece as it arrives, and the proof file shows a wrong count to others. Bills from before 28 Dec 2026 may use the older unit, a streamed piece, which cannot be counted from the text.
- That the seller signed, on a bill with no seller signatures at all. Bills from before 28 Dec 2026 are like this. The checker says that the seller did not sign, and that part of the bill is not proven. It cannot tell an old bill from one that lost its signatures. The buyer's own app can, because it kept the signatures that came with the pieces.
- When it was written, or the session's name. Nobody signs those, so they can be changed without the checker noticing. The closing transaction on Stellar has the real date.
- What was said. Statements contain no prompt or answer text, only a fingerprint of each piece. The web app and terminal chat compare those with the text that arrived. `pnpm verify` cannot, because it only has the file.
- Why a piece is missing. If the connection drops, the app keeps trying for about 15 seconds and the gateway sends the paid piece again. After that, or if the page is reloaded first, the bill lists a piece that never arrived. An honest gateway and a dishonest one look the same here.

## Who can lose what
- **Buyer:** at most one chunk. If the gateway takes a voucher and does not send the text, the buyer has paid for that chunk and can stop. The client never pays for another by itself while one is missing. The client refuses to sign for more than the agreed price of a full chunk, plus the opening charge on the first payment. A chunk is up to 64 characters, or 0.00016 XLM at the current price. The client refuses any gateway that sells more than that at a time, or that charges by anything other than the character, or that does not sign what it sends. After a wrong count or a missing signature it buys nothing more in that session.
- **Buyer, if the gateway disappears:** nothing beyond what was signed, after a wait of about an hour. The web app has a button for this. The terminal client keeps its test keys only in memory, so it cannot recover a deposit after it exits. It closes the session when you press Ctrl+C or close the window. If it is killed outright or loses its connection, the gateway closes the session after an hour, but the change goes to a wallet whose key is gone.
- **Buyer, if the page closes while opening:** the web app saves the signed deposit before sending it, and finds it again when the page is reopened within about 7 days. After that, Stellar's public server may no longer remember it. The terminal client does not do this, so there the test deposit is stuck.
- **Buyer, if the seller changes its prices during opening:** the session is refused after the deposit is on chain. In the web app, reload to accept the new prices or take the deposit back. In the terminal the test deposit is stuck.
- **Gateway:** the cost of one unpaid chunk per answer, for up to five unpaid answers in a row.
- **Gateway, if it is offline when a buyer starts closing:** everything earned in that session, if it stays offline for the full wait.
- **Gateway, on a very short session:** a little. Closing cost 25,364 stroops on 28 Dec 2026, more than the 25,000 opening charge, so at that fee a session with fewer than 15 characters of answers earns less than it costs to close.
- **Gateway, on a session with no payments:** the closing fee. It was about 22,700 stroops in our runs until 27 Dec 2026 and had risen to 25,364 on 28 Dec.
- **Buyer, if registration never finished:** the gateway does not know about the channel, so it cannot close it. The buyer must take the deposit back.

## Security
- The channel contract has not been audited.
- Browser keys are in local storage. This is only acceptable for test money.
- The session ID is the only credential for a session. Anyone who has it can read the statement or close the session, but cannot spend the deposit.
- The gateway listens on this computer only. `pnpm start --public` prepares it for a tunnel, which adds HTTPS. New sessions and questions are limited to 60 a minute for each visitor, and open sessions to 200. A deposit must cover the first full payment, which is 0.00266 XLM at the current price. That stops empty sessions, but someone could still fill all 200 places cheaply. We ran one session through a tunnel on 25 Dec 2026.
- [HOSTING.md](HOSTING.md) puts the gateway on a server, with a model run by another company. That company reads every question. The page names it before a session opens.
- On Render's free plan nothing is saved across a restart, so an open session is lost and the buyer takes the deposit back after a wait. The daily limit on units starts again too.
- `TRUSTED_PROXIES` must match what is in front of the gateway. If it is too high, a visitor can pretend to be many people and dodge the rate limit.
- `pnpm proxy` listens on this computer only and needs a key it makes at each start. Any program that has the key can spend the deposit, and no more than that. This covers all the sessions it opens after idle hours, but not Stellar's network fees.

## Wallets
- The web app connects to Varial (was Freighter) and Albedo. Both are covered by tests with pretend wallets. Albedo has also paid for one full live session. Varial has not been used for real yet.
- Other wallets are not supported. LOBSTR's extension does not let a site choose the test network. The xBull connector is published without a license. A library that covers many wallets at once brought in packages with known security problems on 25 Dec 2026.
- Passkey wallets, which are contracts and not normal accounts, cannot pay the deposit.
- Clearing the browser during a session loses the key for small payments, and the app forgets the channel. The gateway still closes the session after an hour, and a connected wallet still gets its change.

## Money
- Testnet only. There is no mainnet setting.
- The token is test XLM, not USDC.
- The naira rate is saved at setup and does not update.
- Naira cannot be used to pay. `NAIRA.md` names a possible route, which we have read about but not tried, and what is missing.
- The price is a test price. It does not cover a computer or a hosted model.
- The public chat shares one AI budget for each day. Someone with many internet addresses can still use it up. It comes back the next day.

## Free test money
- A new test wallet gets its money from Stellar's Friendbot service. On 27 Dec 2026 our own network gave a wrong address for it, so the page waited forever. The page now gives up after 20 seconds and asks the Sachet server to get the money instead. Tests cover this with a pretend service, and on 28 Dec 2026 we opened a session on the live site this way.

## The bill checker's replay
- "Play a real chat" is a recording of one paid chat from 27 Dec 2026. "Bill 12 characters for 10" uses a pretend seller, and no payment is made. The page says both.

## Content
- There is no moderation. A public service would need a policy, reporting and blocking, and would need to check that the model's license allows resale.
- The gateway does not store or log prompts or answers. The model server may.

## Using your own AI app
- It has been run live with one real app, the command-line tool `llm` 0.38, and twice with `curl`. No other app has been tested.
- `pnpm proxy` takes text chat only. It refuses tools and images, and ignores settings such as temperature.
- A `max_tokens` limit from the app is an estimate: the proxy counts four characters as one token, and stops at the end of the chunk that reaches the limit. The token numbers it reports back are estimated the same way.
- After an idle hour it opens another session by itself. If the gateway changed its offer, or an opening fails, it stops and asks for a restart. Reopening has been run live once, with the idle limit shortened to 20 seconds. The two stops are covered by tests only.
- Some apps send extra requests, such as one to name the chat. Those are paid for too.
- Its keys are in memory only, as in the terminal chat. If it is killed outright, the change goes to a wallet whose key is gone.

## Testing
- We have not yet run a planned test with people outside the project. Whether people understand Sachet or want it is unknown.
- 105 scripted buyers run in the tests, 100 of them at random. They use the real gateway and client with a fake chain and made-up answers. They check the bill, the change and the opening charge. They are not user testing.
