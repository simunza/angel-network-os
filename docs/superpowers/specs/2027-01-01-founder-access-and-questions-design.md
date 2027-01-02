# Founder access, application questions, and clarifications

**Date:** 2027-01-01
**Status:** Design. Nothing here is built yet.
**Scope:** Move sign-in to Better Auth, let an admin write the application questions, let a committee question a founder inside the platform, and build the deal screens with shadcn/ui.

---

## 1. Decisions

| Question | Decision |
| :--- | :--- |
| Do founders need an account to apply? | No. Applying stays open to anyone, with no sign-in. |
| Do founders need an account to answer a question? | Yes, a passwordless one. The platform creates it when the first question is sent, so there is no sign-up form. |
| Who sends a committee's question? | Working assumption: the admin or an analyst releases it. Section 5 has the trade-off. |
| Can an admin replace the whole form? | No. The core fields stay, and the admin adds questions after them. |
| Which sign-in library? | Better Auth, with magic links only. |
| Who decides permissions? | The existing permission module. Better Auth answers "who is this?" and nothing else. |

## 2. Better Auth

### 2.1 The problem to solve

The platform allows the same email address in two networks: `users` is unique on `(network_id, email)`. Better Auth looks people up by email alone and expects each email once. Its user table therefore can't be the `users` table.

### 2.2 Design

Split the person from the membership:

- `auth_users` holds one row per email address. Better Auth owns it. It has no `network_id`.
- `users` stays as it is, one row per person per network, and gains `auth_user_id`. Role, status, and every foreign key in the platform still point here.
- `sessions` gains Better Auth's columns and keeps `network_id`. A session belongs to one network.
- `auth_accounts` and `auth_verifications` are tables that Better Auth requires. `auth_verifications` replaces `verification_tokens`.

`auth_users`, `auth_accounts`, and `auth_verifications` are the only exceptions to the rule that every table has a `network_id`. They hold no network's data beyond a name and an email address, and only the auth module reads them.

Alternatives rejected:

- **Make email unique across the database.** This removes a table, but one person could never belong to two networks, and undoing it later means migrating live accounts.
- **Use Better Auth's organization plugin.** It brings its own roles and invitations, which would duplicate `networks`, `users`, and the permission module.

### 2.3 Rules for the implementation

- Create the `auth_users` row in the same transaction as the `users` row, in one function that import, seed, and founder access all call.
- When a session is created, a hook finds the membership for that person in the network resolved from the host. With no membership, or a disabled one, no session is created.
- Every request still checks that the membership's status is `active`. Turn off Better Auth's session cookie cache, so that disabling someone takes effect at once.
- `getCurrentSession()` keeps its signature, so callers don't change.
- An admin who corrects an email address points the membership at a different `auth_users` row. They never edit the shared row, because that would change the person's sign-in for other networks too.
- Write `auth.magic_link_requested` and `auth.signed_in` to the audit log, as today.

Several Better Auth defaults are weaker than this project's rules, so set them explicitly:

| Setting | Default | Required |
| :--- | :--- | :--- |
| Magic link lifetime | 5 minutes | 15 minutes |
| Magic link token storage | Plain text | Hashed |
| Sign-up through a magic link | On | Off |
| Session lifetime | Renewed with use | 30 days, not renewed |
| Rate limit storage | Memory | Keep the existing in-memory limits by IP address and by email (revisit before running multiple app instances) |
| Public auth route & redirect origins | Mounted `/api/auth` route | No `/api/auth` route at all — server actions call Better Auth directly, and no redirect address is passed to Better Auth |

Additional implementation notes:

- `auth_users.name` stays empty: names belong to each network's own `users` records.
- `sessions` stores no IP address or browser details (`ip_address` and `user_agent` stay null); the audit log already records the IP address.

Better Auth stores the session token itself, where the custom code stored a hash. The cookie is signed with the server secret, so a copy of the database isn't enough to sign in. Don't add the bearer plugin, which accepts tokens outside the cookie, without revisiting this.

A magic link works once, and some mail systems open links to scan them. The link therefore opens a page with a **Sign in** button, and only the button uses up the token.

### 2.4 What was checked

A trial with Better Auth 1.7.32 and its in-memory database, using one person in two networks, showed that:

- the session hook can read the host and store `network_id` on the session
- a disabled membership in the second network gets no session
- a link works once, and the stored token is hashed
- a redirect to another site is refused

The trial didn't cover the Drizzle adapter, UUID keys, or Next.js server actions. The first implementation task must.

### 2.5 Migration

No network is live, so the migration deletes existing sessions and everyone signs in again. It creates one `auth_users` row for each distinct email in `users`, then makes `auth_user_id` required.

## 3. Founder access

### 3.1 Why an account, and not a reply link

| | Secret reply link | Passwordless account |
| :--- | :--- | :--- |
| Steps for the founder | One click | Open the email, then confirm with a sign-in link |
| If the email is forwarded | Whoever has it can read and answer | They can't, without the founder's mailbox |
| Access to maintain | A second system with its own expiry, revocation, and tests | The same sign-in as everyone else |
| If the network invests | Starts again with a new login | The same person gains the portfolio company's access |

Answers can hold confidential financial information, so the extra step is worth it.

### 3.2 How it works

1. The founder applies without signing in. No account is created, so junk applications don't create accounts.
2. When the first question is sent, the platform finds or creates a user with the founder's email address and links them to the deal in `deal_founders`.
3. The founder gets an email with the company name, the network name, and a link. The question's text stays in the platform.
4. The founder signs in with a magic link and answers.

### 3.3 Rules

- **Founder access comes from `deal_founders`, not from a role.** A user has one role, but an angel member or a portfolio company can also apply for funding. They keep their role and gain access to their own application. The `founder` role is for people with no other role.
- **Nobody works on their own deal.** A user linked to a deal as its founder loses the access that their analyst or member role would give them on that deal. They can't read its notes, scores, or votes, or vote on it. An admin can't be locked out this way, so the deal shows a warning to the other staff, and the audit log records what the admin does.
- **Founders see little.** They see their company name, the date they applied, the questions sent to them, and their own answers. They don't see the folder, notes, votes, or committee members' names.
- **The public form reveals nothing.** It gives the same response whether or not the email address is known.
- **A mistyped email address is a real risk.** Staff can correct it, which removes the old address's access at once.

## 4. Application questions

The core fields stay fixed: company, founder, contact details, country, sector, stage, ask, currency, instrument, summary, deck, and consent. Matching, filters, and committee screens depend on them. Replacing them with free-form questions would break those features for the network that did it.

The admin adds up to 20 questions, shown after the core fields:

- Each question has a label, optional help text, a type, and a required flag.
- The types are short text, long text, number, yes or no, choose one, choose several, and web link.
- The admin reorders, previews, and archives questions. Archiving removes a question from the form and keeps its past answers.
- Staff and committees with access to the deal see the answers. A question can be marked staff only. Angel members never see answers.

Each answer stores the wording and options as the founder saw them, so editing a question later doesn't change what an old answer means.

If the admin changes the questions while a founder is filling in the form, the server checks the submission against the live questions. The founder keeps what they typed and is asked only for what is missing.

The editor reminds the admin to ask only what the network needs and to check that the consent text covers it. Each extra required question also costs completed applications, so the editor shows the number of required questions.

File questions, conditional questions, and separate forms per program wait until a network asks for them.

## 5. Clarifications

The main privacy rule is that **a founder never learns a committee member's email address or name**. A committee member can question a founder without giving away how to reach them.

A clarification is one question and one answer about a deal. A follow-up is a new clarification. This keeps the record readable and avoids building a chat.

```mermaid
stateDiagram-v2
    [*] --> pending: Committee member asks
    [*] --> sent: Staff ask
    pending --> sent: Staff release it
    pending --> declined: Staff decline, with a reason
    sent --> answered: Founder answers
    sent --> closed: Staff withdraw it, or the deal is rejected
```

- **Who asks.** Staff, and members of the committee that is reviewing the deal. A committee member must first declare that they have no conflict. The review must be open.
- **Who releases.** The admin or an analyst. Several volunteers asking separately can send a founder overlapping questions, or show how the vote is leaning. Staff also catch a question that a member has signed with their own name or email address. Staff can't reword a question without the committee seeing the change: they decline it with a reason, and the member asks again.
- **Who reads.** Staff and the committee. A committee member with a declared conflict can't read the questions or the answers.
- **What the founder sees.** The question comes from the committee, for example "Pipeline Committee". The asker's name, email address, and user ID aren't sent to the founder's browser.
- **What emails reveal.** Emails to the founder come from the network's `EMAIL_FROM` address, with `EMAIL_REPLY_TO` as the reply address. No committee member's address appears in From, Reply-To, Cc, Bcc, or the text. When a founder answers, each committee member gets a separate email, so nobody's address is shared through a recipient list.
- **What the committee sees.** The answer. The existing rule still applies: the platform doesn't show committees the founder's email address or phone number.
- **Answering.** Text, with one optional PDF or spreadsheet checked by the existing upload rules. An answer can't be edited after it is sent.
- **Voting.** Members can change a vote until the review closes, so an answer can change a decision. Closing a review with an unanswered question shows a warning and doesn't block.

Two limits to be honest about:

- The platform can keep committee members' addresses from founders, but it can only partly hide founders' addresses from committees. Most pitch decks include one. This is accepted.
- Replies to a notification email go to `EMAIL_REPLY_TO`, the coordinator's mailbox, and don't reach the platform. The email says so and links to the question.

The existing `more_information` email template stays, for staff who want to write to a founder by email.

**Assumption to confirm:** staff release each question. This protects founders from duplicate or careless questions, and costs a step that can delay an answer. To send questions directly instead, remove the `pending` and `declined` states and the release permission. Nothing else changes.

## 6. Deal inbox with shadcn/ui

shadcn/ui copies component source into this repository, so there is no runtime dependency on a component vendor.

- Add components as screens need them, in `src/components/ui`. Don't copy a whole starter dashboard.
- Choose the Base UI or Radix version once, before the first component, and record it in `components.json`.
- Connect the theme to the existing colors. The network's brand color sets the primary color, and the text on it must stay readable for any color an admin picks.
- This project runs Tailwind through a Turbopack loader and follows the system's dark mode setting. Check both against what the shadcn/ui setup command writes.
- Start with the plain table component, and filter and sort on the server with the state in the URL. Add TanStack Table when a screen needs selection or column controls. Bulk actions aren't in the MVP, so the inbox doesn't need it yet.
- Fetch only the columns that the viewer may see. Contact details must not reach a committee member's browser, even unused.

## 7. Build order

Each row is one pull request.

| # | Work | Depends on | Done when |
| :--- | :--- | :--- | :--- |
| 1 | Finish and merge the public application form, without custom questions | — | Scene 1's existing checks pass |
| 2 | Move sign-in to Better Auth | — | Every role signs in, and the section 2.3 rules have tests against a real database |
| 3 | Deal inbox, deal page, and document viewer with shadcn/ui | 1 | Scene 2 passes |
| 4 | Application questions: editor, form, and answers on the deal page | 1, 3 | The new scene 1 checks pass |
| 5 | Committee room: conflicts, scorecards, and votes | 3 | Scene 4's existing checks pass |
| 6 | Founder access and clarifications | 2, 5 | The new scene 4 checks pass |

Steps 2 and 3 can run at the same time, because `getCurrentSession()` keeps its signature. Clarifications come last because they rely on conflict declarations and open reviews, which step 5 builds.

If time runs short, ship without step 6 before you ship without step 3 or step 5. The `more_information` email covers the gap.

## 8. Tests that matter most

- A person in two networks gets a session only for the network they signed in to.
- Disabling a membership ends its sessions and leaves the person's other network alone.
- A founder can't read another deal, or anything on their own deal beyond section 3.3.
- A member who founded a deal can't see or vote on it as a committee member.
- A founder never receives a committee member's name, email address, or user ID, in page data, email headers, or email text.
- A committee member never receives a founder's email address or phone number from a platform field, in page data, emails, or the timeline.
- A conflicted member can't ask or read clarifications.
- Editing or archiving a question leaves earlier answers unchanged.
- Retention deletes answers, clarifications, and their files, and removes a founder's user and `auth_users` rows when nothing else uses them.
