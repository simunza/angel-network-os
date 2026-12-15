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
| Applicant | A founder applying for funding | Never signs in |
| Guest | A co-investor from another network | Expiring link (after the MVP) |

"Committee member" is not a separate role: it is a member with a row in `committee_members`. A user has exactly one role.

## Permissions

✓ = allowed. **Own** = only their own records. **Committee** = only deals in a folder linked to a committee they sit on. **Visible** = only deals in folders marked visible to members.

| Action | Admin | Analyst | Committee member | Member | Portfolio company |
| :--- | :--- | :--- | :--- | :--- | :--- |
| See the pipeline (all folders) | ✓ | ✓ | | | |
| See a deal's details and documents | ✓ | ✓ | Committee, Visible | Visible | |
| Move a deal between folders | ✓ | ✓ | | | |
| Reject a deal (with a reason) | ✓ | ✓ | | | |
| Assign an analyst to a deal | ✓ | | | | |
| Add and read private notes | ✓ | ✓ | Committee | | |
| Email an applicant | ✓ | ✓ | | | |
| Open and close a committee review | ✓ | | | | |
| Declare a conflict and vote | | | Committee | | |
| See individual votes | ✓ after close | ✓ after close | Committee, after close | | |
| See the vote count while open | ✓ | ✓ | Committee | | |
| Export a decision record | ✓ | ✓ | | | |
| Soft-circle on a deal | | | Visible | Visible | |
| See soft-circle total | ✓ | ✓ | Visible | Visible | |
| See who soft-circled and how much | ✓ | ✓ | Names when shown | Names when shown | |
| Flag the syndicate lead | ✓ | | | | |
| See matched angels and send alerts | ✓ | | | | |
| Edit own profile and thesis | ✓ | ✓ | ✓ | ✓ | |
| See the portfolio list | ✓ | ✓ | ✓ | ✓ | |
| See a portfolio company's reports | ✓ | ✓ | Own investments | Own investments | Own company |
| Submit a report | | | | | Own company |
| Manage users and committees | ✓ | | | | |
| Import from CSV | ✓ | | | | |
| Edit settings and templates | ✓ | | | | |
| Read the audit log | ✓ | | | | |

An admin never votes: the coordinator runs the process. If a network wants its coordinator to vote, the coordinator also needs a separate member account.

Committee members don't see the founder's email address or phone number. Only the admin and analyst do.

## Sign-in

- Magic links expire after 15 minutes and work once.
- Sessions last 30 days. The admin can sign a user out of every device by disabling and re-enabling them.
- Requests for a magic link always show the same message, whether or not the email address has an account, so the form can't be used to find out who is a member.
- Magic-link requests and public form submissions are rate-limited by IP address and by email address.

## Documents

- The storage bucket is private. No document has a public URL.
- To open a document, the server checks the permission above, then returns a signed link that expires after `STORAGE_SIGNED_URL_TTL` seconds (5 minutes by default). Each opening is written to the audit log as `document.viewed`.
- Storage keys are random and contain no company or file names.
- Uploads are checked by content type, not only file extension. Decks and reports must be PDFs; financial statements may also be spreadsheets. The size limit is 25 MB.
- Every page of the platform sends `X-Robots-Tag: noindex, nofollow`, and `robots.txt` disallows everything. The public application form is the only page meant to be linked from outside, and it is also not indexed.

## Personal data

- The application form collects only the fields listed in the PRD, and records which version of the consent text the founder agreed to.
- Rejected applications are deleted after the period set in settings (24 months by default), by a nightly job. The audit log keeps the event but not the personal details.
- The admin can export or delete one applicant's data on request.
- Backups are encrypted and stored in a separate bucket. Restoring a backup is tested before go-live.
- Logs never contain document contents, magic-link tokens or full email bodies.

## Isolation between networks

Every query is scoped by `network_id`, taken from the signed-in user's session, never from the URL or request body. Automated tests check that a user of one network can't read another network's deal, document, vote or report.
