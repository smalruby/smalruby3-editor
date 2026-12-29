/* eslint-env jest */
// 答えを書く問題の画面のうち、空欄と書きかえ（docs/lessons/README.md の「答えを書く問題」）。
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React, { useState } from 'react';
import { IntlProvider } from 'react-intl';
import LessonAnswer from '../../../src/components/lesson-answer/lesson-answer.jsx';
import { ARRAY_INDEX } from '../../../src/lib/lessons/answer-problems/array-index';
import { lines } from '../../../src/lib/lessons/answer-problems/lines';
import { findStep, goalOf } from '../../../src/lib/lessons/answer-problems/problem-program';
import { TRACE_TABLE } from '../../../src/lib/lessons/answer-problems/trace-table';
import { ja } from '../../../src/lib/lessons/lessons.locale';

if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const Harness = ({ course, step, done = false, start, onCompleted = () => {} }) => {
    const [completed, setCompleted] = useState(done);
    const [answer, setAnswer] = useState(start || { values: {}, answered: false });
    return (
        <IntlProvider locale="ja" messages={ja} onError={() => {}}>
            <LessonAnswer
                answer={answer}
                completed={completed}
                course={course}
                nextLabel="next"
                step={step}
                onAnswer={(key, value) => setAnswer((a) => ({ ...a, values: { ...a.values, [key]: value } }))}
                onAnswered={() => setAnswer((a) => ({ ...a, answered: true }))}
                onCompleted={() => {
                    setCompleted(true);
                    onCompleted();
                }}
                onNext={() => {}}
                onSetAnswers={(values) => setAnswer((a) => ({ ...a, values }))}
            />
        </IntlProvider>
    );
};

const id = (name) => screen.getByTestId(`lesson-answer-${name}`);
const query = (name) => screen.queryByTestId(`lesson-answer-${name}`);
const press = (name) => fireEvent.click(id(name));
const compare = () =>
    within(id('compare'))
        .getAllByRole('row')
        .slice(1)
        .map((row) =>
            within(row)
                .getAllByRole('cell')
                .map((cell) => cell.textContent),
        );

describe('fill in the blanks', () => {
    const open = (stepId, course, props) =>
        render(<Harness course={course} step={findStep(course, stepId)} {...props} />);
    const selects = (name) => screen.getAllByTestId(`lesson-answer-blank-${name}`);
    const choose = (name, value) => fireEvent.change(selects(name)[0], { target: { value } });

    test('one choice goes into all the blanks of the same mark', () => {
        open('array-index-l3-blank', ARRAY_INDEX);
        expect(selects('ア')).toHaveLength(2);
        expect(within(selects('ア')[0]).getAllByRole('option')).toHaveLength(5);
        choose('ア', 's');
        expect(selects('ア').map((select) => select.value)).toEqual(['s', 's']);
        // 前のチャレンジで埋めた表も、いっしょに見える（A5）
        expect(within(id('table')).queryAllByRole('textbox')).toHaveLength(0);
        expect(id('table')).toHaveTextContent('Kazu[4]');
    });

    test('run is locked until it is answered once; an unchosen blank is told and gets the focus', () => {
        open('trace-table-l2-blank', TRACE_TABLE);
        expect(id('check')).toHaveTextContent('動かして確かめる');
        expect(id('run')).toHaveAttribute('aria-disabled', 'true');
        expect(id('run')).toHaveAttribute('title', expect.stringContaining('［動かして確かめる］'));
        choose('ア', 'ryoukin > 1000');
        press('check');
        expect(id('message')).toHaveTextContent('イ が、まだ選ばれていません');
        expect(selects('イ')[0]).toHaveFocus();
        expect(id('run')).toHaveAttribute('aria-disabled', 'true');
        expect(query('compare')).toBeNull();
    });

    test('wrong choices: how many, why, the comparison and the follow; choosing again clears them', () => {
        open('array-index-l1-blank', ARRAY_INDEX);
        choose('ア', 'Kion[i - 1]');
        choose('イ', 'i');
        choose('ウ', 'Kion[ichiban]');
        press('check');
        expect(id('message')).toHaveTextContent('1 か所ちがいます');
        expect(id('message')).toHaveTextContent('「前の日」の気温です');
        expect(compare()).toEqual([['最低23度 ちがう', '最低22度']]);
        expect(id('follow')).toBeInTheDocument();
        expect(id('line-1')).toHaveAttribute('aria-current', 'step');
        expect(id('run')).toHaveAttribute('aria-disabled', 'false');
        choose('ア', 'Kion[ichiban]');
        ['message', 'follow', 'compare'].forEach((name) => expect(query(name)).toBeNull());
        // ▶ でも、同じ判定になる
        press('run');
        expect(id('message')).toHaveTextContent('正解です');
        expect(compare()).toEqual([['最低22度 ✓', '最低22度']]);
    });

    test('choices which stop the program tell the line', () => {
        open('array-index-l1-blank', ARRAY_INDEX);
        choose('ア', 'Kion[ichiban]');
        choose('イ', 'Kion[i]');
        choose('ウ', 'ichiban');
        press('check');
        expect(id('message')).toHaveTextContent('2 か所ちがいます');
        expect(id('message')).toHaveTextContent('(04) 行目で止まりました。');
        expect(compare()).toEqual([['（なし） ちがう', '最低22度']]);
    });

    test('the answer goes into the blanks and completes it; then again from empty', () => {
        const onCompleted = jest.fn();
        open('array-index-l1-blank', ARRAY_INDEX, { onCompleted });
        press('reveal');
        expect(selects('ウ')[0]).toHaveValue('Kion[ichiban]');
        expect(id('message')).toHaveTextContent('答えを見ました');
        expect(onCompleted).toHaveBeenCalledTimes(1);
        press('again');
        expect(selects('ウ')[0]).toHaveValue('');
        expect(selects('ア')[0]).toHaveFocus();
        expect(id('reveal')).toBeInTheDocument();
    });
});

describe('write the program', () => {
    const editor = () => id('editor');
    const write = (value) => fireEvent.change(editor(), { target: { value } });
    const open = (stepId, course = TRACE_TABLE, props = {}) => {
        const step = findStep(course, stepId);
        const utils = render(<Harness course={course} step={step} {...props} />);
        return { step, ...utils };
    };
    const run = async (name = 'check') => {
        press(name);
        await waitFor(() => expect(id('message')).toBeInTheDocument());
        return id('message').textContent;
    };

    test('the goal is seen before it is run, and run is not locked', () => {
        open('trace-table-l3-edit');
        expect(editor()).toHaveValue(findStep(TRACE_TABLE, 'trace-table-l3-edit').src);
        expect(compare()).toEqual([
            ['まだ動かしていません', '7分'],
            ['', '2回抜いた'],
        ]);
        expect(id('run')).toHaveAttribute('aria-disabled', 'false');
        expect(id('check')).toHaveTextContent('動かす');
    });

    test('run or ▶: the lines which differ are told, the follow is shown, and writing clears them', async () => {
        const { step } = open('trace-table-l1-edit');
        expect(await run()).toContain('まだ、めざす表示になっていません');
        expect(compare()).toEqual([
            ['合計150円 ちがう', '合計10円'],
            ...['合計30円', '合計60円', '合計100円', '合計150円'].map((goal) => ['（なし） ちがう', goal]),
        ]);
        expect(id('line-1')).toHaveAttribute('aria-current', 'step');
        press('line-number-4');
        expect(id('line-4')).toHaveAttribute('aria-current', 'step');
        write(step.answer);
        expect(query('message')).toBeNull();
        expect(query('follow')).toBeNull();
        expect(compare()[0][0]).toBe('まだ動かしていません');
        expect(await run('run')).toContain('正解です');
        expect(compare().every(([now]) => now.endsWith(' ✓'))).toBe(true);
    });

    test('more lines than the goal are told, and a very long output is cut', async () => {
        const { step } = open('array-index-l3-edit', ARRAY_INDEX);
        write(step.answer.replace('    uriage', '    表示する(s)\n    uriage'));
        await run();
        expect(compare()[7]).toEqual(
            ['売り上げ3000円 ちがう', '（なし）'].map((text) => expect.stringContaining(text)),
        );
        write('i を 1 から 500 まで 1 ずつ増やしながら繰り返す:\n    表示する(i)');
        await run();
        expect(compare().length).toBeLessThan(15);
        expect(id('panel')).toHaveTextContent('ほかに 491 行、表示されています。');
    });

    test('a program which stops tells the line and the reason', async () => {
        open('array-index-l2-edit', ARRAY_INDEX);
        const text = await run();
        expect(text).toContain('(04) 行目で止まりました');
        expect(text).toContain('配列「Hosu」の番号が 0 になりました');
        write('a = 1\nもし a > ならば:');
        expect(await run()).toContain('(02) 行目を読めませんでした');
    });

    test('a result which comes back after the program is changed is not shown', async () => {
        const onCompleted = jest.fn();
        const { step } = open('trace-table-l1-edit', TRACE_TABLE, { onCompleted });
        write(step.answer);
        press('check');
        write(`${step.answer}\n`);
        await new Promise((resolve) => setTimeout(resolve, 1500));
        expect(query('message')).toBeNull();
        expect(onCompleted).not.toHaveBeenCalled();
    });

    test('the answer is shown on the right with the changed lines, and only writing it completes', async () => {
        const onCompleted = jest.fn();
        const { step, unmount } = open('trace-table-l3-edit', TRACE_TABLE, { onCompleted });
        press('reveal');
        const rows = within(id('answer-program')).getAllByTestId('lesson-answer-answer-line');
        expect(rows).toHaveLength(step.answer.split('\n').length);
        expect(rows.filter((row) => row.dataset.changed === 'true').map((row) => row.textContent)).toEqual([
            expect.stringContaining('kaisu = kaisu + 1'),
        ]);
        expect(onCompleted).not.toHaveBeenCalled();
        expect(query('next')).toBeNull();
        write(step.answer);
        expect(id('answer-program')).toBeInTheDocument();
        await run();
        expect(onCompleted).toHaveBeenCalledTimes(1);
        // できたあとも、移って戻ったあとも、ボタンは残る
        expect(id('reveal')).toBeInTheDocument();
        expect(id('next')).toBeInTheDocument();
        unmount();
        open('trace-table-l3-edit', TRACE_TABLE, {
            done: true,
            start: { values: { program: 'a = 1' }, answered: true },
        });
        expect(editor()).toHaveValue('a = 1');
        expect(id('reveal')).toBeInTheDocument();
        expect(id('next')).toBeInTheDocument();
    });

    test('back to the first program', () => {
        const { step } = open('trace-table-l1-edit');
        write('a = 1');
        press('reset');
        expect(editor()).toHaveValue(step.src);
    });

    test('Tab indents; after Esc, Tab goes out of the field, and the screen says so', () => {
        open('trace-table-l1-edit');
        expect(editor()).toHaveAccessibleDescription(expect.stringMatching(/Esc のあと Tab/));
        editor().focus();
        editor().setSelectionRange(0, 0);
        expect(fireEvent.keyDown(editor(), { key: 'Tab' })).toBe(false);
        expect(editor().value).toMatch(/^ {4}goukei = 0/);
        expect(fireEvent.keyDown(editor(), { key: 'Tab', shiftKey: true })).toBe(true);
        fireEvent.keyDown(editor(), { key: 'Escape' });
        expect(fireEvent.keyDown(editor(), { key: 'Tab' })).toBe(true);
        // ほかのキーを押したら、また字下げになる
        fireEvent.keyDown(editor(), { key: 'a' });
        expect(fireEvent.keyDown(editor(), { key: 'Tab' })).toBe(false);
        expect(fireEvent.keyDown(editor(), { key: 'Enter', isComposing: true })).toBe(true);
    });

    test('the lines are numbered from (01) after the rules of the problem', () => {
        open('array-index-l1-edit', ARRAY_INDEX);
        expect(id('promise')).toHaveTextContent('すべての配列の添字は 1 から始まる。');
        write('# すべての配列の添字は 1 から始まる。\nKion = [1]');
        expect(id('line-1')).toHaveTextContent('(01)');
        expect(query('line-2')).toBeNull();
    });

    const EDITS = [TRACE_TABLE, ARRAY_INDEX].flatMap((course) =>
        course.lessons
            .flatMap((lesson) => lesson.steps)
            .filter((step) => step.kind === 'edit')
            .map((step) => [step.id, course, step]),
    );

    // 画面を通した判定（本物の VM）: 答えは正解、まちがいの例と答えの直書きは正解にしない
    test.each(EDITS)(
        '%s: the answer is right; the traps and the goal as it is are not',
        async (stepId, course, step) => {
            open(stepId, course);
            const wrong = (step.traps || []).flatMap(([from, to]) =>
                [step.answer, step.src].filter((text) => text.includes(from)).map((text) => text.replace(from, to)),
            );
            wrong.push(lines(...goalOf(course, step).map((text) => `表示する("${text}")`)));
            for (const program of wrong) {
                write(program);
                expect([program, await run()]).toEqual([program, expect.not.stringContaining('正解です')]);
            }
            expect(id('message')).toHaveTextContent('はじめからある行が、変わっています');
            expect(query('next')).toBeNull();
            write(step.answer);
            expect(await run()).toContain('正解です');
            expect(id('next')).toBeInTheDocument();
        },
    );

    test('only the conditions are swapped: what was changed, what is printed and the goal are told', async () => {
        const { step } = open('trace-table-l2-edit');
        write(step.src.replace('<= 4', '<= @').replace('<= 2', '<= 4').replace('<= @', '<= 2'));
        const text = await run();
        expect(compare()).toEqual([['1200円 ✓', '1200円']]);
        expect(text).toContain('ほかの数にすると合わなくなります');
        expect(text).toContain('たとえば「i を 1 から 3 まで」にすると、いまは「700円」、めざすのは「800円」です。');
        expect(text).not.toContain('答えの数を直接書かず');
    });

    test('another right way to write is right', async () => {
        open('array-index-l1-edit', ARRAY_INDEX);
        write(
            lines(
                'Kion = [24, 27, 25, 27, 23]',
                'ichiban = 5',
                'i を 4 から 1 まで 1 ずつ減らしながら繰り返す:',
                '    もし Kion[i] > Kion[ichiban] ならば:',
                '        ichiban = i',
                '表示する(ichiban, "日めの", Kion[ichiban], "度")',
            ),
        );
        expect(await run()).toContain('正解です');
    });
});
