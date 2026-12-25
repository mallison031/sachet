# Paying in naira

Sachet shows amounts in naira. It cannot take naira. This page says what is missing. Checked on 25 Dec 2026.

## What works now
- The app, terminal and bill screens show naira first and the exact XLM beside it. The rate is saved at setup, so it is a guide.
- A buyer with their own Stellar wallet can pay the deposit from it and get the change back in it. If naira could be turned into XLM in that wallet, Sachet would need no change to accept it.

## What is missing
A licensed company that takes a naira bank transfer and puts money in a person's Stellar wallet.

- We looked and did not find one that says it does this. Our search was short, so there may be one.
- In December 2026 [Onafriq announced](https://developingtelecoms.com/telecom-technology/financial-services/21320-onafriq-and-stellar-connect-stablecoin-wallets-to-african-payment-networks.html) a link between Stellar wallets and African payment networks. The report describes the other direction: turning USDC into local money. It does not mention naira deposits.

## What it would take
1. A partner with a naira deposit service. Stellar has a standard for this, SEP-24, where the partner's own page collects the bank details and does the identity checks.
2. A "Top up with naira" button that opens that page, then waits for the money to reach the wallet.
3. Mainnet, a security audit of the channel contract, and legal advice in Nigeria.
4. If the partner pays out USDC, new prices in USDC. The channel can hold any Stellar token, but one gateway uses one token.

We have not built a pretend version of the button. It would look like something that works.
