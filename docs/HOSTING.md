# Put the chat on a server

With this, people can use the chat from a normal link while your computer is off. It uses test money only. The steps are for [Railway](https://railway.com), with answers from [Groq](https://groq.com). The `Dockerfile` should work on any host that runs containers and gives you a folder that survives a restart.

## 1. Get a model
Make a Groq account and create an API key. Keep the key to yourself. Never put it in the repo or in a chat.

## 2. Start it on Railway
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
- **`HOSTED_UNIT_CAP` is a lifetime limit.** Each question reserves its length in characters, plus 1,024 units for the answer. At 2,000,000 that is at most about 1,900 questions, and fewer in long chats. After that, the gateway refuses new ones until you raise it.
- **Groq has its own daily limit on the free plan.** Check it in your Groq account. When it is reached, people see that the model is busy and are not charged.
- **Questions go to Groq.** The page says so before anyone opens a session.
- **Do not delete the volume while sessions are open.** It holds the keys that close them. Buyers could still take their deposit back themselves, after a wait of about an hour.
- **A new deployment stops the chat for a moment.** Sessions carry on afterwards, because they are saved on the volume.
- **Anyone with the link can use up your model limit.** Sachet does not check what people ask.
- **Groq's agreement does not allow reselling access.** Read it before you ever charge real money.

## Not tried yet
We have started this script on our own computer, as a server would, with the stand-in model. We have not yet run it on Railway or with Groq.
