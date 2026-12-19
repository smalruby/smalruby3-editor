// 共通テストの形の練習問題（高校の情報I・assignments/src/hs-kyotsu-practice/）の答えを確かめる。
// 問題のデータ（problems.json）のプログラムを、日本語モードと同じ道（日本語 → Ruby → ブロック）で VM で動かし、
//   - 空欄に正しい選択肢を入れたプログラムが、問題の「出力」を表示する
//   - ほかの選択肢を入れると、その出力にならない（答えが 1 つに決まる）
//   - トレース表・実行回数の答えが、実際に動かしたときと同じ
// ことを確かめる。原本の HTML（practice.html・answers.html）が作り直しと同じかも確かめる。
import VM from '@smalruby/scratch-vm';
import fs from 'fs';
import path from 'path';
import { renderAnswers, renderPractice } from '../../../../../../assignments/src/hs-kyotsu-practice/build.mjs';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const DIR = path.resolve(__dirname, '../../../../../../assignments/src/hs-kyotsu-practice');
const data = JSON.parse(fs.readFileSync(path.join(DIR, 'problems.json'), 'utf8'));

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
 * @returns {Promise<?Array<string>>} The lines shown, or null when the program does not convert.
 */
const runJa = async (source) => {
    const { ruby, errors } = dnclToRuby(source);
    if (errors.length > 0) return null;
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
        if (converter.errors.length > 0) return null;
        await converter.apply();
        const lines = [];
        vm.runtime.on('SMALRUBY_CONSOLE_PRINT', (text) => lines.push(text));
        vm.start();
        vm.greenFlag();
        await sleep(50);
        for (let i = 0; i < 60 && vm.runtime.threads.length > 0; i++) await sleep(50);
        return lines;
    } finally {
        vm.stopAll();
        vm.runtime.quit();
    }
};

/**
 * Put choices into the blanks (【ア】) of lines.
 * @param {Array<string>} lines - The lines with blanks.
 * @param {Array<object>} blanks - The blanks ({key, choices, answer}).
 * @param {object} [pick] - The choice to put into a blank, by key (the answer when not given).
 * @returns {Array<string>} The lines without blanks.
 */
const fill = (lines, blanks, pick = {}) =>
    lines.map((line) =>
        blanks.reduce((l, b) => l.split(`【${b.key}】`).join(b.choices[pick[b.key] ?? b.answer]), line),
    );

const MARK = '@@';
const COUNTER = 'kensa_kaisuu';

/**
 * Make the whole source of a program: the promises as the comments at the top, the provided function, and the program.
 * @param {object} set - The set of problems.
 * @param {object} [parts] - The program and the provided function to use instead of the set's (already filled).
 * @returns {{head: Array<string>, program: Array<string>}} The lines before the program and the program.
 */
const sourceOf = (set, parts = {}) => ({
    head: [
        ...set.promises.map((p) => `# ${p}`),
        ...(parts.provided ?? (set.provided ? fill(set.provided.ja, []) : [])),
    ],
    program: parts.program ?? fill(set.program, set.blanks),
});

const join = ({ head, program }) => [...head, ...program].join('\n');

/**
 * Insert a line just before a line of the program, with the same indent.
 * @param {Array<string>} program - The lines of the program.
 * @param {number} lineNo - The line number (from 1).
 * @param {string} text - The line to insert (without indent).
 * @returns {Array<string>} The new lines.
 */
const insertBefore = (program, lineNo, text) => {
    const indent = program[lineNo - 1].match(/^\s*/)[0];
    return [...program.slice(0, lineNo - 1), `${indent}${text}`, ...program.slice(lineNo - 1)];
};

const marked = (lines) => lines.filter((l) => l.startsWith(MARK)).map((l) => l.slice(MARK.length));

/**
 * Count how many times a line of the program runs.
 * @param {{head: Array<string>, program: Array<string>}} src - The source.
 * @param {number} lineNo - The line number (from 1).
 * @returns {Promise<number>} The count.
 */
const countRuns = async (src, lineNo) => {
    const program = [
        `${COUNTER} = 0`,
        ...insertBefore(src.program, lineNo, `${COUNTER} = ${COUNTER} + 1`),
        `表示する("${MARK}", ${COUNTER})`,
    ];
    const out = await runJa(join({ head: src.head, program }));
    return Number(marked(out)[0]);
};

const replaceLine = (program, lineNo, text) => program.map((l, i) => (i === lineNo - 1 ? text : l));

/**
 * The source of a stage-3 item (extend) with its blanks filled.
 * @param {object} set - The set of problems.
 * @param {object} item - The item.
 * @param {object} [pick] - The choices to put into the item's blanks.
 * @returns {{head: Array<string>, program: Array<string>}} The source.
 */
const extendSource = (set, item, pick = {}) => {
    const base = sourceOf(set);
    return sourceOf(set, {
        provided: item.provided ? fill(item.provided, item.blanks, pick) : undefined,
        program: item.program
            ? fill(item.program, item.blanks, pick)
            : [...base.program, ...fill(item.addLines ?? [], item.blanks, pick)],
    });
};

const items = (set, kind) => set.stages.flatMap((s) => s.items).filter((it) => it.kind === kind);

describe('共通テストの形の練習問題', () => {
    test('セットは 3 段（手で解く・空欄・広げる）で、空欄の答えは選択肢の中にある', () => {
        expect(data.sets.length).toBeGreaterThanOrEqual(4);
        data.sets.forEach((set) => {
            expect(set.stages.map((s) => s.stage)).toEqual([1, 2, 3]);
            const blanks = [...set.blanks, ...set.stages.flatMap((s) => s.items.flatMap((it) => it.blanks ?? []))];
            blanks.forEach((b) => expect(b.choices[b.answer]).toBeDefined());
            // 空欄の記号はセットの中で重ならない
            expect(new Set(blanks.map((b) => b.key)).size).toBe(blanks.length);
        });
    });

    describe.each(data.sets.map((s) => [`${s.id} ${s.title}`, s]))('%s', (_name, set) => {
        test('答えを入れたプログラムは、日本語モードで動かすと出力を表示する', async () => {
            expect(await runJa(join(sourceOf(set)))).toEqual(set.output);
        }, 20000);

        test('空欄にほかの選択肢を入れると、その出力にならない（答えが 1 つに決まる）', async () => {
            for (const b of set.blanks) {
                for (let k = 0; k < b.choices.length; k++) {
                    if (k === b.answer) continue;
                    const src = sourceOf(set, { program: fill(set.program, set.blanks, { [b.key]: k }) });
                    const out = await runJa(join(src));
                    // 選択肢も、日本語モードで動かして確かめられるプログラムにする（変換できないものを素通りさせない）
                    expect({ key: b.key, choice: b.choices[k], converts: out !== null }).toEqual({
                        key: b.key,
                        choice: b.choices[k],
                        converts: true,
                    });
                    expect({ key: b.key, choice: b.choices[k], out }).not.toEqual({
                        key: b.key,
                        choice: b.choices[k],
                        out: set.output,
                    });
                }
            }
        }, 60000);

        test('トレース表の答えは、その行を実行する直前の値', async () => {
            for (const item of items(set, 'trace')) {
                const src = sourceOf(set);
                const program = insertBefore(
                    src.program,
                    item.line,
                    `表示する("${MARK}", ${item.vars.join(', " ", ')})`,
                );
                const out = await runJa(join({ head: src.head, program }));
                expect(marked(out)).toEqual(item.answer.map((row) => row.join(' ')));
            }
        }, 20000);

        test('実行回数の答えは、その行が実行された回数', async () => {
            for (const item of items(set, 'count')) {
                expect({ line: item.line, count: await countRuns(sourceOf(set), item.line) }).toEqual({
                    line: item.line,
                    count: item.answer,
                });
            }
        }, 20000);

        test('データを変えたときの出力の答えは、動かしたときの出力', async () => {
            for (const item of items(set, 'output')) {
                const src = sourceOf(set);
                const program = replaceLine(src.program, item.dataLine, item.data);
                expect(await runJa(join({ head: src.head, program }))).toEqual(item.answer);
            }
        }, 20000);

        test('広げたプログラムは、答えを入れると出力を表示し、ほかの選択肢ではその出力にならない', async () => {
            for (const item of items(set, 'extend')) {
                expect(await runJa(join(extendSource(set, item)))).toEqual(item.output);
                for (const b of item.blanks) {
                    for (let k = 0; k < b.choices.length; k++) {
                        if (k === b.answer) continue;
                        const out = await runJa(join(extendSource(set, item, { [b.key]: k })));
                        expect({ key: b.key, choice: b.choices[k], converts: out !== null }).toEqual({
                            key: b.key,
                            choice: b.choices[k],
                            converts: true,
                        });
                        expect({ key: b.key, choice: b.choices[k], out }).not.toEqual({
                            key: b.key,
                            choice: b.choices[k],
                            out: item.output,
                        });
                    }
                }
            }
        }, 60000);

        test('回数を表す式の答えは、品物の数を変えて数えた回数と合い、ほかの式は合わない', async () => {
            for (const item of items(set, 'count-formula')) {
                const counts = [];
                for (const n of item.sizes) {
                    const values = Array.from({ length: n }, (_v, i) => (i + 1) * 10);
                    const src = sourceOf(set);
                    const program = replaceLine(src.program, item.dataLine, `${item.array} = [${values.join(', ')}]`);
                    counts.push(await countRuns({ head: src.head, program }, item.line));
                }
                // eslint-disable-next-line no-new-func
                const evalAll = (formula) => item.sizes.map((n) => new Function('n', `return ${formula};`)(n));
                expect(evalAll(item.formulas[item.answer])).toEqual(counts);
                item.formulas.forEach((f, k) => {
                    if (k !== item.answer) expect(evalAll(f)).not.toEqual(counts);
                });
                expect(item.formulas).toHaveLength(item.choices.length);
            }
        }, 60000);
    });

    test('practice.html と answers.html は problems.json から作り直したものと同じ', () => {
        expect(fs.readFileSync(path.join(DIR, 'practice.html'), 'utf8')).toBe(renderPractice(data));
        expect(fs.readFileSync(path.join(DIR, 'answers.html'), 'utf8')).toBe(renderAnswers(data));
    });
});
