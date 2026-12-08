# Vercel set-up prompt

For the owner of the Vercel project that deploys this repo. Paste the prompt below into Claude.
It contains no secrets: the MoneyWise API key is sent separately and pasted into Vercel by the owner.

```text
I own the Vercel project that deploys the GitHub repo tinelemulinda-cloud/nacosu-eballot (NACOSU eBallot, a
student election system: plain Node, Postgres, one serverless function at api/index.js, static pages in public/).
A collaborator has pushed new features to main. Help me finish setting up production so they work. Use the
Vercel CLI or the Vercel MCP tools where you can. Where a step needs a secret (passwords, API keys), tell me
exactly where to paste it and let me do it myself. Don't ask me to paste secrets into this chat.

Read README.md and .env.example in the repo first. They describe every setting.

What changed on main (latest commit afa1bc5):
1. The owner account is now created automatically from settings (OWNER_EMAIL, OWNER_NAME, OWNER_PASSWORD) on
   first use, so there is no set-up screen. Those settings are ignored once an owner exists.
2. Commissioners can sign up themselves and create elections.
3. Nomination fees can be paid online through MoneyWise Pro (moneywise.blueopus.cloud). Candidates choose Airtel
   Money, MTN MoMo or Visa/Mastercard, press "Pay now", pay on MoneyWise's checkout page, and get a receipt
   automatically. This needs MONEYWISE_API_KEY and MONEYWISE_PRODUCT_ID.

Please do the following, in order, and confirm each step:

1. Check the deployment pipeline.
   - Confirm my Vercel project is connected to tinelemulinda-cloud/nacosu-eballot and deploys from main.
     vercel.json turns off deployments for every branch except main.
   - GitHub shows no Vercel deployment or status for any commit in this repo, so check whether the repo is
     actually connected. If it isn't, connect it to this project. Don't create a second project.
   - Find the latest production deployment and tell me which commit it's built from. It should be afa1bc5 or later.

2. Check the existing environment variables (production). List the names only, never the values. Confirm these
   exist:
   - DATABASE_URL (or POSTGRES_URL): a Postgres database. If none is connected, help me add one through the
     Vercel Marketplace (e.g. Neon). The app creates and upgrades its own tables on first use.
   - SESSION_SECRET: random text, 32+ characters. Generate it and set it yourself if it's missing (it isn't a
     credential I need to keep). Don't change it if it already exists, because changing it signs everyone out.

3. Owner account (so there is no set-up screen):
   - OWNER_EMAIL: ask me which email I want as the system owner, then set it.
   - OWNER_NAME: ask me for the name, then set it.
   - OWNER_PASSWORD: I set this one myself in the Vercel dashboard (10+ characters). Tell me where.
   - If an owner account already exists in the database (someone already used the set-up screen), these settings
     do nothing. Tell me if that's the case, and leave SETUP_KEY alone.

4. MoneyWise online payments:
   - MONEYWISE_PRODUCT_ID = 5515cb30-ce2a-44d1-bdfa-62af567b659b (not a secret, you can set it). This is the
     "Nomination fee" product (variable price) in the "National council of students union" MoneyWise account.
     Payments go to its Main Wallet.
   - MONEYWISE_API_KEY: a live key starting mwp_live_c75c1638578 ("Nominations integration (Vercel)" in MoneyWise's
     Developer settings). I was sent it privately and will paste it into the Vercel dashboard myself. Tell me
     exactly where. Mark it Sensitive.
   - Production environment only. Previews would use the live database.

5. Redeploy production so the new variables take effect (Vercel only reads them at deploy time). Wait for it to
   finish and check the build succeeded.

6. Check that it works:
   - Open the site's /#/admin page. It should show "Commission sign-in", not "Set up eBallot". Have me sign in
     with the owner email and password.
   - Check the function logs for errors about the database, OWNER_ settings or MoneyWise.

7. Turn on payments for an election (tell me how; I do it in the app):
   - Online payment only works for OFFICIAL elections, not practice ones, because MoneyWise is real money.
   - In the election: Set-up tab → "Online payment" → Turn on. Only commission members can do this, and only
     while the election is still being set up.
   - Then do one small real test, e.g. a K1 fee on a test post: nominate as a test student, press Pay now, pay on
     MoneyWise, return to the eBallot tab. Within a few seconds it should show "K1 paid" with a receipt. Check the
     payment also shows in MoneyWise's Main Wallet.

Notes:
- Don't change code or push to main. That deploys live. Never change main while voting is open in any election.
- MoneyWise has no return link and no webhook. The app checks each payment link every few seconds instead. If
  MoneyWise later adds a webhook, point it at https://<site>/api?r=mwcb.
- The daily backup cron (/api?r=cron in vercel.json) needs email set up (Resend or Gmail). It's optional for now.

At the end, give me a short checklist of what's done and what's still left for me.
```
