/* eslint-env jest */
// 答えを書く問題の、時間の帯の図（表のすぐ下・書いた値で描く・読み上げの名前・正しい値を出さない）。
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import React, { useState } from 'react';
import { IntlProvider } from 'react-intl';
import LessonAnswer from '../../../src/components/lesson-answer/lesson-answer.jsx';
import { publishLessonProgram } from '../../../src/lib/lessons/answer-problems/lesson-program';
import { TIME_MODEL } from '../../../src/lib/lessons/answer-problems/time-model';
import { ja } from '../../../src/lib/lessons/lessons.locale';
import LessonProgramStub from '../../helpers/lesson-program-stub.jsx';
import '../../helpers/performance-marks';

const [TABLE, BLANK, EDIT] = TIME_MODEL.lessons[0].steps;
const RIGHT = { '1-2': '10', '1-3': '15', '2-2': '15', '2-3': '23', '3-2': '25', '3-3': '31' };

const Harness = ({ step }) => {
    const [completed, setCompleted] = useState(false);
    const [answer, setAnswer] = useState({ values: {}, answered: false });
    return (
        <IntlProvider locale="ja" messages={ja} onError={() => {}}>
            <LessonAnswer
                answer={answer}
                completed={completed}
                course={TIME_MODEL}
                nextLabel="next"
                step={step}
                onAnswer={(key, value) => setAnswer((a) => ({ ...a, values: { ...a.values, [key]: value } }))}
                onAnswered={() => setAnswer((a) => ({ ...a, answered: true }))}
                onCompleted={() => setCompleted(true)}
                onNext={() => {}}
                onSetAnswers={(values) => setAnswer((a) => ({ ...a, values }))}
            />
            <LessonProgramStub />
        </IntlProvider>
    );
};
afterEach(() => publishLessonProgram(null));

const id = (name) => screen.getByTestId(`lesson-answer-${name}`);
const open = async (step) => {
    render(<Harness step={step} />);
    await screen.findByTestId('lesson-answer-check');
};
const write = (values) =>
    Object.entries(values).forEach(([key, value]) => fireEvent.change(id(`field-${key}`), { target: { value } }));
const bars = () => within(id('bands')).queryAllByTestId('lesson-answer-band');
const labels = () => bars().map((bar) => bar.textContent);
const waits = () => within(id('bands')).queryAllByTestId('lesson-answer-band-wait');
const ALL = ['0〜10', '10〜15', '15〜23', '25〜31'];

test('it is right under the table and says what its colours mean', async () => {
    await open(TABLE);
    expect(id('table').compareDocumentPosition(id('bands'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(id('bands').compareDocumentPosition(id('check'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(id('bands')).toHaveTextContent(/色の帯 = 使っている時間\s点線 = 待っている時間/);
});

test('it follows what is written, at once', async () => {
    await open(TABLE);
    expect(labels()).toEqual(['0〜10']);
    write({ '1-2': '10', '1-3': '15' });
    expect(labels()).toEqual(['0〜10', '10〜15']);
    expect(waits()).toHaveLength(1);
    write({ '1-3': '18' });
    expect(labels()).toEqual(['0〜10', '10〜18']);
    write({ '1-3': '1' });
    expect(labels()).toEqual(['0〜10']);
    expect(waits()).toHaveLength(0);
});

test('its name says the same as the picture', async () => {
    await open(TABLE);
    write({ '1-2': '10', '1-3': '15' });
    const name = screen.getByRole('img', { name: /時間の帯の図/ }).getAttribute('aria-label');
    expect(name).toContain('1 人め: 0 分に来た。0 分から 10 分まで使っている');
    expect(name).toContain('2 人め: 3 分に来た。3 分から 10 分まで待っている。10 分から 15 分まで使っている');
    expect(name).toContain('3 人め: まだ帯が無い');
});

test('the right values are nowhere in it before they are written, also after a wrong answer', async () => {
    await open(TABLE);
    const hides = () => {
        // 目盛りの数は、書いた値によらない
        const { outerHTML } = id('bands');
        ['15 分', '23', '31', '〜15', '〜23', '〜31'].forEach((value) => expect(outerHTML).not.toContain(value));
    };
    hides();
    write({ '1-2': '10', '1-3': '16', '2-2': '16', '2-3': '24', '3-2': '25', '3-3': '32' });
    fireEvent.click(id('check'));
    expect(id('message')).toHaveTextContent('初めてずれました');
    hides();
});

test('all the bands are there after the answer is seen, and go away to solve it again', async () => {
    await open(TABLE);
    fireEvent.click(id('reveal'));
    expect(labels()).toEqual(ALL);
    fireEvent.click(id('again'));
    expect(labels()).toEqual(['0〜10']);
    write(RIGHT);
    expect(labels()).toEqual(ALL);
    fireEvent.click(id('check'));
    expect(id('message')).toHaveTextContent('正解です');
    expect(labels()).toEqual(ALL);
});

test('the next problem shows the table and the figure filled in, and stays so when a blank is chosen (A6)', async () => {
    await open(BLANK);
    expect(id('table').compareDocumentPosition(id('bands'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(labels()).toEqual(ALL);
    expect(waits()).toHaveLength(2);
    fireEvent.change(document.querySelector('[data-field="ア"]'), { target: { value: 'hajime' } });
    expect(labels()).toEqual(ALL);
});

test('the problem of the other day has no figure', async () => {
    await open(EDIT);
    expect(screen.queryByTestId('lesson-answer-bands')).toBeNull();
});
