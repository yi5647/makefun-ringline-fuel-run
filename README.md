# Ringline Fuel Run

An original offline flight game for the make.fun "best flight game"
bounty. Thread 14 gold rings over a river valley in a little red
biplane: every ring pours fuel back into the tank, boosting burns it
faster, and the run only counts if you finish low and centred over the
home runway.

## Play

Open `game/index.html` in a desktop browser, or serve it:

```bash
node serve.ts   # then visit http://localhost:8080
```

- Steer with the arrow keys / WASD, or move the mouse
- Shift (or hold the mouse button) boosts — and gulps fuel
- `+` / `-` throttle, `P` pause, `R` restart, `M` mute
- The HUD shows altitude, speed, heading, a compass strip, the fuel
  gauge, score, rings and time; a gold arrow points at the next ring

Everything is plain static files under `game/` with no network request
and no build step. Sound is synthesized with WebAudio. The four
screenshots in `screenshots/` are real renders of the game, captured
headlessly from its own code (`?shot=ring|play|start|end` poses a
deterministic state for capture; `1-ring.png` is the cover).

## Hand in

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the vendored make.fun library in `vendor/`.

Bounty: https://make.fun/bounty/best-flight-game-20261220-1200

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/yi5647/makefun-ringline-fuel-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/yi5647/makefun-ringline-fuel-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
