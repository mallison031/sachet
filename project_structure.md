# Project structure

This is the target layout. So far the planning docs, root config, `contracts/`, the spike in `scripts/`, and the evidence and latency files in `docs/` exist. `packages/core` and the `verify` command in `packages/cli` exist. `apps/` and `packages/cli/src/chat.ts` do not.

```
sachet/
├── README.md                    Run steps, limits, related work, provenance statement
├── LICENSE
├── AGENTS.md                    Rules for any coding agent
├── CLAUDE.md                    Claude Code specifics
├── PRD.md
├── ARCHITECTURE.md
├── ARCHITECTURE_ESSENTIALS.md
├── project_structure.md         This file
├── package.json                 Workspace root and scripts
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── tsconfig.json                Root type check for scripts
├── eslint.config.mjs
├── vitest.config.ts
├── .gitignore
├── .env.example                 Variable names and safe defaults, no secrets
├── .github/workflows/ci.yml     lint, typecheck, test
├── apps/
│   ├── gateway/
│   │   └── src/
│   │       ├── server.ts        Express setup
│   │       ├── routes/          sessions, chat, chunk, close, statement
│   │       ├── upstream.ts      OpenAI-compatible model adapter with lazy stream cursor
│   │       ├── channel.ts       Wrapper around @stellar/mpp channel server and close
│   │       ├── store.ts         SQLite access for sessions, chunks, vouchers
│   │       └── config.ts        Env parsing and caps
│   └── web/
│       └── src/
│           ├── main.tsx
│           ├── App.tsx
│           ├── session.ts       Funder and commitment keys, open and close
│           ├── Meter.tsx        Live USDC and indicative naira meter
│           ├── Chat.tsx
│           └── StatementView.tsx
├── packages/
│   ├── core/
│   │   └── src/
│   │       ├── types.ts
│   │       ├── pricing.ts       Integer math, rounding and voucher amount rule
│   │       ├── commitment.ts    Voucher bytes and signature check
│   │       ├── statement.ts     Build statements
│   │       ├── verify.ts        Verify statements
│   │       └── index.ts
│   └── cli/
│       └── src/
│           ├── index.ts         Entry
│           ├── chat.ts          Agent chat client
│           ├── horizon.ts       Reads closing transactions from testnet Horizon
│           └── verify.ts        verify command
├── contracts/
│   └── one-way-channel/         Vendored, unmodified. See VENDORED.md
├── scripts/
│   ├── spike.ts                 Day 1 spike: open, 3 vouchers, close, measure latency
│   ├── paid-chunks.ts           Spike's paid-chunk server and payer, with tests
│   ├── testnet.ts               Spike's testnet transactions
│   ├── deploy-channel.sh        Direct channel deploy
│   └── demo.sh                  End to end demo on testnet
├── docs/
│   ├── EVIDENCE.md              Real testnet IDs and hashes only
│   ├── spike-result.json        Raw output of the first full spike
│   ├── sample-statement.json    Real statement from the spike, for `pnpm verify`
│   ├── USAGE.md                 Anonymous summary of real sessions
│   ├── LIMITS.md                Trust, on-ramp, cost and moderation notes
│   └── LATENCY.md               Measured numbers
└── video/                       Optional Remotion project, isolated
```

Layout rules:

- Money logic lives only in `packages/core/src/pricing.ts`.
- The gateway never builds statements itself. It calls `packages/core`.
- No new top-level folder without asking.
- Generated files, local databases and `.env` are gitignored.
