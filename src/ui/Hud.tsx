import { clockText, describeSpot, downText, type GameState, type Spot, type Team } from '../game/gameState';

const QUARTER_NAME = ['1st', '2nd', '3rd', '4th'];

/** The scoreboard. `spot` is the down on screen, which lags `game` during a replay. */
export function Hud({ game, spot, onMenu }: { game: GameState; spot: Spot; onMenu: () => void }) {
  const over = game.phase === 'final';
  const left = spot.possession === 'you' ? spot.ballOn : 100 - spot.ballOn;
  const target = spot.possession === 'you' ? left + spot.toGo : left - spot.toGo;
  return (
    <header className="hud">
      <h1>myCoach</h1>
      <div className="bug">
        <Score team="you" name="You" points={game.score.you} ball={!over && spot.possession === 'you'} />
        <Score team="ai" name="AI" points={game.score.ai} ball={!over && spot.possession === 'ai'} />
        <p className="clock"><span>{over ? 'Final' : `${QUARTER_NAME[game.quarter - 1]} quarter`}</span><strong>{clockText(game.clock)}</strong></p>
        {!over && <p className={`down ${spot.possession}`}><strong>{downText(spot)}</strong><span>Ball on {describeSpot(spot)}</span></p>}
      </div>
      <button type="button" className="menu-button" onClick={onMenu}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M1 3h14M1 8h14M1 13h14" stroke="currentColor" strokeWidth="2" /></svg>
        Menu
      </button>
      <div className="strip" aria-hidden="true">
        <div>
          {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((n) => <i key={n} style={{ left: `${n}%` }} />)}
          {!over && <b className="target" style={{ left: `${Math.min(100, Math.max(0, target))}%` }} />}
          {!over && <b className={`marker ${spot.possession}`} style={{ left: `${left}%` }} />}
        </div>
      </div>
    </header>
  );
}

function Score({ team, name, points, ball }: { team: Team; name: string; points: number; ball: boolean }) {
  return (
    <div className={`score ${team}`}>
      <span>{name}</span>
      <em className={ball ? 'has' : ''} aria-label={ball ? 'has the ball' : undefined} />
      {/* A new key restarts the pop when the score changes. */}
      <strong key={points}>{points}</strong>
    </div>
  );
}
