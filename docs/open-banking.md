# Open banking: what it is and what Moneta could do with it

Research and a trial with real accounts from 2026-12-16 (results in §9). **Decided on the same day:** option 2 of §8, as
the last and optional milestone M13. What will be built is in [spec.md](spec.md) §8.5 and §11; this document has the reasons.

## 1. The short answer

- **Can Moneta connect to Swedbank, SEB, Luminor or Revolut directly? No.** Their open banking APIs accept only
  companies with a licence from a financial regulator and special certificates. A private person cannot get access, not
  even to their own accounts.
- **Can Moneta get the data in another way? Yes, through a licensed middleman.** The best fit is **Enable Banking**
  (Finland). It lists all four banks and Citadele in Latvia, and private people may use it free of charge for their own
  accounts.
- **The price is a difficult setup.** Every adult would register with Enable Banking, create a key there and give it to
  Moneta. One key for all families is not allowed.
- **Statement files stay either way.** Open banking covers payment accounts. Do not expect loans, repayment schedules or
  Swedbank Life from it, and older history is limited.
- **The data is good.** In the trial, three months of Swedbank and Revolut matched their statements completely (§9).

**Recommendation:** finish the file import (M2) first, as planned. Then add Enable Banking as an optional, advanced
feature, if they confirm in writing that an app like Moneta may work this way (§6). §8 has the options.

## 2. What open banking is

Since 2018–2019 an EU law, **PSD2**, makes banks open a technical door (an API) to payment accounts. With the customer's
permission, another company can read the accounts or start payments. The customer never gives that company the bank
password.

```text
You ──"show my accounts"──> App ──> Licensed company ──certificate──> Bank
 │                                                                     ▲
 └───────── you log in at the bank itself (Smart-ID) and agree ────────┘
```

| Word | Meaning |
| --- | --- |
| **PSD2** | The EU law behind it |
| **AIS** | Account information: reading balances and transactions. The only part Moneta needs |
| **PIS** | Starting payments. Moneta does not need it |
| **AISP / PISP** | A company licensed for AIS / PIS |
| **TPP** | "Third party provider": any such licensed company |
| **ASPSP** | The bank, in the language of the law |
| **QWAC, QSEAL** | Certificates that prove to the bank which licensed company is calling |
| **SCA** | Strong customer authentication: Smart-ID, eParaksts mobile, the bank's app |
| **Consent** | Your permission: which accounts, and until when |
| **Aggregator** | A company that connects to many banks and offers one API for all of them |
| **Berlin Group NextGenPSD2** | A common technical standard for these APIs. Each bank still has its own differences |

### What you get, and what you do not

| Data | Through open banking? |
| --- | --- |
| Current accounts and their cards: balance and transactions | Yes |
| Savings accounts | Only if the bank treats them as payment accounts. Krājrīks did not appear in the trial; not known if it can |
| Credit cards | Depends on the bank. Revolut shows them only when you agree in its mobile app [1] |
| Loans and leasing: what is left, rate, schedule | No. You see only the payments that leave the current account |
| Life insurance, pension, investments (Swedbank Life) | No |
| History of many years | No, see below |

A separate EU law for loans, savings and investments (FiDA) was proposed, but the Commission reportedly plans to withdraw
it [2].

### Limits that shape any solution

- **Consent runs out.** The law asks for a new login at least every 180 days. In the trial Swedbank and Revolut both gave
  180 days, although Swedbank's FAQ still says up to 90 [3]. SEB says up to 180 [4]. So each person confirms each bank
  about twice a year.
- **Four automatic updates a day** per account when the user is not present [3]. When the user presses "Update", this
  limit does not apply [5]. This is enough for Moneta.
- **History is short.** After the first login many banks give only the last 90 days. More is available only right after
  login: about an hour at many banks [5], 5 minutes at Luminor, which gives up to a year and asks for an extra
  confirmation per account [1].
- **Texts may differ from the statement.** The same payment can have another description and another id than in the CSV.

### What changes next: PSD3 and PSR

The European Parliament approved the new rules on **15 December 2026**. They are not yet published in the Official
Journal. The regulation applies 21 months after it enters into force, which commentators place between **November 2028 and
January 2029** [6]. For us it means better bank APIs and a page in the internet bank where customers see and withdraw
their consents. I found nothing that would let private people connect directly. **There is no reason to wait for it.**

## 3. The banks

| | Swedbank | SEB | Luminor | Revolut |
| --- | --- | --- | --- | --- |
| Open banking API for Latvia | Yes [3] | Yes [4] | Yes [1] | Yes, through Enable Banking [1] |
| Who may use it | Licensed companies with QWAC and QSEAL [3] | Licensed companies with QWAC [7] | Its portal could not be read; the same law applies | Regulated companies with an eIDAS or OBIE certificate [8] |
| Private person, own account | No | No | No | No. Revolut: no public API for personal accounts [9] |
| Test system with invented data | Free, sign up by e-mail [3] | After sign-up [7] | Yes [10] | Yes [8] |
| Contract with the bank | Not needed, free [3] | Not stated | Not stated | Not needed [8] |
| Consent | 180 days in the trial (its FAQ says 90) | Up to 180 days | Not stated | 180 days in the trial |
| Good to know | More than 90 days of history needs an extra permission | One API for all three Baltic countries | History over 90 days: extra confirmation, 5 minutes | Confirmed in the Revolut app |
| Developer portal | [developer.swedbank.com](https://developer.swedbank.com/) | [developer.baltics.sebgroup.com](https://developer.baltics.sebgroup.com/) | [developer.luminoropenbanking.com](https://developer.luminoropenbanking.com/) | [developer.revolut.com](https://developer.revolut.com/docs/api/open-banking) |

A test system shows only invented data, so it does not bring us closer to real accounts.

**APIs for companies.** The banks also sell APIs that connect accounting programs. They look tempting, but they are made
for business customers:

- **Swedbank Gateway** (Baltics): register a company and sign an agreement [11]. No public price.
- **SEB Baltic Gateway**: a board member of the company signs. Direct connection: €50 to start, then €10 a month for
  statements [12].
- **Revolut Business API**: only business plans Grow, Scale and Enterprise [9].

They do not help families.

## 4. The ways to get the data

### A. Become a licensed company ourselves

Latvijas Banka asks for the following from a company that only wants to read accounts [13]:

- a full licence: the simpler registration for small institutions does not cover this service;
- €5,000 for examining the application;
- €3,000 a year for supervision, plus up to 1.4% of the income from the service;
- professional liability insurance, a business plan for at least three years, and rules for security, risk and continuity;
- up to 15 working days to check that the papers are complete; the examination itself starts within 3 months after that.

Certificates and a separate connection to each bank come on top. The certificates must stay on our server, so every
family's bank data would pass through us. **Not realistic** for a free app, and against "no hosted service" (spec §13).

### B. A contract with an aggregator

Enable Banking, Tink, Salt Edge, TrueLayer, Yapily, Plaid and others sell access to companies; they hold the licence.
Families would only press "Connect bank", which is the best experience. But:

- we need a company, a contract and a check of that company. Enable Banking prices by volume with a monthly minimum and
  gives the numbers only on request [5];
- the secret key may not be inside a program on people's PCs [14], so we need a server of our own, always running;
- somebody has to pay each month, and we become responsible for other people's bank data.

I could confirm Latvian banks only for Enable Banking. **Only worth it if Moneta becomes a paid service.**

### C. Each person uses their own free Enable Banking access

Enable Banking has a "restricted" mode of its real system. Its terms allow it for "the personal use of private
individuals", free of charge, for accounts that the person has linked in its control panel [15]. Other budget apps
already work like this: Actual Budget has it as a normal feature [16], and several small open-source projects use it too.

Nothing has to run on a server of ours. Data goes from the bank to Enable Banking to the family's PC. **This is the one
real candidate**; §5 looks at it closely.

### D. A paid service for private people on top of Enable Banking

**open-banking.io** does the Enable Banking part for the user: €3 a month for the first account and €1 for each further
one [17]. A family with five accounts pays €7 a month, or €84 a year. Its bank list has Latvia with Swedbank, SEB, Luminor
and Citadele, and it appears to have Revolut too.

The setup is easier than C, but a second company sees the transactions, its home page does not name the operator, and it
is young. **Keep it as a fallback**, not as the plan.

### E. GoCardless Bank Account Data (earlier Nordigen)

It was the free standard for home projects and began in Latvia. **Closed to new users since July 2025** [18]. Many older
guides still recommend it. Ignore them.

### F. Asking for the bank password and reading the web page

Some tools log in to the internet bank as if they were the user. **Never.** It breaks when the page changes, and it
teaches families to type their bank login into other programs, which is exactly what fraud relies on.

### G. Stay with files and make them easier

Today's plan. It could become much more comfortable without any bank API. Ideas:

- notice a new statement in the Downloads folder and offer to import it (only after the user switches it on);
- drop several files at once, for all banks and people;
- a short guide with pictures for each bank: where the download button is;
- a reminder: "Swedbank was last updated 34 days ago".

### Side by side

| | Cost for a family | Setup for a family | Server of ours | Licence or company | Verdict |
| --- | --- | --- | --- | --- | --- |
| A. Own licence | – | Easy | Yes | Licence | No |
| B. Contract | Somebody pays monthly | Easy | Yes | Company | Only as a paid service |
| **C. Own Enable Banking access** | Free | **Hard**, once per adult | No | Probably none; ask (§6) | **Try it** |
| D. open-banking.io | From €3 a month | Medium | No | Probably none; ask | Fallback |
| E. GoCardless | – | – | – | – | Closed |
| F. Password | – | – | – | – | Never |
| **G. Better files** | Free | None | No | None | **Do it anyway** |

## 5. A closer look at C: Enable Banking

### What each adult does once

1. Create a free account at [enablebanking.com](https://enablebanking.com/).
2. Register an "application" of the type Production, with a return address that Moneta shows.
3. Link their own bank accounts there, confirming at each bank.
4. Copy the application id and save the key file (`.pem`).
5. Give both to Moneta.
6. In Moneta: choose the bank, log in with Smart-ID or the bank's app, agree.

Later only step 6 is repeated, when the consent runs out.

This is the weak point. Words like "application", "Production" and "key file" are for developers, and our users are
non-technical families. A good guide with pictures helps, but many will not finish without somebody's help.

### Why "each adult"

The terms exclude accounts that do not belong to the person who linked them [15]. So two parents need two registrations,
and Moneta must keep the access **per person, not per household**. A shared account is linked by one of its owners. What
is allowed for a child's account is not stated.

### How it works for a program

- Each request carries a short-lived token (JWT, RS256, at most 24 hours) that Moneta signs with the person's key [14].
- Moneta asks for a login link, the user agrees at the bank, the browser comes back with a code, and Moneta exchanges the
  code for a session with the list of accounts.
- Then it reads balances and transactions, page by page.

Go can do all of this with its standard library.

### How the data fits Moneta (spec §5.1)

| Moneta | Enable Banking | Note |
| --- | --- | --- |
| booked date | `booking_date` | Only take `status = BOOK`. Revolut gives the day of paying here ("Started Date" in its file), usually one day before "Completed Date" |
| occurred at | `transaction_date` | Swedbank fills it, Revolut does not |
| amount | `transaction_amount` + `credit_debit_indicator` | An amount and a direction. Turn it into cents without floats. Skip 0.00: Revolut sends card checks as booked payments |
| fee | Unknown | The trial had no payment with a fee. Find out how Revolut's fee arrives: separate or inside the amount |
| counterparty, description | `remittance_information` and the names of the two sides | Swedbank leaves the name empty in half of the payments; it is in the description then. Revolut writes some names differently than in its file |
| `external_id` | `entry_reference` | Present and unique in all payments of the trial, and never the archive code of the CSV. It does not change, says Enable Banking [5]; not tested. **Not** `transaction_id`: Enable Banking says it is not a unique reference [5] |
| statement key | IBAN or the account's identification hash | Fits the learned keys of §4.3 |
| check of the balance | balances endpoint, `balance_after_transaction` | Replaces the closing balance of the file |

The import pipeline (§8.4) can stay as it is: a bank update is one more source in front of it, and each update is a batch
with history and undo.

### The hard parts

1. **Duplicates between files and the bank.** In the Swedbank CSV the id is the archive code plus a hash of the row; in
   the API it is something else. An account that gets both would have every payment twice. Simplest rule: each account has
   **one source at a time**, and the bank connection starts on the day after the last imported payment. If people want to
   mix, we need matching by date and amount, with questions for unclear cases. In the trial day, amount and text paired
   every payment, so a check of the few days around the change from files to the bank is enough. The same check protects
   us if an id ever changes: a "new" payment that looks exactly like a known one is asked about, not added.
2. **Coming back from the bank.** For real accounts Enable Banking accepts only `https://` return addresses [16], and
   Moneta runs on `http://127.0.0.1:47800`. Ways out:
   - a tiny static page on GitHub Pages that sends the browser on to Moneta, as one project does [20]. No warnings for the
     user. GitHub could see the code, but it should be useless without the person's key. **Preferred**;
   - `https://localhost` with our own certificate. Enable Banking accepted such an address in the trial, and other
     projects use it [19]. The browser shows a security warning, which is bad for families;
   - the user copies the address from the browser into Moneta. Keep it as a way out when the first one fails.

   The server's protections should not have to change: the return is a normal page visit to 127.0.0.1, and the login
   cookie is sent along (`SameSite=Lax`). The code must check `state`, a one-time value, so nobody can slip in another
   login. Connecting works only on the PC itself, not on a phone.
3. **The key.** It opens somebody's bank history, so treat it like a password: encrypted with Windows (DPAPI), outside the
   database, never in backups, which may be in OneDrive, and never in logs. After moving to a new PC the person gives the
   key again.
4. **Expired consent.** The app must say it early and plainly: "Swedbank needs your confirmation again", with one button.
5. **Each bank is different.** Expect surprises per bank in texts, ids and history. People with Actual Budget report
   missing card payments and wrong periods at some banks [21]. I found no reports about Latvian banks.

## 6. Rules and privacy

- **Does Moneta need a licence in option C?** Probably not: the licensed service is Enable Banking, and Moneta is a program
  that a person runs on their own PC for themselves. **I found no official text that says so.** Ask before a release.
- **Is it fine that an app with many users relies on the private mode?** Each person seems to be within the terms, and
  Actual Budget does the same in public. But Enable Banking also says an application may not be offered to the public
  without a contract [5]. That is about one shared application, yet only they can confirm our case. They can also change
  or end the free mode at any time.
- **Privacy changes.** Today bank data never leaves the PC after the download. With C, a company in Finland, supervised by
  the Finnish financial authority, passes it on. Moneta must say this before the first connection, and it must stay off by
  default.
- **Only reading.** Moneta should never ask for the right to make payments.

## 7. How sure is this?

**Read at the source:** Swedbank's FAQ and go-live page, SEB's customer page and Baltic Gateway page, Enable Banking's
terms, its Latvian page and most of its FAQ and API reference, Latvijas Banka's licensing pages, Actual Budget's guides.

**Only seen as search results or second-hand:** Revolut's developer and help pages (they refuse automatic reading), SEB's
developer portal, Luminor's test system, the 180 days in the law, the timeline of PSD3. The bank list of open-banking.io
was read only in part.

**Not found:**

- how many accounts one person may link in Enable Banking's free mode ("may be limited" [15]);
- Enable Banking's prices for companies;
- whether Krājrīks, Revolut pockets and children's cards are visible. The trial showed one account per bank;
- how Revolut's fees arrive;
- whether the ids really stay the same from day to day;
- how good the data of SEB, Luminor and Citadele is. The trial had only Swedbank and Revolut.

## 8. The options to decide between

| | What we build | Size (as in spec §11) | When it is right |
| --- | --- | --- | --- |
| **1. Files only** | Nothing new, plus the ideas of 4G | S | Once a month with files is fine for everybody |
| **2. Files first, bank connection as an advanced extra** | 1, then C for people who can do the setup | L | You want it for your own family, and others may use it |
| **3. Bank connection for everybody** | B: company, contract, server, monthly costs | More than one L, and running costs | Moneta becomes a paid service |

**My recommendation is 2, after the answer of Enable Banking (§6).** The trial showed that the data is good enough. File
import is needed in every case: for old history, loans, Swedbank Life, and everybody who does not want to connect a bank.

The owner chose 2, as milestone M13.

## 9. The trial

Done on 2026-12-16 with the owner's own accounts, Enable Banking's free mode and a small program outside this repository.
It read 90 days and compared them with the CSV statements of the same days.

| | Swedbank | Revolut |
| --- | --- | --- |
| Setup with an `https://localhost` return address | Works | Works |
| Payments of the file that are missing | None | None |
| Payments that are not in the file | None | Only card checks of 0.00 |
| Amounts | All the same | All the same |
| Days | All the same | All but one are the day of paying, the "Started Date" of the file |
| Ids | All present, none repeated, not the archive code | All present, none repeated |
| Description | The same in all payments | – (its file has only one text) |
| Name of the other side | Always found, in half of the payments only inside the description | About two thirds the same; most of the others share a word |
| Contract number in loan payments | Always there | – |
| Balance | Booked and available | Only available, which may include payments that are not booked |
| Currency of the account | `XXX`, "no single currency": use the one of the payment | EUR |
| Consent | 180 days | 180 days |

**Result: the data is good enough for Moneta.** A second reading on another day, to see if the ids stay the same, was left
out (owner's choice): Enable Banking documents that they do, and the check in §5 covers the case that they do not.

**Still to do:** ask Enable Banking in writing: "We make a free budget app that runs on the user's own PC. Each user
registers their own restricted application for their own accounts. Is this allowed? How many accounts can one person link?"

## 10. Questions for the owner

Answered by the decision for option 2; kept for the record.

1. Is it acceptable that bank data passes through a company in Finland, if the user switches it on?
2. Is a feature worth it that only technical people can set up alone?
3. Who is it for: first your own family, or must every family manage it?
4. Would you ever pay monthly, or run a server, for a simple "Connect bank" button?
5. How often do you want fresh data? If once a month is enough, option 1 may be all we need.

## Sources

Opened on 2026-12-16 unless marked "search result".

1. Enable Banking, [Open banking in Latvia](https://enablebanking.com/docs/markets/lv/)
2. Powens, [PSD2 open banking](https://www.powens.com/blog/psd2-open-banking/) (2026-11-26, company blog)
3. Swedbank, [Open banking FAQ](https://www.swedbank.com/openbanking/faq) and
   [go-live steps](https://www.swedbank.com/openbanking/golive)
4. SEB, [Open banking](https://www.seb.lt/en/private/daily-banking/tools-and-online-services/daily-banking-open-banking-platform)
   (the Lithuanian site; it speaks for all three Baltic countries)
5. Enable Banking, [FAQ](https://enablebanking.com/docs/faq)
6. [Agence Europe](https://agenceurope.eu/en/bulletin/article/14004/19/european-parliament-approves-revision-of-rules-on-payment-services)
   and [FinTech Weekly](https://www.fintechweekly.com/magazine/articles/psd3-psr-final-vote-fraud-liability-timeline-2026)
   on the vote of 2026-12-15. The dates of application are FinTech Weekly's estimates
7. SEB Baltics, [developer portal](https://developer.baltics.sebgroup.com/ob/getting-started) (search result)
8. Revolut, [Who can access the API](https://developer.revolut.com/docs/guides/build-banking-apps/introduction-to-the-open-banking-api/who-can-access-the-api)
   (search result)
9. Revolut, [Business API](https://help.revolut.com/en-AU/business/help/more/integrating-with-other-accounting-platforms/using-revolut-business-api/)
   (search result, Australian help page)
10. Luminor, [launch of open banking](https://www.luminor.lt/en/news/sept-14-luminor-launched-its-open-banking-solution)
    (search result, 2019)
11. Swedbank, [Gateway go-live](https://www.swedbank.com/openbanking/swedbank-gateway-go-live.html)
12. SEB, [Baltic Gateway](https://seb.lv/eng/business/online-services/baltic-gateway) (page without a date)
13. Latvijas Banka, [Licensed payment institution](https://bank.lv/en/operational-areas/licensing/payment-institution/licensed-payment-institution)
    and [Registered payment institution](https://bank.lv/en/operational-areas/licensing/payment-institution/registered-payment-institution)
    (both updated 2026-07-15); [Regulation No. 270](https://likumi.lv/ta/en/en/id/349500)
14. Enable Banking, [API reference](https://enablebanking.com/docs/api/reference/)
15. Enable Banking, [Terms of service](https://enablebanking.com/terms) (2026-01-09) and
    [linked accounts](https://enablebanking.com/docs/api/linked-accounts/)
16. Actual Budget, [Enable Banking](https://actualbudget.org/docs/advanced/bank-sync/enable-banking)
17. open-banking.io, [site](https://open-banking.io/), [banks](https://open-banking.io/en/banks),
    [billing](https://open-banking.io/en/how-billing-works)
18. Actual Budget, [GoCardless](https://actualbudget.org/docs/advanced/bank-sync/gocardless). GoCardless's own
    documentation does not mention it
19. [goBankCli](https://github.com/BramVR/goBankCli/blob/main/docs/provider-setup.md),
    [Fiscus](https://github.com/RedRiotTank/Fiscus) (written in Go), [Saldo](https://saldo.sh/self-hosting.html)
20. [enable-banking-personal](https://github.com/dan323/enable-banking-personal)
21. Actual Budget, [feedback on Enable Banking](https://github.com/actualbudget/actual/issues/7799)
