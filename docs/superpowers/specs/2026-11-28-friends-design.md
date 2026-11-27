# Friends, private duels and gifts — design

**Date:** 2026-11-28 · **Status:** approved by the owner · **Implements:** ECONOMY.md §10 (all of it)
**Builds on:** `2026-11-28-server-economy-design.md`, `2026-11-28-anti-cheat-design.md`

Signed in only. Without a Firebase config the FRIENDS tab says "Friends need accounts — not set up
in this build".

## 1. Data (Firestore)

| Doc | Contents | Written by | Read by |
|---|---|---|---|
| `social/{uid}` | `code`, `friends: { [uid]: { since } }`, `requestsIn: { [uid]: { at } }`, `requestsOut: { [uid]: { at } }`, `requestDay`, `requestsToday`, `giftDay`, `giftedToday: uid[]`, `inbox: { id, from, amount, expiresAt }[]`, `claimDay`, `claimedToday`, `version` | `eco` function | owner |
| `codes/{code}` | `{ uid }` | `eco` function | nobody (server only) |
| `presence/{uid}` | client: `name`, `state` (`'online' \| 'match'`), `at` (server timestamp); server: `level`, `archer`, `power` | client (own, those 3 fields) + `eco` function | any signed-in player |
| `invites/{id}` | `from`, `fromName`, `to`, `room`, `expiresAt`, `status` (`'open' \| 'accepted' \| 'declined' \| 'cancelled'`) | `eco` function | `from` and `to` |

- **Friend code:** 8 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no 0/O/1/I/L), made on the
  player's first social action; collision → new code.
- **Presence:** the app writes `presence/{uid}` on start, every 60 s while visible, `state:'match'`
  when a match starts and `'online'` after it. A friend is **offline** when `at` is older than
  150 s. The `eco` function merges `level`, `archer`, `power` into it on every call (so a modified
  client can't show a fake level).
- Achievement counters live in the economy doc: `eco.totals.friends` (current friend count, set by
  the server) and `eco.totals.friendWins`.

## 2. Actions (new `eco` actions, one Firestore transaction each)

| Action | Args | Rules |
|---|---|---|
| `social` | — | returns my social doc (creates it with a code if missing) |
| `friendRequest` | `{ code }` or `{ uid }` | not myself, not already friends, ≤ 100 friends both sides, ≤ 20 requests a UTC day. If they already requested me → becomes friends at once |
| `respondFriend` | `{ uid, accept }` | only an existing incoming request; accept → friends both sides |
| `removeFriend` | `{ uid }` | both sides |
| `sendGift` | `{ uid }` | friends only, once per friend per UTC day; adds `{ amount: 20, expiresAt: +7 d }` to their inbox (max 50 kept); progresses the "Send 3 gifts" challenge |
| `claimGifts` | — | drops expired; collects up to `10 − claimedToday` gifts, 20 coins each, oldest first |
| `invite` | `{ uid }` | friends only; one open invite per sender; creates `invites/{id}` with `room = id`, 60 s |
| `respondInvite` | `{ id, accept }` | only the invitee, only while open and unexpired |
| `cancelInvite` | `{ id }` | only the sender |

Social responses: `{ result, state: EcoSnapshot, social: SocialView }` where `SocialView` is the
caller's social doc plus nothing about others (names/levels come from `presence`).

## 3. Private (friendly) duel

- The invitee's app listens to `invites` where `to == me` and `status == 'open'` and shows a popup
  "NAME challenges you" with a 60 s countdown, ACCEPT / DECLINE, on any menu screen. In a match or
  matchmaking the invite is declined automatically.
- The inviter sees "Waiting for NAME…" with CANCEL; it listens to its invite doc.
- On accept, both open `Matchmaking` in **private mode**: `joinRandomOrCreate` with version
  `${PROTOCOL_VERSION}:p:${room}` — a room nobody else can match into. No bot fallback; if the
  friend doesn't arrive within 30 s, "Your friend didn't join" and back.
- Gameplay is exactly the online duel (host referee, rematch, reconnect). New `GameMode` /
  `MatchEvent.mode`: **`'friend'`**.
- **Rewards (ECONOMY.md §7):** 0 coins, XP 25 + 75 on a win, no chest; progress only "Play a
  friend" and `totals.friendWins`. Anti-cheat as online: both players register (`startMatch`
  mode `friend`), reports must agree, 20 s minimum; counts toward the 40-a-day cap.

## 4. Goals

- Daily pool gains `{ id: 'friend1', text: 'Play a friend', metric: 'friendDuels', target: 1, coins: 100 }`
  and `{ id: 'gift3', text: 'Send 3 gifts', metric: 'giftsSent', target: 3, coins: 50 }`.
- Achievements gain `{ id: 'friends5', text: 'Add 5 friends', stat: 'friends', target: 5, gems: 10 }`
  and `{ id: 'fwin10', text: 'Win 10 friendly duels', stat: 'friendWins', target: 10, gems: 10 }`.
- Normal matches never progress friend goals; friendly duels progress nothing else.

## 5. Screens

- Bottom nav: 5th tab **FRIENDS** (icon `avatar_p1` or a new `friends` icon) with a badge =
  incoming requests + collectable gifts.
- `FriendsScene` with three tabs (existing `tabStrip`):
  - **FRIENDS** — rows: status dot (green online / gold in a match / grey offline), archer
    avatar, name, LV, Power; **CHALLENGE** (online friends only) and **GIFT** (greyed once sent
    today). Empty state: "Add friends with their code".
  - **REQUESTS** — "Your code: XXXX-XXXX" with COPY; **ADD BY CODE** (`window.prompt`); incoming
    requests with ACCEPT / DECLINE; "Recent opponents" (last 20 online/friendly opponents, kept on
    the device) with ADD.
  - **GIFTS** — inbox rows "NAME sent you 20 coins · expires in N d"; **COLLECT ALL (n)**; shows
    "x / 10 collected today".
- Invite popup and waiting modal as in §3.

## 6. Code layout

| File | Responsibility |
|---|---|
| `src/economy/social.ts` (new) | pure rules: codes, requests, gifts, invites; `SocialDoc`, `SocialView` types; `runSocial(...)` |
| `src/economy/protocol.ts` | `'friend'` mode in `parseMatch`; social action names; friendly-duel reward path |
| `src/economy/economy.ts`, `data.ts` | `'friend'` rewards, new metrics/stats/challenges/achievements |
| `functions/src/index.ts` | social transactions (social docs of both players, codes, invites, presence merge) |
| `phaser-game/firestore.rules` | `social` own read; `codes` none; `presence` read signed-in, write own limited fields; `invites` read by the two players |
| `src/social/client.ts` (new) | device side: social calls, presence heartbeat, invite listener, recent opponents |
| `src/scenes/FriendsScene.ts` (new), `ui/shell.ts`, `ui/invite.ts` (new) | screens, tab, popups |
| `src/scenes/MatchmakingScene.ts`, `GameScene.ts`, `ResultScene.ts` | private mode, `'friend'` mode |

## 7. Testing

- Unit (`social.test.ts`): code format; request → accept; mutual request auto-accepts; limits
  (self, duplicates, 100 friends, 20/day); remove; gift once per friend per day, inbox expiry,
  claim cap 10/day; invite only to friends, one open, expiry, only invitee responds; friendly
  duel rewards (XP only, friend goals only).
- Emulator: two users — request by code, accept, gift, claim (+20 coins), invite → accept,
  presence readable by the other, a stranger can't read someone's invites.
- Browser (two tabs on the emulator): add by code, accept, gift + collect, challenge → accept →
  private duel with autoplay to the end → XP only, "Play a friend" progressed.
