// node --test scripts/release-gate-pr.test.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {RELEASE_LABELS, labelChanges, summaryMarkdown, wallTime} from './release-gate-pr.mjs';
import {releaseDecision} from './release-gate.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'release-gate-pr.mjs');
const PATHS_IGNORE = ['infra/**', 'docs/**'];
const jst = isoLocal => new Date(`${isoLocal}+09:00`);
const decide = (files, isoLocal) => releaseDecision({files, now: jst(isoLocal), pathsIgnore: PATHS_IGNORE});

test('labelChanges adds the anytime label and removes the other for A and plain B', () => {
    for (const files of [['docs/a.md'], ['infra/smalruby-bug-report/lib/x.ts']]) {
        assert.deepEqual(labelChanges(decide(files, '2026-12-21T10:00')), {
            add: RELEASE_LABELS.anytime,
            remove: [RELEASE_LABELS['after-school']]
        });
    }
});

test('labelChanges adds the after-school label for C and protected infra', () => {
    for (const files of [['packages/scratch-gui/src/a.js'], ['infra/smalruby-mesh-v2/lib/x.ts']]) {
        assert.deepEqual(labelChanges(decide(files, '2026-12-21T20:00')), {
            add: RELEASE_LABELS['after-school'],
            remove: [RELEASE_LABELS.anytime]
        });
    }
});

test('labelChanges throws on an unknown timing', () => {
    assert.throws(() => labelChanges({timing: 'soon'}), /unknown timing/);
});

test('labels have the names the EPIC decided', () => {
    assert.equal(RELEASE_LABELS.anytime, '🕘 release: anytime');
    assert.equal(RELEASE_LABELS['after-school'], '🏫 release: after-school');
});

test('summaryMarkdown shows the category, the timing and the class-hours verdict', () => {
    const md = summaryMarkdown(decide(['packages/scratch-gui/src/a.js', 'docs/a.md'], '2026-12-21T10:00'));
    assert.match(md, /C（エディタが変わる）/);
    assert.match(md, /授業の時間には出さない/);
    assert.match(md, /🏫 release: after-school/);
    assert.match(md, /mon-fri 08:00-17:00/);
    // The editor file decided the category; the docs file is not listed as deployed.
    assert.match(md, /`packages\/scratch-gui\/src\/a\.js`/);
    assert.doesNotMatch(md, /`docs\/a\.md`/);
    // The verdict "now" is for the time of the check, not of the merge.
    assert.match(md, /このチェックが動いた時刻/);
});

test('summaryMarkdown shows the time of the check on the Asia/Tokyo clock, not in UTC', () => {
    const md = summaryMarkdown(decide(['packages/scratch-gui/src/a.js'], '2026-12-21T10:00'));
    assert.match(md, /2026-12-21 10:00（Asia\/Tokyo・授業の時間）/);
    assert.doesNotMatch(md, /2026-12-21T01:00/);
});

test('wallTime crosses the date line and keeps an unreadable time as is', () => {
    assert.equal(wallTime('2026-12-20T15:30:00.000Z', 'Asia/Tokyo'), '2026-12-21 00:30');
    assert.equal(wallTime('not a time', 'Asia/Tokyo'), 'not a time');
});

test('summaryMarkdown says A may go out any time and lists no files', () => {
    const md = summaryMarkdown(decide(['docs/a.md'], '2026-12-21T10:00'));
    assert.match(md, /A（いつでも可）/);
    assert.match(md, /🕘 release: anytime/);
    assert.doesNotMatch(md, /決めたファイル/);
});

test('summaryMarkdown names the protected infra for B with mesh', () => {
    const md = summaryMarkdown(decide(['infra/smalruby-mesh-v2/lib/x.ts'], '2026-12-21T10:00'));
    assert.match(md, /B（infra だけ）/);
    assert.match(md, /`infra\/smalruby-mesh-v2\/lib\/x\.ts`/);
});

test('summaryMarkdown shortens a long file list', () => {
    const files = Array.from({length: 30}, (_, i) => `packages/scratch-gui/src/f${i}.js`);
    const md = summaryMarkdown(decide(files, '2026-12-21T10:00'));
    assert.match(md, /ほか 10 件/);
    assert.doesNotMatch(md, /f25\.js/);
});

test('CLI prints the summary and the label changes from a decision on stdin', () => {
    const input = JSON.stringify(decide(['packages/scratch-gui/src/a.js'], '2026-12-21T10:00'));
    const summary = execFileSync(process.execPath, [SCRIPT, 'summary'], {input, encoding: 'utf8'});
    assert.match(summary, /C（エディタが変わる）/);
    const labels = JSON.parse(execFileSync(process.execPath, [SCRIPT, 'labels'], {input, encoding: 'utf8'}));
    assert.equal(labels.add, RELEASE_LABELS['after-school']);
});

test('CLI fails on an unknown command', () => {
    assert.throws(() => execFileSync(process.execPath, [SCRIPT, 'nope'], {input: '{}', stdio: 'pipe'}));
});

test('summaryMarkdown says when the list of files was cut short (#4545)', () => {
    const d = releaseDecision({
        files: ['docs/a.md'], now: jst('2026-12-21T10:00'), pathsIgnore: PATHS_IGNORE,
        fileCount: {listed: 3000, changed: 3200}
    });
    const md = summaryMarkdown(d);
    assert.match(md, /ファイルが多すぎて全部を読めなかったので、授業の時間には出さない側にした/);
    assert.match(md, /3000 \/ 3200/);
    assert.equal(labelChanges(d).add, RELEASE_LABELS['after-school']);
    assert.doesNotMatch(summaryMarkdown(decide(['docs/a.md'], '2026-12-21T10:00')), /全部を読めなかった/);
});
