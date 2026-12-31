import type { Report } from '../game/gameState';

/** The big words for a play that changes the game. Ordinary gains don't get any. */
function splashText({ result, note, headline }: Report): string | null {
  if (result?.touchdown) return 'Touchdown';
  if (result?.safety) return 'Safety';
  if (result?.outcome === 'interception') return 'Intercepted';
  if (note.startsWith('Turnover on downs')) return 'Turnover on downs';
  if (result?.outcome === 'sack') return 'Sacked';
  if (note.startsWith('First down')) return 'First down';
  if (/field goal is good/.test(headline)) return 'It’s good';
  if (/field goal missed/.test(headline)) return 'No good';
  return null;
}

/** Shows over the field for a moment, then fades by itself. The banner says the same thing to screen readers. */
export function Splash({ report }: { report: Report }) {
  const text = splashText(report);
  return text && <div className={`splash ${report.tone}`} aria-hidden="true"><span>{text}</span></div>;
}
