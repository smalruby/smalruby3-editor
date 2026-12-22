// node --test scripts/check-guide-sources.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { sourceStamp, staleGuidePages } from './check-guide-sources.mjs';

const SOURCE = 'docs/ruby-editor/blocks-and-ruby.ja.md';
const page = (path, stamp) => ({ path, html: `<!DOCTYPE html>\n${stamp}\n<html lang="ja"></html>\n` });
const sources = (files) => (rel) => (rel in files ? files[rel] : null);

test('a page built from the current source passes', () => {
    const pages = [page('guide/blocks-and-ruby/index.html', sourceStamp(SOURCE, '# A\n'))];
    assert.deepEqual(staleGuidePages(pages, sources({ [SOURCE]: '# A\n' })), []);
});

test('a source fixed without rebuilding its page fails', () => {
    const pages = [page('guide/blocks-and-ruby/index.html', sourceStamp(SOURCE, '# A\n'))];
    assert.deepEqual(staleGuidePages(pages, sources({ [SOURCE]: '# B\n' })), [
        `guide/blocks-and-ruby/index.html: ${SOURCE} changed after the page was built`,
    ]);
});

test('a page whose source is gone fails', () => {
    const pages = [page('guide/blocks-and-ruby/index.html', sourceStamp(SOURCE, '# A\n'))];
    assert.deepEqual(staleGuidePages(pages, sources({})), [
        `guide/blocks-and-ruby/index.html: its source ${SOURCE} is missing`,
    ]);
});

test('a guide page without a stamp fails, the list and guide/src/ are not checked', () => {
    const pages = [
        page('guide/index.html', '<!-- Built by guide/src/build.mjs. Do not edit by hand. -->'),
        page('guide/src/sample/index.html', ''),
        page('guide/artec-robo/index.html', '<!-- hand-written -->'),
    ];
    assert.deepEqual(staleGuidePages(pages, sources({})), [
        'guide/artec-robo/index.html: no stamp of its source (build it with node guide/src/build.mjs)',
    ]);
});

test('the pages of this checkout match their sources', () => {
    const script = fileURLToPath(new URL('check-guide-sources.mjs', import.meta.url));
    assert.doesNotThrow(() => execFileSync('node', [script], { stdio: 'pipe' }));
});
