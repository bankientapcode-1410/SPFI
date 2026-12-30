import { describe, expect, it } from 'vitest';
import ts from 'typescript';

// Quy tắc: .agents/rules/frontend-ui-copy.md
const BANNED =
  /\bUC\d|\bWBS\b|Rule Engine|JSON Specs|Caffeine|\bJWT\b|HMAC|Optimistic Locking|Refresh Token|Adjacency List|is_active =|\.env\b/;

// `typ` trong header của token giả lập, không hiện ra giao diện.
const ALLOWED = ['./services/mockAuthDb.ts: JWT'];

const sources = import.meta.glob<string>(
  ['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}', '!./utils/pdf/fonts/*.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  }
);

/** Chữ JSX và chuỗi trong code; bỏ comment, import và nội dung ghi ra console. */
function displayedTexts(fileName: string, source: string): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const texts: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isCallExpression(node) && node.expression.getText(file).startsWith('console.')) return;
    if (
      ts.isJsxText(node) ||
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddleOrTemplateTail(node)
    ) {
      texts.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return texts;
}

describe('TC-UI-10: chữ hiển thị trên web', () => {
  it('nhận ra chữ bị cấm trong JSX, bỏ qua comment', () => {
    const sample = '// UC7\nconst A = () => <p title="UC6">{`Đối soát ${1} Rule Engine`}</p>;';
    expect(displayedTexts('a.tsx', sample).filter((text) => BANNED.test(text))).toEqual([
      'UC6',
      ' Rule Engine',
    ]);
  });

  it('không chứa mã nội bộ hay thuật ngữ kỹ thuật', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    const violations = Object.entries(sources).flatMap(([path, source]) =>
      displayedTexts(path, source)
        .filter((text) => BANNED.test(text))
        .map((text) => `${path}: ${text.trim()}`)
    );
    expect(violations.filter((violation) => !ALLOWED.includes(violation))).toEqual([]);
  });
});
