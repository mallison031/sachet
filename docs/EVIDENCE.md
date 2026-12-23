# Evidence

Real output from real testnet runs only.

## Spike, 23 Dec 2026

Command: `pnpm spike --live`. Full raw output, including the closing transaction XDR: `spike-result.json`.
Wasm SHA-256: `d6cc3924d6ac0abb1f0847d8b9a844700711a510901c3dba5242a4f65dd7a735`

Paid session on channel `CCLLD3AZRX2U6QIQYSTF22WL7ZFAO2BU76KDYPTU6DVZHSNWWNO7K4BX`:

| Step | Transaction |
|---|---|
| Upload contract | `41e5d8c794debb8f605764958f702758d51df6372c9b8c828bc077530d2809af` |
| Open, 10,000,000 stroops deposited | `cf76520b9dc4ba39f42025c0a7da3348575a2fe106f1370e06ca1e747bcd01ce` |
| Close, 250,000 paid and 9,750,000 refunded | `04ce0591ac381f73adf66a0feea5092828d0b4c40d5baa91d25549c8494eec18` |

25 vouchers of 10,000 stroops were accepted. A replayed and an underpaid voucher were rejected.

Refund without the recipient, on channel `CB3S2OPUX62UZHET6K7MLYFQX2E7ZYQ3U6332OWGBESGIVS6CB3UIWAK`:

| Step | Transaction |
|---|---|
| Open | `7a55f60054fb78afb1501b7aa0892a1fec219e7b5f927217fc1a4d75508b3df7` |
| `close_start` | `9dd391ceb3589c3d7dfd48006d6cebd4c7899353db4c810e4e7d2251a4ac6703` |
| `refund` | `382d37c188c7a8a6012a25b1a9564f5099aa34eb76d7b60048e66ca69a83c10c` |

A refund before the waiting period was simulated and refused with contract error 3.
Horizon reported all six transactions as successful, and showed the same payout and refund amounts.

## Earlier runs the same day

Two runs stopped before closing. Their channels stay open with 1 test XLM each. Their keys were never saved.

- `CAYPRE2BGSIW2PH24URZAODG5ST56U6Y3FP4XEBZESQWILJUAICTJWNB`: a valid fourth voucher got a 402. The reason was not captured and it did not happen again, so the cause is unknown.
- `CA3EWEDKOE2GRQKXRTGZ7HV452HUE772MNSHGTT3FIPGNLHWN5CBZT6F`: a bug in the spike script, since fixed.
