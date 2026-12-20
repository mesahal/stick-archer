# Admin Panel Runbook

For the owner. Plain steps: what to type or click, what you should see, what to do if you don't.
Written for the admin panel as committed on `main` in `7f7bf80` (2026-12-13). Features added later are
listed at the very end, in the section "Added later".

- **Part A** is done once: try it on your own computer, then put it on the real project.
- **Part B** is what you do day to day.
- **Part C** is for when something goes wrong.

How it works, in four lines: the page `/admin` is only a screen. Every button calls the `admin` Cloud
Function, which checks that you are signed in with Google *and* have the `admin` role, then does the job
and writes a line in the audit log. Nobody without the role can do anything, even if they find the page.
Reasons for the design: `docs/superpowers/specs/2026-12-13-admin-panel-design.md` and
`phaser-game/docs/ONLINE_AND_ACCOUNTS.md` §1.z.

Names used below:

| What | Value |
|---|---|
| Production project | `stick-archer-ea654` (alias `prod` in `.firebaserc`) |
| Emulator project | `demo-stick-archer` (alias `default`) |
| Region | `asia-south1` |
| Admin page (production) | https://stick-archer-ea654.web.app/admin |
| Admin page (emulator) | http://127.0.0.1:5002/admin |
| Firebase console | https://console.firebase.google.com/project/stick-archer-ea654 |
| Project owner Google account | `mdsahal.info@gmail.com` |

Terminal commands run from the repo root unless a step says otherwise. In this document `<you@gmail.com>`
means "the Google account you will use as admin".

---

## Part A — One-time setup

### A0. Before you start

**A0.1 Rules to keep in mind (never break these)**

1. Never switch live ads on while any closed-test phone is in use (`config/ads.live` stays `false`).
   See B7.
2. Nothing in this runbook is pushed to GitHub. Deploys go from this computer to Firebase with
   `firebase deploy`.
3. Keep the admin Google account private. See B10.

**A0.2 Check Firebase CLI is logged in to the right account**

1. Run:
   ```bash
   firebase login:list
   ```
2. You should see `Logged in as mdsahal.info@gmail.com` (the project owner).
3. If it shows a different account (for example a work account), switch:
   ```bash
   firebase login:use mdsahal.info@gmail.com
   ```
   If that account is not in the list, run `firebase login` and sign in with it in the browser window
   that opens.
4. Check that it can see the project:
   ```bash
   firebase projects:list
   ```
   You should see `stick-archer-ea654` in the table. If you don't, you are on the wrong account: go back
   to step 3.

**A0.3 Check Node is installed**

```bash
node --version
```
You should see `v22` or higher. If the command is not found, install Node 22 first.

**A0.4 Install the function dependencies (first time only)**

```bash
npm --prefix functions install
```
It ends with a line like `added N packages`. If it prints errors, copy them to Claude.

**A0.5 Log in for the grant script (needed in A6)**

The script that gives the `admin` role uses "Application Default Credentials", which is a separate login
from `firebase login`. You need the Google Cloud command line tool (`gcloud`) once.

1. Check if it is installed:
   ```bash
   gcloud --version
   ```
   If you see `command not found`, install it (this Mac uses Homebrew):
   ```bash
   brew install --cask google-cloud-sdk
   ```
   Then close and reopen the terminal tab so the new command is found.
2. Log in:
   ```bash
   gcloud auth application-default login
   ```
   A browser window opens. Choose `mdsahal.info@gmail.com` (the project owner) and allow access. The
   terminal then says `Credentials saved to file: …`.
3. Why the owner account: the script edits user accounts in the production project, which needs the
   project owner's rights. A wrong account gives a "permission denied" error in A6.

You do **not** need Java (JDK) for production. Java is only for the local emulators in A1.

### A1. Try it on your own computer first (optional but recommended)

This runs a fake Firebase on your Mac. Nothing real is touched: no real players, no real money, nothing
on production. Skip to A2 if you don't want a rehearsal.

**A1.1 Start the emulators**

The emulators need Java 21 or newer. This Mac has it at
`/Users/bs01100/Library/Java/JavaVirtualMachines/ms-21.0.13.0.2/Contents/Home`.

1. Open a terminal tab ("tab 1") and run:
   ```bash
   export JAVA_HOME=/Users/bs01100/Library/Java/JavaVirtualMachines/ms-21.0.13.0.2/Contents/Home
   export PATH="$JAVA_HOME/bin:$PATH"
   npm --prefix functions run build
   firebase emulators:start --only auth,firestore,functions,hosting --project demo-stick-archer
   ```
2. You should see a table of emulators (Authentication 9099, Functions 5001, Firestore 8080, Hosting
   5002) and the line `All emulators ready!`. Leave this tab running.
3. If you see `Could not spawn java` or `requires Java 21`: the two `export` lines were not run in this
   same tab. Run them again, then the `firebase` command.
4. If you see `port taken`: another emulator is already running. Press `Ctrl+C` in the old tab, or close
   it, then retry.

**A1.2 Sign in on the fake page**

1. Open http://127.0.0.1:5002/admin in your browser.
2. You should see "Sign in with the Google account that has been given the admin role" and a blue
   **Sign in with Google** button.
3. Click it. A small emulator window opens. Click **Add new account**, then **Auto-generate user
   information** (or type an email such as `owner@example.com`), then **Sign in with Google.com**.
4. The page says `owner@example.com is not an admin. Sign in with the admin account.` This is correct:
   the account now exists but has no admin role yet.

**A1.3 Give the fake account the admin role**

1. Open a second terminal tab ("tab 2") and run (change the email to the one you used):
   ```bash
   cd functions
   FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node scripts/grant-admin.mjs owner@example.com --project demo-stick-archer
   ```
2. You should see `Granted admin to owner@example.com (<a long id>) on demo-stick-archer.`
3. If it says `no user record` the email is spelled differently from the one in A1.2: copy it exactly.
4. If it says `has no Google sign-in linked`, in A1.2 you must have picked a plain email account, not
   "Sign in with Google.com". Do A1.2 again.

**A1.4 Sign in again and look around**

1. Go back to the browser and click **Sign in with Google** again, pick the same fake account.
2. You should see an orange **emulator** tag, your email, a **Sign out** button and three tabs:
   **Players**, **Config**, **Audit log**.
3. Click **Config**: you should see the ads and anti-cheat boxes. **Audit log** says "No admin actions yet."
4. The emulator has no players yet, so the **Players** tab has nothing to look up. That is fine: this
   rehearsal proved the sign-in and the role work. The real end-to-end check with a test player is in A9.

**A1.5 Stop the rehearsal**

Press `Ctrl+C` in tab 1. Everything in the emulator is thrown away, which is what you want.

### A2. Check the production project before changing it (read-only)

Nothing here changes anything.

1. Open https://console.firebase.google.com/project/stick-archer-ea654/authentication/providers
   (signed in as `mdsahal.info@gmail.com`).
2. **Google** must be in the list with status **Enabled**. If it is not, click it, switch **Enable** on,
   pick a support email, and **Save**. Without it nobody can sign in with Google.
3. Open the **Settings** tab on the same Authentication page, then **Authorized domains**. The list must
   contain `stick-archer-ea654.web.app`. If it is missing, click **Add domain**, type it, **Add**. If you
   skip this, the Google popup on `/admin` fails with `auth/unauthorized-domain`.
4. Open https://console.firebase.google.com/project/stick-archer-ea654/firestore/data and look for the
   collection **config**. Open it and see whether a document named **ads** exists. Write down yes or no;
   you need it in A7.
5. Also look at the collection **adminLog**. It should not exist yet (nothing has been deployed).

### A3. Check the code is the version you expect

```bash
git status
git log --oneline -3
```
`git status` should say `nothing to commit, working tree clean`, and the newest commits should include
`Add an admin panel with player lookup, bans and a config editor`. If you have uncommitted changes,
stop and ask Claude before deploying: whatever is on disk is what goes live.

Then check the code compiles and the tests pass:
```bash
npm --prefix functions run typecheck
npm --prefix phaser-game test
```
Both should finish with no red errors. If they fail, do not deploy; ask Claude.

### A4. Deploy functions and rules (first)

Order matters: the function and the database rules go first, the web page after. If the page went first,
it would call a function that does not exist yet.

1. Run:
   ```bash
   firebase deploy --only functions,firestore:rules --project prod
   ```
2. It builds, then prints lines like `functions[admin(asia-south1)] Successful create operation` and
   `firestore: released rules … to cloud.firestore`, then `Deploy complete!`.
3. This also redeploys the other functions (`eco`, `photonAuth`, `adReward`, …). That is expected: this
   version of them includes the ban check. Players are not interrupted.
4. If it asks `Would you like to delete functions that exist in production but not in your code`: answer
   **No** (type `n`), then tell Claude what the names were.
5. If it says `Error: Failed to authenticate` run A0.2 again. If it says a billing or API problem, read
   the message: Blaze billing must stay active.
6. Check it worked:
   ```bash
   firebase functions:list --project prod
   ```
   You should see `admin` in region `asia-south1` in the list.

### A5. Deploy the web page (second)

1. Run:
   ```bash
   firebase deploy --only hosting --project prod
   ```
2. You should see `hosting[stick-archer-ea654]: release complete` and
   `Hosting URL: https://stick-archer-ea654.web.app`.
3. Open https://stick-archer-ea654.web.app/admin. You should see the sign-in box. If you get "Page Not
   Found", wait one minute and reload, then check `firebase.json` still has `"public": "site"`.

### A6. First sign-in, then give yourself the admin role

The role can only be given to an account that already exists, so sign in once first.

1. On https://stick-archer-ea654.web.app/admin click **Sign in with Google** and choose the account you
   want as admin (`<you@gmail.com>`). It can be `mdsahal.info@gmail.com` or the Google account you use
   in the game.
2. You should see `<you@gmail.com> is not an admin. Sign in with the admin account.` That is correct.
   The account was created and the page signed you out.
   - Popup closes immediately, or `auth/unauthorized-domain`: go back to A2 step 3.
   - Popup blocked: allow popups for this site in the browser address bar.
3. In the terminal:
   ```bash
   cd functions
   node scripts/grant-admin.mjs <you@gmail.com>
   ```
4. You should see `Granted admin to <you@gmail.com> (<uid>) on stick-archer-ea654.`
   - `Could not load the default credentials`: do A0.5.
   - `no user record`: the email differs from the one you signed in with. Copy it exactly.
   - `has no Google sign-in linked`: you signed in some other way. Sign in with the Google button.
   - `permission` or `403` error: `gcloud` is logged in with the wrong Google account. Run
     `gcloud auth application-default login` again with `mdsahal.info@gmail.com`.
5. Go back to https://stick-archer-ea654.web.app/admin and click **Sign in with Google** again, choosing
   the same account.
6. You should see your email at the top, a **Sign out** button, and the tabs **Players**, **Config**,
   **Audit log**. There is no orange "emulator" tag. You are in.
   - Still "not an admin": the old sign-in is cached. Reload the page with `Cmd+Shift+R`, click **Sign
     out** if shown, sign in again. Check the terminal output in step 4 named exactly the same email.

### A7. Make sure `config/ads` exists on production

The game's ad switch lives in the Firestore document `config/ads`. The Config tab shows what the server
actually uses; if the document is missing, the server treats it as "test ads, no testers listed", which
is safe, but you want it written down explicitly.

1. Click the **Config** tab. Under **Rewarded ads (config/ads)** you see the live checkbox (must be
   unticked) and two boxes: **Tester uids** and **Tester device ids**. Under the anti-cheat card you see
   the current values.
2. If in A2 you saw that `config/ads` exists: check that **live ads** is **unticked**. Check that every
   closed-test phone's account is in **Tester uids**. Leave it as it is.
3. If `config/ads` does not exist yet:
   1. Find your testers' uids: use the **Players** tab (see B2) and copy each tester's `uid` from the
      card. A tester's advertising ID for **Tester device ids** comes from the phone (Settings → Google →
      Ads) or from the AdMob test-device screen; leave the box empty if you do not have them yet.
   2. Put one id per line in the boxes. Leave **live ads** unticked.
   3. In **Reason** type `initial ads config`. Leave the `GO LIVE` box empty.
   4. Click **Save ads config**. You should see a green `Saved`.
4. Check on the **Audit log** tab: a new row `config.set` / `config/ads` with your reason.
5. Never tick **live ads** to try it out. See B7.

### A8. Quick tour of the screen

- **Players** tab: one search box. Enter an email, a uid, or an exact display name, press Enter.
- **Config** tab: ads, anti-cheat, and a read-only billing line.
- **Audit log** tab: the last 100 admin actions.
- Writes need a sign-in under one hour old. After an hour, the next write opens a Google popup to sign
  in again, then continues by itself.

### A9. End-to-end check with a test player

Do this once to prove everything works, using a **test player**, never a real player. A test player is
an account of yours that has opened the game while signed in, so it has a server economy save. A
`?profile=` slot does not count: it is local only. If you have no such account, sign in on your own
phone with a spare Google account and open the game. Use an account that is in your ads tester list.

1. **Players** tab, type the test player's email, press **Enter**.
2. You should see the player card: name, uid, email, coins/gems, level, wins/losses, and a card for
   actions. If you see `No player found`, check the spelling or search by uid.
3. Write down the current **coins** number (say 500).
4. In **Reason** type `runbook test`. Set the currency box to `coins`, amount `10`, click **Grant
   (negative takes away)**.
5. You should see a green `Balance changed`, and the coins number becomes 510.
   - `This player has no economy save yet`: that player never played with a save. Pick another.
   - `Sign in again to make changes` plus a popup: sign in again in the popup; it retries by itself.
6. Click the **Audit log** tab. The top row shows your email, `players.grant`, the player's uid, the
   reason `runbook test` and `{"coins":500} → {"coins":510}`.
7. Undo it: back on **Players**, find the same player, reason `undo runbook test`, amount `-10`, click
   **Grant**. Coins return to 500. The Audit log now has two rows; that is correct, history is never
   erased.
8. On the phone, the player sees the new balance on their next server call (open the game, play, or
   reopen the shop), not instantly.

### A10. Remove admin from someone (when you need to)

```bash
cd functions
node scripts/grant-admin.mjs <email> --revoke
```
It prints `Removed admin from <email> (<uid>) on stick-archer-ea654.` and signs that account out
everywhere. They lose access within about an hour at the latest, and at once for any write.

### A11. Setup finished checklist

- [ ] `firebase login:list` showed the owner account
- [ ] Google sign-in enabled, `stick-archer-ea654.web.app` in authorized domains
- [ ] `admin` function listed in `asia-south1`
- [ ] Page loads at `/admin`
- [ ] Your account signed in and shows three tabs
- [ ] `config/ads` exists with live **off**
- [ ] Test grant done and undone, two audit rows

---

## Part B — Day-to-day use

Open https://stick-archer-ea654.web.app/admin and sign in with Google. If a popup is blocked, allow
popups for the site.

### B1. Answering a support email that has a Player ID

1. Copy the Player ID from the email. It is the player's uid (a long string of letters and numbers).
2. **Players** tab, paste it in the box, press **Enter**.
3. Read the card (B3). Decide what is needed: coins or gems back (B4), a ban (B6), or nothing.
4. If a fix is made, reply to the player with what you did. The audit log has the date, the amount and
   your reason; keep the reason clear enough to copy into your reply.
5. If `No player found`: the Player ID is mistyped or the account was deleted. Ask the player to send it
   again, or try their email.

### B2. Finding a player

The search box accepts three things:
- **Email**: the Google account email (anything with an `@`). Works for Google-linked players only.
- **uid**: the long player id.
- **Display name**: must match exactly, including capital letters. If several players have the name, the
  page lists them with their uids; click the one you want. Names are not unique, so check the uid with
  the player when it matters. Guests who never signed in with Google have no email: find them by uid.

### B3. Reading the player card

Cards from top to bottom:

- **Name and tags**: a red `banned` tag if banned, a red `flagged` tag if a cheat flag is on.
- **Account**: uid, email, sign-in method (`google.com`, or none for a guest), account created and last
  seen, country, last device (shortened) and when.
- **Economy**: coins and gems, level and xp, wins and losses, current archer, `held wins` (wins waiting
  for the 5-minute confirmation), cheat flag with its end date, last integrity verdict, `save version`.
  An `Integrity log` line appears if the Play Integrity check left a record. A red line shows the ban
  date and reason.
- **Actions**: the buttons (B4 to B6).
- **Online matches**: the latest matches that name this player, with who won or conceded.
- **Purchases**: store purchases, with the purchase token shortened to 8 characters and `(voided …)` if
  Google refunded it.

`No economy save yet` means the account never played with the server save. Grants and flags need a save.

### B4. Granting or taking coins and gems

1. Find the player (B2).
2. In **Reason**, type why, 3 to 200 characters (for example `refund: lost 500 coins to a bug, ticket
   #12`). The reason is required and saved in the audit log.
3. Pick `coins` or `gems`, type the amount. A positive number gives, a negative number takes away.
4. Click **Grant (negative takes away)**.
5. You should see a green `Balance changed` and the card refreshes with the new number.

Limits, enforced by the server: at most **100,000 coins** or **500 gems** per action, whole numbers
only, never zero. Taking away more than the player has is refused with `Would take coins below zero`.
For a bigger amount, do several actions, each with its own reason. The player sees the new balance on
their next server call (when they open the shop, play, claim, and so on), not live.

### B5. Setting and clearing a cheat flag

A flag marks a player as suspected of cheating for a set number of days and is checked by the economy
server. Use it for "I want to watch or limit this player" without banning.

1. Find the player. Type a reason.
2. Set **days** (1 to 90, default 7) and click **Set cheat flag**. You see `Flag set`, and the card shows
   a red `flagged` tag with the end date.
3. To remove it early: reason, then **Clear flag**. You see `Flag cleared`.

### B6. Banning and unbanning

**Ban**

1. Find the player. Type a reason (it is kept in the audit log, and shown on the card).
2. Click the red **Ban** button and confirm in the popup.
3. You should see `Banned` and a red `banned` tag.

What it does: from that moment the server refuses everything for that account, at once. The economy
function answers "This account is suspended" and the online-match sign-in (Photon) is refused. Their
sign-in is also cut within about an hour. You cannot ban yourself. A ban stops the account, not the
device: a banned player can still start a new guest account.

**Unban**

1. Find the player. Type a reason, click **Unban**. You see `Unbanned`.
2. The player can use their account again with their old save. They may need to reopen the game.

A banned player will say they cannot play. Find them by the Player ID they send, and read the red ban
line on the card before replying.

### B7. Editing ads and anti-cheat settings (Config tab)

**Ads (`config/ads`)**

- **live ads checkbox**: off = everyone sees Google's *test* ads. On = real ads for everyone who is not
  a tester.
- **Tester uids / Tester device ids**: one per line. People in the uid list always get test ads even
  when live is on.
- **THE RULE: never switch live ads on while any closed-test device is in use.** Real ads shown on the
  closed-test phones got a previous account suspended for 30 days. Live stays off for the whole closed
  and open test. Only turn it on at the production rollout, after checking test ads on a tester phone
  and the AdMob dashboard (checklist `Documentation/PLAY_STORE_RELEASE.md` A7, and
  `phaser-game/docs/ECONOMY.md` §11.7). Keep every tester's uid and device id in the lists even after
  launch.
- To change a list: edit the boxes, type a **Reason**, click **Save ads config**. You see `Saved`.
- Turning live on is refused unless you type exactly `GO LIVE` in the small box next to the button. Do
  not type it unless you are doing the production rollout on purpose.
- An orange line `Live with no testers listed.` is a warning: stop and add testers before saving.

**Anti-cheat (`config/anticheat`)**

- **Play Integrity**: `off`, `log` (record only) or `enforce` (devices that fail get XP only).
- **Cheat detection**: `log` (record only) or `enforce`.
- **Paid matches per opponent per day**: a whole number from 1 to 100.
- Change it, type a **Reason**, click **Save anti-cheat config**. Start with `log` modes and move to
  `enforce` only when the log looks right. If unsure, leave the values as they are.

**Billing** is read only here. The page shows its raw value for reference.

The page shows what the server really uses (defaults fill in anything missing). If you edit these
documents by hand in the Firebase console instead, the server still reads them, but the audit log will
not record it. Use the panel.

### B8. Reading the Audit log

**Audit log** tab shows the latest 100 admin actions, newest first: when, who, what action (`players.grant`,
`players.setFlag`, `players.clearFlag`, `players.ban`, `players.unban`, `config.set`), the target (the
player's uid, or `config/ads`), your reason, and the change as `before → after`. Use it to answer "who
changed this and why?" and to undo a mistake by hand (Part C). Rows cannot be edited or deleted from the
panel.

### B9. "Sign in again" and other messages

| Message | What it means | What to do |
|---|---|---|
| `Sign in again to make changes` + Google popup | Your sign-in is older than one hour | Pick your account in the popup; the action then runs by itself |
| Popup blocked or nothing happens | Browser blocked it | Allow popups for `stick-archer-ea654.web.app` and click the button again |
| `<email> is not an admin…` | Wrong account, or role not given/removed | Sign in with the admin account; if it is the right one, do A6 step 3 |
| `A reason of 3 to 200 characters is required` | Reason box empty or too long | Type a reason |
| `at most 100000 coins per action` (or 500 gems) | Over the cap | Use smaller steps |
| `This player has no economy save yet` | Never played with a server save | Nothing to grant to |
| `Would take coins below zero` | Taking more than they have | Use a smaller number |
| `Type GO LIVE to switch live ads on` | You ticked live | Untick it unless this is the production rollout |
| `No player found` | Wrong id or email, or name not exact | Try uid; check capital letters |

### B10. Security habits

- Use the panel only on your own computer, in a browser you trust, never on a shared or public machine.
- Click **Sign out** when you finish.
- Do not share the admin Google account or its password, and turn on 2-step verification for it.
- Do not give the admin role to anyone else without thinking: they can ban, grant and edit ads.
- Never paste uids, emails or screenshots of the panel in public places.
- If you ever think someone else has your Google account, run the `--revoke` command (A10) from another
  admin account or change the Google password first.

---

## Part C — When something goes wrong

**C1. The page is broken or a deploy made things worse: go back to the earlier version**

1. Find the good version:
   ```bash
   git log --oneline -10
   ```
   Note the code of the commit that worked (for example `ba3a19a` is the one before the admin panel).
2. Make a clean copy of it without losing your work:
   ```bash
   git switch --detach <good-commit>
   ```
3. Deploy that version:
   ```bash
   npm --prefix functions install
   firebase deploy --only functions,firestore:rules,hosting --project prod
   ```
   Wait for `Deploy complete!`.
4. Go back to your branch afterwards:
   ```bash
   git switch -
   ```
5. If you are not sure which commit, stop and ask Claude before deploying anything.

Note: going back before `7f7bf80` removes the admin panel and the ban check. Existing `bans` documents
stay in the database but are ignored until the new version is deployed again.

**C2. A wrong grant, ban or setting was made**

1. Open the **Audit log** and find the row. It shows the player's uid and `before → after`.
2. Reverse it with the panel: a wrong coin grant of +500 is fixed by a grant of -500 with a reason
   `undo <what>`; a wrong ban by **Unban**; a wrong flag by **Clear flag**; a wrong config value by
   saving the `before` value back (copy it from the row).
3. Never delete audit rows. The undo is another row.

**C3. The page won't load or says the function cannot be reached**

1. Reload with `Cmd+Shift+R`.
2. Check the function is deployed: `firebase functions:list --project prod` shows `admin`.
3. Read recent errors: `firebase functions:log --only admin --project prod`. Copy anything red to Claude.

**C4. I lost admin access**

Run A6 step 3 again (needs `gcloud` login from A0.5 and the owner account in the Firebase project), then
sign in again.

**C5. A banned player says it is a mistake**

Open the card, read the ban reason and date, check the Audit log for the row, decide, and **Unban** with
a reason if wrong.

---

## Added later (verify after the `admin-panel-gaps` branch is merged)

The branch `admin-panel-gaps` is adding the features below. They are **not** in this runbook's steps and
may not exist on `main` yet. When that branch is merged and deployed, this runbook needs a second pass:
fill in each line after checking the real page, then re-run the A9 check.

- **Match history:** richer match records (mode, end reason, payout, timestamps) and a view of them. Placeholder: _where to click, what each column means_.
- **Stats dashboard:** a Dashboard tab fed by a nightly job. Placeholder: _how to read it, when it updates_.
- **Daily grant cap:** a limit on how many coins or gems admin grants can add per day. Placeholder: _the number, what the page says when the cap is hit_.
- **Device reset:** a button to reset a player's device binding. Placeholder: _when to use it, what the player sees_.
- **Admin alerts:** notices that something needs attention. Placeholder: _what triggers one, where it appears_.
- **Support roles:** a lower-power role for helpers. Placeholder: _how to give or remove it, what it can and cannot do_.
- **Editable economy numbers:** match and chest numbers in Settings; since 2026-12-21 also the **Shop** and **Catalog** tabs (owner only): type a new number in a box (hover for its default and allowed range), write a reason in the bar that appears at the top, press **Save changes**. The server charges the new price at once; players' apps show it after their next start, and an app build from before 2026-12-21 keeps showing the old price. **To undo:** type the shipped number back (a box that differs shows "was <default>") and save, or delete the `n` field of `config/economy` in the Firebase console. Duel stats (Catalog: base stats, bows, arrows) have narrow ranges; change them rarely.

Until then, treat Part A's deploy steps as covering only what is on `main`: deploying the other branch
means redoing A3 to A5, and the new features also need their own entries in A11.
