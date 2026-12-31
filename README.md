# myCoach

A turn-based football play-calling game. You coordinate the offense against an AI defense, and you can call the defense too. A second mode, the playbook creator, is for drawing, rating and saving your own plays.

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
  - `routeTree.ts`: the preset routes for outside receivers, inside receivers, tight ends and backs
  - `progression.ts`, `playbookReads.ts`: the order the QB looks at his receivers, alerts, and the reads for every pass in the playbook
  - `rating.ts`: rates a play by running it against every coverage
  - `alignment.ts`: how each coverage lines up against a formation
  - `defense.ts`, `defenseAI.ts`: the 10 coverages, and how the AI picks and disguises them
  - `offenseAI.ts`: what the AI calls when it has the ball
  - `line/`: blocking. All the luck is rolled at the snap, and after that a play is fully deterministic
    - `types.ts`: schemes, fronts, techniques, blocking states, and each blocker's orders
    - `scan.ts`: reads the front before the snap, and who is covered
    - `schemes.ts`: one job per blocker for zone, gap, track, man and pass protection schemes
    - `trench.ts`: the state machine and contact, one frame at a time
    - `runGame.ts`, `passPro.ts`: runs a run, or a pass rush, on top of that
    - `index.ts`: the plan for a play, and the blocking you can call for it
  - `runPlay.ts`: turns a run into a result
  - `passPlay.ts`: routes, coverage, separation, and running after the catch
  - `explain.ts`: why a play worked or failed
  - `gameState.ts`, `kicking.ts`: downs, score, clock, drives and kicks
- `src/ui/` is the React interface. The board, where you call plays, is SVG.
  - `App.tsx` switches between `MainMenu.tsx` and the two modes, `Game.tsx` and `PlaybookCreator.tsx`. `PauseMenu.tsx` is the menu during a game, and `MenuParts.tsx` holds what both menus share.
  - `storage.ts`: saves the game, the settings and your plays in the browser. A play counts from the snap, so reloading can't undo it.
  - `RatingPanel.tsx`, `useRating.ts`: the play rating, worked out in the background
  - `MenuBackdrop.tsx`: the slow-motion play behind the main menu
- `src/ui/three/` runs the play in 3D from behind the QB, using three.js. Everything is drawn by code, so there are no model or image files.
  - `film.ts`: adds facing, strides, ball height and the camera path to a play result. It never changes the result.
  - `pose.ts`: stances, running, throwing, catching, blocking and tackles
  - `player.ts`, `stadium.ts`, `scene.ts`: the players, the field, and the camera and ball
  - `effects.ts`: lamp glow, camera flashes and touchdown confetti

Positions are in yards. `x` runs across the field, and `y` is yards past the line of scrimmage.
