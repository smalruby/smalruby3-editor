/* eslint-env jest */
// 1 つの問に 2 種類（表と問い・空欄と問い）を一緒に出す画面と、前の問から持ってきた値。
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React, { useState } from 'react';
import { IntlProvider } from 'react-intl';
import LessonAnswer from '../../../src/components/lesson-answer/lesson-answer.jsx';
import { earlierAnswers } from '../../../src/lib/lessons/answer-problems/earlier-answers';
import { FULL_PRACTICE } from '../../../src/lib/lessons/answer-problems/full-practice';
import {
    getLessonProgram,
    publishLessonProgram,
    setLessonRunner,
} from '../../../src/lib/lessons/answer-problems/lesson-program';
import { TRACE_TABLE } from '../../../src/lib/lessons/answer-problems/trace-table';
import { ja } from '../../../src/lib/lessons/lessons.locale';
import LessonProgramStub from '../../helpers/lesson-program-stub.jsx';
import '../../helpers/performance-marks';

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

const [TABLE, BLANK, EXTEND] = FULL_PRACTICE.lessons[0].steps;
const THIRD_TABLE = FULL_PRACTICE.lessons[2].steps[0];

const Harness = ({ step, start = {}, isOwn = false, onCompleted = () => {} }) => {
    const [answers, setAnswers] = useState(start);
    const [completed, setCompleted] = useState(false);
    const { ownerOf, tableValues, values } = earlierAnswers(step, answers, isOwn);
    const update = (id, change) =>
        setAnswers((all) => ({ ...all, [id]: { ...(all[id] || { answered: false }), ...change(all[id] || {}) } }));
    return (
        <IntlProvider locale="ja" messages={ja} onError={() => {}}>
            <LessonAnswer
                answer={{ answered: Boolean((answers[step.id] || {}).answered), values }}
                completed={completed}
                course={FULL_PRACTICE}
                nextLabel="next"
                step={step}
                tableValues={tableValues}
                onAnswer={(key, value) =>
                    update(ownerOf(key), (entry) => ({ values: { ...entry.values, [key]: value } }))
                }
                onAnswered={() => update(step.id, (entry) => ({ values: entry.values || {}, answered: true }))}
                onCompleted={() => {
                    setCompleted(true);
                    onCompleted();
                }}
                onNext={() => {}}
                onSetAnswers={(written) => update(step.id, () => ({ values: written }))}
            />
            <LessonProgramStub />
        </IntlProvider>
    );
};

const id = (name) => screen.getByTestId(`lesson-answer-${name}`);
const query = (name) => screen.queryByTestId(`lesson-answer-${name}`);
const field = (key) => id(`field-${key}`);
const blank = (name) => id(`blank-${name}`);
const change = (element, value) => fireEvent.change(element, { target: { value } });
const press = (name) => fireEvent.click(id(name));
const open = async (element) => {
    const utils = render(element);
    await screen.findByTestId('lesson-answer-check');
    return utils;
};

const CELLS = { '1-3': '8', '2-2': '2', '2-3': '2', '3-3': '8', '4-2': '3', '4-3': '3' };
const fill = (values) => Object.entries(values).forEach(([key, value]) => change(field(key), value));
const REASON = '回数は同じで、1 回に乗れる人数だけが増えるから';

describe('a table and a question, with no program (問 1)', () => {
    test('each field has its mark, and there is nothing to run', async () => {
        await open(<Harness step={TABLE} />);
        const marks = [...id('panel').querySelectorAll('input')].map((input) => input.getAttribute('aria-label')[0]);
        expect(marks.join('')).toBe('アイウエオカキ');
        expect(id('table')).toHaveTextContent('ア');
        expect(id('panel')).toHaveTextContent('人分');
        expect(id('line-1')).toHaveTextContent('# 第 1 回 エレベーターの回数');
        // 表は、ほかの問のプログラムから取るので、その行番号の印を、題材の文に付けない
        expect(id('program').querySelector('[data-marked="true"]')).toBeNull();
        expect(id('run')).toHaveAttribute('aria-disabled', 'true');
        expect(id('run')).toHaveAttribute('title', 'この問には、動かすプログラムがありません');
    });

    // 低い画面で余白を詰めるのは、点の付く問題だけ（lesson-answer.css）。公開したコースの見た目は変えない
    test('only the problems with points are packed on a low screen', async () => {
        const { unmount } = await open(<Harness step={TABLE} />);
        expect(id('panel')).toHaveAttribute('data-scored', 'true');
        unmount();
        await open(<Harness step={TRACE_TABLE.lessons[0].steps[0]} />);
        expect(id('panel')).toHaveAttribute('data-scored', 'false');
        // フォーカスの枠と、エディタへのフォーカスも、公開したコースでは前のまま
        expect(id('panel')).toHaveAttribute('data-shows-focus', 'false');
        expect(getLessonProgram().keepsFocus).toBe(false);
    });

    test('the empty fields are told by their marks', async () => {
        await open(<Harness step={TABLE} />);
        fill({ '1-3': '8', '2-2': '2' });
        press('check');
        expect(id('message')).toHaveTextContent('ウ・エ・オ・カ・キ が、まだ空いています');
        expect(field('2-3')).toHaveFocus();
        fill({ ...CELLS, キ: 'five' });
        press('check');
        expect(id('message')).toHaveTextContent('キ に、数を書いてください');
        expect(field('キ')).toHaveFocus();
    });

    test('a wrong cell: only the first, without the right value and without 1 行ずつ見る', async () => {
        await open(<Harness step={TABLE} />);
        fill({ ...CELLS, '2-3': '10', '4-2': '2', キ: '4' });
        press('check');
        expect(id('message')).toHaveTextContent('ウ で、初めてずれました');
        expect(id('message')).toHaveTextContent('書いた答えは 10 です。その前までは合っています。');
        expect(id('message')).not.toHaveTextContent('1 行ずつ見る');
        expect(field('2-3')).toHaveAttribute('aria-invalid', 'true');
        expect(field('キ')).toHaveAttribute('aria-invalid', 'false');
        expect(query('follow')).toBeNull();
        // 1 回答えても、動かすものは無い
        expect(id('run')).toHaveAttribute('aria-disabled', 'true');
        press('run');
        expect(query('console')).toBeNull();
    });

    test('the table is right and the question is not', async () => {
        await open(<Harness step={TABLE} />);
        fill({ ...CELLS, キ: '4' });
        press('check');
        expect(id('message')).toHaveTextContent('キ がちがいます');
        expect(id('message')).toHaveTextContent('表は合っています');
        expect(field('キ')).toHaveAttribute('aria-invalid', 'true');
    });

    test('all right, and the answers to copy', async () => {
        const onCompleted = jest.fn();
        await open(<Harness step={TABLE} onCompleted={onCompleted} />);
        fill({ ...CELLS, キ: '５人分' });
        press('check');
        expect(id('message')).toHaveTextContent('正解です');
        expect(onCompleted).toHaveBeenCalledTimes(1);
        expect(query('console')).toBeNull();
        press('again');
        expect(field('1-3')).toHaveFocus();
        press('reveal');
        expect(field('キ')).toHaveValue('5');
        expect(field('4-2')).toHaveValue('3');
        expect(runOnScreen).not.toHaveBeenCalled();
    });

    test('the cells which stay empty have no field and no words', async () => {
        await open(<Harness step={THIRD_TABLE} />);
        const cells = [...id('table').querySelectorAll('tbody tr')].pop().cells;
        expect([...cells].map(({ textContent }) => textContent)).toEqual(['6', '7', '', '']);
    });
});

describe('the table of 問 1 beside 問 2 and 問 3 (A4)', () => {
    const cellsOf = () =>
        [...id('table').querySelectorAll('tbody tr')].map((row) => [...row.cells].map((c) => c.textContent).join());

    test('with the answers in sight: the right table, whatever was written, under the words of the subject', async () => {
        await open(<Harness step={BLANK} start={{ [TABLE.id]: { values: { '1-3': '77' }, answered: true } }} />);
        expect(screen.getByRole('heading', { name: '問 1 の表' })).toBeInTheDocument();
        expect(cellsOf()).toEqual(['1,3,1,3', '2,5,1,8', '3,2,2,2', '4,6,2,8', '5,3,3,3']);
        expect(within(id('story')).getByText(BLANK.story[0])).toBeInTheDocument();
    });

    test('with the answers of the student: what was written, the rest empty, and it says so', async () => {
        await open(
            <Harness isOwn step={BLANK} start={{ [TABLE.id]: { values: { '1-3': '77' }, answered: true } }} />,
        );
        expect(screen.getByRole('heading', { name: '問 1 の表（あなたの答え）' })).toBeInTheDocument();
        expect(cellsOf()).toEqual(['1,3,1,3', '2,5,1,77', '3,2,,', '4,6,2,', '5,3,,']);
    });
});

describe('the carried blanks and questions (問 3)', () => {
    const choose = (values) => Object.entries(values).forEach(([name, value]) => change(blank(name), value));
    const OWN = { サ: EXTEND.key.サ, シ: EXTEND.key.シ, ス: EXTEND.key.ス };
    const checked = async () => {
        press('check');
        await screen.findByTestId('lesson-answer-message');
    };

    test('with the answers in sight: the carried ones are filled, the others are not', async () => {
        await open(<Harness step={EXTEND} />);
        const values = ['ク', 'ケ', 'コ', 'サ', 'シ', 'ス'].map((name) => blank(name).value);
        expect(values).toEqual([...Object.values(BLANK.key), '', '', '']);
        expect(query('again')).toBeNull();
        await checked();
        expect(id('message')).toHaveTextContent('サ・シ・ス・セ・ソ が、まだ空いています');
        expect(blank('サ')).toHaveFocus();
    });

    // 引き継いだ空欄は初めから入っているので、選んだあとも記号が要る（まちがいの文も、記号で知らせる）
    test.each([
        ['問 2', BLANK, { ク: BLANK.key.ク }],
        ['問 3', EXTEND, {}],
    ])('%s: a filled blank still shows its mark', async (_name, step, picks) => {
        await open(<Harness step={step} />);
        choose(picks);
        expect(blank('ク').selectedOptions[0]).toHaveTextContent(`ク ${BLANK.key.ク}`);
        expect(blank('ク')).toHaveValue(BLANK.key.ク);
    });

    test('all right', async () => {
        const onCompleted = jest.fn();
        await open(<Harness step={EXTEND} onCompleted={onCompleted} />);
        choose(OWN);
        fill({ セ: '10', ソ: REASON });
        await checked();
        expect(id('message')).toHaveTextContent('正解です');
        expect(onCompleted).toHaveBeenCalledTimes(1);
        expect(id('follow')).toBeInTheDocument();
        press('again');
        // 引き継いだ空欄は、正しい答えのまま。自分で選ぶ初めの欄へ移る
        expect([blank('ク').value, blank('サ').value, field('セ').value]).toEqual([BLANK.key.ク, '', '']);
        expect(blank('サ')).toHaveFocus();
    });

    test('only the questions are wrong', async () => {
        await open(<Harness step={EXTEND} />);
        choose(OWN);
        fill({ セ: '13', ソ: '回数が 1 回増えるから' });
        await checked();
        expect(id('message')).toHaveTextContent('セ・ソ がちがいます');
        expect(id('message')).toHaveTextContent('空欄は合っています');
        expect(field('セ')).toHaveAttribute('aria-invalid', 'true');
        expect(field('ソ')).toHaveAttribute('aria-invalid', 'true');
        expect(id('follow')).toBeInTheDocument();
    });

    test('a carried blank is wrong: told so, and it can be chosen again (D24)', async () => {
        await open(<Harness step={EXTEND} />);
        choose({ ...OWN, ク: 'Ninzu[i] > teiin' });
        fill({ セ: '13', ソ: REASON });
        await checked();
        expect(id('message')).toHaveTextContent('2 か所ちがいます');
        expect(id('message')).toHaveTextContent('前の問と同じ空欄（ク・ケ・コ）に、ちがうものがあります');
        expect(id('message')).toHaveTextContent('セ がちがいます');
        expect(id('message')).not.toHaveTextContent(BLANK.key.ク);
        choose({ ク: BLANK.key.ク });
        fill({ セ: '10' });
        await checked();
        expect(id('message')).toHaveTextContent('正解です');
    });

    test('the goal by chance is not right, and the words say why', async () => {
        await open(<Harness step={EXTEND} />);
        choose({ ...OWN, ク: 'notta > teiin', ケ: 'notta = Ninzu[i]' });
        fill({ セ: '10', ソ: REASON });
        await checked();
        expect(id('message')).toHaveTextContent('2 か所ちがいます');
        expect(id('message')).toHaveTextContent('たまたま合っただけです');
    });

    test('see the answers', async () => {
        await open(<Harness step={EXTEND} />);
        press('reveal');
        await waitFor(() => expect(field('ソ')).toHaveValue(REASON));
        expect(field('セ')).toHaveValue('10');
        expect(blank('ス')).toHaveValue('teiin');
    });

    describe('with the answers of the student (A5)', () => {
        const start = { [BLANK.id]: { values: { ク: 'notta > teiin' }, answered: true } };

        test('has what was chosen in 問 2, and the rest is empty', async () => {
            await open(<Harness isOwn start={start} step={EXTEND} />);
            expect(['ク', 'ケ', 'コ'].map((name) => blank(name).value)).toEqual(['notta > teiin', '', '']);
        });

        // 正しい選択肢だけを替えても、画面は 1 文字も変わらない（並び・属性・ツールチップ・読み上げの名前に印が無い）
        test('nothing on the screen tells which choice is right', async () => {
            const htmlWith = async (step) => {
                const { container, unmount } = await open(<Harness isOwn start={start} step={step} />);
                const html = container.innerHTML;
                unmount();
                return html;
            };
            const other = Object.fromEntries(
                Object.entries(EXTEND.key).map(([name, right]) => [
                    name,
                    EXTEND.blanks[name].find((option) => option !== right),
                ]),
            );
            // 差し替えたキーのプログラムは yoi に数が入らないので、セのキーボードの種類（inputmode）だけは比べない
            const withoutIds = (html) => html.replace(/:r\w+:| inputmode="\w+"/g, '');
            expect(withoutIds(await htmlWith({ ...EXTEND, key: other }))).toBe(withoutIds(await htmlWith(EXTEND)));
        });
    });
});
