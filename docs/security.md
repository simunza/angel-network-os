# Roles and security

Who can see and do what, and how confidential documents are protected. Every rule here is enforced on the server, in one permission module that every route and server action calls. Hiding a button is never the only check.

## Roles

| Role | Who | How they sign in |
| :--- | :--- | :--- |
| Admin | The network's coordinator | Magic link |
| Analyst | Investment analyst or deal lead | Magic link |
| Committee member | A member who sits on one or more committees | Magic link |
| Member | A verified angel investor | Magic link |
| Portfolio company | A founder whose company the network invested in | Magic link |
| Founder | A founder applying for funding | Applies without signing in. Magic link to answer a question *(planned)* |
| Guest | A co-investor from another network | Expiring link (after the MVP) |

"Committee member" is not a separate role: it is a member with a row in `committee_members`. A user has exactly one role.

Items marked *(planned)* follow the [founder access design](superpowers/specs/2027-01-01-founder-access-and-questions-design.md) and aren't built yet.

Founder access *(planned)* comes from a row in `deal_founders`, not only from the `founder` role, because a member or a portfolio company can also apply for funding. An analyst or member who is a deal's founder loses their usual access to that deal.

## Permissions

✓ = allowed. **Own** = only their own records. **Committee** = deals currently in a folder linked to a committee they sit on, or deals with a review record for their committee (read-only history after the deal moves on). **Visible** = only deals in folders marked visible to members.

| Action | Admin | Analyst | Committee member | Member | Portfolio company |
| :--- | :--- | :--- | :--- | :--- | :--- |
| See the pipeline (all folders) | ✓ | ✓ | | | |
| See a deal's details | ✓ | ✓ | Committee, Visible | Visible | |
| See a deal's documents | ✓ | ✓ | Committee (all kinds once conflict = no, or always when conflict rule is off; none if conflicted when rule is on), Visible (`deck` only) | Visible (`deck` only) | |
| Move a deal between folders | ✓ | ✓ | | | |
| Reject a deal (with a reason) | ✓ | ✓ | | | |
| Assign an analyst to a deal | ✓ | | | | |
| Read private notes | ✓ | ✓ | Committee (no conflict) | | |
| Add private notes | ✓ | ✓ | Committee (current folder, no conflict) | | |
| Read a deal's timeline | ✓ | ✓ | | | |
| Email an applicant (`shortlisted`, `invited_to_pitch`, `more_information`, `rejected`) | ✓ | ✓ | | | |
| Email an applicant (`invested`) | ✓ | | | | |
| Open, close, decide and cancel a committee review | ✓ | ✓ | | | |
| Record a staff decision (stage with no committee) | ✓ | ✓ | | | |
| See who hasn't voted yet | ✓ | ✓ | | | |
| Open the committee room (`/reviews`) | ✓ | ✓ | ✓ | | |
| Declare a conflict and vote | | | Seat on the review's committee | | |
| See conflict declarations (open and closed) | ✓ | ✓ | Committee | | |
| See individual votes | ✓ after close | ✓ after close | Committee (no conflict), after close | | |
| See the vote count while open | ✓ | ✓ | Committee | | |
| Export a decision record | ✓ | ✓ | | | |
| Soft-circle on a deal | | | Visible | Visible | |
| See soft-circle total | ✓ | ✓ | Visible | Visible | |
| See who soft-circled and how much | ✓ | ✓ | Names when shown | Names when shown | |
| Flag the syndicate lead | ✓ | | | | |
| See matched angels and send alerts | ✓ | | | | |
| Edit own profile (`name`, `phone`) | ✓ | ✓ | ✓ | ✓ | |
| Edit own investment thesis | | | ✓ | ✓ | |
| See the portfolio list | ✓ | ✓ | ✓ | ✓ | |
| See a portfolio company's reports | ✓ | ✓ | Own investments | Own investments | Own company |
| Submit a report | | | | | Own company |
| Manage users and committees | ✓ | | | | |
| Import from CSV | ✓ | | | | |
| Edit settings and templates | ✓ | | | | |
| Read the audit log | ✓ | | | | |

An admin never votes: the coordinator runs the process. If a network wants its coordinator to vote, the coordinator also needs a separate member account. Committee chair (`is_chair`) is displayed in the committee UI and exported decision records; in MVP, the admin and analysts open, close, decide and cancel committee votes. A committee member who declares a conflict on a deal cannot vote, read or add private notes, or read individual votes on that deal.

Committee members don't see the founder's email address or phone number. Only the admin and analyst do. The platform can't hide contact details that a founder writes inside a pitch deck or an answer.

### Questions and clarifications *(planned)*

| Action | Admin | Analyst | Committee member | Member | Founder |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Edit the application questions | ✓ | | | | |
| See application answers | ✓ | ✓ | Committee, except staff-only answers | | |
| Ask a clarification | ✓ | ✓ | Committee, while the review is open and after declaring no conflict | | |
| Release or decline a committee member's question | ✓ | ✓ | | | |
| See clarifications and answers | ✓ | ✓ | Committee, unless they declared a conflict | | Sent to them |
| Answer a clarification | | | | | Own deal |
| Correct a founder's email address | ✓ | ✓ | | | |

Founders see their company name, the date they applied, the questions sent to them, and their own answers. They never see the folder, notes, or votes. They never see who asked: a question carries the committee's name, and no committee member's name or email address appears in the platform or in an email to the founder, including its reply address. Portfolio companies have none of these permissions, unless they are also a deal's founder.

## Sign-in

- Better Auth handles magic links and sessions (called directly from server actions, with no mounted `/api/auth` route). It identifies the person; the permission module still decides what they can do.
- Magic links expire after 15 minutes and work once. Opening a link displays a confirmation page with a **Sign in** button, and only pressing the button uses up the token (so mail scanners cannot consume links).
- Sessions last 30 days (not renewed) and are stored in the database (`sessions` table). The session token is stored as it is and protected by the signed `HttpOnly` session cookie. Disabling a user must also call `revokeAllUserSessions` in the same step to delete their session rows immediately, and every request checks that `users.status = 'active'`, so re-enabling does not restore old cookies.
- Requests for a magic link always show the same message, whether or not the email address has an account, so the form can't be used to find out who is a member.
- Magic-link requests and public form submissions are rate-limited by IP address and by email address.
- *(Planned)* A founder's account is created when the first question is sent to them, not when they apply.

## Documents

- The storage bucket is private. No document has a public URL.
- To open a document, the server checks the permission above, then returns a signed link that expires after `STORAGE_SIGNED_URL_TTL` seconds (5 minutes by default). Each opening is written to the audit log as `document.viewed`.
- By default (`reviews.conflictBlocksDocuments = true`), committee members must declare no conflict of interest in an open vote before they can read a deal's documents (and declaring a conflict in any vote on that deal hides all of its documents, including the deck). Staff always see all documents. This rule can be switched off per network in settings.
- Storage keys are random and contain no company or file names.
- Uploads are checked by magic bytes and content type, not only file extension. Decks and reports must be PDFs; financial statements may also be spreadsheets. The size limit is 25 MB.
- Every page of the platform sends `X-Robots-Tag: noindex, nofollow`, and `robots.txt` disallows everything. The public application form is the only page meant to be linked from outside, and it is also not indexed.

## Personal data

- The application form collects only the fields listed in the PRD, and records which version of the consent text the founder agreed to.
- Rejected applications are deleted after the period set in settings (24 months after `deals.rejected_at` by default), by a nightly job. The job deletes associated R2 objects and `documents` rows, `messages` (recipient/subject/body), `notes`, application answers and clarifications *(planned)*, and `committee_reviews` (plus child conflicts/votes), and scrubs founder PII from `audit_logs.metadata` while keeping non-PII event records.
- The admin can export or delete one applicant's data on request.
- Backups are encrypted and stored in a separate bucket. Restoring a backup is tested before go-live.
- Logs never contain document contents, magic-link tokens or full email bodies.

## Isolation between networks

Every query is scoped by `network_id`, taken from the signed-in user's session, never from the URL or request body. The `auth_users`, `auth_accounts`, and `auth_verifications` tables are the only ones without a `network_id`; only the auth module reads them. On unauthenticated routes (`/login`, `/apply`), the server resolves `network_id` from the request `Host`/subdomain (falling back to the single default network in single-network deployments or `localhost:3000`). Automated tests check that a user of one network can't read another network's deal, document, vote or report.
