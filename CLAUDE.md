# Kingdom Rumble

Single-file HTML5 canvas game for TikTok LIVE. Viewers become fighting bubbles; TikFinity sends the LIVE events.

## Files
- `index.html`: the live build used for streaming. GitHub Pages serves it from `main`.
- `test.html`: the tester build. **Make every change here first.**
- `host.html`: private control window for the owner (wishes, next round, boss raid). Never shown on stream.
- `kingdom_rumble_upgraded_edition.html`: old prototype, unused. Don't delete it without asking.

Each game file is self-contained, with Tailwind already compiled in. New utility classes do nothing unless their CSS is added too.

## Release flow
1. Change `test.html` and raise `VERSION`.
2. Test it, then ask the owner to check it.
3. Copy `test.html` to `index.html` only when the owner says "go live". The TEST label and test buttons are tied to the file name.
4. After a release, the owner presses **Apply** on the LIVE Studio link source. Reloading restarts the round.

## Running
- Live link: `https://capekespada28-prog.github.io/kingdom-rumble-tiktok/index.html?mode=live`
- URL options: `round=` seconds (default 900), `podium=` seconds (8), `max=` fighters (100), `active=` minutes a quiet viewer still counts as here (5), `taps=` taps a round at full value (300), `tapjoin=` taps needed to join (10, 0 = comments only), `packed=0` (no crowd mode), `lite=1` (lower resolution), `fps=1` (frame counter), `host=` owner's TikTok username (enables chat commands), `bar=0` (let fighters use the wishes corner)
- Events: WebSocket on port 21213, or `http://127.0.0.1:21214/event`

## Decisions
- Rounds last 15 minutes: 30-second Titan Showdown, 8-second podium, then the next round starts by itself in every setup. The host can only start it sooner.
- Combat: damage 0.6, steal 10%, hit cooldown 0.9s. Damage doubles in crowd mode.
- Crowd mode turns on above 30 players and off at 24 or fewer.
- At most 100 fight at once; others wait in line. While there is a line, a KO removes the fighter and the next one enters. The removed player comments to rejoin at the back.
- A new round spawns only viewers seen in the last 5 minutes (any event counts). People who left must never stay as fighters, because that can look like fake activity. TikTok sends no leave event, so this is a time limit.
- The boss is a timed raid that can't KO players. It must not overpower them early in a round. It comes every 4 minutes by itself, also when `host=` or the host window is used, and the host can call extra raids; a timed one is skipped if a raid started in the last 2 minutes. It never appears without players and never counts as one.
- No team battle mode.
- **Safe mode:** never prompt for taps or gifts, never show coin prices, and never give power or rewards for gifts. No bots. Viewers join by commenting or with 10 taps; follows, shares, gifts and entering the LIVE never add anyone. `index.html` and any `?mode=live` page are always safe.
- **Taps:** the owner asked for these back on 2027-01-01. Each like adds 1 HP (2 in the Showdown) to that viewer's own fighter. There is no cap: after 300 taps in a round each one gives a little less (`tapHp()`; 1,000 taps = 661 HP). Since v2.4, 10 taps also let a viewer join or rejoin, like a comment (`TAP_JOIN`); those taps give no HP. Taps never call the boss or move the waiting line, and the screen never asks for them.
- **Weapons:** the look steps up at 500, 1k, 2k, 4k, 8k, 16k, 32k and 64k HP (`WEAPONS`), each with its own aura, because strong players reach about 20k. Special hits (knockback, burn, slow, zap) still start at the old HP in `POWER_AT`, so the new looks don't make strong players stronger.
- **Wishes:** a gift never acts by itself. It joins a list and the host picks Do it or Skip, because TikTok's rules forbid gifts that trigger automatic game actions. No wish may make the sender stronger: **Grow Big** changes only the drawn size, never `t.r`, HP or damage; **Blade Spin** only the drawn blades; **Arena Shake** only the picture. `GIFT_RULES` in the game and `RULES` in `host.html` must match the wish names in LIVE Studio.
- **Host link:** `host.html` reaches the game by BroadcastChannel, which works only when both are in the same browser. If the game is open in Chrome and also as a LIVE Studio link, the host window controls only the Chrome copy; compare the round clocks. When the game runs inside LIVE Studio, the owner types `!do`, `!skip`, `!next`, `!boss`, `!pause` or `!resume` in chat.
- **Sandbox:** only `test.html` without `?mode=live`. Bots and fake viewers run there and nowhere else. `test.html?safe=1` previews the safe rules with the Bridge.
- The overlay can't open TikTok's gift panel. The tappable gift bar seen on other streams is TikTok's own Viewer Wishes, set up in LIVE Studio.

## Testing
Use Playwright with a fake WebSocket. Check more than page errors:
- fighters still hit and KO each other at 2, 18, 30+ and 60+ players (a spacing force once stopped all fights)
- the header and bubble sizes don't flicker on load or in crowd mode
- a short round (`round=40`) reaches the podium and restarts by itself, with and without the host window
- gifts change nothing until the host approves, and viewers can't use the host commands
- no tap or gift prompt shows in any state, including the podium

## Ideas not built yet
Smaller top bubbles for more room, big fighters kept above the chat area, clearer hit and KO animations, short timed events, automatic quality, festival themes.
