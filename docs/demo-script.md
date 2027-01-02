# Demo script

This is the walk-through the MVP must support from start to finish, using the [Lakeside Angel Network](demo-network.md) seed data. It doubles as the MVP's acceptance test: the MVP is done when every check below passes on a fresh install.

Run time: about 22 minutes. One presenter drives; the audience watches the admin's screen, with phone screens shown where noted.

## Before the demo

- Fresh install, seed script run, intake open.
- Three browser windows signed in: the admin (Chipo), the analyst (Daniel) and a Pipeline Committee member (Ruth). One phone signed in as the angel member Samuel.
- The presenter can read the demo inbox (a mail catcher in development).

## Scene 1: A founder applies (3 min)

The presenter opens the public application form on a phone, without logging in, and applies as MaizeLink. They upload a deck and tick the consent box.

- [ ] The form works on a phone screen and needs no login.
- [ ] Currency and instrument are picked from the network's settings.
- [ ] The network's own questions appear after the core fields, and the answers show on the deal page.
- [ ] The founder gets a confirmation email within a minute.
- [ ] MaizeLink appears in the admin's Inbox folder.

## Scene 2: The analyst screens it (3 min)

Chipo assigns MaizeLink to Daniel. Daniel opens it, reads the deck in the viewer, adds a private note and moves it to Screening, then to Pipeline Committee Vote.

- [ ] The deck opens in the in-app viewer, on desktop and phone.
- [ ] The note is visible to admin, analyst and committee members, never to the founder.
- [ ] Each move is recorded on the deal's timeline with who and when.
- [ ] The founder gets the "shortlisted" email when the deal moves forward, after the analyst or admin chooses to send it.

## Scene 3: Rejecting a deal (2 min)

Chipo selects PayKwacha in the Inbox, moves it to Rejected and picks the reason "Outside mandate". She sends the rejection email from the template.

- [ ] Moving a deal to Rejected is blocked until a reason is chosen.
- [ ] The email text comes from the network's template, with the company and founder names filled in.
- [ ] The sent email is logged on the deal's timeline.

## Scene 4: The committee votes (6 min)

Ruth opens the Pipeline Committee room on CargoConnect and LearnLite. She declares no conflict and asks LearnLite's founder a question. Chipo releases it, and the founder signs in from the email and answers. Ruth reads the answer, scores LearnLite on the scorecard and votes Proceed with a comment. Chipo closes the vote and records the outcome.

- [ ] Committee members see deals in their own committees' folders and in folders visible to members, and nothing else.
- [ ] A member can't vote (or open the deal's documents when the conflict rule is on) until they have answered the conflict question.
- [ ] On CargoConnect, Joseph's declared conflict shows, and he can't vote, read notes, or open the documents.
- [ ] The founder answers without choosing a password, and sees the committee's name. Ruth's name and email address don't appear in the platform, the email, or its reply address.
- [ ] Ruth sees the answer but not the founder's email address or phone number, in the platform or in her notification email.
- [ ] On CargoConnect, Joseph can't ask questions or read the answers.
- [ ] Scorecard criteria come from the stage's settings.
- [ ] Closing the vote creates a decision record (date, votes, conflicts, outcome) that can be exported for minutes.

## Scene 5: Matching angels to a deal (3 min)

Chipo moves GreenBrick from Due Diligence to the Investment Committee folder, which members can see. The platform lists the angels whose thesis matches. She sends them an alert, and she copies a WhatsApp summary.

- [ ] Peter is listed as a match (sector, stage and currency all fit). Ama and Faith are not.
- [ ] The alert email reaches only the matched angels.
- [ ] "Copy WhatsApp summary" puts the company name, ask, sector and deal link on the clipboard.

## Scene 6: Angels commit (2 min)

On his phone, Samuel opens FarmLedger from a deal link shared in the members' WhatsApp group and soft-circles USD 20,000, choosing to show his name.

- [ ] The deal link opens straight to the deal on a phone when Samuel is signed in.
- [ ] The progress bar moves from USD 85,000 to USD 105,000 of 120,000.
- [ ] Ruth shows as syndicate lead.
- [ ] Samuel's name shows to other members, because he chose that.

## Scene 7: A portfolio company reports (2 min)

TutorBox signs in by magic link, uploads its quarterly report and fills in the KPI form. Chipo opens the portfolio view.

- [ ] The magic link signs the company in without a password.
- [ ] The company sees only its own reports.
- [ ] Ama and Faith (TutorBox's investors) get an email about the new report.
- [ ] The portfolio view shows KopaRide's report as overdue.
- [ ] The portfolio view shows the total capital deployed, by currency.

## Scene 8: Making it theirs (1 min)

Chipo opens Settings and shows that the network name, logo, currencies, folders, committees, scorecard criteria and email templates are all editable.

- [ ] Each item in [settings.md](settings.md) marked "MVP" can be changed without touching code.

## Checks that run behind the scenes

- [ ] Every document is served through a signed link that expires. Opening a copied link after it expires fails.
- [ ] Every document view, stage change, vote and sent email is in the audit log.
- [ ] Signing in as each role shows only what [security.md](security.md) allows.
