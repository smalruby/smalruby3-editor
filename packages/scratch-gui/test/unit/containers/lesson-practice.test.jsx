/* eslint-env jest */
// 通し練習の流れ: 解き方を選ぶ → 時間を計って解く → 結果。画面に正しい答えを出さないことも見る。
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import PracticeStart from '../../../src/components/lesson-answer/practice-start.jsx';
import LessonAnswer from '../../../src/containers/lesson-answer.jsx';
import analytics from '../../../src/lib/analytics';
import { FULL_PRACTICE } from '../../../src/lib/lessons/answer-problems/full-practice';
import { getLessonProgram } from '../../../src/lib/lessons/answer-problems/lesson-program';
import { clearPracticeRecords, finishAttempt } from '../../../src/lib/lessons/answer-problems/practice-store';
import { en, ja, jaHira } from '../../../src/lib/lessons/lessons.locale';
import alerts from '../../../src/reducers/alerts';
import answerProblem from '../../../src/reducers/answer-problem';
import editorTab from '../../../src/reducers/editor-tab';
import lessonMode, { openChallenge } from '../../../src/reducers/lesson-mode';
import lessonPractice, { addPracticeTime } from '../../../src/reducers/lesson-practice';
import smalrubyConsole from '../../../src/reducers/smalruby-console';
import studuinoMode from '../../../src/reducers/studuino-mode';
import LessonProgramStub from '../../helpers/lesson-program-stub.jsx';
import '../../helpers/performance-marks';

jest.mock('../../../src/lib/analytics', () => ({ __esModule: true, default: { event: jest.fn() } }));

const MINUTE = 60 * 1000;
const [TABLE, BLANK, EXTEND] = FULL_PRACTICE.lessons[0].steps;
const CELLS = { '1-3': '8', '2-2': '2', '2-3': '2', '3-3': '8', '4-2': '3', '4-3': '3', キ: '5' };
const REASON = EXTEND.questions[1].answer;

const id = (name) => screen.queryByTestId(`lesson-answer-${name}`);
const at = (name) => screen.queryByTestId(`lesson-practice-${name}`);
const press = (name) => fireEvent.click(at(name));
const change = (element, value) => fireEvent.change(element, { target: { value } });

const setup = async (challengeId = TABLE.id) => {
    const vm = { runtime: new EventEmitter(), stopAll: jest.fn() };
    const store = createStore(
        combineReducers({
            scratchGui: combineReducers({
                alerts,
                answerProblem,
                editorTab,
                lessonMode,
                lessonPractice,
                classroom: (s = {}) => s,
                modals: (s = {}) => s,
                smalrubyConsole,
                studuinoMode,
                vm: (s = vm) => s,
            }),
        }),
    );
    const utils = render(
        <Provider store={store}>
            <IntlProvider locale="ja" messages={ja} onError={() => {}}>
                <LessonAnswer />
                <LessonProgramStub />
            </IntlProvider>
        </Provider>,
    );
    const state = () => store.getState().scratchGui;
    // 課題バーの側（lesson-mode.jsx）が、新しい作品を作ってから開く
    const open = (next) =>
        act(() => {
            store.dispatch(openChallenge(next));
        });
    const openPending = () => open(state().lessonMode.pendingChallengeId);
    open(challengeId);
    return { ...utils, open, openPending, state, store };
};
const startTimed = async () => {
    const opened = await setup();
    press('timed');
    await screen.findByTestId('lesson-answer-field-キ');
    return opened;
};
const goTo = async (opened, number, field) => {
    press(`question-${number}`);
    opened.openPending();
    await screen.findByTestId(`lesson-answer-${field}`);
    if (number === 3) await screen.findByTestId('lesson-practice-finish');
};
const fillTable = (values = CELLS) =>
    Object.entries(values).forEach(([key, value]) => change(id(`field-${key}`), value));
const fillBlanks = (values) => Object.entries(values).forEach(([name, value]) => change(id(`blank-${name}`), value));
const finish = async () => {
    press('finish');
    await act(async () => {});
};

beforeEach(() => {
    window.localStorage.clear();
    clearPracticeRecords('');
    analytics.event.mockClear();
});

// キーボードで解く人のために、画面が替わるたびに右の列へフォーカスを移し、その枠を見せる
test('the focus is on the right column, with its frame, in every screen; the editor does not take it', async () => {
    const onColumn = (name) => {
        const panel = screen.getByTestId(name);
        expect(panel).toHaveFocus();
        expect(panel).toHaveAttribute('data-shows-focus', 'true');
        expect(getLessonProgram().keepsFocus).toBe(true);
    };
    const opened = await setup();
    onColumn('lesson-practice-start');
    press('timed');
    await screen.findByTestId('lesson-answer-field-キ');
    onColumn('lesson-practice-panel');
    await goTo(opened, 3, 'blank-サ');
    onColumn('lesson-practice-panel');
    wait(0);
    await finish();
    expect(at('notice')).toHaveFocus();
    wait(1100);
    await finish();
    onColumn('lesson-practice-result');
    wait(1100);
    press('review-2');
    opened.openPending();
    await screen.findByTestId('lesson-answer-check');
    onColumn('lesson-answer-panel');
});

describe('choosing how to solve', () => {
    test.each([
        ['ja', ja, 'めやすは 15 分です。共通テストの第 3 問と同じ、25 点の形です。'],
        ['ja-Hira', jaHira, 'めやすは 15 ふんです。きょうつうテストのだい 3 もんとおなじ、25 てんのかたちです。'],
        ['en', en, 'Aim for about 15 minutes. It has the form of question 3 of the Common Test, with 25 points.'],
    ])('tells what it is in the language of the screen: %s', (locale, messages, words) => {
        render(
            <IntlProvider locale={locale.slice(0, 2)} messages={messages} onError={() => {}}>
                <PracticeStart
                    canKeep
                    course={FULL_PRACTICE}
                    lesson={FULL_PRACTICE.lessons[0]}
                    onOpen={() => {}}
                    onTimed={() => {}}
                />
            </IntlProvider>,
        );
        expect(at('start')).toHaveTextContent(words);
    });

    test.each([TABLE.id, BLANK.id, EXTEND.id])(
        'comes first from %s, with only the story in the editor',
        async (at1) => {
            await setup(at1);
            expect(at('start')).toHaveTextContent('問 1〜3 で 25 点、めやすは 15 分です。');
            expect(getLessonProgram()).toMatchObject({ blanks: null, canRun: false, program: TABLE.src });
            expect(id('panel')).toBeNull();
        },
    );

    test('with the answers: starts from the question which was opened, and goes on without asking', async () => {
        const opened = await setup(BLANK.id);
        press('open');
        expect(await screen.findByTestId('lesson-answer-check')).toBeInTheDocument();
        expect(id('blank-ク')).toHaveValue('');
        opened.open(EXTEND.id);
        expect(await screen.findByTestId('lesson-answer-blank-サ')).toBeInTheDocument();
        // 引き継いだ空欄には、正しい答えが入る
        expect(id('blank-ク')).toHaveValue(BLANK.key.ク);
    });

    test('with the time: goes to the first question', async () => {
        const opened = await setup(EXTEND.id);
        press('timed');
        expect(opened.state().lessonMode.pendingChallengeId).toBe(TABLE.id);
        opened.openPending();
        expect(await screen.findByTestId('lesson-practice-time')).toHaveTextContent('1 分より短い');
    });
});

describe('solving with the time', () => {
    test('has no way to check, to see the answer, nor to run', async () => {
        const opened = await startTimed();
        for (const [number, field] of [
            [1, 'field-キ'],
            [2, 'blank-ク'],
            [3, 'blank-サ'],
        ]) {
            await goTo(opened, number, field);
            ['check', 'reveal', 'again', 'next', 'follow', 'console'].forEach((name) => expect(id(name)).toBeNull());
            expect(getLessonProgram()).toMatchObject({ canRun: false, follow: null, stopsRunning: true });
            expect(at('finish') !== null).toBe(number === 3);
        }
    });

    test('the second question shows what was written, and nowhere the right answer', async () => {
        const opened = await startTimed();
        change(id('field-1-3'), '7');
        await goTo(opened, 2, 'blank-ク');
        const cells = [...id('table').querySelectorAll('tbody tr')].map((row) =>
            [...row.children].map((cell) => cell.textContent),
        );
        expect(cells[1][3]).toBe('7');
        expect([cells[2][2], cells[2][3], cells[3][3], cells[4][2], cells[4][3]]).toEqual(['', '', '', '', '']);
        expect(at('panel')).toHaveTextContent('（あなたの答え）');
    });

    test('a carried blank chosen again in the third question changes the second', async () => {
        const opened = await startTimed();
        await goTo(opened, 2, 'blank-ク');
        change(id('blank-ク'), 'notta > teiin');
        await goTo(opened, 3, 'blank-サ');
        expect(id('blank-ク')).toHaveValue('notta > teiin');
        change(id('blank-ク'), BLANK.key.ク);
        await goTo(opened, 2, 'blank-ク');
        expect(id('blank-ク')).toHaveValue(BLANK.key.ク);
    });

    test('the time is told in minutes, and that it is over from the 16th, read aloud once', async () => {
        const { store } = await startTimed();
        const add = (ms) => act(() => void store.dispatch(addPracticeTime(ms)));
        add(15 * MINUTE);
        expect(at('time')).toHaveTextContent('15 分たちました');
        expect(at('time')).not.toHaveTextContent('こえました');
        expect(at('live')).toBeEmptyDOMElement();
        add(MINUTE);
        expect(at('time')).toHaveTextContent('16 分たちました');
        expect(at('time')).toHaveTextContent('めやすをこえました');
        const told = at('live').textContent;
        add(MINUTE);
        expect(at('live')).toHaveTextContent(told);
        expect(id('field-キ')).toBeEnabled();
    });

    test('the time goes on while the lesson is shown, and stops when it is not', async () => {
        jest.useFakeTimers({ doNotFake: ['setImmediate', 'queueMicrotask'] });
        try {
            const { state, unmount } = await setup();
            press('timed');
            act(() => void jest.advanceTimersByTime(61 * 1000));
            expect(state().lessonPractice.ms).toBeGreaterThanOrEqual(60 * 1000);
            unmount();
            const { ms } = state().lessonPractice;
            jest.advanceTimersByTime(MINUTE);
            expect(state().lessonPractice.ms).toBe(ms);
        } finally {
            jest.useRealTimers();
        }
    });
});

let now;
const wait = (ms) => {
    const next = Date.now() + ms;
    now.mockImplementation(() => next);
};
beforeEach(() => {
    now = jest.spyOn(Date, 'now');
});
afterEach(() => now.mockRestore());

describe('finishing', () => {
    test('tells the fields without an answer once, and a second press within a second does nothing', async () => {
        const opened = await startTimed();
        fillTable({ ...CELLS, キ: '' });
        await goTo(opened, 3, 'blank-サ');
        wait(0);
        await finish();
        expect(at('notice')).toHaveTextContent('問 1: キ');
        expect(at('notice')).toHaveTextContent('問 2: ク・ケ・コ');
        expect(at('notice')).toHaveTextContent('問 3: サ・シ・ス・セ・ソ');
        wait(900);
        await finish();
        expect(at('result')).toBeNull();
        wait(200);
        await finish();
        expect(at('result')).toBeInTheDocument();
    });

    test('everything right: 25 points, no table and no lesson to look at, and all three are done', async () => {
        const opened = await startTimed();
        fillTable();
        await goTo(opened, 2, 'blank-ク');
        fillBlanks(BLANK.key);
        await goTo(opened, 3, 'blank-サ');
        const { サ, シ, ス } = EXTEND.key;
        fillBlanks({ サ, シ, ス });
        fillTable({ セ: '10', ソ: REASON });
        await finish();
        expect(at('score')).toHaveTextContent('25 / 25 点');
        expect(at('result').querySelector('table')).toBeNull();
        expect(at('result')).not.toHaveTextContent('似た形');
        expect(Object.keys(opened.state().lessonMode.progress.challenges)).toEqual(
            expect.arrayContaining([TABLE.id, BLANK.id, EXTEND.id]),
        );
        // 一度にできたことを、計測と「課題クリア！」が分かるように残す
        expect(opened.state().lessonMode).toMatchObject({
            justCompletedId: EXTEND.id,
            justCompletedWith: [
                { id: TABLE.id, isNew: true },
                { id: BLANK.id, isNew: true },
            ],
        });
        expect(analytics.event).not.toHaveBeenCalled();
    });

    test('the wrong ones are shown with the right answer and a lesson of the same form, and nothing can be changed', async () => {
        const opened = await startTimed();
        fillTable({ ...CELLS, '1-3': '7', '2-2': '' });
        await goTo(opened, 2, 'blank-ク');
        fillBlanks({ ...BLANK.key, ク: 'notta > teiin' });
        await goTo(opened, 3, 'blank-サ');
        wait(0);
        await finish();
        wait(1100);
        await finish();
        const rows = (number) =>
            [...at(`part-${number}`).querySelectorAll('tbody tr')].map((row) =>
                [...row.children].map((cell) => cell.textContent),
            );
        expect(rows(1)).toEqual([
            ['ア', '7', '8'],
            ['イ', '答えていません', '2'],
        ]);
        expect(rows(2)).toEqual([['ク', 'notta > teiin', BLANK.key.ク]]);
        expect(rows(3)).toHaveLength(5);
        expect(at('part-1')).toHaveTextContent('5 / 7 点');
        expect(at('part-1')).toHaveTextContent('似た形: コース 1「表で追う」の「水そうがいっぱいになるまで」');
        expect(at('result').querySelector('a')).toBeNull();
        expect(id('blank-ク')).toHaveValue('notta > teiin');
        expect(id('blank-ク')).toBeDisabled();
        expect(getLessonProgram()).toMatchObject({ canRun: false, isLocked: true, stopsRunning: true });
        expect(at('question-1')).toBeNull();
    });

    test('solving again goes back to the choice, not within the first second', async () => {
        const opened = await startTimed();
        await goTo(opened, 3, 'blank-サ');
        wait(0);
        await finish();
        wait(1100);
        await finish();
        press('again');
        expect(opened.state().lessonMode.pendingChallengeId).toBeNull();
        wait(1100);
        press('again');
        expect(opened.state().lessonMode.pendingChallengeId).toBe(TABLE.id);
        opened.openPending();
        expect(at('start')).toBeInTheDocument();
        press('timed');
        expect(await screen.findByTestId('lesson-answer-field-1-3')).toHaveValue('');
    });
});

// 空の所があっても終える（2 回めの［解き終わる］）
const finishWithEmpty = async () => {
    wait(0);
    await finish();
    wait(1100);
    await finish();
    wait(1100);
};

describe('looking at a question again', () => {
    const answered = async () => {
        const opened = await startTimed();
        fillTable({ ...CELLS, '1-3': '7', '2-2': '' });
        await goTo(opened, 2, 'blank-ク');
        fillBlanks({ ...BLANK.key, ク: 'notta > teiin' });
        await goTo(opened, 3, 'blank-サ');
        await finishWithEmpty();
        return opened;
    };
    const review = async (opened, number, field) => {
        press(`review-${number}`);
        if (number !== 3) opened.openPending();
        await screen.findByTestId(`lesson-answer-${field}`);
    };
    const back = (opened) => {
        fireEvent.click(id('next'));
        if (opened.state().lessonMode.pendingChallengeId) opened.openPending();
    };

    test('the first question: checked and shown as usual; the points stay, and it starts from the answers of the time', async () => {
        const opened = await answered();
        const before = at('result').textContent;
        await review(opened, 1, 'field-キ');
        expect(id('field-1-3')).toHaveValue('7');
        expect(id('field-2-2')).toHaveValue('');
        expect(id('next')).toHaveTextContent('結果に戻る');
        fireEvent.click(id('check'));
        expect(id('message')).toHaveTextContent('まだ空いています');
        fireEvent.click(id('reveal'));
        await act(async () => {});
        expect(id('field-1-3')).toHaveValue('8');
        back(opened);
        expect(at('result').textContent).toBe(before);
        expect(opened.state().lessonMode.challengeId).toBe(EXTEND.id);
        wait(1100);
        await review(opened, 1, 'field-キ');
        expect(id('field-1-3')).toHaveValue('7');
        expect(analytics.event).not.toHaveBeenCalled();
    });

    test('the second question: the table and the blanks are the own ones, and it can be run line by line', async () => {
        const opened = await answered();
        await review(opened, 2, 'check');
        expect(id('blank-ク')).toHaveValue('notta > teiin');
        expect(id('blank-ク')).toBeEnabled();
        expect(id('panel')).toHaveTextContent('（あなたの答え）');
        expect(id('table')).not.toHaveTextContent('（あなたの答え）8');
        fireEvent.click(id('check'));
        expect(await screen.findByTestId('lesson-answer-follow')).toBeInTheDocument();
        expect(getLessonProgram()).toMatchObject({ canRun: true });
    });

    test('the third question: the carried blank is the own one, and can be chosen again', async () => {
        const opened = await answered();
        await review(opened, 3, 'check');
        expect(opened.state().lessonMode.pendingChallengeId).toBeNull();
        expect(id('blank-ク')).toHaveValue('notta > teiin');
        change(id('blank-ク'), BLANK.key.ク);
        expect(id('blank-ク')).toHaveValue(BLANK.key.ク);
        back(opened);
        expect(at('part-2')).toHaveTextContent('notta > teiin');
    });

    test('only for a question with something wrong', async () => {
        const opened = await startTimed();
        fillTable();
        await goTo(opened, 2, 'blank-ク');
        fillBlanks(BLANK.key);
        await goTo(opened, 3, 'blank-サ');
        await finishWithEmpty();
        expect(at('review-1')).toBeNull();
        expect(at('review-2')).toBeNull();
        expect(at('review-3')).toHaveTextContent('問 3 を見直す');
    });
});

describe('the points which were kept', () => {
    const [first, , third] = FULL_PRACTICE.lessons;
    const LAST = third.steps[2];
    const keep = (lessonId, total) =>
        finishAttempt({
            lessonId,
            mode: 'result',
            at: findLesson(lessonId).steps[2].id,
            answers: {},
            ms: 0,
            startedAt: '2026-12-01T01:00:00.000Z',
            finishedAt: '2026-12-01T01:10:00.000Z',
            result: { total, max: 25, parts: [] },
        });
    const findLesson = (lessonId) => FULL_PRACTICE.lessons.find((lesson) => lesson.id === lessonId);
    // 第 3 回を、全部空で終える（0 点）
    const finishThird = async () => {
        const opened = await setup(third.steps[0].id);
        press('timed');
        await screen.findByTestId('lesson-answer-field-1-3');
        press('question-3');
        opened.openPending();
        await screen.findByTestId('lesson-practice-finish');
        await finishWithEmpty();
        return opened;
    };

    test('the first round is set beside the third, with the days; nothing is said when it went down', async () => {
        keep(first.id, 21);
        await finishThird();
        expect(at('compare')).toHaveTextContent('第 1 回とくらべる');
        expect(at('compare-1')).toHaveTextContent('21 点');
        expect(at('compare-1')).toHaveTextContent('2026/12/1');
        expect(at('compare-3')).toHaveTextContent('0 点');
        expect(at('compare')).not.toHaveTextContent('伸びました');
        expect(at('compare')).not.toHaveTextContent('下が');
        expect(at('not-kept')).toBeNull();
    });

    test('the second time: the points of the first time are compared, and it says so', async () => {
        keep(first.id, 21);
        keep(third.id, 24);
        await finishThird();
        expect(at('score')).toHaveTextContent('0 / 25 点');
        expect(at('compare-3')).toHaveTextContent('24 点');
        expect(at('compare')).toHaveTextContent('3 点伸びました。');
        expect(at('compare')).toHaveTextContent('くらべるのは、初めて解いたときの点です。');
    });

    test('there is nothing beside it without the first round', async () => {
        await finishThird();
        expect(at('compare')).toBeNull();
    });

    test('a browser which keeps nothing tells it at the start and at the end, and can be used to the end', async () => {
        const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('QuotaExceededError');
        });
        try {
            keep(first.id, 21);
            await setup(LAST.id);
            expect(at('cannot-keep')).toHaveTextContent('ページを開き直すと、途中の答えと点が消えます');
            document.body.innerHTML = '';
            await finishThird();
            expect(at('not-kept')).toHaveTextContent('点を残せませんでした');
            expect(at('compare-1')).toHaveTextContent('21 点');
        } finally {
            set.mockRestore();
        }
    });

    test('a usual browser does not say it', async () => {
        await setup();
        expect(at('cannot-keep')).toBeNull();
    });
});
