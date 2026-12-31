/* eslint-env jest */
// 答えを書く問題の画面（表・回数・1 行ずつ見る・答えを見てまねる）。
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import React, { useLayoutEffect, useState } from 'react';
import { IntlProvider } from 'react-intl';
import ANSWER_PANELS, { PANEL_PLACES } from '../../../src/components/lesson-answer/answer-panels.jsx';
import LessonAnswer from '../../../src/components/lesson-answer/lesson-answer.jsx';
import { ARRAY_INDEX } from '../../../src/lib/lessons/answer-problems/array-index';
import { publishLessonProgram, setLessonRunner } from '../../../src/lib/lessons/answer-problems/lesson-program';
import { lines } from '../../../src/lib/lessons/answer-problems/lines';
import { NESTED_LOOPS } from '../../../src/lib/lessons/answer-problems/nested-loops';
import { runProgram } from '../../../src/lib/lessons/answer-problems/run-program';
import { TRACE_TABLE } from '../../../src/lib/lessons/answer-problems/trace-table';
import { ja } from '../../../src/lib/lessons/lessons.locale';
import LessonProgramStub from '../../helpers/lesson-program-stub.jsx';
import '../../helpers/performance-marks';

// エディタに見せるもの（lesson-answer.jsx の `shown`）を、欄を描かずに渡すとき
const SHOWN = { canRun: true, id: 'x', onMove: () => {}, promises: [], values: {} };

// 画面の VM で動かす所（containers/ruby-tab.jsx）の代わり
const runOnScreen = jest.fn();
let removeRunner = null;
beforeEach(() => {
    runOnScreen.mockClear();
    removeRunner = setLessonRunner(runOnScreen);
});
afterEach(() => {
    removeRunner();
    publishLessonProgram(null);
});

const TABLE = TRACE_TABLE.lessons[0].steps[0];
const COUNT = TRACE_TABLE.lessons[0].steps[1];

const Harness = ({ course = TRACE_TABLE, step = TABLE, done = false, start, ...spies }) => {
    const [completed, setCompleted] = useState(done);
    const [answer, setAnswer] = useState(start || { values: {}, answered: false });
    return (
        <IntlProvider locale="ja" messages={ja} onError={() => {}}>
            <LessonAnswer
                answer={answer}
                completed={completed}
                course={course}
                isFirst
                nextLabel="next"
                step={step}
                onAnswer={(key, value) => setAnswer((a) => ({ ...a, values: { ...a.values, [key]: value } }))}
                onAnswered={() => setAnswer((a) => ({ ...a, answered: true }))}
                onCompleted={() => {
                    setCompleted(true);
                    if (spies.onCompleted) spies.onCompleted();
                }}
                onNext={spies.onNext || (() => {})}
                onSetAnswers={(values) => setAnswer((a) => ({ ...a, values }))}
            />
            <LessonProgramStub />
        </IntlProvider>
    );
};

/** 描いて、問題のプログラムを動かし終わる（答えを書ける）まで待つ。 */
const open = async (element) => {
    const utils = render(element);
    await screen.findByTestId('lesson-answer-check');
    return utils;
};

const id = (name) => screen.getByTestId(`lesson-answer-${name}`);
const query = (name) => screen.queryByTestId(`lesson-answer-${name}`);
const field = (key) => id(`field-${key}`);
const write = (key, value) => fireEvent.change(field(key), { target: { value } });
const writeAll = (values) => Object.entries(values).forEach(([key, value]) => write(key, value));
const press = (name) => fireEvent.click(id(name));
/** いつものコンソール（components/smalruby-console/）の置き場。右の列の欄の中にある。 */
const consolePlace = () => within(id('panel')).getByTestId('smalruby-console-slot');
const line = (number) => id(`line-${number}`);
const RIGHT = { '1-1': '30', '2-1': '60', '3-1': '100', '4-1': '150' };

describe('fill in the table', () => {
    test('shows the program from (01), the marked line, the table and the words for the first try', async () => {
        await open(<Harness />);
        expect(line(1)).toHaveTextContent('(01)');
        expect(line(1)).toHaveTextContent('goukei = 0');
        expect(line(3)).toHaveAttribute('data-marked', 'true');
        expect(within(id('table')).getAllByRole('textbox')).toHaveLength(4);
        expect(screen.getByText(/まちがえても大丈夫です/)).toHaveTextContent(
            /答えを見てまねる.*くり返すうちに慣れます/,
        );
        expect(query('follow')).toBeNull();
        expect(query('next')).toBeNull();
    });

    test('Enter goes to the next field, and from the last one to the check button; not while an IME composes', async () => {
        await open(<Harness />);
        field('1-1').focus();
        fireEvent.keyDown(field('1-1'), { key: 'Enter', isComposing: true });
        expect(field('1-1')).toHaveFocus();
        fireEvent.keyDown(field('1-1'), { key: 'Enter' });
        expect(field('2-1')).toHaveFocus();
        fireEvent.keyDown(field('4-1'), { key: 'Enter' });
        expect(id('check')).toHaveFocus();
    });

    test('run is locked with its reason until the answers are checked once', async () => {
        await open(<Harness />);
        expect(id('run')).toHaveAttribute('aria-disabled', 'true');
        expect(id('run')).toHaveAttribute('title', expect.stringContaining('［答え合わせ］をすると'));
        press('run');
        expect(query('follow')).toBeNull();
        expect(runOnScreen).not.toHaveBeenCalled();
        writeAll({ ...RIGHT, '4-1': '9' });
        press('check');
        expect(id('run')).toHaveAttribute('aria-disabled', 'false');
        press('run');
        expect(runOnScreen).toHaveBeenCalledTimes(1);
        expect(consolePlace()).toBeInTheDocument();
        expect(id('follow-position')).toHaveTextContent('1 / ');
    });

    test('an empty field or a word is told, gets the focus and is not counted as an answer', async () => {
        await open(<Harness />);
        write('1-1', '30');
        press('check');
        expect(id('message')).toHaveTextContent('上から 3 行めの「goukei」が、まだ空いています');
        expect(field('2-1')).toHaveFocus();
        writeAll({ ...RIGHT, '3-1': 'abc' });
        press('check');
        expect(id('message')).toHaveTextContent('上から 4 行めの「goukei」に、数を書いてください');
        expect(id('message')).toHaveTextContent('「abc」は、数として読めません。');
        expect(field('3-1')).toHaveFocus();
        expect(id('run')).toHaveAttribute('aria-disabled', 'true');
        expect(query('follow')).toBeNull();
    });

    test('only the first difference is marked, without the right value, and the follow starts at that row', async () => {
        await open(<Harness />);
        writeAll({ '1-1': '30', '2-1': '61', '3-1': '7', '4-1': '8' });
        press('check');
        expect(id('message')).toHaveTextContent('上から 3 行めの「goukei」で、初めてずれました');
        expect(id('message')).toHaveTextContent('「i（何日め）」が 3 の行です。');
        expect(id('message')).toHaveTextContent('書いた答えは 61 です。その前までは合っています。');
        expect(id('message')).not.toHaveTextContent('60');
        expect(['1-1', '2-1', '3-1', '4-1'].map((k) => field(k).getAttribute('aria-invalid'))).toEqual([
            'false',
            'true',
            'false',
            'false',
        ]);
        expect(id('follow-variables')).toHaveTextContent('goukei = 30');
        write('2-1', '60');
        expect(field('2-1')).toHaveAttribute('aria-invalid', 'false');
    });

    describe('after two or more wrong cells', () => {
        const KEYS = ['1-1', '2-1', '3-1', '4-1'];
        const marked = () => KEYS.filter((key) => field(key).getAttribute('aria-invalid') === 'true');
        const openWrong = async () => {
            await open(<Harness />);
            writeAll({ '1-1': '30', '2-1': '61', '3-1': '7', '4-1': '8' });
            press('check');
            expect(marked()).toEqual(['2-1']);
        };

        test.each([
            ['right', '60'],
            ['still wrong', '62'],
        ])(
            'rewriting the marked cell (%s) marks no other cell and keeps the words and the follow',
            async (_, value) => {
                await openWrong();
                const told = id('message').textContent;
                write('2-1', value);
                expect(marked()).toEqual([]);
                expect(id('message').textContent).toBe(told);
                expect(id('follow-variables')).toHaveTextContent('goukei = 30');
                // 続けてほかの欄を書き直しても、次の答え合わせまで印は付かない
                write('3-1', '9');
                expect(marked()).toEqual([]);
            },
        );

        test('the next check marks the first difference of that time, the same cell as the words', async () => {
            await openWrong();
            write('2-1', '60');
            press('check');
            expect(id('message')).toHaveTextContent('上から 4 行めの「goukei」で、初めてずれました');
            expect(marked()).toEqual(['3-1']);
        });

        test('rewriting a cell without the mark does not move the mark', async () => {
            await openWrong();
            write('3-1', '100');
            write('1-1', '5');
            expect(marked()).toEqual(['2-1']);
        });
    });

    test('the right answers complete the challenge once, show the note, the console and the next button', async () => {
        const onCompleted = jest.fn();
        const onNext = jest.fn();
        await open(<Harness onCompleted={onCompleted} onNext={onNext} />);
        writeAll({ ...RIGHT, '1-1': '３０円' });
        press('check');
        press('check');
        expect(onCompleted).toHaveBeenCalledTimes(1);
        expect(id('message')).toHaveTextContent('正解です');
        expect(id('message')).toHaveTextContent(TABLE.note);
        // 合っていたら、画面の VM で動かして、表示をいつものコンソールに出す
        expect(runOnScreen).toHaveBeenCalledTimes(2);
        expect(consolePlace()).toBeInTheDocument();
        expect(screen.queryByText(/まちがえても大丈夫です/)).toBeNull();
        press('next');
        expect(onNext).toHaveBeenCalledTimes(1);
    });
});

describe('see the answer and copy it', () => {
    test('can be pressed from the start: fills the fields, completes and goes on; then try again from empty', async () => {
        const onCompleted = jest.fn();
        await open(<Harness onCompleted={onCompleted} />);
        press('reveal');
        expect(field('4-1')).toHaveValue('150');
        expect(id('message')).toHaveTextContent('答えを見ました');
        expect(onCompleted).toHaveBeenCalledTimes(1);
        expect(id('next')).toBeInTheDocument();
        expect(id('run')).toHaveAttribute('aria-disabled', 'false');
        press('again');
        expect(field('4-1')).toHaveValue('');
        expect(query('message')).toBeNull();
        expect(query('follow')).toBeNull();
        expect(query('console')).toBeNull();
        expect(field('1-1')).toHaveFocus();
        expect(id('reveal')).toBeInTheDocument();
        expect(id('next')).toBeInTheDocument();
    });

    test('stays after a wrong answer, after run, and after coming back to a challenge', async () => {
        const { unmount } = await open(<Harness />);
        writeAll({ ...RIGHT, '1-1': '1' });
        press('check');
        expect(id('reveal')).toBeInTheDocument();
        press('run');
        expect(id('reveal')).toBeInTheDocument();
        unmount();
        await open(<Harness done start={{ values: { '1-1': '1' }, answered: true }} />);
        expect(field('1-1')).toHaveValue('1');
        expect(id('reveal')).toBeInTheDocument();
        expect(id('next')).toBeInTheDocument();
        expect(id('run')).toHaveAttribute('aria-disabled', 'false');
    });
});

describe('follow line by line', () => {
    const openRevealed = async () => {
        await open(<Harness />);
        press('reveal');
    };

    test('start, back, forward, end; the next line lights up and what changed is marked', async () => {
        await openRevealed();
        expect(line(1)).toHaveAttribute('aria-current', 'step');
        expect(id('follow-variables')).toHaveTextContent('変数には、まだ何も入っていません');
        press('follow-back');
        expect(line(1)).toHaveAttribute('aria-current', 'step');
        press('follow-forward');
        expect(line(2)).toHaveAttribute('aria-current', 'step');
        expect(id('follow-variables').querySelector('[data-changed="true"]')).toHaveTextContent('goukei = 0');
        press('follow-last');
        expect(id('follow-position')).toHaveTextContent('終わりました');
        expect(id('follow-variables')).toHaveTextContent('表示: 合計150円');
        press('follow-forward');
        expect(id('follow-position')).toHaveTextContent('終わりました');
        press('follow-first');
        expect(line(1)).toHaveAttribute('aria-current', 'step');
    });

    test('a line number goes on to the next time the line runs', async () => {
        await openRevealed();
        press('line-number-3');
        expect(line(3)).toHaveAttribute('aria-current', 'step');
        press('line-number-1');
        expect(id('follow-note')).toHaveTextContent('この先、(01) は動きません');
        expect(line(3)).toHaveAttribute('aria-current', 'step');
    });

    const said = () => [id('follow-position').textContent, id('follow-note').textContent];

    test('a line number with nowhere to go tells whether it runs now for the last time, and keeps the place', async () => {
        await openRevealed();
        const total = id('follow-position').textContent.match(/\/ (\d+)/)[1];
        expect(said()).toEqual([`1 / ${total}　次に動くのは (01)`, '']);
        press('line-number-1');
        expect(said()).toEqual([`1 / ${total}　次に動くのは (01)`, '(01) が動くのは、ここが最後です']);
        expect(line(1)).toHaveAttribute('aria-current', 'step');

        // くり返し 4 回と、終わるかを確かめる 1 回
        for (let i = 0; i < 5; i++) press('line-number-3');
        const place = id('follow-position').textContent;
        expect(place).toMatch(/次に動くのは \(03\)$/);
        expect(said()).toEqual([place, '']);
        press('line-number-3');
        expect(said()).toEqual([place, '(03) が動くのは、ここが最後です']);
        expect(line(3)).toHaveAttribute('aria-current', 'step');
        press('line-number-1');
        expect(said()).toEqual([place, 'この先、(01) は動きません']);

        press('follow-last');
        press('line-number-3');
        expect(said()).toEqual([`${total} / ${total}　終わりました`, 'この先、(03) は動きません']);
    });

    test('a loop which does not end: the lines of the loop are not told to stop', async () => {
        const program = lines('a = 0', 'a < 1 の間繰り返す:', '    b = 1', '表示する(a)');
        const record = await runProgram(program);
        const position = record.steps.length - 1;
        publishLessonProgram({ ...SHOWN, follow: { position, record }, program });
        render(
            <IntlProvider locale="ja" messages={ja}>
                <LessonProgramStub />
            </IntlProvider>,
        );
        const tell = (number) => {
            press(`line-number-${number}`);
            return id('follow-note').textContent;
        };
        const goesOn = (label) => `くり返しが終わらないので、${label} はこの先も動きます`;
        expect([1, 2, 3, 4].map(tell)).toEqual([
            'この先、(01) は動きません',
            goesOn('(02)'),
            goesOn('(03)'),
            'この先、(04) は動きません',
        ]);
    });

    test.each([
        ['follow-forward', 1],
        ['follow-last', 1],
        ['line-number-2', 1],
        ['follow-back', 3],
        ['follow-first', 3],
    ])('%s takes the note of a line number away', async (move, from) => {
        await openRevealed();
        if (from !== 1) press(`line-number-${from}`);
        press('line-number-1');
        expect(id('follow-note')).not.toBeEmptyDOMElement();
        press(move);
        expect(id('follow-note')).toBeEmptyDOMElement();
    });

    const MOVES = ['first', 'back', 'forward', 'last'];
    const locked = () => MOVES.filter((name) => id(`follow-${name}`).getAttribute('aria-disabled') === 'true');

    test('the buttons which cannot move are locked at both ends, and none of them in the middle', async () => {
        await openRevealed();
        expect(locked()).toEqual(['first', 'back']);
        press('follow-forward');
        expect(locked()).toEqual([]);
        press('follow-last');
        expect(locked()).toEqual(['forward', 'last']);
        press('follow-back');
        expect(locked()).toEqual([]);
        press('follow-first');
        expect(locked()).toEqual(['first', 'back']);
    });

    test('a locked button keeps the focus and does nothing', async () => {
        await openRevealed();
        press('follow-last');
        press('follow-back');
        id('follow-forward').focus();
        press('follow-forward');
        expect(id('follow-forward')).toHaveAttribute('aria-disabled', 'true');
        expect(id('follow-forward')).toHaveFocus();
        expect(id('follow-forward')).toBeEnabled();
        const end = id('follow-position').textContent;
        press('follow-forward');
        expect(id('follow-forward')).toHaveFocus();
        expect(id('follow-position').textContent).toBe(end);
    });

    // 途中で止まったプログラムの記録では、さいごの時点にも行がある
    const STOPPED = { out: [], steps: [1, 2, 3].map((number) => ({ line: number, out: 0, vars: {} })) };
    const Stopped = () => {
        const [position, setPosition] = useState(0);
        const program = lines('a = 1', 'b = 2', 'c = a / 0');
        useLayoutEffect(() =>
            publishLessonProgram({
                ...SHOWN,
                follow: { position, record: STOPPED },
                onMove: setPosition,
                program,
            }),
        );
        return (
            <IntlProvider locale="ja" messages={ja} onError={() => {}}>
                <LessonProgramStub />
            </IntlProvider>
        );
    };

    test('the end reached by a line number locks the buttons too, and a line which does not run changes none', () => {
        render(<Stopped />);
        press('line-number-2');
        expect(locked()).toEqual([]);
        press('line-number-3');
        expect(locked()).toEqual(['forward', 'last']);
        press('line-number-1');
        expect(id('follow-note')).toHaveTextContent('この先、(01) は動きません');
        expect(locked()).toEqual(['forward', 'last']);
        press('follow-forward');
        expect(id('follow-note')).toHaveTextContent('この先、(01) は動きません');
    });
});

describe('the console after ▶', () => {
    test('a program which prints nothing says so, not that nothing has been printed yet', async () => {
        const step = ARRAY_INDEX.lessons[2].steps[0];
        expect(step.id).toBe('array-index-l3-table');
        await open(<Harness course={ARRAY_INDEX} done step={step} />);
        press('run');
        expect(id('console')).toHaveTextContent('（このプログラムは、何も表示しません）');
    });

    test('after the right answer, ▶ scrolls to the button for the next challenge under the console', async () => {
        const scrolled = [];
        const { scrollIntoView } = Element.prototype;
        Element.prototype.scrollIntoView = function () {
            scrolled.push(this);
        };
        try {
            await open(<Harness course={ARRAY_INDEX} step={ARRAY_INDEX.lessons[2].steps[0]} />);
            press('reveal');
            expect(query('console')).toBeNull();
            scrolled.length = 0;
            press('run');
            expect(id('console')).toBeInTheDocument();
            expect(scrolled.some((element) => element.contains(id('next')))).toBe(true);
        } finally {
            Element.prototype.scrollIntoView = scrollIntoView;
        }
    });

    test('a program which prints is run each time ▶ is pressed, in the usual console', async () => {
        await open(<Harness done />);
        expect(query('console')).toBeNull();
        press('run');
        press('run');
        expect(runOnScreen).toHaveBeenCalledTimes(2);
        expect(consolePlace()).toBeInTheDocument();
        expect(id('console')).toHaveTextContent('');
    });
});

describe('count the runs', () => {
    test('shows the filled table with the questions, and tells which question is wrong, not the count', async () => {
        await open(<Harness step={COUNT} />);
        expect(within(id('table')).queryAllByRole('textbox')).toHaveLength(0);
        expect(id('table')).toHaveTextContent('150');
        write('0', '4');
        write('1', '1');
        press('check');
        expect(id('message')).toHaveTextContent('1 番めがちがいます');
        expect(id('message')).toHaveTextContent('(03) が「次に動く」になる回数');
        expect(id('message')).not.toHaveTextContent('5');
        expect(field('0')).toHaveAttribute('aria-invalid', 'true');
        expect(field('1')).toHaveAttribute('aria-invalid', 'false');
        write('1', '2');
        press('check');
        expect(id('message')).toHaveTextContent('1 番めと 2 番めがちがいます');
        write('0', '5回');
        write('1', '1');
        press('check');
        expect(id('message')).toHaveTextContent('正解です');
    });

    test('both wrong questions are marked, and rewriting one keeps the mark of the other', async () => {
        await open(<Harness step={COUNT} />);
        writeAll({ 0: '4', 1: '2' });
        press('check');
        expect(field('0')).toHaveAttribute('aria-invalid', 'true');
        expect(field('1')).toHaveAttribute('aria-invalid', 'true');
        write('0', '5');
        expect(field('0')).toHaveAttribute('aria-invalid', 'false');
        expect(field('1')).toHaveAttribute('aria-invalid', 'true');
    });

    test('an empty question is told by its number', async () => {
        await open(<Harness step={COUNT} />);
        write('0', '5');
        press('check');
        expect(id('message')).toHaveTextContent('2 番めの問いが、まだ空いています');
        expect(field('1')).toHaveFocus();
    });
});

test('until the program is read, the text and the program are shown and ▶ is locked', async () => {
    const step = { ...TABLE };
    render(<Harness done step={step} />);
    expect(line(1)).toHaveTextContent('goukei = 0');
    expect(screen.getByText(/貯金箱に/)).toBeInTheDocument();
    expect(query('check')).toBeNull();
    expect(id('run')).toHaveAttribute('aria-disabled', 'true');
    expect(await screen.findByTestId('lesson-answer-check')).toBeInTheDocument();
    expect(id('run')).toHaveAttribute('aria-disabled', 'false');
});

test('the rules of the problem are shown only when the course has them', async () => {
    const { unmount } = await open(<Harness />);
    expect(query('promise')).toBeNull();
    unmount();
    await open(<Harness course={ARRAY_INDEX} step={ARRAY_INDEX.lessons[0].steps[0]} />);
    expect(id('promise')).toHaveTextContent('すべての配列の添字は 1 から始まる。');
    expect(line(1)).toHaveTextContent('Kion = [24, 27, 25, 26, 28]');
});

// 同意した絵のとおり、配列の無い「積み木の階段」には、配列の約束を出さない
test('the rule about arrays is not shown over a program without arrays', async () => {
    const [stairs, teams] = NESTED_LOOPS.lessons;
    for (const step of stairs.steps) {
        const { unmount } = await open(<Harness course={NESTED_LOOPS} step={step} />);
        expect(query('promise')).toBeNull();
        unmount();
    }
    await open(<Harness course={NESTED_LOOPS} step={teams.steps[0]} />);
    expect(id('promise')).toHaveTextContent('すべての配列の添字は 1 から始まる。');
});

// 19 問に無い形（文字の値・真偽値・7 列）でも、データだけで動く（A19）
describe('data of another shape', () => {
    const step = {
        id: 'x-table',
        kind: 'table',
        title: 't',
        task: 't',
        text: ['x'],
        note: 'できました',
        src: lines(
            'Na = ["赤", "青"]',
            'i を 0 から 1 まで 1 ずつ増やしながら繰り返す:',
            '    a = i + 1, b = a * 2, c = b * 1000, d = a > 1, e = 0 - a',
            '    n = Na[i]',
        ),
        probe: { line: 4, cols: ['i', 'a', 'b', 'c', 'd', 'e', 'n'] },
        given: [
            [1, 1, 1, 1, 1, 1, 1],
            [0, 0, 0, 0, 0, 0, 0],
        ],
    };
    const limits = { tabs: ['japanese'], commandList: false };
    const course = { id: 'x', title: 'x', about: 'x', limits, lessons: [{ id: 'x-l1', title: 'x', steps: [step] }] };
    const values = { '1-0': '1', '1-1': '2', '1-2': '4', '1-3': '4,000', '1-4': '真', '1-5': 'ー2', '1-6': '青' };

    test('a table of 7 columns with words is judged', async () => {
        await open(<Harness course={course} step={step} />);
        writeAll({ ...values, '1-6': '赤' });
        press('check');
        expect(id('message')).toHaveTextContent('上から 2 行めの「n」で、初めてずれました');
        write('1-6', '青');
        press('check');
        expect(id('message')).toHaveTextContent('正解です');
    });

    test('the answer of it can be seen', async () => {
        await open(<Harness course={course} step={step} />);
        press('reveal');
        expect(field('1-4')).toHaveValue('真');
        expect(field('1-6')).toHaveValue('青');
    });

    // 時間の帯の図（書いた値で描く）と、3 つの問の行き来を、右の列に足す（A28）
    describe('with panels the data asks for', () => {
        const Bands = ({ model, panel, values }) => (
            <figure data-testid="bands">
                {panel.unit}:{model.fields.map(({ key }) => values[key] || '-').join()}
            </figure>
        );
        const Jumps = ({ onGoToField, panel }) =>
            panel.fields.map((key, index) => (
                <button data-testid={`jump-${index}`} key={key} onClick={() => onGoToField(key)} />
            ));
        beforeEach(() => {
            ANSWER_PANELS.testBands = { place: PANEL_PLACES.FIELDS, Panel: Bands };
            ANSWER_PANELS.testJumps = { place: PANEL_PLACES.TOP, Panel: Jumps };
        });
        afterEach(() => {
            delete ANSWER_PANELS.testBands;
            delete ANSWER_PANELS.testJumps;
        });
        const panels = [
            { kind: 'testBands', unit: '分' },
            { kind: 'testJumps', fields: ['1-0', '1-3', '1-6'] },
        ];

        test('the figure is under the table and follows what is written, without a change of the parts', async () => {
            await open(<Harness course={course} step={{ ...step, id: 'x-bands', panels }} />);
            const bands = screen.getByTestId('bands');
            expect(id('panel')).toContainElement(bands);
            expect(id('table').compareDocumentPosition(bands)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
            expect(bands.compareDocumentPosition(id('check'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
            expect(bands).toHaveTextContent('分:-,-,-,-,-,-,-');
            write('1-1', '2');
            expect(bands).toHaveTextContent('分:-,2,-,-,-,-,-');
            writeAll(values);
            press('check');
            expect(id('message')).toHaveTextContent('正解です');
        });

        test('the way between three questions is over the table and goes to their fields', async () => {
            await open(<Harness course={course} step={{ ...step, id: 'x-jumps', panels }} />);
            const jump = screen.getByTestId('jump-2');
            expect(jump.compareDocumentPosition(id('table'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
            fireEvent.click(jump);
            expect(field('1-6')).toHaveFocus();
        });
    });
});
