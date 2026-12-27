# Testing Sachet with real people

We have not yet run a planned test with people outside the project. This is the plan for one, and the rules for writing down what happens. Results go in `docs/USAGE.md`, which does not exist until there are some.

## Who to ask
Five people who used AI in the last month and did not work on Sachet. At most two close friends, because friends are kind.

## Before you start
Read this out and wait for a yes:

> This is a test of an app, not of you. It uses free test money, so you cannot lose anything. I would like to write down what you do and say, without your name, on a public page. You can stop at any time, and you can ask me to leave anything out.

## The session, about 10 minutes
Give them the page and these tasks. Do not help unless they are stuck for a minute. Write down where that was.

1. Open a session and ask something you would really ask.
2. Tell me how much you have spent so far.
3. Get your change back.
4. Tell me whether the bill is right, and how you know.

## The questions
Ask what they did, not what they think of the idea.

1. What did you last use AI for? When?
2. Have you ever paid for AI? How much, how, and do you still pay?
3. On how many days in the last month did you use it?
4. ChatGPT has a free plan, and a paid one listed at ₦7,000 a month. Which would you use: free, monthly, or pay per use? Why?
5. What would stop you from using this?

Do not ask "do you like it?" or "would you use it?". People say yes to be nice.

## What to write down
For each person, with no name, school, workplace or contact details:

| Item | Example of the form, not a real result |
|---|---|
| Kind of user | student, freelancer, developer |
| Days of AI use last month | a number |
| Paid for AI before | yes or no, and how much |
| Tasks finished alone | 1, 2, 3, 4 |
| Where they got stuck | their action, in one line |
| Own words, if they agree | a quote, exact |
| Closing transaction | the hash from their bill |

The transaction shows that a session took place. It does not prove who used it, and the write-up must say so.

**To add up the sessions,** ask each person to press "Download statement" at the end and send you the file. The file has no questions or answers in it, but it does show their test wallet's address. Put the files in one folder outside this repo and run `pnpm usage <folder>`. It checks each bill against Stellar, counts only the ones that pass, and prints sessions, total paid, total returned and bills refused. Say how many files you got, and do not mix in your own sessions.

**Publish the bad answers too.** If most people say they would stay on a free plan, that is the finding.

## Asking a developer to be the first outside seller

> Hello. I saw that your project takes payments through Stellar payment channels. I made a small package that gives your buyers a bill both sides sign, which anyone can check in a browser. No one outside my project has used it yet, and I would like you to be the first. It sits beside Stellar's payment library and takes a few lines: https://github.com/mallison031/sachet/blob/main/docs/BILL_FORMAT.md. If you try it, please send me one bill and a link to your code. It uses free test money. May I name you and link to it on the project page? If you get stuck or would not use it, I would like to know why.

## Asking a possible seller
Send this to a tech club, cyber cafe or developer:

> Hello. I built Sachet, which lets you sell answers from an AI model on your own computer. People pay per piece in small amounts and get a bill they can check. It only works with test money for now. Would you spend 15 minutes trying it? If you would use it when it takes real money, may I say so on the project page, and may I name you or should I leave the name out? If you would not, I would like to know why.
