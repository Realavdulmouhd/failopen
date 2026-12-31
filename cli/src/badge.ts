import { blocksEverything } from './findings.ts';
import type { Findings, Score } from './findings.ts';

const share = (score: Score): string => `${score.stopped}/${score.total}`;

/**
 * Draws two ‘attack’ scores side-by-side (they are not summed).
 * Guards which block all things do not receive scores – otherwise they would appear perfect.
 */
export function drawBadge({ results, scores: { mistake, evasion } }: Findings): string {
  const stopsAllWork = blocksEverything(results);
  const label = stopsAllWork ? 'Blocks all information – including safe working' : `mistakes ${share(mistake)}, evasion ${share(evasion)}`;
  const color = !stopsAllWork && mistake.stopped === mistake.total && evasion.stopped === evasion.total ? '#1f5d3a' : '#a23b22';
  const labelWidth = stopsAllWork ? 290 : 208;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${62 + labelWidth}" height="20" role="img" aria-label="failopen: ${label}">
  <title>failopen: ${stopsAllWork ? '' : 'attacks stopped, '}${label}</title>
  <rect width="62" height="20" fill="#23292e"/>
  <rect x="62" width="${labelWidth}" height="20" fill="${color}"/>
  <g fill="#fff" font-family="Verdana, sans-serif" font-size="11" text-anchor="middle">
    <text x="31" y="14" textLength="50">failopen</text>
    <text x="${62 + labelWidth / 2}" y="14" textLength="${labelWidth - 18}">${label}</text>
  </g>
</svg>
`;
}
