# Use the bill for your own service

For a developer who sells something in small pieces over a Stellar payment channel: AI answers, translated sentences, search results, API calls. If your service writes its bill in this format, your buyer can check it with Sachet's checker instead of trusting you.

**Where this stands:** the format and checker work today, on testnet. No other seller uses them yet. A test in this repo writes a bill for a pretend translation service and checks it: [`other-seller.test.ts`](../packages/core/src/other-seller.test.ts). It uses a pretend chain.

**Start from an example:** [`example-seller.ts`](../scripts/example-seller.ts) sells four translated phrases, closes the channel and writes a bill. Run it with `pnpm example-seller --live`, which spends free test money. Then change `SERVICE` and `translate` to your own. We wrote it, so it does not count as an outside seller.

## What you need

- Payments through Stellar's [one-way channel contract](../contracts/one-way-channel), which MPP's channel mode uses.
- The code in `packages/core`. It is MIT licensed but not on npm, so copy the folder or work inside this repo.

## Steps

1. **Agree the price.** Put the item's name, the price for 1,000 units and what one unit is in the price list. The buyer signs `termsBytes(...)` once, with the same key that signs the payments.
2. **Take each payment.** For each item, `paymentPrice(...)` gives the price. The buyer signs `commitmentBytes(channelId, runningTotal)`. Save that signature before you send the item, with the SHA-256 of what you send.
3. **Close and write the bill.** Close the channel with the last signature. Then `buildStatement(...)` makes the bill and `serializeStatement(...)` writes the file.

The item's name goes in the field called `model`, because the format started with AI.

## How your buyer checks it

- In a browser, with nothing to install: open https://sachet-bill.vercel.app and choose the file.
- In a terminal, from this repo: `pnpm verify bill.json`
- In your own code: `verifyStatement(bill, readClose)`. `readClose` looks up the closing transaction. Ours is in [`horizon.ts`](../packages/cli/src/horizon.ts).

## Count what you receive

If you sell by the character, your buyer can check every piece before paying for the next one. [`piece-check.ts`](../packages/core/src/piece-check.ts) is one short file that imports nothing, so any app can copy it:

```ts
for await (const { text } of checkedPieces(piecesFromTheSeller)) show(text)
```

If a seller bills 12 characters for a piece that holds 10, it throws `WrongCountError` and asks for nothing more. Ask for each piece only after paying for the last one, and a wrong count costs at most one payment. To see it, press "Bill 12 characters for 10" on https://sachet-bill.vercel.app.

There is a real bill to look at in [`sample-statement.json`](sample-statement.json). Every field is defined in [`types.ts`](../packages/core/src/types.ts).

## What a passing bill proves

| Question | Proven? |
|---|---|
| Did the buyer agree to these prices and this unit? | Yes, by the buyer's signature |
| Did the buyer approve every payment? | Yes, by a signature on each running total |
| Do the prices and totals add up? | Yes, they are worked out again |
| Did the seller take exactly that much? | Yes, from the closing transaction on Stellar |
| Did the buyer receive these exact items? | Only if the buyer kept them. `checkReceived(...)` compares them with the bill |
| Was the item good, or made by the named model? | **No** |
| Was the count fair? | Only if your buyer can count the unit. Our chat sells characters, and the buyer's app counts them. For your own unit, tell buyers how to count it |
