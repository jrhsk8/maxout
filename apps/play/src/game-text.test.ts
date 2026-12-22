/** Checks that text players see lives in src/copy and has no typing slips. */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('.', import.meta.url));
const COPY_DIR = join(SRC, 'copy');

const NOT_FOR_PLAYERS = /([\\/](curation|stories)[\\/]|GamePlayground\.tsx$)/;

const COPY_ATTRIBUTES = new Set(['aria-label', 'title', 'placeholder']);
const isWords = (text: string) =>
  /[A-Za-z]{2,}/.test(text) && !/^[A-Z0-9]+(_[A-Z0-9]+)+$/.test(text);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /(?<!\.test)\.tsx?$/.test(e.name))
    .map((e) => join(e.parentPath, e.name));
}

function parse(name: string, code: string): ts.SourceFile {
  return ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function strings(file: ts.SourceFile): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node)) out.push(node.text);
    else if (ts.isTemplateExpression(node))
      out.push(node.head.text + node.templateSpans.map((s) => `a${s.literal.text}`).join(''));
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out;
}

function inlineText(file: ts.SourceFile): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node) && isWords(node.text.trim())) out.push(node.text.trim());
    if (
      ts.isJsxAttribute(node) &&
      COPY_ATTRIBUTES.has(node.name.getText(file)) &&
      node.initializer &&
      ts.isStringLiteral(node.initializer) &&
      isWords(node.initializer.text)
    )
      out.push(node.initializer.text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out;
}

/** A space before punctuation, a long dash, or curly quotes. */
const SLIP = /\s[.,;:!?]|[—–‘’“”]/;

describe('text players see', () => {
  it('has no typing slips', () => {
    const bad = sourceFiles(COPY_DIR).flatMap((f) =>
      strings(parse(f, readFileSync(f, 'utf8'))).filter((s) => SLIP.test(s)),
    );
    expect(bad).toEqual([]);
  });

  it('lives in src/copy', () => {
    const bad = sourceFiles(SRC)
      .filter((f) => !f.startsWith(COPY_DIR) && !NOT_FOR_PLAYERS.test(f))
      .flatMap((f) =>
        inlineText(parse(f, readFileSync(f, 'utf8'))).map((t) => `${f.slice(SRC.length)}: ${t}`),
      );
    expect(bad).toEqual([]);
  });

  it('would notice if it broke', () => {
    expect(strings(parse('x.tsx', 'const s = `Score : ${n}`;')).some((s) => SLIP.test(s))).toBe(
      true,
    );
    expect(strings(parse('x.tsx', 'const s = `Bound to ${key}.`;')).some((s) => SLIP.test(s))).toBe(
      false,
    );
    expect(inlineText(parse('x.tsx', 'const x = <b title="Go">Ready <i>←</i></b>;'))).toHaveLength(
      2,
    );
  });
});
