/* eslint-env jest */
// 実行時の警告の docs が、いまの決まり（切りかえのスイッチは無い。ルビー・日本語のタブで始めた実行は違反で止まる）と
// 同じことを言うか。経路の表の正は docs/ruby-editor/README.md の「違反で止める」。
import fs from 'fs';
import path from 'path';
import { createIntl } from 'react-intl';
import { rubyRunWatched } from '../../../src/containers/ruby-tab/ruby-runtime-warnings';
import {
    checksAfterLeavingRubyTab,
    endsStopModeAtStep,
    isProgramRunning,
} from '../../../src/containers/ruby-tab/run-stop-mode';
import enMessages from '../../../src/locales/en';
import jaMessages from '../../../src/locales/ja';
import { BLOCKS_TAB_INDEX, JAPANESE_TAB_INDEX, RUBY_TAB_INDEX } from '../../../src/reducers/editor-tab';

const DOCS = path.resolve(__dirname, '../../../../../docs');
const read = (file) => fs.readFileSync(path.join(DOCS, file), 'utf8');

const RUBY_EDITOR = 'ruby-editor/README.md';
const DESIGN = 'design-system/components/runtime-warnings.md';
const DNCL = 'dncl/README.md';
const DNCL_SPEC = 'smalruby-dncl-spec.ja.md';
const SPEC_JA = 'smalruby-language-spec.ja.md';
const SPEC_EN = 'smalruby-language-spec.md';
const CONSOLE = 'extension-smalruby-console/README.md';

/**
 * The text from a heading to the next heading of the same or a higher level.
 * @param {string} text - The Markdown.
 * @param {string} heading - The heading with its `#`.
 * @returns {string} The section.
 */
const sectionOf = (text, heading) => {
    const lines = text.split('\n');
    const start = lines.indexOf(heading);
    if (start < 0) throw new Error(`no heading: ${heading}`);
    const level = heading.match(/^#+/)[0].length;
    const length = lines.slice(start + 1).findIndex((line) => {
        const mark = line.match(/^(#+) /);
        return mark && mark[1].length <= level;
    });
    return lines.slice(start, length < 0 ? lines.length : start + 1 + length).join('\n');
};

/**
 * The rows of the table of the ways a program runs.
 * @returns {Map<string, Array<string>>} The way -> whether it is told, and whether it stops.
 */
const runWays = () => {
    const lines = sectionOf(read(RUBY_EDITOR), '### 違反で止める').split('\n');
    const start = lines.findIndex((line) => line.startsWith('| 実行の経路 |'));
    const rows = lines.slice(start + 2);
    return new Map(
        rows.slice(0, rows.indexOf('')).map((row) => {
            const [way, ...cells] = row
                .split('|')
                .slice(1, -1)
                .map((cell) => cell.trim());
            return [way, cells];
        }),
    );
};

describe('docs of the runtime warnings', () => {
    test.each([RUBY_EDITOR, DESIGN, DNCL, DNCL_SPEC, SPEC_JA, SPEC_EN, CONSOLE])(
        '%s does not speak of the stop switch taken away',
        (file) => {
            expect(read(file)).not.toMatch(/違反で停止|オフのときも同じ一言|行・スイッチ・ボタン|止めずに確かめ/);
        },
    );

    test('every way a program runs says whether it is told and whether it stops', () => {
        const ways = runWays();
        expect(ways.size).toBeGreaterThan(8);
        for (const cells of ways.values()) {
            expect(cells).toHaveLength(2);
            expect(cells[0]).toMatch(/^(知らせる|知らせない)/);
            expect(cells[1]).toMatch(/^(止める|止めない)/);
            // 理由を言わずに止まることは無い
            if (/^止める/.test(cells[1])) expect(cells[0]).toMatch(/^知らせる/);
        }
    });

    test('the Code tab in Ruby neither tells nor stops, as the code does', () => {
        expect(rubyRunWatched({ dnclMode: false, activeTabIndex: RUBY_TAB_INDEX })).toBe(true);
        expect(rubyRunWatched({ dnclMode: false, activeTabIndex: BLOCKS_TAB_INDEX })).toBe(false);
        const [told, stops] = runWays().get('コードのタブの緑の旗（ルビーで書いているとき）');
        expect(told).toMatch(/^知らせない/);
        expect(stops).toBe('止めない');
        expect(sectionOf(read(RUBY_EDITOR), '### 違反で止める')).not.toContain('警告を出して止めずに続ける');
    });

    test('a run of the Ruby tab keeps being watched on the Code tab, but not on the Japanese tab', () => {
        const leave = (dnclMode, activeTabIndex) =>
            checksAfterLeavingRubyTab({ dnclMode, activeTabIndex, programRunning: true });
        expect(leave(false, BLOCKS_TAB_INDEX)).toBe('keep');
        expect(leave(true, JAPANESE_TAB_INDEX)).toBe('forget');
        const ways = runWays();
        expect(
            ways.get('ルビー・日本語のタブで始めた実行の続き（コード・コスチューム・音のタブへ移ったあと）')[1],
        ).toMatch(/^止める/);
        expect(
            ways.get('ルビーのタブで始めて日本語のタブへ・日本語のタブで始めてルビーのタブへ移ったあと')[1],
        ).toMatch(/^止めない/);
        const warnings = sectionOf(read(RUBY_EDITOR), '### 実行時の警告');
        expect(warnings).not.toContain('チェックと動いている行の光だけを切る');
        expect(warnings).not.toMatch(/始めたとき、ルビータブを離れたとき/);
    });

    test('a script started by a key after a run on the Ruby tab is told and stops, as the checks stay on', () => {
        // 開いているタブがルビー・日本語なら、何も動いていなくても止める決まりは外れない
        expect(endsStopModeAtStep({ activeTabIndex: RUBY_TAB_INDEX, programRunning: false })).toBe(false);
        expect(endsStopModeAtStep({ activeTabIndex: JAPANESE_TAB_INDEX, programRunning: false })).toBe(false);
        expect(endsStopModeAtStep({ activeTabIndex: BLOCKS_TAB_INDEX, programRunning: false })).toBe(true);
        const row = [...runWays()].find(([way]) => /タブを開いたまま.*キー/.test(way));
        expect(row).toBeDefined();
        expect(row[1][0]).toMatch(/^知らせる/);
        expect(row[1][1]).toMatch(/^止める/);
    });

    test('a block clicked on the Code tab while a run goes on neither tells on the panel nor stops it', () => {
        // 押したブロックのスクリプトは、ルビー・日本語のタブで始めた実行に数えない
        expect(isProgramRunning([{ status: 0, startedByBlockClick: true }])).toBe(false);
        const row = [...runWays()].find(([way]) => /動いているあいだに.*ブロックを押し/.test(way));
        expect(row).toBeDefined();
        expect(row[1][0]).toMatch(/^知らせない/);
        expect(row[1][1]).toMatch(/^止めない/);
    });

    test('the badge on a clone is told as what comes only after the stop', () => {
        for (const [file, heading] of [
            [RUBY_EDITOR, '### ステージの上の印'],
            [DESIGN, '### ステージの上の印'],
        ]) {
            expect(sectionOf(read(file), heading)).toMatch(/止まるとクローンは消える/);
        }
    });

    test('the specs say that a run of the Ruby tab or the Japanese tab stops', () => {
        const spec = sectionOf(read(DNCL_SPEC), '### 実行時の警告');
        expect(spec).toContain('ここで止めました。');
        expect(spec).not.toContain('プログラムは止めず');
        expect(spec).not.toContain('ルビーモードでは知らせません');
        expect(read(SPEC_JA)).toContain('ここで止めました。');
        expect(read(SPEC_EN)).toContain('It stopped here.');
    });

    test('the language specs say that reading a missing key of a hash is told, and that adding one is not', () => {
        // 正は docs/ruby-editor/README.md の「実行時の警告」の表
        const rows = sectionOf(read(RUBY_EDITOR), '### 実行時の警告').split('\n');
        expect(rows.find((row) => row.includes('| 無いキーを読む（'))).toContain('のキーはありません。');
        expect(rows.find((row) => row.includes('| 無いキーに入れる（'))).toContain('| 知らせない（');
        const lineOf = (file, start) =>
            read(file)
                .split('\n')
                .find((line) => line.startsWith(start));
        const ja = lineOf(SPEC_JA, 'ハッシュの無いキーを読む（');
        expect(ja).toMatch(/`@h\[:x\]`[^。]*知らせ、[^。]*`KeyError` で止まる。/);
        expect(lineOf(SPEC_JA, '無いキーを足す（')).toMatch(/（`@h\[:x\] = 1`）[^。]*知らせない。/);
        const en = lineOf(SPEC_EN, 'Reading a key that is not in a hash');
        expect(en).toMatch(/`@h\[:x\]`[^.]* is told[^.]* stops with `KeyError`/);
        expect(lineOf(SPEC_EN, 'Adding a key (')).toMatch(/\(`@h\[:x\] = 1`\)[^.]* is not told\./);
        // 引用した文は、画面に出る文（翻訳カタログ）と同じ
        for (const [line, locale, messages, space] of [
            [ja, 'ja', jaMessages, ''],
            [en, 'en', enMessages, ' '],
        ]) {
            const intl = createIntl({ locale, messages });
            const words = ['hashKeyNotFound', 'stoppedRubyGoesOn', 'rubyNil', 'stoppedKeyError'].map((id) =>
                intl.formatMessage(
                    { id: `gui.rubyRuntimeWarning.${id}` },
                    { expression: '@h[:x]', name: '@h', key: ':x', stopped: 'yes' },
                ),
            );
            expect(line).toContain(`\`${words.join(space)}\``);
        }
    });
});
