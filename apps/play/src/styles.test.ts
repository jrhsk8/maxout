/** Catches styling mistakes that are easy to make and hard to notice on one screen. */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SRC_DIR = fileURLToPath(new URL('.', import.meta.url));
const css = readdirSync(join(SRC_DIR, 'styles'))
  .map((file) => readFileSync(join(SRC_DIR, 'styles', file), 'utf8'))
  .join('\n');

function blocks(opening: RegExp): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(opening)) {
    const start = css.indexOf('{', m.index);
    let depth = 0;
    for (let i = start; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}' && --depth === 0) {
        out.push(css.slice(start + 1, i));
        break;
      }
    }
  }
  return out;
}

const DEV_PAGES = ['game/GamePlayground.tsx'];

function components(): Array<{ path: string; text: string }> {
  return readdirSync(SRC_DIR, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /(?<!\.test|\.stories)\.tsx$/.test(e.name))
    .map((e) => {
      const full = join(e.parentPath, e.name);
      return {
        path: full.slice(SRC_DIR.length).replaceAll('\\', '/'),
        text: readFileSync(full, 'utf8'),
      };
    })
    .filter((f) => !f.path.startsWith('stories/') && !DEV_PAGES.includes(f.path));
}

const filesWith = (pattern: RegExp, allowed: string[]) =>
  components()
    .filter((f) => pattern.test(f.text) && !allowed.includes(f.path))
    .map((f) => f.path);

describe('stylesheet', () => {
  it('only breaks at 720 for phones and 900 for tablets', () => {
    // 901 is the desktop side of 900.
    const allowed = [720, 900, 901, 1240];
    const widths = [...css.matchAll(/@media([^{]*)\{/g)].flatMap((m) =>
      [...m[1].matchAll(/(?:max|min)-width:\s*(\d+)px/g)].map((w) => Number(w[1])),
    );
    expect(widths.filter((w) => !allowed.includes(w))).toEqual([]);
  });

  it('never lines up digits site-wide', () => {
    // This font makes commas as wide as digits when it does that, so 583,765 reads as "583, 765".
    expect(css).not.toMatch(/(?:^|[},])\s*(?:body|html|\*)\s*\{[^}]*font-variant-numeric/i);
    expect(css).not.toMatch(
      /\.(statbox-value|score-you|score-them)\s*\{[^}]*font-variant-numeric/i,
    );
  });

  it('lines up number headings with their numbers', () => {
    // The plain .cell-right loses to `.record-table th`, so the headings need their own rule.
    expect(css).toMatch(/\.record-table th\.cell-right\s*\{\s*text-align:\s*right/);
    expect(css).toMatch(/\.record-table th\.cell-center\s*\{\s*text-align:\s*center/);
  });

  it('hides console options on touch screens, never by window width', () => {
    const touch = blocks(/@media[^{]*any-hover:\s*none[^{]*any-pointer:\s*coarse[^{]*\{/gi).join();
    const narrow = blocks(/@media[^{]*max-width[^{]*\{/gi).join();
    for (const part of [/\.feed-panel/, /'duel-play-on'/, /'solo-play-on'/]) {
      expect(touch).toMatch(part);
      expect(narrow).not.toMatch(part);
    }
  });

  it("keeps the next box on the opponent's small board", () => {
    expect(css).not.toMatch(/\.nes-screen-mini[^{]*\.bcast-lines-next\s*\{[^}]*display:\s*none/i);
  });

  it('keeps the puzzle buttons big enough for a thumb', () => {
    const narrow = blocks(/@media[^{]*max-width[^{]*\{/gi).join();
    expect(narrow).toMatch(/\.placement-controls button\s*\{[^}]*min-height:\s*48px/i);
  });
});

describe('components', () => {
  it('take colors from the stylesheet', () => {
    expect(filesWith(/['"`]#[0-9a-f]{3,8}['"`]|rgba?\(/i, ['board/Board.tsx'])).toEqual([]);
  });

  it('show records with DataTable', () => {
    // These have rows DataTable can't draw.
    const allowed = [
      'tables/DataTable.tsx',
      'duel/SpectateView.tsx',
      'history/VideoAnalyzePanel.tsx',
      'coaching/CoachReportSections.tsx',
      'coaching/TrendsReport.tsx',
    ];
    expect(filesWith(/<table/, allowed)).toEqual([]);
  });

  it('link player names with NameLink, so they can be selected and copied', () => {
    expect(filesWith(/role="link"|['"`]name-link['"`]/, ['identity/NameLink.tsx'])).toEqual([]);
  });
});
