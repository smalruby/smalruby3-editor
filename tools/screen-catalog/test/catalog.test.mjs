import assert from 'node:assert/strict';
import test from 'node:test';

import {keepOldImage, missingInCatalog, parseCatalog, testIdsInSource, unknownInSource} from '../catalog.mjs';

const MD = `# 画面

- **部品**: \`student-seat-selector.jsx\`・\`student-seat-waiting.jsx\`（\`packages/x/\`）
- **画像の撮り直し**: \`DOCS_SHOTS=1 node tools/playwright-verify/verify-a.mjs\` と
  \`verify-b.mjs\`
- **ほか**: \`other.jsx\`

画面全体の data-testid は \`classroom-phase-seat\`。

![x](../screenshots/0302-seat.png)

| 出るもの | 押すと | data-testid |
|---|---|---|
| ボタン \`not-an-id\` | 確認へ | \`classroom-seat-{n}\`（\`data-previous="1"\`） |

| data-testid | 要素 | 説明 |
|---|---|---|
| \`classroom-point-{S\\|A}\` / \`classroom-reset\` | input | \`aria-label\` と \`kind-of-thing\` |
`;

test('parseCatalog: 部品・スクリプト・画像と、data-testid の列だけを読む', () => {
    const c = parseCatalog(MD);
    assert.deepEqual(c.parts, ['student-seat-selector.jsx', 'student-seat-waiting.jsx']);
    assert.deepEqual(c.scripts, ['verify-a.mjs', 'verify-b.mjs']);
    assert.deepEqual(c.images, ['0302-seat.png']);
    assert.ok(c.mentioned.includes('not-an-id') && c.mentioned.includes('classroom-point-{S|A}'));
    assert.deepEqual(c.testIds, ['classroom-phase-seat', 'classroom-seat-{n}', 'classroom-point-{S|A}', 'classroom-reset']);
});

test('testIdsInSource: 固定の名前と、式で作る名前の頭を分ける', () => {
    const s = testIdsInSource(`
        <div data-testid="classroom-a" /><X dataTestId={\`classroom-seat-\${n}\`} testId='classroom-b' />
        <i data-testid={on ? 'classroom-c' : null} /><b data-testid={testId} /><u data-testid="single" />`);
    assert.deepEqual(s, {names: ['classroom-a', 'classroom-b', 'classroom-c'], prefixes: ['classroom-seat-']});
});

test('missingInCatalog: 足し忘れだけを出す', () => {
    const docs = ['classroom-a', 'classroom-seat-{n}', 'classroom-point-{S|none}'];
    assert.deepEqual(missingInCatalog({names: ['classroom-a', 'classroom-new', 'classroom-point-none'], prefixes: ['classroom-seat-', 'classroom-row-']}, docs), [
        'classroom-new',
        'classroom-row-…',
    ]);
});

test('unknownInSource: 部品が足して作る名前は「ある」、消えた名前は「無い」', () => {
    const src = 'testId="classroom-carousel" data-testid={`${testId}-prev`} data-testid="classroom-a" data-testid={`classroom-menu-${id}-badge`}';
    assert.deepEqual(unknownInSource(['classroom-a', 'classroom-carousel-prev', 'classroom-menu-notice-badge', 'classroom-gone', 'classroom-seat-{n}'], src), [
        'classroom-gone',
        'classroom-seat-{n}',
    ]);
});

test('keepOldImage: わずかなゆれは前のまま。大きさか中身が変われば新しいほう', () => {
    const size = {width: 1300, height: 600};
    assert.equal(keepOldImage(size, size, 100), true);
    assert.equal(keepOldImage(size, size, 5000), false);
    assert.equal(keepOldImage(size, {width: 1300, height: 620}, 0), false);
});
