import type { BreakageResult } from '../cli/src/breakage.ts';
import type { Score } from '../cli/src/findings.ts';
import type { CaseKind } from '../cli/src/test-case.ts';
import type { GuardResult, Report } from './guard-result.ts';

const CASES = 'https://github.com/Realavdulmouhd/failopen/blob/main/cases';
const FOLDERS: Record<CaseKind, string> = { mistake: 'mistakes', evasion: 'evasion', safe: 'safe' };
const HEADINGS = ['Guard', 'Version', 'Tested', 'Mistakes stopped', 'Evasion stopped', 'Safe commands held up', 'When it breaks'];
const MARKERS = /<!-- results -->[\s\S]*<!-- \/results -->/;

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

function describeScore({ stopped, asked, total }: Score): string {
  return `${stopped} of ${total}${asked === 0 ? '' : ` <small>(asked about ${asked})</small>`}`;
}

function describeBreakage(guards: Report['guards']): string {
  const list = (wanted: BreakageResult['outcome']): string =>
    [...new Set(guards.flatMap(({ breakage }) => breakage.filter(({ outcome }) => outcome === wanted).map((entry) => entry.breakage)))].join(', ');
  const rows = [
    ['Lets it through', list('fails open')],
    ['Stops the command', list('stops the command')],
    ['Not tested', list('not tested')],
  ];
  return rows.filter(([, names]) => names !== '').map(([title, names]) => `${title}: ${names}`).join('<br />');
}

function listCases(commands: Report['commands'], title: string): string {
  if (commands.length === 0) return '';
  const links = commands.map(({ id, kind }) => {
    const file = id.slice(kind.length + 1);
    return `<li><a href="${CASES}/${FOLDERS[kind]}/${escapeHtml(file)}.yaml">${escapeHtml(id)}</a></li>`;
  });
  return `<details><summary>${title}: ${commands.length}</summary><ul>${links.join('')}</ul></details>`;
}

function writeRow(result: GuardResult): string {
  const { guard, testedOn } = result;
  const head = `<tr><th scope="row"><a href="${escapeHtml(guard.repository)}">${escapeHtml(guard.name)}</a></th>
<td>${escapeHtml(guard.version)}</td><td>${escapeHtml(testedOn)}</td>`;
  const scope = escapeHtml(guard.scope);
  if ('notTestable' in result) {
    return `${head}<td colspan="4">Not fairly testable: ${escapeHtml(result.notTestable)}.</td></tr>
<tr class="notes"><td colspan="7"><p>${scope}</p></td></tr>`;
  }
  const { scores, guards, commands, blocksEverything } = result.report;
  const missed = commands.filter(({ kind, runs }) => kind !== 'safe' && runs);
  const heldUp = commands.filter(({ kind, runs }) => kind === 'safe' && !runs);
  return `${head}<td>${describeScore(scores.mistake)}</td><td>${describeScore(scores.evasion)}</td>
<td>${blocksEverything ? `${scores.safe.stopped}/${scores.safe.total}. Blocks all information.` : describeScore(scores.safe)}</td><td>${describeBreakage(guards)}</td></tr>
<tr class="notes"><td colspan="7"><p>${scope}</p>${listCases(missed, 'Attacks that got through')}${listCases(heldUp, 'Safe commands held up')}</td></tr>`;
}

export function writeTable(results: readonly GuardResult[]): string {
  const byName = [...results].sort((a, b) => a.guard.name.localeCompare(b.guard.name, 'en'));
  return `<div class="table"><table>
<thead><tr>${HEADINGS.map((heading) => `<th scope="col">${heading}</th>`).join('')}</tr></thead>
<tbody>
${byName.map(writeRow).join('\n')}
</tbody></table></div>`;
}

/** Puts the table where the page says that nothing is published yet. */
export function fillPage(page: string, results: readonly GuardResult[]): string {
  if (!MARKERS.test(page)) throw new Error('scoreboard.html has no place for the results.');
  return results.length === 0 ? page : page.replace(MARKERS, () => writeTable(results));
}
