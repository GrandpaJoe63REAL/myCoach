import { QUARTERS } from '../game/constants';
import { clockText, describeSpot, downText, type GameState, type Spot, type Team } from '../game/gameState';

/** The scoreboard. `spot` is the down on screen, which lags `game` during a replay. */
export function Hud({ game, spot, onNewDrive, onReset }: { game: GameState; spot: Spot; onNewDrive: () => void; onReset: () => void }) {
  const over = game.phase === 'final';
  const left = spot.possession === 'you' ? spot.ballOn : 100 - spot.ballOn;
  const target = spot.possession === 'you' ? left + spot.toGo : left - spot.toGo;
  return (
    <header className="hud">
      <h1>myCoach</h1>
      <div className="scores">
        <Score team="you" name="You" points={game.score.you} ball={!over && spot.possession === 'you'} />
        <Score team="ai" name="AI" points={game.score.ai} ball={!over && spot.possession === 'ai'} />
      </div>
      <dl>
        <div><dt>Quarter</dt><dd>{over ? 'Final' : `${game.quarter} of ${QUARTERS}`}</dd></div>
        <div><dt>Clock</dt><dd>{clockText(game.clock)}</dd></div>
        <div><dt>Down</dt><dd>{over ? '–' : downText(spot)}</dd></div>
        <div><dt>Ball on</dt><dd>{over ? '–' : describeSpot(spot)}</dd></div>
      </dl>
      <div className="hud-actions">
        <button type="button" className="quiet" onClick={onNewDrive}>New drive</button>
        <button type="button" className="quiet" onClick={onReset}>Reset game</button>
      </div>
      <div className="strip" aria-hidden="true">
        {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((n) => <i key={n} style={{ left: `${n}%` }} />)}
        <b className="target" style={{ left: `${Math.min(100, Math.max(0, target))}%` }} />
        <b className={`marker ${spot.possession}`} style={{ left: `${left}%` }} />
      </div>
    </header>
  );
}

function Score({ team, name, points, ball }: { team: Team; name: string; points: number; ball: boolean }) {
  return (
    <div className={`score ${team}`}>
      <span>{name}{ball && <em aria-label="has the ball" />}</span>
      <strong>{points}</strong>
    </div>
  );
}
