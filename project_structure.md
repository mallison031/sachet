# Project structure

`docs/USAGE.md` does not exist yet. It waits for sessions by real users.

```
sachet/
├── README.md                    Run steps, limits, related work, provenance statement
├── LICENSE
├── Dockerfile, .dockerignore   Runs the gateway and web app on a server
├── compose.yaml                The whole demo with one command, `docker compose up`
├── render.yaml                 Settings for Render's free plan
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
├── .github/workflows/pages.yml  Publishes the bill checker to GitHub Pages
├── apps/
│   ├── gateway/
│   │   └── src/
│   │       ├── index.ts         Starts the gateway and the close watcher
│   │       ├── free-money.ts    Gets free test money for a buyer, with tests
│   │       ├── server.ts        HTTP routes and typed errors
│   │       ├── web-files.ts     Serves the built web app, compressed
│   │       ├── sessions.ts      Session lifecycle and the paid chunk loop
│   │       ├── generation.ts    One answer, read a chunk at a time
│   │       ├── paywall.ts       Wrapper around the SDK's 402 flow
│   │       ├── channel.ts       Chain reads, channel checks and closing
│   │       ├── upstream.ts      OpenAI-compatible model adapter
│   │       ├── store.ts         SQLite access for sessions, chunks, vouchers
│   │       ├── config.ts        Env parsing and caps
│   │       ├── local-model.ts   Finds a model in Ollama for `pnpm start`, with tests
│   │       ├── errors.ts        Errors that are safe to show
│   │       ├── proxy.test.ts    The proxy from packages/cli against a real gateway
│   │       ├── renew.test.ts    Opening again after an idle close
│   │       ├── public.test.ts   Serving the web app, and limits for visitors
│   │       ├── testing.ts       Fake chain and model for tests
│   │       ├── any-seller.test.ts  Another developer's service on Stellar's payment library, with our add-on
│   │       └── simulated-buyers.test.ts  Scripted buyers, not real people
│   └── web/
│       ├── pages/index.html     Public bill checker, built by vite.pages.config.ts
│       ├── public/              Files copied into both builds: the font license
│       └── src/
│           ├── main.tsx
│           ├── buffer.ts        Gives the Stellar SDK the Buffer it expects
│           ├── App.tsx          Picks the screen
│           ├── Welcome.tsx      Top of the public page: what Sachet is, and the film
│           ├── ProofNotice.tsx  Shown when the seller billed too much
│           ├── Replay.tsx       A recorded chat and a seller who pads the count, with no server
│           ├── recorded-*.ts    The recorded chat and its pieces, with tests
│           ├── free-money.ts    Free test money, through the server if the network blocks it, with tests
│           ├── StartView.tsx    Choose a deposit and open
│           ├── TopUp.tsx        Offers a practice bank transfer into the test wallet
│           ├── Chat.tsx
│           ├── Progress.tsx     The loading bar for waits on Stellar
│           ├── Answer.tsx       An answer with bold text, lists and tables
│           ├── format.ts        Reads those marks in an answer, with tests
│           ├── math.ts          Shows an answer's formulas in plain text
│           ├── Meter.tsx        Payments so far
│           ├── Money.tsx        An amount in naira, with the exact XLM
│           ├── Recovery.tsx     Take the deposit back without the gateway
│           ├── StatementView.tsx
│           ├── BillCheck.tsx    Check any bill without a session
│           ├── check.tsx        Starts the public page, which only checks bills
│           ├── Checks.tsx       The list of checks, shared by both
│           ├── check-names.ts   Everyday words for the checks
│           ├── bill.ts          Read a bill file and forge one, with tests
│           ├── Fallback.tsx     Shown if a screen crashes
│           ├── cash-in.ts       Talks to Stellar's test cash-in service, with tests
│           ├── session.ts       Keys, saved session, open and recover, with tests
│           ├── wallet.ts        Connects Varial and Albedo, with tests
│           ├── approval.tsx     Waits for the buyer to approve in their wallet
│           └── styles.css
├── packages/
│   ├── core/
│   │   └── src/
│   │       ├── types.ts
│   │       ├── pricing.ts       Integer math, rounding and voucher amount rule
│   │       ├── terms.ts         The price list a buyer signs and the character count, with tests
│   │       ├── commitment.ts    Voucher bytes and signature check
│   │       ├── statement.ts     Build statements
│   │       ├── piece-signature.ts  The seller's signature on each piece, with tests
│   │       ├── proof.ts         Proof that a seller billed too much, with tests
│   │       ├── seller.ts        `createBill`, the add-on for other sellers, with tests
│   │       ├── fingerprint.ts   SHA-256 of a piece's text
│   │       ├── fields.ts        Field rules shared by bills and proofs
│   │       ├── piece-check.ts   A buyer's count of each piece, in one file to copy, with tests
│   │       ├── received.ts      Compare a statement with what the buyer got
│   │       ├── verify.ts        Verify statements
│   │       ├── html.ts          Printable statement
│   │       ├── money.ts         Amounts for display
│   │       └── index.ts
│   └── cli/
│       └── src/
│           ├── index.ts         Entry
│           ├── chat.ts          Terminal chat
│           ├── proxy.ts         Lets AI apps buy answers from a session
│           ├── renew.ts         Opens the next session after an idle close, within one deposit
│           ├── client.ts        Buyer's side of a session, shared with the web app
│           ├── testnet.ts       Testnet accounts, channels, wallet signing and recovery, with tests
│           ├── horizon.ts       Reads closing transactions from testnet Horizon
│           ├── terminal.ts      Prompt, and closing the session before quitting
│           └── verify.ts        verify command
├── contracts/
│   ├── channel.wasm             Built from the contract below
│   └── one-way-channel/         Vendored, unmodified. See VENDORED.md
├── scripts/
│   ├── spike.ts                 Day 1 spike: open, 3 vouchers, close, measure latency
│   ├── paid-chunks.ts           Spike's paid-chunk server and payer, with tests
│   ├── start.ts                 Runs everything, sets up on the first run
│   ├── setup.ts                 Keys, test account and contract upload
│   ├── hosted.ts                Starts everything on a server
│   ├── example-seller.ts        A seller that is not an AI chat, to copy. It can also cheat, to show it caught
│   ├── channels.ts              Counts the payment channels opened on testnet, with channel-count.ts
│   ├── pack-bill.ts             Packs the bill for other projects
│   ├── try-package.mjs          Checks that package in an empty project
│   ├── seller-account.ts        Makes the seller's keys and test account, with tests
│   ├── usage.ts                 Checks and adds up a folder of bills
│   ├── usage-summary.ts         The adding up, with tests
│   ├── stub-model.ts            Stand-in model that repeats a fixed text
│   ├── gateway-e2e.ts           Real session through a running gateway
│   └── recovery-check.ts        Both ways a buyer gets money back
├── docs/
│   ├── EVIDENCE.md              Real testnet IDs and hashes only
│   ├── spike-result.json        Raw output of the first full spike
│   ├── sample-proof.json        Real proof, from our own seller made to cheat on purpose
│   ├── sample-statement.json    Real bill charged by the character, for `pnpm verify` and the public page
│   ├── piece-statement.json     Older real bill, charged by the streamed piece
│   ├── spike-statement.json     Real bill from the first spike, without one
│   ├── USAGE.md                 Anonymous summary of real sessions
│   ├── logo.svg, logo.png      The logo, for the README and DoraHacks
│   ├── web-app.jpg              Screenshot for the README
│   ├── SUBMISSION.md            Draft text for the DoraHacks page
│   ├── BILL_FORMAT.md           How another seller can use the bill and its checker
│   ├── SELLING.md               Guide to selling answers from your own computer
│   ├── HOSTING.md               Guide to putting the chat on a server
│   ├── TESTERS.md               Plan and questions for testing with real people
│   ├── NAIRA.md                 What is missing before anyone can pay in naira
│   ├── LIMITS.md                Trust, on-ramp, cost and moderation notes
│   └── LATENCY.md               Measured numbers
└── video/                       Demo video, made with HyperFrames
    ├── build.py                 Writes the film around the recording
    ├── sound.py                 Makes the voice, music and clicks
    ├── index.html, compositions/  Written by build.py, do not edit
    ├── assets/                  The recording of a real chat, the sound and a font
    ├── sachet-demo.mp4          The finished video, also played on the public page
    ├── poster.jpg               The still shown before it plays
    └── sachet-iphone-chat.mp4   A longer live chat on an iPhone simulator
```

Layout rules:

- Money logic lives only in `packages/core/src/pricing.ts`.
- The gateway never builds statements itself. It calls `packages/core`.
- No new top-level folder without asking.
- Generated files, local databases and `.env` are gitignored.
