# myCoach

A turn-based football play-calling game. You coordinate the offense against an AI defense, and you can call the defense too.

## Run it

```
npm install
npm run dev
```

Then open the address it prints. `npm run build` makes one self-contained file, `dist/index.html`, that opens with a double-click.

`npm test` runs the game logic tests.

## How it is built

- `src/game/` is the game itself: plain TypeScript with no React. All randomness is passed in, so tests can replay a seed.
  - `formations.ts`: 12 formations, 9 personnel packages, and the rules for building your own
  - `playbook.ts`, `customPlay.ts`: the plays for each formation, and plays you draw
  - `alignment.ts`: how each coverage lines up against a formation
  - `defense.ts`, `defenseAI.ts`: the 10 coverages, and how the AI picks and disguises them
  - `offenseAI.ts`: what the AI calls when it has the ball
  - `runPlay.ts`: blockers against the box
  - `passPlay.ts`: routes, coverage, separation, pressure, and running after the catch
  - `explain.ts`: why a play worked or failed
  - `gameState.ts`, `kicking.ts`: downs, score, clock, drives and kicks
- `src/ui/` is the React interface. The board, where you call plays, is SVG.
- `src/ui/three/` runs the play in 3D from behind the QB, using three.js. Everything is drawn by code, so there are no model or image files.
  - `film.ts`: adds facing, strides, ball height and the camera path to a play result. It never changes the result.
  - `pose.ts`: stances, running, throwing, catching, blocking and tackles
  - `player.ts`, `stadium.ts`, `scene.ts`: the players, the field, and the camera and ball

Positions are in yards. `x` runs across the field, and `y` is yards past the line of scrimmage.
