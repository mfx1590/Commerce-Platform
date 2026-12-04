/**
 * A `'use server'` file may export only async functions (types are erased). Next enforces that in the
 * production build, and neither vitest, tsc nor eslint does: #970 exported a constant from one, passed
 * every unit test and broke the build. This reads each such file with the TypeScript parser.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');

const parse = (name: string, source: string) =>
  ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/** Whether the file opens with the module-level directive (the only place it counts). */
function isServerFile(file: ts.SourceFile): boolean {
  for (const statement of file.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break;
    if (statement.expression.text === 'use server') return true;
  }
  return false;
}

const has = (node: ts.Node, kind: ts.SyntaxKind) =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((m) => m.kind === kind);

const isAsyncFunction = (node: ts.Expression | undefined) =>
  node !== undefined &&
  (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
  has(node, ts.SyntaxKind.AsyncKeyword);

/** The exports Next would refuse, by name. A value re-export cannot be judged here, so it is refused too. */
function badExports(file: ts.SourceFile): string[] {
  const bad: string[] = [];
  for (const node of file.statements) {
    if (ts.isExportDeclaration(node)) {
      if (node.isTypeOnly) continue;
      if (node.exportClause !== undefined && ts.isNamedExports(node.exportClause)) {
        for (const item of node.exportClause.elements)
          if (!item.isTypeOnly) bad.push(item.name.text);
      } else bad.push('export *');
    } else if (ts.isExportAssignment(node)) {
      if (!isAsyncFunction(node.expression)) bad.push('default');
    } else if (has(node, ts.SyntaxKind.ExportKeyword)) {
      if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) continue;
      if (ts.isFunctionDeclaration(node)) {
        if (!has(node, ts.SyntaxKind.AsyncKeyword)) bad.push(node.name?.text ?? 'default');
      } else if (ts.isVariableStatement(node)) {
        for (const d of node.declarationList.declarations) {
          if (!isAsyncFunction(d.initializer)) bad.push(d.name.getText(file));
        }
      } else bad.push(node.getText(file).slice(0, 40));
    }
  }
  return bad;
}

const serverFiles = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.tsx?$/.test(name))
  .map((name) => join(SRC, name))
  .map((path) => ({
    name: relative(SRC, path).replace(/\\/g, '/'),
    file: parse(path, readFileSync(path, 'utf8')),
  }))
  .filter(({ file }) => isServerFile(file));

describe("'use server' files export only async functions", () => {
  it('finds the server files (the sweep is not empty)', () => {
    expect(serverFiles.map(({ name }) => name)).toContain('app/actions/search-lists.ts');
    expect(serverFiles.length).toBeGreaterThan(15);
  });

  it('no file exports anything else', () => {
    const offenders = serverFiles.flatMap(({ name, file }) =>
      badExports(file).map((exported) => `${name}: ${exported}`),
    );
    expect(offenders).toEqual([]);
  });

  it('the check itself: refuses constants, sync functions, classes and re-exports; allows async and types', () => {
    const check = (source: string) => badExports(parse('x.ts', `'use server';\n${source}`));
    expect(check('export const MAX = 200;')).toEqual(['MAX']);
    expect(check('export function f() {}')).toEqual(['f']);
    expect(check('export class C {}')).toHaveLength(1);
    expect(check('const a = 1;\nexport { a };')).toEqual(['a']);
    expect(check("export * from './x';")).toEqual(['export *']);
    expect(
      check(
        "export async function f() {}\nexport const g = async () => {};\nexport interface I {}\nexport type T = 1;\nexport type { U } from './x';",
      ),
    ).toEqual([]);
  });
});
