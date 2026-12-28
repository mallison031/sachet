# Give your buyers a bill they can check

For a developer who sells something in small pieces over a Stellar payment channel: AI answers, translations, search results, API calls. Add this, and your buyer gets a bill that both of you signed. Anyone can check it without trusting you.

**Where this stands:** it works today, on testnet only. No seller outside this project uses it yet. A test sells through Stellar's own payment library with none of our gateway's code: [`any-seller.test.ts`](../apps/gateway/src/any-seller.test.ts).

## Install

```
npm install https://sachet-bill.vercel.app/sachet-bill.tgz
```

It is MIT licensed, and not on npm yet. Your payments must go through Stellar's [one-way channel contract](../contracts/one-way-channel), which MPP's session mode uses.

**The fastest way to understand it:** [`example-seller.ts`](../scripts/example-seller.ts) opens a channel, sells four translated phrases, closes, and writes the bill. Run it from this repo with `pnpm example-seller --live`, which spends free test money. We wrote it, so it does not count as an outside seller.

## Add it to your service

```ts
import { countCharacters, createBill } from 'sachet-bill'
import { getLatestCommitment } from '@stellar/mpp/channel/server'

const bill = createBill(session, sellerKey)

// For each request. `mppx` and `store` are the ones you already have.
const units = countCharacters(text)
const result = await mppx.channel({ amount: `${bill.price(units)}`, channel })(request)
if (result.status === 402) return result.challenge

const paid = await getLatestCommitment({ store, channel })
const piece = bill.add({ units, text, signatureHex: Buffer.from(paid.signature).toString('hex') })
await save(bill.lines()) // before the text leaves your server
return result.withReceipt(Response.json(piece))

// After you close the channel.
const statement = bill.finish(closeTxHash) // send it to the buyer with serializeStatement(statement)
```

`sellerKey` is the key of the account the channel pays. `bill.add` refuses a payment that is not for exactly the right total. After a restart, pass what you saved: `createBill(session, sellerKey, lines)`.

`session` says who, where and at what price:

```ts
const session = {
  id: 'job-1',                       // your own name for it
  channelId, openedTx,               // the channel, and the transaction that opened it
  funder, recipient, asset,          // who pays, who is paid, in which token
  commitmentPubkey,                  // the buyer's payment key, in hex
  depositBase: 10_000_000n,          // in the token's smallest unit
  chunkUnits: 64,                    // the most units in one payment
  priceList: { model: 'phrasebook-en-fr', pricePer1kUnitsBase: 25_000n, unitDefinition: UNIT_DEFINITION },
  termsSignatureHex,                 // the buyer's signature over termsBytes(...)
  createdAt: new Date().toISOString(),
}
```

- **What you sell** goes in the field called `model`, because the format started with AI.
- **One flat price per unit.** If your pieces have different prices, this format cannot show that yet.
- **The price list.** The buyer signs `termsBytes({ channelId, openedTx, chunkUnits, priceList })` once, with the key that signs payments. If your buyers cannot do that yet, leave `termsSignatureHex` out. The bill still works, and the checker says that the prices are not proven.
- **The unit.** Sell by the character with `UNIT_DEFINITION` and `countCharacters`, and a wrong count can be proven. Any other unit works too, but then your buyer needs their own way to count it.

## Check each piece as a buyer

```ts
import { claimFrom, countCharacters, serializeProof } from 'sachet-bill'

const claim = claimFrom(sellerAccount, channelId, unitDefinition, { ...piece, priceBase, paidBase: BigInt(piece.paidBase) })
if (!claim) stop('The seller did not sign this piece')
if (piece.units > countCharacters(piece.text)) {
  save('proof.json', serializeProof(claim))
  stop('The seller billed too much')
}
```

Do this before you sign the next payment, and a dishonest seller gets at most one. If you only want the count, [`piece-check.ts`](../packages/core/src/piece-check.ts) is one short file that imports nothing, so any app can copy it.

## Check a bill or a proof

- In a browser, with nothing to install: open https://sachet-bill.vercel.app and choose the file.
- In a terminal, from this repo: `pnpm verify <file>`
- In your own code:

```ts
import { checkProof, parseProof, parseStatement, verifyStatement } from 'sachet-bill'
import { readCloseFromHorizon, readSeller } from 'sachet-bill/stellar'

const { ok } = await verifyStatement(parseStatement(json), readCloseFromHorizon)
const { isProven } = await checkProof(parseProof(json), readSeller)
```

There is a real bill in [`sample-statement.json`](sample-statement.json) and a real proof in [`sample-proof.json`](sample-proof.json). Every field of a bill is defined in [`types.ts`](../packages/core/src/types.ts), and of a proof in [`proof.ts`](../packages/core/src/proof.ts).

## What each file proves

| Question | A bill that passes | A proof that passes |
|---|---|---|
| Did the buyer agree to these prices and this unit? | Yes, by the buyer's signature | Not shown |
| Did the buyer approve every payment? | Yes, by a signature on each running total | Not shown |
| Did the seller stand behind each line? | Yes, by the seller's signature on it. The checker says so when there is none | Yes, for this one piece |
| Do the prices and totals add up? | Yes, they are worked out again | Not shown |
| Did the seller take exactly that much? | Yes, from the closing transaction | Not shown |
| Was the count wrong? | **Not shown.** A bill does not hold the text | **Yes**, for this one piece |
| Is this the account that gets paid? | Yes, from the closing transaction | Yes, from the channel itself |
| Was it good, or made by the named model? | **No** | **No** |

A proof does not say why the count was wrong, and it does not get the money back. What it gives you is the seller's own signature on a claim that anyone can see is false.

## How the seller signs

The seller signs one line of text for each piece with Stellar's standard for messages, [SEP-53](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0053.md). Any tool that supports it can check the signature. The line is JSON, with no spaces:

```
["sachet-piece-v1","Test SDF Network ; September 2015",channel,unit,number,count,sha256 of the text,price,running total]
```
