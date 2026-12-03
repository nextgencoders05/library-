# Smart Library Management System

A static college library frontend with four staff desks, a browser-local demonstration and a separately configured Supabase backend. Meridian College is the editable fictional college name.

## Start the demo on GitHub Pages

1. Extract the ZIP. Upload its **contents** to the root of your GitHub repository. Keep the directory structure and include `.nojekyll`. The root should contain `index.html`.
2. In **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, your branch and **/(root)**. Save and open the HTTPS URL shown by GitHub after deployment.
3. Choose a desk, then sign in. For a local preview, serve this folder over HTTP with a static server such as `python -m http.server 8000`. Open `http://localhost:8000`. Opening the HTML directly from the filesystem does not support the ES module imports in many browsers.
4. For a phone, use the Pages HTTPS URL and grant camera permission. The phone and desktop each have their own independent Demo Mode database. Live Mode connects devices to the same database.

| Desk | Demo username | Demo password |
|---|---|---|
| Login / Logout | security | admin@123 |
| Book Sector | librarian | admin@123 |
| Entry Books | inventory | admin@123 |
| Admin Panel | admin | admin@123 |

The demo starts with 30 students, 50 editions and 150 individually labelled copies. Staff sessions survive a page refresh in the same tab. Demo account changes are local to this browser. Only use fictional information in Demo Mode. Staff can restore demo credentials or reseed the demonstration in Admin → Settings. Reset erases local changes after confirmation.

## Five-minute demonstration

- Print **assets/demo-labels.pdf** at actual size. The signed-in sidebar links to this sheet. Start with student **001030** and copy **LIB-TML-00150**. Keep register numbers as text.
- At **Login / Logout**, select **Open Camera** or use **Enter Register Number**. Scan or type 001030 to check in. Remove the card fully before presenting it again.
- At **Book Sector**, identify 001030, select **Issue Book** and enter **9780000000491**. Check stock and price, choose a quantity and return date, then select **Confirm Issue**. Save the issue PDF with its **Scan to return** QR. The receipt is also available in student history.
- At **Login / Logout**, submit 001030 again to close its open visit automatically. The desk shows exit time and visit duration. A later submission starts a new visit.
- At **Book Sector**, identify the student, select **Return Book** and scan the QR on their PDF. A single-copy loan returns immediately with the selected condition. For a multi-copy receipt choose **Return all** or select the copies received and their condition. A new receipt lists returned copies and any loans still due. Old loans issued before QR support can still be returned by physical copy label.
- At **Entry Books**, scan **9780000000491** to add stock to an existing edition. A new ISBN opens the edition form. Choose manual registration when there is no publisher code. Print the generated labels. Find a title, ISBN or copy under **Copy labels & condition** to replace damaged labels or update a copy's condition.
- In **Admin → Students**, add a student or import **assets/student-template.csv**. Set the register column to Text in spreadsheet software. Duplicate registration aborts the batch. Search the table to print a group of IDs. Deactivation preserves attendance and loan history.
- In **Admin → Reports**, choose a report, date range and search term. Export the filtered CSV or print. **Test today’s reminders** evaluates current pending loans against today's Kolkata date and records simulated emails. The seed includes loans near reminder dates. Demo Mode never calls the mail provider.

## Live deployment

Use a separate private staging Supabase project to run the acceptance checks below before enabling a real college.

1. Create a Supabase project. Install the Supabase CLI and authenticate. From this folder run `supabase link --project-ref YOUR_REF`, then `supabase db push`. Alternatively run the file in `supabase/migrations/` once in SQL Editor. The migration starts with empty tables. Keep browser demo data separate.
2. Under Authentication, enable email/password and disable public signup. Invite or create each staff Auth user. Record the UUID of the first admin. In SQL Editor run the following with that real UUID:

   ```sql
   insert into public.staff_profiles(id,data)
   values ('YOUR_AUTH_USER_UUID', jsonb_build_object(
      'id','YOUR_AUTH_USER_UUID','role','admin','active',true));
   ```

3. Verify a sending domain in Resend and create an API key with sending access. Set the following **Edge Function secrets** in Supabase. Use the actual origin without a repository path for CORS. The mail token should be a random, high-entropy value. Use the dashboard or a local secret file kept outside the repository.
   
   | Secret | Value |
   |---|---|
   | FRONTEND_ORIGIN | https://YOUR_ACCOUNT.github.io |
   | RESEND_API_KEY | Private Resend sending key |
   | MAIL_FROM | Campus Library <library@YOUR_VERIFIED_DOMAIN> |
   | MAIL_CRON_SECRET | Private random scheduler token |

   The functions also use the hosted runtime's SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY. If your runtime omits these legacy built-ins, configure equivalent private server values and adjust the environment names in `_shared/backend.ts` and `desk/index.ts`. Never place a service-role, scheduler or Resend key in frontend configuration.

4. Run `supabase functions deploy desk` and `supabase functions deploy mail`. The supplied function configuration disables gateway JWT verification for these two endpoints. The desk function validates the bearer token with Supabase Auth **on every request**, checks the active staff profile and enforces the exact desk role. The mail function requires its independent secret. Keep these checks in place.
5. Enable the **Cron (pg_cron)**, **pg_net** and **Vault** integrations. In Vault create `project_url` containing the project URL and `library_mail_token` containing the exact MAIL_CRON_SECRET. Run `supabase/scheduler.sql` in SQL Editor. Check Cron history and Edge Function logs for successful invocations. To stop the schedule run `select cron.unschedule('library-mail-dispatch');`.
6. Edit **js/config.js** and publish the changed frontend:
   
   ```js
   window.LIBRARY_CONFIG = {
     url: 'https://YOUR_REF.supabase.co',
     publishableKey: 'YOUR_FRONTEND_SAFE_PUBLISHABLE_KEY'
   };
   ```

   An empty URL selects Demo Mode. A configured URL selects Live Mode even if the network is unavailable. Sign in with the staff **email** and Supabase password. A demo username never authenticates with the live backend.
7. In Admin → Settings save branding, working hours, library contact, circulation limits and reminder policies. In Staff permissions enter an existing Auth user UUID and a role to grant, change or deactivate access. Manage staff invitations and password recovery in Supabase Authentication. Photo, cover and college logo fields accept HTTPS image URLs.
8. Use Admin → Students to import real records after staging validation. Register book editions before scanning copies for circulation. Each new action loads current central data and validates again on commit. Reopen a report or overview to refresh its snapshot.

## Database, transactions and delivery

The migration creates the requested 12 tables. Entity IDs and immutable receipt snapshots preserve historical records. JSONB holds each record's display fields. Stored generated columns enforce foreign keys for students, editions, copies and transactions. Unique partial indexes enforce one active visit per student and one open loan per physical copy. RLS and revoked table/RPC grants give browser database roles no direct access. The staff-authenticated Edge Function returns only the data assigned to that desk.

Frontend and backend share the validation rules in `js/domain.mjs` and `supabase/functions/_shared/domain.mjs`. Keep both copies identical after edits. A versioned database commit acquires the settings row, applies the changed records in dependency order, and commits or rolls back the whole operation. On conflict the function reloads and revalidates eligibility and availability. Submitted stock forms and circulation confirmations use request IDs for safe repeats. This design reads a whole database snapshot on the server. Benchmark snapshot size and concurrent traffic before adopting it for a large institution.

Each confirmed issue or return stores an immutable receipt and an email queue record in the same transaction. The desk requests immediate dispatch in the background. Cron also runs every minute, including when no desk is open. Reminder dates use Asia/Kolkata regardless of the database's default timezone. The default reminders occur two days before, on the due date, one day overdue and every seven days after the first overdue warning. Changing the before-due or repeat interval affects future evaluations. Missed calendar-day reminders during prolonged scheduler downtime are not backfilled.

A lease protects each queued message during dispatch. Each reminder has a unique loan/date key. The worker sends a stable provider idempotency key and records provider acceptance or failure; acceptance does not establish inbox delivery. Failed sends retry with a capped backoff. Provider idempotency retention is limited, so reconcile an ambiguous delivery with provider logs before replaying an old message. Returns suppress future reminders; mail already submitted to the provider cannot be recalled. Inspect Reports → Emails for status and attempts.

## Scanner and dependencies

Pinned browser libraries: Lucide 0.468.0, Chart.js 4.4.7, JsBarcode 3.11.6 and @zxing/browser 0.1.5. Scripts load over HTTPS from jsDelivr. Manual entry, circulation, a local Code 128B encoder, printable labels and an activity chart remain available without the CDN. Supported browsers may use the native barcode detector; others load ZXing on demand. Camera use requires media permission and HTTPS or localhost. Use a recent Android Chrome or iOS Safari. Start, stop, switch camera and full-screen controls depend on browser/device capabilities. USB keyboard-wedge readers can enter codes followed by Enter.

ISBN/UPC identifies an edition. Every library physical copy uses an independent Code 128 label. Manual entry preserves leading zeros. Duplicate consecutive camera results are debounced. Domain rules independently reject duplicate active visits, duplicate basket entries and repeated issue of a borrowed copy. LocalStorage persistence depends on browser storage availability. Concurrent demo writes are serialized where Web Locks are supported.

## Tests and acceptance

**Executed:** Node 24 tests in `tests/results.txt` cover store, domain, scanner and Edge Function behavior. The scanner permission test uses a stub media device. The Edge tests use mocked Supabase and Resend endpoints, including an optimistic-lock conflict and provider failure. A separate ZXing decoder read all five printed label images from the rendered PDF. Run:

```sh
node --test tests/*.test.mjs
python tests/labels.py
```

The optional label test requires PyMuPDF and the native ZXing-C 2.3 library (Linux soname libZXing.so.3). A Chromium UI walkthrough is included in `tests/browser.py`. In this build environment the Chromium launcher was installed without its browser executable, so that walkthrough could not run. To run it locally, start a static server on port 8765, install Python Playwright, set CHROMIUM to an installed Chromium executable and run `python tests/browser.py`. LIBRARY_TEST_URL overrides the local test URL. The suite blocks CDNs deliberately to test manual operation and self-contained label generation.

**Deployment acceptance checks still required:**

1. On an actual phone over HTTPS, allow rear-camera access and scan Code 128, QR, EAN-13/ISBN and UPC. Switch cameras and stop/restart. Deny permission and confirm manual input. Try a repeat label and an invalid ID.
2. Sign in to staging with all four staff roles. Test unauthorized direct table and RPC access with a publishable key and a staff access token. Verify the security desk cannot issue stock and inventory cannot see student records.
3. Use two authenticated devices to issue the same copy concurrently. Check exactly one open loan, receipt and successful issue. Repeat with two different copies when the same student has one slot left.
4. Register, check in, add stock, issue multiple copies, inspect and download the PDF receipt, check out, trigger reminders and return copies in different conditions. Verify the stock and filterable reports on the second device.
5. Test a live send to a controlled mailbox, provider refusal and retry, return before the reminder date, and Cron history across a Kolkata date boundary. Confirm the provider's status separately from inbox placement.
6. Disable the network during confirmation. Inspect the receipt and current stock before starting a new transaction. Confirm that a failed login cannot open a live desk.
7. Check mobile/desktop layout, keyboard focus, light/dark contrast, print dimensions, sticker alignment and camera handling on the college's target devices.

## References

- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Scheduling Edge Functions with Cron, pg_net and Vault: https://supabase.com/docs/guides/functions/schedule-functions
- Resend idempotency: https://resend.com/docs/dashboard/emails/idempotency-keys
- GitHub Pages publishing sources: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

**Updating an existing Live installation:** Deploy the updated `desk` Edge Function and publish the frontend together. The attendance toggle reuses the existing versioned transaction and audit tables. Existing open visits remain valid.

## Circulation update
Publish the frontend and deploy both `desk` and `mail` Edge Functions. The published frontend loads its prebuilt JavaScript from assets/library-app. Keep that folder intact. Runtime credentials remain in Supabase Secrets. The existing JSONB records, atomic versioned commit and unique open-copy index support this change without an additional SQL migration.

The issue QR contains a random transaction token. The authenticated return action verifies the student, original issue transaction and currently open copy loans. A later loan of the same copy has a different transaction. Successful issue and return transactions enqueue PDF mail separately. Demo Mode simulates delivery. The return PDF lists every loan still outstanding for the student when that return committed.

Standard receipt PDFs include vector QR modules and can be generated offline. For non-Western text the renderer loads pdfmake 0.2.20 with embedded Noto fonts for Latin, Tamil and Devanagari. The browser has a canvas fallback. The hosted Unicode rendering path requires the pinned npm dependency to be available to the Edge build.

Run `node --test tests/*.test.mjs` and `node tests/circulation-workflow.mjs`. The latter requires the Python dependencies listed for the label test. It renders the actual issue PDF, decodes its QR with ZXing and passes the decoded text to the return scanner callback. See tests/results.txt for execution coverage.

## GitHub Pages startup fix
Upload all extracted files together with index.html at the publishing root. The browser loads only public .js assets and never imports backend folders. The public modules are included. Developers editing js/*.mjs or the shared receipt code can regenerate them with python tools/build-pages.py before publishing. Keep your existing js/config.js values when updating a live installation.
