// 日本語の表記と Python の対応表（高校の情報I のワークシート・assignments/src/hs-ja-python/）を確かめる。
// 表の各行は、日本語のプログラムと Python のプログラムが同じものを表示する、と生徒に見せる。
// そこで、日本語のプログラムは日本語モードと同じ道（日本語 → Ruby → ブロック）で VM で動かし、
// Python のプログラムは python3 で動かして、どちらも表の「出力」を表示することを確かめる。
// 原本の HTML（table.html）は表のデータ（table.json）から build.mjs が作るので、作り直しと同じかも確かめる。
import VM from '@smalruby/scratch-vm';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { renderTable } from '../../../../../../assignments/src/hs-ja-python/build.mjs';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const DIR = path.resolve(__dirname, '../../../../../../assignments/src/hs-ja-python');
const table = JSON.parse(fs.readFileSync(path.join(DIR, 'table.json'), 'utf8'));
const rows = table.groups.flatMap((g) => g.rows.map((r) => ({ ...r, group: g.name })));

const costume = {
    name: 'costume1',
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg',
    rotationCenterX: 0,
    rotationCenterY: 0,
};
const targetJson = (isStage, name) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [costume],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run a program of the Japanese mode on a VM and give the lines it shows in the console.
 * @param {string} source - The program in Japanese.
 * @returns {Promise<Array<string>>} The lines shown.
 */
const runJa = async (source) => {
    const { ruby, errors } = dnclToRuby(source);
    expect(errors).toEqual([]);
    const vm = new VM();
    try {
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        // 関数の定義（行頭の def から行頭の end まで）は旗のブロックの外に、ほかの文は旗のブロックの中に置く
        const defs = [];
        const body = [];
        let inDef = false;
        ruby.split('\n').forEach((line) => {
            if (line.startsWith('def ')) inDef = true;
            (inDef ? defs : body).push(line);
            if (inDef && line === 'end') inDef = false;
        });
        const code = [...defs, 'when_flag_clicked do', ...body.map((line) => `  ${line}`), 'end'].join('\n');
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        const lines = [];
        vm.runtime.on('SMALRUBY_CONSOLE_PRINT', (text) => lines.push(text));
        vm.start();
        vm.greenFlag();
        await sleep(50);
        for (let i = 0; i < 100 && vm.runtime.threads.length > 0; i++) await sleep(50);
        return lines;
    } finally {
        vm.stopAll();
        vm.runtime.quit();
    }
};

const hasPython = (() => {
    try {
        execFileSync('python3', ['--version'], { stdio: 'ignore' });
        return true;
    } catch {
        return false;
    }
})();

describe('日本語の表記と Python の対応表', () => {
    test('表には行がある', () => {
        expect(rows.length).toBeGreaterThan(10);
    });

    describe.each(rows.map((r) => [`${r.group} / ${r.title}`, r]))('%s', (_name, row) => {
        // 入力のある行は、VM のコンソールの入力を待つので、変換だけを確かめる
        (row.stdin ? test.skip : test)(
            '日本語のプログラムは、日本語モードで動かすと出力を表示する',
            async () => {
                expect(await runJa(row.ja.join('\n'))).toEqual(row.output);
            },
            20000,
        );

        test('日本語のプログラムは、日本語モードで誤りなく Ruby になる', () => {
            expect(dnclToRuby(row.ja.join('\n')).errors).toEqual([]);
        });

        (hasPython ? test : test.skip)('Python のプログラムは、python3 で動かすと出力を表示する', () => {
            const out = execFileSync('python3', ['-c', row.python.join('\n')], {
                input: row.stdin ? `${row.stdin}\n` : '',
                encoding: 'utf8',
            });
            expect(out.split('\n').slice(0, -1)).toEqual(row.output);
        });
    });

    test('table.html は table.json から作り直したものと同じ', () => {
        expect(fs.readFileSync(path.join(DIR, 'table.html'), 'utf8')).toBe(renderTable(table));
    });
});
