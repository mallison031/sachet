# Paying in naira

Sachet shows amounts in naira. It cannot take naira yet. This page names a route that exists and says what is still missing. Checked on 27 Dec 2026.

## A route that exists

[Fonbnk](https://docs.fonbnk.com/countries/nigeria/bank-transfer) says it takes a Nigerian bank transfer and pays out USDC to a Stellar wallet. We read this in its documentation. We have not used it, and we have no agreement with it.

| | What its documentation says |
|---|---|
| Pay in | Naira, by bank transfer |
| Get | [USDC on Stellar](https://docs.fonbnk.com/supported-countries-and-cryptocurrencies). It cannot pay out XLM |
| Each order | ₦1,408 to ₦704,082, as listed on 9 Oct 2026 |
| Time | Minutes after the transfer |
| Identity check | [A BVN is required](https://docs.fonbnk.com/kyc) |

We did not find its fee for Nigeria.

## Why the minimum still works for small sessions

₦1,408 is far more than one session costs. But the money goes to the buyer's own wallet, not to Sachet. The buyer tops up once, then puts down small deposits from that wallet and gets the change back in it.

At the ₦2.78 we measured for an average session, ₦1,408 covers about 500 sessions, before the provider's fee.

## What works now

- The app, terminal and bill screens show naira first and the exact XLM beside it. The rate is saved at setup, so it is a guide.
- A buyer with their own Stellar wallet can pay the deposit from it and get the change back in it.

## A practice top-up

The first screen has a button, "Try a practice bank top-up". It uses Stellar's cash-in standards, SEP-10 to sign in and SEP-24 to deposit, with [Stellar's official test service](https://testanchor.stellar.org/.well-known/stellar.toml). That service plays the bank, in US dollars, and pays test XLM into the free test wallet. The app then checks the wallet's balance on Stellar itself.

It proves the connection, not naira. The free test wallet already has test XLM, so nobody needs the top-up to try Sachet. A real provider that supports SEP-24 could connect at the same place, with changes for its currency. Fonbnk's documentation describes its own widget instead, so it would need its own connection.

## What is still missing

1. **Prices in USDC.** The channel can hold any Stellar token, but one gateway uses one token, and ours uses XLM.
2. **An account with a provider.** Fonbnk asks for a verified merchant account before an app can fill in the buyer's wallet address.
3. **Mainnet**, a security audit of the channel contract, and legal advice in Nigeria.

The BVN check stays with the buyer even then. The provider sets it, and Sachet cannot remove it.

## Getting naira back

Fonbnk also lists the other direction, with a ₦5,000 minimum. In December 2026 [Onafriq announced](https://developingtelecoms.com/telecom-technology/financial-services/21320-onafriq-and-stellar-connect-stablecoin-wallets-to-african-payment-networks.html) a link that turns USDC in Stellar wallets into local money.
