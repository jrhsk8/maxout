/** Writes the dispute report. */

import type { Line } from '@trainer/core';

import type { PuzzleDisputePacket } from './model.js';

export function markdownFor(packet: PuzzleDisputePacket): string {
  const outcome =
    packet.classification === 'needs-owner-review'
      ? 'Needs a person to look at it'
      : packet.classification.replaceAll('-', ' ');
  const disputedLabel =
    packet.disputedLine?.source === 'explicit'
      ? 'Explicit disputed line'
      : 'Recovered disputed line';
  const recoveredCount =
    packet.disputedLine?.source === 'attempts'
      ? ` (${packet.disputedLine.attempts} attempts from ${packet.disputedLine.players} players)`
      : '';
  const lineSummary =
    packet.stored && packet.disputed
      ? `- Stored line: ${lineText(packet.stored.line)}. Stored score: ${packet.stored.storedScore ?? 'unranked'}.
- ${disputedLabel}${recoveredCount}: ${lineText(packet.disputed.line)}. Stored score: ${packet.disputed.storedScore ?? 'unranked'}.`
      : packet.stored
        ? `- Stored line: ${lineText(packet.stored.line)}. Stored score: ${packet.stored.storedScore ?? 'unranked'}.
- No valid disputed line was supplied or recoverable from repeated attempts.`
        : '- The stored answer could not be reconstructed. No objective line comparison ran.';
  const technicalChecks = packet.technical.checks
    .map((check) => `| ${check.name} | ${check.status} | ${check.detail} |`)
    .join('\n');
  const alternatives =
    packet.playerSignals.alternatives.length === 0
      ? 'No distinct reconstructible alternative outcomes were found in complete attempts.'
      : packet.playerSignals.alternatives
          .map(
            (alternative) =>
              `- ${alternative.players} ${plural(alternative.players, 'player')}, ${alternative.attempts} ${plural(alternative.attempts, 'attempt')}, ${alternative.solved} solved, average score ${formatNumber(alternative.averageScore)}: ${lineText(alternative.line)}. Outcome \`${alternative.outcomeKey}\`.`,
          )
          .join('\n');
  const starDistribution = Object.entries(packet.playerSignals.stars.distribution)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([stars, count]) => `${stars} star: ${count}`)
    .join(', ');
  const resultingBoards =
    packet.stored && packet.disputed
      ? `### Stored resulting board

\`\`\`text
${boardText(packet.stored.resultingBoard)}
\`\`\`

### Disputed resulting board

\`\`\`text
${boardText(packet.disputed.resultingBoard)}
\`\`\``
      : '';
  const currentRanking =
    packet.currentRanking.status === 'measured'
      ? `stored ${packet.currentRanking.storedRank ?? 'not found'}, disputed ${packet.currentRanking.disputedRank ?? 'not found'}, ${packet.currentRanking.total} outcomes`
      : `inconclusive: ${packet.currentRanking.reason}`;
  const deeper =
    packet.deeper.status === 'measured'
      ? formatNumber(packet.deeper.disputedMinusStored)
      : `inconclusive: ${packet.deeper.reason}`;
  const paired =
    packet.paired.status === 'measured'
      ? `${packet.paired.disputedWins}/${packet.paired.games} disputed wins, mean difference ${formatNumber(packet.paired.meanDiff)}`
      : `inconclusive: ${packet.paired.reason}`;
  return `# Puzzle #${packet.puzzle.number} dispute evidence

Read-only result: ${outcome}.

## Starting board

Current piece: ${packet.puzzle.piece1}. Next piece: ${packet.puzzle.piece2}.
The structured packet retains every stored value in a complete mapped bank snapshot.

\`\`\`text
${boardText(packet.puzzle.board)}
\`\`\`

## Lines

${lineSummary}

${resultingBoards}

## Technical record

${packet.technical.status === 'pass' ? 'No current check failed. Family-dependent checks may remain inconclusive.' : 'At least one current technical check fails.'}

| Check | Status | Detail |
| --- | --- | --- |
${technicalChecks}

Legacy row has no family proof or compatibility receipt. Those checks remain inconclusive.

## Player signals

- Attempts: ${packet.playerSignals.attempts.total} total, ${packet.playerSignals.attempts.complete} complete, from ${packet.playerSignals.attempts.distinctPlayers} players. Solved: ${packet.playerSignals.attempts.solved}.
- Stars: ${packet.playerSignals.stars.count}. Average: ${formatNumber(packet.playerSignals.stars.average)}. Distribution: ${starDistribution || 'none'}.
- Reports: ${packet.playerSignals.reports.count}. Flags: ${packet.playerSignals.reports.flags}. Culls: ${packet.playerSignals.reports.culls}.

### Repeated alternatives

${alternatives}

### Report comments

${packet.playerSignals.reportComments.length === 0 ? 'No report comments.' : packet.playerSignals.reportComments.map((report) => `- ${report.action}: ${report.comment}`).join('\n')}

## Objective comparison

- Current ranking: ${currentRanking}.
- Deeper disputed minus stored: ${deeper}.
- Paired games: ${paired}.

${outcome}.
`;
}

function lineText(line: Line): string {
  return line
    .map(
      (placement) =>
        `rotation ${placement.rotation}, column ${placement.col}${
          placement.row === undefined ? '' : `, row ${placement.row}`
        }`,
    )
    .join(' then ');
}

function formatNumber(value: number | null): string {
  return value === null ? 'unavailable' : String(Math.round(value * 1_000_000) / 1_000_000);
}

function plural(count: number, singular: string): string {
  return count === 1 ? singular : `${singular}s`;
}

function boardText(encoded: string): string {
  const rows: string[] = [];
  for (let row = 0; row < 20; row++) {
    rows.push(
      encoded
        .slice(row * 10, row * 10 + 10)
        .replaceAll('0', '.')
        .replaceAll('1', '#'),
    );
  }
  return rows.join('\n');
}
