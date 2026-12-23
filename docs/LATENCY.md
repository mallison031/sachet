# Latency

## Spike, 23 Dec 2026

Method: one paid chunk, timed at the client from first request to accepted voucher. This covers the 402, signing and verification. Client and server ran in one process on one laptop, so client to gateway network time and model time are not included. Ten samples each, against the public testnet RPC.

| Server setting | Median | Range |
|---|---|---|
| Reads channel state from the chain for every voucher (SDK default) | 1,091 ms | 975 to 1,255 ms |
| No per-voucher chain read | 3 ms | 2 to 3 ms |

Almost all of the added time is the SDK's per-voucher chain read.

Second run the same day, same method:

| Server setting | Median | Range |
|---|---|---|
| Reads channel state for every voucher | 1,394 ms | 1,135 to 2,678 ms |
| No per-voucher chain read | 3 ms | 3 to 6 ms |
