# Put the chat on a server

With this, people can use the chat from a normal link while your computer is off. It uses test money only. The steps are for [Render](https://render.com), which has a free plan, or [Railway](https://railway.com), which costs about $5 a month and keeps files. Answers come from [Groq](https://groq.com). The `Dockerfile` should work on any host that runs containers and gives you a folder that survives a restart.

## 1. Get a model
Make a Groq account and create an API key. Keep the key to yourself. Never put it in the repo or in a chat.

## 2. Start it on Render, for free
1. Sign up at Render with GitHub. If it asks for a card, stop and decide whether you want that.
2. Open `https://render.com/deploy?repo=https://github.com/mallison031/sachet`. It reads the settings from `render.yaml`.
3. Paste your Groq key where it asks for `UPSTREAM_API_KEY`, then deploy.
4. When the log says "Gateway on", open the address Render gives you and run one session before you share it.

What the free plan means:
- **It sleeps after 15 minutes without visitors.** The next visitor waits about a minute. While people are judging or testing, let an uptime monitor open `/healthz` every 10 minutes. We found no Render rule for or against this.
- **It has no disk.** After a restart, sleep or new deployment, it makes new keys and forgets open sessions. A buyer with an open session takes the deposit back themselves, after a wait of about an hour. The gateway loses what it earned in that session. Do not use this plan for real money.
- **The limits on questions start again after a restart**, because the counts are not kept. Groq's own free limit still holds.
- **A push to `main` does not go live by itself.** We turned that off on 27 Dec 2026, so nothing restarts the chat while it is judged. To put a new version live, choose Manual Deploy in Render. To make every push go live once GitHub's checks pass, set `autoDeployTrigger` to `checksPass` in `render.yaml`.
- **You get 750 free hours a month**, enough for one service running all the time.

## Or start it on Railway
1. Sign up with GitHub, so Railway can see the repo and lift its network limits.
2. Create a project from the GitHub repo. The first try fails with "Cannot start", because the settings below are missing. That is expected.
3. Attach a **volume** to the service, mounted at `/data`. It keeps the keys, the open sessions and the bills.
4. Add these variables:

| Variable | Value |
|---|---|
| `UPSTREAM_BASE_URL` | `https://api.groq.com/openai/v1` |
| `UPSTREAM_MODEL` | `openai/gpt-oss-20b` |
| `UPSTREAM_API_KEY` | your Groq key |
| `UPSTREAM_REASONING_EFFORT` | `low` |
| `HOSTED_UNIT_CAP` | `2000000` |

5. Deploy again. The log should say "Gateway on".
6. Under Settings, Networking, choose **Generate Domain**. Open the address and run one session before you share it.

## What to know
- **`HOSTED_UNIT_CAP` is a limit for each day, in UTC.** Each question first reserves its length in characters, plus 1,024 for the answer. It counts model tokens, not the characters buyers pay for. When the model reports what it used, the rest is given back. If it does not, or the answer is stopped, the whole reservation counts. After that, the gateway refuses new questions until the next day.
- **Groq has its own limits, and they may be tighter.** On 26 Dec 2026 its public page listed 10 requests a minute, 100 a day and 200,000 tokens a day for `openai/gpt-oss-20b`, without making clear for which plan. Our account allows 100 questions a day, shared by everyone. Check yours in your Groq account. If the wait is 15 seconds or less, the gateway waits and tries again. If it is longer, people are told when to come back and are not charged.
- **`QUESTIONS_PER_VISITOR_PER_DAY` stops one address from using the whole day.** It is off unless you set it, and `render.yaml` sets it to 15. People on one network can share an address, and then they share the 15. The count starts again after a restart.
- **`TRUSTED_PROXIES` must be right before you set that share**, or strangers use up each other's questions. On Render it is 3. We found no official number, so we measured it on 26 Dec 2026. With 1 and 2, requests from one computer were spread over several counters. With 3, all 27 landed on one, and made-up addresses did not get a new one. Render could change this. The default for other hosts is 1, which we have not checked on Railway.
- **Questions go to Groq.** The page says so before anyone opens a session.
- **Do not delete the volume while sessions are open.** It holds the keys that close them. Buyers could still take their deposit back themselves, after a wait of about an hour.
- **A new deployment stops the chat for a moment.** Sessions carry on afterwards, because they are saved on the volume.
- **Anyone with the link can use up your model limit.** Sachet does not check what people ask.
- **Groq's agreement does not allow reselling access.** Read it before you ever charge real money.

## What we have tried
We have started this script on our own computer, as a server would, with the stand-in model. We have also started it with the settings in `render.yaml`. On 26 Dec 2026 we ran one full session on Render's free plan with Groq. See [EVIDENCE.md](EVIDENCE.md). We have not run it on Railway, and we have not watched it sleep and wake on Render.
