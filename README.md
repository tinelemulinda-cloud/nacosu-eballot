# NACOSU eBallot, full system (v2)

Nominations, fees and receipts, supporters, petitions, accreditation with photo ID, web and USSD voting, paper ballot papers, results and audit log, for union and council elections.

- `api/index.js`: every request, as `/api?r=<route>`
- `lib/schema.js`: tables and election rules, as database functions. The database is created or upgraded automatically on first use.
- `public/`: the screens. `app.js` is for students and the public, `admin.js` for the commission, `pdf.js` for documents.
- `test/election.test.js`: server tests. Set `TEST_DATABASE_URL` to an EMPTY test database, then `npm install && npm test`.

## Run it on your computer
Copy `.env.example` to `.env`, fill in `DATABASE_URL` and the `OWNER_` settings, then `npm install && node --env-file=.env scripts/dev.js`.

## Settings (see .env.example)
`DATABASE_URL` is required (Postgres). Set `OWNER_EMAIL`, `OWNER_NAME` and `OWNER_PASSWORD` and the owner account is created automatically on first use: just sign in. Without them, `SETUP_KEY` is typed once on the set-up screen instead. `USSD_KEY` turns on the Africa's Talking gateway.

## Before any official election
1. Connect email for voting codes (see .env.example). Nominations need no email: students use their number, name and a PIN they choose, so the commission must confirm each candidate and their supporters.
2. Agree fee amounts and the receiving account. Mobile money goes through pawaPay (`lib/pay.js`): `PAWAPAY_TOKEN`, `PAWAPAY_MODE` (`sandbox` for practice elections, `live` for official ones) and the callback `/api?r=paycb`. Without it, the commission confirms each payment by its reference.
   Or MoneyWise Pro (`lib/pay.js`): `MONEYWISE_API_KEY` (read and write) and `MONEYWISE_PRODUCT_ID` (the nomination fee product in MoneyWise). Candidates choose Airtel Money, MTN MoMo or Visa/Mastercard, press Pay now and pay on MoneyWise's checkout page; the receipt appears once MoneyWise reports the payment link as paid. MoneyWise takes real money, so it is only for official elections, after the commission turns online payment on. If MoneyWise can call a URL when a link is paid, give it `/api?r=mwcb`.
3. Get a USSD code from the mobile networks if USSD voting is wanted.
4. Get an independent security review, and data protection advice for Zambia.
5. Run a full practice election.

## Added in 2.9
- **Observer page** `#/watch/<ACC code>`: for approved observers, agents, officials and monitors. Emails, student numbers and codes are masked.
- **Reminder emails**: official, open elections only. More than 40 voters needs Resend and a domain.
- **Poster and voting guide** (PDF) on the election's Overview.
- **Backups**: `vercel.json` has a daily cron for `/api?r=cron`. The owner sets a phrase under Commission, Backups. Check a file with `node scripts/restore.mjs file.ebk`. Restore into an empty database with `DATABASE_URL=... node scripts/restore.mjs file.ebk --restore`. Ballots of an open election are never included.
- **Languages**: `public/lang.js` holds drafts. Official elections offer a language only after the owner approves it under Commission, Languages.
- **Install on phone**: `manifest.webmanifest` and icons. There is no service worker, so pages are never stale.

## Going live from GitHub
Once this repo is linked to the Vercel project, every change on `main` goes live. Other branches are not put online (see `git` in `vercel.json`), because previews would use the live database.
- Never change `main` while voting is open.
- Never put passwords, keys, voter registers or backups in this repo. Settings live in Vercel.
