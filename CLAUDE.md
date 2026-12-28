# CLAUDE.md

Read `AGENTS.md` first. It is the source of truth. This file adds Claude Code specifics only.

## Orientation
- Product: Sachet, AI chat paid by the character over Stellar MPP channels, with a bill both sides sign and proof when a seller overcharges.
- Start every session with `ARCHITECTURE_ESSENTIALS.md`. Open `ARCHITECTURE.md` only for the section you need.
- Check `project_structure.md` before creating files.

## Commands
All of these work.
```
pnpm install
pnpm start            set up testnet on first run, then run everything
pnpm check            lint, typecheck and tests
pnpm test             unit and integration tests
pnpm dev:gateway      run the gateway, settings from .env
pnpm usage <folder>   check and add up a folder of bills
pnpm example-seller --live  a seller that is not an AI chat, add --cheat to see it caught (spends testnet funds, ask first)
pnpm channels         count the payment channels opened on testnet this week
pnpm build:pages      build the public page and the package beside it
pnpm stub-model       stand-in model for trying the gateway without a real one
pnpm e2e --live       real session through a running gateway (spends testnet funds, ask first)
pnpm recovery-check --live  both ways a buyer gets money back (spends testnet funds, ask first)
pnpm dev:web          run the web app
pnpm build:web        build the web app
pnpm chat             chat from the terminal (spends testnet funds, ask first)
pnpm proxy            let an AI app pay from a session (spends testnet funds, ask first)
pnpm start --public   one address for page and gateway, ready for a tunnel
pnpm build:contract   build the vendored contract (needs stellar CLI and Rust)
pnpm spike            Day 1 spike, dry run (sends nothing)
pnpm spike --live     real testnet run (spends testnet funds, ask first)
pnpm verify <file>    verify a statement or a proof of overcharging
```

## How to work
- Use plan mode for changes that alter the payment loop, because mistakes there move funds. For other changes that touch more than one package, state a short plan and carry on.
- Prefer small diffs. Do not reformat files you are not changing.
- Run `pnpm check` before saying a task is done, and report the result honestly.
- If a test fails and you cannot fix it quickly, say so. Never weaken or delete a test to pass.
- Never run the spike, deploy scripts or any command that spends testnet funds unless asked.
- Never read, write or print secret keys.
- For any SDK or contract fact, read the SDK source or the official docs. Do not rely on memory.

## Verification habit
After any pricing change, run the pricing tests, which include the 200-chunk drift check. After any statement change, verify a good statement and a tampered one and report both results.

## Style reminders
- No em dashes in any written output.
- Mark guesses as guesses. Doc comments on exported functions.
