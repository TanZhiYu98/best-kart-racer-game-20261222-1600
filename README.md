# Clawline Karts — drift to unlock tide gates | 8 tracks × 5 classes × 6 starter items × 3 modes × 3 crews = 2,160 setups

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/TanZhiYu98/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/TanZhiYu98/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Entry for the make.fun bounty: https://make.fun/bounty/best-kart-racer-game-20261222-1600

Hermit crabs race enamel hot rods on fishing piers. Drift through a bend, release at tier II or higher and the inside
sluice opens for 1.5 s: take the short chord (about 20 m saved) or hold the drift to tier III and take the outside
pickup line. Everything is plain JavaScript on one canvas: no build step, no network, no external assets.

**Status:** the simulation, rivals and tests are built and pass (see `STATUS.md`). The four screenshots in
`screenshots/` (`01-fork`, `02-grid`, `03-break`, `04-first`) were captured from replayed legal tapes in a real
Chromium, and the browser suite passes 14/14 there. The physics, rules, balance, witness and dossier suites pass too.

## Play

```
node serve.ts            # http://localhost:8080/ (or --port 9000)
```

Open the page, pick a setup in the garage and press START (or QUICK for the defaults).

| Input | Keyboard | Mouse |
| --- | --- | --- |
| Steer | A / D or arrows | move left or right of centre |
| Throttle | W or Up | hold left button |
| Brake / reverse | S or Down | pointer in the bottom 10% of the canvas |
| Drift | Space | hold right button |
| Fire item | E | middle button |
| Reset to last gate | R | |
| Pause | Esc | |

## What is selectable (and really different)

- **8 tracks**: Sunhook, Netrun, Brine, Windmill, Ember, Rivet, Kite, Moonpool. Each has its own outline, 12 gates, wet seams and
  salt patches, and a sluice chord.
- **5 classes**: Skiff, Needle, Tug, Fiddler, Manta, with different top speed, acceleration, grip and yaw rate.
- **6 starter items**: Jet, Bubble, Pulse, Dart, Snare, Siphon. Each changes the kart mechanically; the test suite checks every effect.
- **3 modes**: Grand Prix (3 laps), Knockout (5 laps, the last kart drops each lap), Cup (three 2-lap races on tracks i, i+3, i+6, inverted grid, 10/7/5/3/2/1 points).
- **3 crews** for the rivals: Breakers cut the sluice, Traders race the outside line, Stingers hunt with items.

`node -e` over `game/src/setups.js` or `tests/rules.mjs` confirms that all 8 × 5 × 6 × 3 × 3 = 2,160 setups produce
distinct effective parameters, which is what the title counts.

## Rules worth knowing

- Gates are ordered. A skipped, backward or out-of-order crossing earns nothing; position is laps, then gates, then progress.
- Drift tiers need 39 / 87 / 140 valid ticks. Release grants 0 / 48 / 102 / 162 ticks of boost; boosts take the maximum, never the sum (cap 162).
- A tier II+ release arms a 90-tick sluice permit. Entering the chord trades your thrust for a 54-tick exit jet and credits the skipped gates.
- Rails cost speed (x0.55 once per contact). A spin lasts 66 ticks and gives 156 ticks of immunity.
- Holding drift on a straight cancels the charge.

## Tests

```
node tests/run.mjs       # all suites
node tests/physics.mjs   # 30/60/120 FPS, drift vs cornering, boost, rails, spin
node tests/rules.mjs     # gates, items, modes, tracks, sluice, setup count
node tests/balance.mjs   # per-rival probe, 40 paired seeds per crew
node tests/witness.mjs   # legal winning replays per mode plus a perturbation
node tests/dossier.mjs   # main.ts twice, byte-identical
node tests/browser.mjs   # real Chrome checks and screenshots (needs a working Chrome)
```

The simulation runs at a fixed 120 Hz with seeded RNG streams. `window.render_game_to_text()` returns the state as JSON
and `window.advanceTime(ms)` steps the sim deterministically.

## Replays

`?replay=<id>&tick=<n>` rebuilds a race from a tape of legal inputs and holds it at that tick (R plays or pauses, Esc
exits). Tapes are in `game/replays/`; `node tests/maketapes.mjs` regenerates them. Known tapes: `fork`, `grid`, `break`, `first`.

## Known limits

- Net gain from the sluice is small: 0.08-0.53 s on a solo bot lap (see `STATUS.md`), not the 0.2-0.9 s the plan aimed for on Rivet.
- Inside the first third of the chord a "sluice current" steers and centres every kart, which keeps the channel from being a wall trap.
- The fork replay is the closest legal match found (1st place, 25 m before the fork), not the exact 3rd place / 15 m moment planned.
- Rival balance is measured against a bot, not a human: Traders crews are the easiest, Breakers and Stingers the hardest.
