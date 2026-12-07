# Developer console part 4: management controls — design

Owner, 7 Dec 2026: the console "feels like a viewer". Every section gets the controls to act on what it shows. Finance moves to part 5.

## Decisions (owner, 7 Dec 2026)

- **Personal details:** the console may show enquiry message text and contact details to developers. Hidden until "Show" is clicked; each reveal is recorded in `console_events` (`privacy.reveal`, who, which record). This replaces part 1's "no contact details in the console" rule for developers only. `/admin` stays as it is for admins and moderators.
- **Naming:** "Enquiries & forms" becomes **Enquiries** (`/console/enquiries`; `/console/forms` redirects).
- **Rules:** every action goes through `/api/console/*` (`consoleRoute`, developers only, Admin SDK, `recordConsoleEvent`). No Firestore rule changes for part 4.

## Delivery (one PR each, in this order)

### 4a. Enquiries
A row opens a side drawer: type, listing or agency, stage, age, and a timeline (received, first reply, stage changes, notes). Message and contact details are behind **Show** (recorded).

| Type | Controls |
| --- | --- |
| Listing enquiry (`inquiries`) | Stage (new → contacted → viewing → offer → won / lost), with the first-reply time set as the owner's own change does. Internal note. **Nudge the listing owner**: e-mail them that it's waiting (mail kind `enquiry_nudge`, at most once a day per enquiry). Mark as spam (stage lost, `spam: true`). |
| Tenancy application (`applications`) | View (ID number masked to the last 4 digits even after Show). Status as the owner may set it, plus Withdraw. |
| Support request (`support_requests`) | **Reply by e-mail** (mail kind `support_reply`, the text kept on the request), status new / in progress / closed. |
| Package or plan request | Mark invoiced, mark paid. For an agent plan: **Activate plan** (tracker 2.15, `setAgentPlan`). Close. |
| Agent application (`practitioners`) | Verify / reject with a note, sharing one server function with `/api/admin/practitioners`. Link to the PPRA register. |

Bulk: select rows → close, or mark spam. Filters stay, plus a search.

### 4b. Users
Per account: edit display name; mark e-mail confirmed; set an agent's plan; see their listings, enquiries and applications (counts and links); **Invite staff** (creates the account and sends a password-set e-mail); **Delete account** (tracker 2.5, decision 15: withdraw live listings, delete personal details, keep what the law requires).

### 4c. Listings (new section, `/console/listings`)
Every listing, searchable, filtered by status. Approve / needs changes / reject (the moderation route, with the plan check), pause, archive, unpublish, mark or unmark as example, delete (confirmed, type the title). Per listing: views, saves, enquiries.

### 4d. The rest
- Data integrity: a **Fix** button per finding type where the fix is safe (remove orphaned fingerprints, recreate a missing profile, fix a claim/profile mismatch). Each fix says what it will change and asks first.
- E-mail: **Resend** a failed e-mail; **Send a test** to yourself.
- Kit fixes: the switch knob (done), segmented controls that wrap or scroll inside their pill on narrow screens.

## Testing
Pure helpers (stage moves, first-reply rule, masking, nudge rate limit) in `tests/console-part4.test.mjs`. Browser: each control on the dev server with a test developer (custom token), phone width, console log clean.
