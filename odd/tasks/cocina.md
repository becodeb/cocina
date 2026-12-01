# La cocina de 1ro

## Objective
A whole-class cooperative game for the last programming class of 1st grade (about 24 kids, 13 touch computers with 2-3 kids each, one projector). It must be ready to play this week, deployed at https://cocina.becode.com.ar.

## Problem and why
The teacher wants something more recreational than Programitos for the last class. It must still be clearly connected to programming and robotics, so the school sees it as more than a game. Prototypes already rejected and their reasons:
- Train: ugly, not understood, repetitive.
- Bluebot board: the action happened only on the projector, 13 robots on one board was chaos, fast groups got bored, and planning was skipped.

## Scope (approved by the teacher on 2026-11-30)
- Each computer is a kitchen and the whole game happens on its own screen. The screen is split, and each kid owns their own ingredients and controls.
- Mechanics, unlocked over the class as "a new machine arrives":
  1. Counter: stack the recipe in order by taking turns. Teaches sequence.
  2. Oven for two: both hold their button and must release together while the needle is in the green zone. Teaches conditions and sync.
  3. Repeat machine: one kid puts a single cookie, the other sets the dial to ×N, and the machine produces N. Teaches loops.
  4. Memory recipe: the recipe is shown a few seconds, then flips over, and they rebuild it together. Replaces the "secret dictation", which does not work on a shared screen.
  5. Robot helper: 3-4 arrows, then play; the robot walks a small grid to fetch from the fridge. If wrong, it bumps and drops things. Teaches programming and debugging.
  6. Fruit belt: fruits pass by, one kid catches the red ones and the other the green ones. Teaches conditionals.
  7. "What comes next?" pattern: only occasionally, never twice in a row.
- Rewards are only visual, with no text, coins or album:
  - Served guests sit at the kitchen's table and the table fills up.
  - New machines arrive with an animation.
- Whole class:
  - The projector shows the party table and a plates thermometer.
  - Giant cake: each computer bakes one floor.
  - Mice invasion: shoo them by tapping together.
  - "All at once": every computer holds its oven at the same moment.
  - Final celebration.
- Teacher controls: start, pause all computers ("hands up"), trigger events, and restart the class.
- Class plan of about 45 minutes, with phases and events on a schedule. The teacher can override them.
- The projector is optional: if it goes off, the computers keep playing. If the server is unreachable, the kitchens keep working and their plates are queued.

## Constraints
- Look: style 1, "crayon notebook" (see `odd/estilo-referencia.html`). Hand-drawn SVG, wobbly lines, crayon fills, ruled-paper background. Minimal, no emojis, all drawings custom.
- Almost no text: 1st graders barely read. State must be shown visually.
- Touch first, with simultaneous multi-touch for the cooperative buttons, and also usable with a mouse.
- No build step and zero npm dependencies: a plain Node server with HTTP + SSE serving static files.
- Deploy: Coolify at coolify.becode.com.ar. The `*.becode.com.ar` wildcard already points there.

## Tasks
- [x] T1 Server: static files, rooms, SSE state, actions, schedule. (The Dockerfile is the parent's, 497a4a2. No compose: Coolify uses the dockerfile build pack.)
- [x] T2 Kitchen client: drawings library (crayon SVG) plus counter, oven, repeat machine, memory, robot, fruit belt, pattern, table rewards, coop events.
- [x] T3 Projector page and teacher controls.
- [x] T4 Deploy to cocina.becode.com.ar and run a check against the live site.

## Route
- T1–T3: delegated direct (one fork writer, because they touch 2+ non-trivial files).
- T4: inline (infra).

## Checks
- `node --check` on every JS file.
- Headless Playwright run: a kitchen joins, plays a few orders, and the plates reach the projector page through SSE. Uses system Chromium (`/usr/bin/chromium`, `NODE_PATH=/tmp/pw/node_modules`).
- Visual screenshots reviewed by the parent.

TDD: off. The project has no test setup and the user did not ask for one.

## Progress
- 2026-12-01 ~11:40 ART, review pass:
  - Light mode: crayon filters off below 24 fps (measured in the first 5 s of play), with `?lite` / `?lite=0` to force it.
  - The guiding hand now shows until the counter has been finished once and each other machine twice.
  - The full local e2e passed after all of the day's changes: phases 1–7, giant, mice, all-at-once, hands up, final; 17 plates on the board; no errors. Deployed.
- 2026-12-01 ~11:25 ART:
  - Fruit belt: tinted baskets show every fruit of their colour; the fruit inside the frame grows and glows.
  - Late joining: a kitchen that joins after the class started picks a team (taken ones greyed) and plays the current phase (tested: phase 3, played the oven).
  - Teacher can switch machines off ("Apagar máquinas"). The choice persists across the automatic reset, arrivals for those machines are skipped, and the board crosses them out. Tested with memory and oven off at phase 4: only counter/repeat orders and no arrival.
  - Panel renamed "Botones del profe". Deployed.
- 2026-12-01 ~12:10 ART:
  - Memory: ingredients go grey while the card shows and come back in colour when it flips. After two wrong taps the card shows again. Tested by forcing `memSandwich`: 4 grey while showing, 0 after the flip, shown again after 2 wrong taps.
  - Robot: the goal fridge pulses and the start is marked. Footprints preview the plan, with a red X where it would bump and green when the plan reaches the fridge. Tested with `robotSandwich`.
  - Deployed.
- 2026-12-01 ~11:40 ART: board load.
  - With 13 teams, a burst of 180 plates froze the board page, because every state message redrew everything with heavy SVG. Redraws are now throttled to 1/s, and the team row only redraws on change.
  - The thermometer is about 25 plates × online kitchens; it refills and awards a big star when full.
  - Load test with 13 teams and 520 plates: responsive, no overflow (the plates grid shows only what fits).
- 2026-12-01 ~11:10 ART: dish continuity between stations. What a station produces flies in an arc to the next one:
  - oven → board beside the plate, and the counter recipe uses that ingredient;
  - counter → oven;
  - repeat → oven;
  - robot → counter tray or the machine's mold.

  Checked locally with a burger: the patty was seen mid-flight and landed on the board; the recipe had `carne` at index 1; the board emptied when the patty was placed; no errors. Deployed.
- 2026-12-01 ~10:40 ART: the teacher wanted burning back and real holding.
  - Final oven: everyone holds (flames per kid). Letting go in the green cooks it; holding past the green burns it, with smoke and a retry. The gauge pulses in the green.
  - Test rooms get a "prueba: apretar todos" button for mouse testing.
  - Checked with touch pointers (release in green → done) and the test button (hold too long → burnt → reset). Deployed.
- 2026-12-01 ~10:10 ART: the teacher found the oven confusing: they held the left button, the hand kept pointing at it, and they did not know when to release.
  - Changed it to hold-together: a flame per kid, the needle climbs while everyone holds, and reaching green cooks it. There is no release timing and no burning. The guiding hand moves to the buttons not yet pressed.
  - Checked locally with two simultaneous touch pointers: one flame lit and the hand moved to the right; with both held, the oven cooked and the order moved on to the counter. The new version is live.
- 2026-12-01 09:42 ART: classes fit to the bell times 14:15, 15:20 and 16:10 (room `1ro` only).
  - The final lands 2 min before the bell, even if the clock was paused, and the room resets 3 min after it for the next division, on the same computers.
  - The board counts down to the bell.
  - Checks: fitting simulated for several start times; a local run with a bell 20 min away reported `endAt`; the auto start → final → picker flow passed again; the live version is served.
- 2026-12-01 00:45 ART, after the teacher tried it.
  - Requests:
    - The waiting screen reads "Esperando al profe".
    - Sandwich layers stack closer together (8a04d61).
    - Everything runs automatically, while the teacher can still use the buttons (c38c90e). The class starts 30 s after the first team joins. Four minutes after the final, or after 20 min with no kitchen online, the room resets and the kitchens go back to the team picker. The teacher panel no longer opens by itself.
  - Fix: Cloudflare was caching .js/.css for 4 h despite `no-cache`, so the HTML now stamps asset links with `?v=<build>` (0f60dd2). The cache was purged.
  - Checked locally with short timers: auto start, final, auto reset to the picker, no errors. Live: the new assets are served and Cloudflare cache shows MISS.
- 2026-12-01 00:02 ART (T4): Coolify app `fqgskobp55ndknlal0hgieam`, dockerfile build pack, branch `feat/cocina`, deployed 26dd875.
  - `/health` returned ok after 90 s.
  - The e2e script ran against https://cocina.becode.com.ar in room `prueba3`. Every phase and station came up (counter, oven, repeat, memory, robot, belt, pattern). Every teacher action returned 200.
  - Giant cake and all-at-once reached the board over SSE through Cloudflare, plates were 17, and there were no page errors.
- 2026-11-30: scope and style approved; feature document created.
- 2026-11-30: T1–T3 done in 45289f1 (server), 121542d (kitchen) and 7ee90de (board).
  - Evidence: `node --check` passes on all JS files.
  - A local e2e run (Playwright with system Chromium, 1280x720) did all of the following:
    - Opened the board and the teacher started the class.
    - Two kitchens joined: fox with 2 kids and frog with 3.
    - Fox played 17 orders through the teacher's phase jumps, covering counter, oven, repeat machine, memory, robot and fruit belt.
    - Giant cake: fox's floor reached the board over SSE (`event.done` was `["fox"]`).
    - Mice overlay appeared.
    - All at once: holding both buttons together reached the board (`done` was `["fox"]`).
    - Hands up and the final screen showed up. The board counted 17 plates.
    - No page errors.
  - The pattern station was forced through the test hook and played: a wrong tap counted as a mistake and the order completed.
  - Screenshots of every station and overlay were reviewed for overlaps, which were fixed.
  - Not verified: real multi-touch on a touch screen, sound on real speakers, and slow school computers (crayon SVG filters can be heavy on them).
- Teacher takeover: a second browser can take the room from the board's teacher panel ("Manejar la clase desde esta compu").

## Next step
The teacher tries it on a school computer before the 13:30 class (real touch, speed, sound). No deploys during class.
