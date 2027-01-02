/* eslint-env jest */
// 答えを書く問題の画面を、開いているチャレンジ・記録とつなぐコンテナ。
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import LessonAnswer from '../../../src/containers/lesson-answer.jsx';
import analytics from '../../../src/lib/analytics';
import { getLessonProgram } from '../../../src/lib/lessons/answer-problems/lesson-program';
import { activateTabUnlessInLesson } from '../../../src/lib/lessons/answer-problems/lesson-tab-lock';
import { findChallenge } from '../../../src/lib/lessons/courses';
import { hintStepTitle } from '../../../src/lib/lessons/hint-text';
import { ja } from '../../../src/lib/lessons/lessons.locale';
import alerts from '../../../src/reducers/alerts';
import answerProblem from '../../../src/reducers/answer-problem';
import editorTab, {
    BLOCKS_TAB_INDEX,
    JAPANESE_TAB_INDEX,
    RUBY_TAB_INDEX,
    activateTab,
} from '../../../src/reducers/editor-tab';
import lessonMode, {
    clearProgress,
    closeLesson,
    getCurrentHint,
    nextHint,
    openChallenge,
    showHint,
    startChallenge,
} from '../../../src/reducers/lesson-mode';
import smalrubyConsole, { addSmalrubyConsoleLine } from '../../../src/reducers/smalruby-console';
import studuinoMode, { setStuduinoModeSettings } from '../../../src/reducers/studuino-mode';
import LessonProgramStub from '../../helpers/lesson-program-stub.jsx';
import '../../helpers/performance-marks';

jest.mock('../../../src/lib/analytics', () => ({ __esModule: true, default: { event: jest.fn() } }));

/** 右の列の欄の部品 */
const id = (name) => screen.queryByTestId(`lesson-answer-${name}`);

const setup = async (challengeId, options = null, classroom = {}, props = {}) => {
    const vm = { runtime: new EventEmitter(), stopAll: jest.fn() };
    const store = createStore(
        combineReducers({
            scratchGui: combineReducers({
                alerts,
                answerProblem,
                editorTab,
                lessonMode,
                classroom: (s = classroom) => s,
                modals: (s = {}) => s,
                smalrubyConsole,
                studuinoMode,
                vm: (s = vm) => s,
            }),
        }),
    );
    store.dispatch(addSmalrubyConsoleLine('前の作品の表示'));
    if (options) store.dispatch(startChallenge(challengeId, options));
    store.dispatch(openChallenge(challengeId));
    const utils = render(
        <Provider store={store}>
            <IntlProvider locale="ja" messages={ja} onError={() => {}}>
                <LessonAnswer {...props}>
                    <aside data-testid="column" />
                </LessonAnswer>
                <LessonProgramStub />
            </IntlProvider>
        </Provider>,
    );
    // 問題のプログラムを動かし終わる（答えを書ける）まで待つ
    if (id('panel')) await screen.findByTestId('lesson-answer-check');
    return { store, vm, state: () => store.getState().scratchGui, ...utils };
};

beforeEach(() => {
    window.localStorage.clear();
    analytics.event.mockClear();
});

test('takes the right column only while an answer problem is open, and tells the editor its program', async () => {
    const { store } = await setup('trace-table-l1-table');
    expect(id('panel')).toHaveFocus();
    expect(screen.getByTestId('column')).not.toBeVisible();
    expect(getLessonProgram()).toMatchObject({ canRun: false, isEditable: false });
    act(() => {
        store.dispatch(closeLesson());
    });
    expect(id('panel')).toBeNull();
    expect(screen.getByTestId('column')).toBeVisible();
    expect(getLessonProgram()).toBeNull();
});

test('keeps the Japanese tab open, also when another tab is asked for after it starts', async () => {
    const { state, store } = await setup('trace-table-l1-table');
    expect(state().editorTab.activeTabIndex).toBe(JAPANESE_TAB_INDEX);
    act(() => {
        store.dispatch(activateTab(BLOCKS_TAB_INDEX));
    });
    expect(state().editorTab.activeTabIndex).toBe(JAPANESE_TAB_INDEX);
    act(() => {
        store.dispatch(closeLesson());
    });
    act(() => {
        store.dispatch(activateTab(BLOCKS_TAB_INDEX));
    });
    expect(state().editorTab.activeTabIndex).toBe(BLOCKS_TAB_INDEX);
});

test('does not bring the Japanese tab back in the Studuino mode, which leaves it (the two would take turns forever)', async () => {
    const { state, store } = await setup('trace-table-l1-table');
    act(() => {
        store.dispatch(setStuduinoModeSettings({ mode: 'studuino' }));
        store.dispatch(activateTab(BLOCKS_TAB_INDEX));
    });
    expect(state().editorTab.activeTabIndex).toBe(BLOCKS_TAB_INDEX);
});

test('is not shown for the other challenges', async () => {
    await setup('blocks-l1-click-say');
    expect(id('panel')).toBeNull();
    expect(screen.getByTestId('column')).toBeVisible();
    expect(getLessonProgram()).toBeNull();
});

test('seeing the answer records the challenge as done, and next starts the next challenge', async () => {
    const { state } = await setup('trace-table-l1-table');
    fireEvent.click(id('reveal'));
    expect(state().lessonMode.progress.challenges).toHaveProperty('trace-table-l1-table');
    expect(state().answerProblem['trace-table-l1-table'].answered).toBe(true);
    expect(id('next')).toHaveTextContent('次のチャレンジ');
    fireEvent.click(id('next'));
    expect(state().lessonMode.pendingChallengeId).toBe('trace-table-l1-count');
});

// 書きかえは、答えのプログラムを書いて動かすと「できた」になる
const solveEdit = async (challengeId) => {
    const { answer } = findChallenge(challengeId).challenge.answerProblem.step;
    fireEvent.change(id('editor'), { target: { value: answer } });
    fireEvent.click(id('check'));
    await waitFor(() => expect(id('next')).toBeInTheDocument());
};

test('the last challenge of a lesson goes to the next lesson, the last of the course to the library', async () => {
    const first = await setup('trace-table-l1-edit');
    await solveEdit('trace-table-l1-edit');
    expect(id('next')).toHaveTextContent('次のレッスン');
    first.unmount();
    await setup('array-index-l3-edit');
    await solveEdit('array-index-l3-edit');
    expect(id('next')).toHaveTextContent('ほかのチャレンジへ');
});

test('after the records are cleared, nothing of the person before is left and the challenge can be done again', async () => {
    const { store, state } = await setup('trace-table-l1-table');
    fireEvent.click(id('reveal'));
    act(() => {
        store.dispatch(clearProgress());
    });
    expect(id('message')).toBeNull();
    expect(id('follow')).toBeNull();
    expect(await screen.findByTestId('lesson-answer-field-1-1')).toHaveValue('');
    fireEvent.click(id('reveal'));
    expect(state().lessonMode.progress.challenges).toHaveProperty('trace-table-l1-table');
    expect(id('next')).toBeInTheDocument();
});

test('opening another project ends the lesson, so the project is not hidden under the screen', async () => {
    const { state, store, vm } = await setup('trace-table-l1-table');
    // 次のチャレンジを始めるときの新しい作品では、閉じない
    act(() => {
        store.dispatch(startChallenge('trace-table-l1-count'));
    });
    act(() => {
        vm.runtime.emit('PROJECT_LOADED');
    });
    expect(id('panel')).toBeInTheDocument();
    act(() => {
        store.dispatch(openChallenge('trace-table-l1-count'));
    });
    act(() => {
        vm.runtime.emit('PROJECT_LOADED');
    });
    expect(id('panel')).toBeNull();
    expect(state().lessonMode.challengeId).toBeNull();
});

test('what is written stays while the page is open, after going to another challenge and back', async () => {
    const { store } = await setup('trace-table-l1-edit');
    fireEvent.change(id('editor'), { target: { value: 'a = 1' } });
    act(() => {
        store.dispatch(openChallenge('trace-table-l1-table'));
    });
    expect(id('editor')).toBeNull();
    act(() => {
        store.dispatch(openChallenge('trace-table-l1-edit'));
    });
    expect(id('editor')).toHaveValue('a = 1');
    expect(await screen.findByTestId('lesson-answer-reveal')).toBeInTheDocument();
});

test('the 3 hints of a program to write are read one by one, and only after they are asked for', async () => {
    const { store } = await setup('trace-table-l1-edit');
    const hint = () => getCurrentHint(store.getState());
    expect(hint()).toMatchObject({ visible: false, count: 3, index: 0, lastResort: false });
    store.dispatch(showHint());
    expect(hint()).toMatchObject({ visible: true });
    expect(hintStepTitle(hint().step)).toMatch(/^左のプログラムを書きかえる問題です。/);
    store.dispatch(nextHint());
    store.dispatch(nextHint());
    expect(hintStepTitle(hint().step)).toBe('(04) 行目の先頭で Tab キーを 1 回押します。');
});

test('the console starts empty, and what runs stops when the challenge changes or the lesson ends', async () => {
    const { state, store, vm } = await setup('trace-table-l1-table');
    const printed = () => state().smalrubyConsole.lines.map(({ text }) => text);
    expect(printed()).toEqual([]);
    act(() => {
        store.dispatch(addSmalrubyConsoleLine('合計150円'));
    });
    expect(vm.stopAll).not.toHaveBeenCalled();
    act(() => {
        store.dispatch(openChallenge('trace-table-l1-count'));
    });
    expect(printed()).toEqual([]);
    expect(vm.stopAll).toHaveBeenCalledTimes(1);
    act(() => {
        store.dispatch(addSmalrubyConsoleLine('合計150円'));
        store.dispatch(closeLesson());
    });
    expect(printed()).toEqual([]);
    expect(vm.stopAll).toHaveBeenCalledTimes(2);
});

test('the notice of the tabs goes away with the lesson', async () => {
    const { state, store } = await setup('trace-table-l1-table');
    act(() => {
        activateTabUnlessInLesson(store.dispatch, BLOCKS_TAB_INDEX);
    });
    expect(state().alerts.alertsList).toMatchObject([{ alertId: 'lessonTabLocked' }]);
    act(() => {
        store.dispatch(closeLesson());
    });
    expect(state().alerts.alertsList).toEqual([]);
});

// 19 問は、どれも日本語タブだけ。使えるタブを足したデータでも、部品のコードは同じ（A30）
test('a tab the data of the problem allows can be opened', async () => {
    const { step } = findChallenge('trace-table-l1-table').challenge.answerProblem;
    step.limits = { tabs: ['japanese', 'ruby'] };
    try {
        const { state, store } = await setup('trace-table-l1-table');
        const press = (tab) =>
            act(() => {
                activateTabUnlessInLesson(store.dispatch, tab);
            });
        press(RUBY_TAB_INDEX);
        expect(state().editorTab.activeTabIndex).toBe(RUBY_TAB_INDEX);
        press(BLOCKS_TAB_INDEX);
        expect(state().editorTab.activeTabIndex).toBe(RUBY_TAB_INDEX);
        expect(state().alerts.alertsList).toMatchObject([{ alertId: 'lessonTabLocked' }]);
    } finally {
        delete step.limits;
    }
});

describe('the first answer is counted once (first_answer_ok / first_answer_ng)', () => {
    const TABLE = 'trace-table-l1-table';
    const RIGHT = { '1-1': '30', '2-1': '60', '3-1': '100', '4-1': '150' };
    const writeAll = (values) =>
        Object.entries(values).forEach(([key, value]) => fireEvent.change(id(`field-${key}`), { target: { value } }));
    const check = () => fireEvent.click(id('check'));
    const sent = () => analytics.event.mock.calls.map(([event]) => event);

    test('right: sends the ids of the challenge, and nothing of what was written', async () => {
        await setup(TABLE);
        writeAll(RIGHT);
        check();
        expect(sent()).toEqual([
            {
                category: 'lessons',
                action: 'first_answer_ok',
                label: TABLE,
                course_id: 'trace-table',
                lesson_id: 'trace-table-l1',
                challenge_id: TABLE,
                from_assignment: false,
                page: undefined,
                seconds: undefined,
            },
        ]);
    });

    test('wrong, then right: only the first one, also after the page is opened again', async () => {
        const { unmount } = await setup(TABLE, { fromAssignment: true });
        writeAll({ ...RIGHT, '4-1': '99' });
        check();
        writeAll(RIGHT);
        check();
        unmount();
        await setup(TABLE);
        writeAll(RIGHT);
        check();
        expect(sent().map((e) => [e.action, e.from_assignment])).toEqual([['first_answer_ng', true]]);
    });

    // 「途中の値」の問い（1 つめは回数、2 つめが途中の値）。[正しい答え, 最後の値を書いたまちがい]
    test.each([
        ['nested-loops-l1-count', ['6', '3'], ['6', '6']],
        ['time-model-l3-count', ['1', '8'], ['1', '0']],
    ])(
        '%s: a value on the way is counted as the others, without what was written',
        async (challenge, right, last) => {
            const answer = (values) => {
                const fields = document.querySelectorAll('[data-testid="lesson-answer-panel"] input[data-field]');
                values.forEach((value, index) => fireEvent.change(fields[index], { target: { value } }));
                check();
            };
            const { unmount } = await setup(challenge, { fromAssignment: true });
            answer(right);
            answer(last);
            unmount();
            expect(sent()).toEqual([
                {
                    category: 'lessons',
                    action: 'first_answer_ok',
                    label: challenge,
                    course_id: challenge.replace(/-l\d-count$/, ''),
                    lesson_id: challenge.replace(/-count$/, ''),
                    challenge_id: challenge,
                    from_assignment: true,
                    page: undefined,
                    seconds: undefined,
                },
            ]);
            window.localStorage.clear();
            analytics.event.mockClear();
            await setup(challenge);
            answer(last);
            expect(sent().map((e) => e.action)).toEqual(['first_answer_ng']);
        },
    );

    test('an empty field and a word are not an answer', async () => {
        await setup(TABLE);
        check();
        writeAll({ ...RIGHT, '1-1': 'abc' });
        check();
        expect(sent()).toEqual([]);
        writeAll(RIGHT);
        check();
        expect(sent().map((e) => e.action)).toEqual(['first_answer_ok']);
    });

    test('after seeing the answer, nothing is counted', async () => {
        await setup(TABLE);
        fireEvent.click(id('reveal'));
        fireEvent.click(id('again'));
        writeAll(RIGHT);
        check();
        expect(sent()).toEqual([]);
    });

    test('a program: running it as it is given is not an answer, the first change is', async () => {
        await setup('trace-table-l1-edit');
        check();
        await waitFor(() => expect(id('message')).toBeInTheDocument());
        expect(sent()).toEqual([]);
        await solveEdit('trace-table-l1-edit');
        expect(sent().map((e) => e.action)).toEqual(['first_answer_ok']);
    });

    test('a program: after seeing the program of the answer, nothing is counted', async () => {
        await setup('trace-table-l1-edit');
        fireEvent.click(id('reveal'));
        await solveEdit('trace-table-l1-edit');
        expect(sent()).toEqual([]);
    });

    test('another person after the records are cleared is counted again', async () => {
        const { store } = await setup(TABLE);
        writeAll(RIGHT);
        check();
        act(() => {
            store.dispatch(clearProgress());
        });
        await screen.findByTestId('lesson-answer-field-1-1');
        writeAll({ ...RIGHT, '4-1': '99' });
        check();
        expect(sent().map((e) => e.action)).toEqual(['first_answer_ok', 'first_answer_ng']);
    });

    test('nothing is sent while a teacher is logged in', async () => {
        await setup(TABLE, null, { teacherLoggedIn: true });
        writeAll(RIGHT);
        check();
        expect(sent()).toEqual([]);
    });
});

describe('the course which goes on from one problem to the next (通し練習)', () => {
    const TABLE = 'full-practice-l1-table';
    const BLANK = 'full-practice-l1-blank';
    const EXTEND = 'full-practice-l1-extend';
    const valuesOf = (names) => names.map((name) => id(`blank-${name}`).value);
    const choose = (name, value) => fireEvent.change(id(`blank-${name}`), { target: { value } });
    const KEY = findChallenge(EXTEND).challenge.answerProblem.step.key;
    const CARRIED = ['ク', 'ケ', 'コ'];
    const WRONG = 'notta > teiin';

    // 問 2 を開いて 1 つ選び、そのまま問 3 へ進む
    const goOn = async (props) => {
        const opened = await setup(BLANK, null, {}, props);
        choose('ク', WRONG);
        act(() => {
            opened.store.dispatch(openChallenge(EXTEND));
        });
        await waitFor(() => expect(id('blank-サ')).not.toBeNull());
        return opened;
    };

    test('the third has the right blanks of the second, and choosing them again leaves the second as it was', async () => {
        const { state } = await goOn();
        expect(valuesOf([...CARRIED, 'サ'])).toEqual([...CARRIED.map((name) => KEY[name]), '']);
        choose('ケ', '');
        expect(valuesOf(CARRIED)).toEqual([KEY.ク, '', KEY.コ]);
        expect(state().answerProblem[BLANK].values).toEqual({ ク: WRONG });
    });

    test('with the own answers, the third has what was chosen, and choosing it again changes the second too', async () => {
        const { state } = await goOn({ ownAnswers: true });
        expect(valuesOf(CARRIED)).toEqual([WRONG, '', '']);
        choose('ケ', KEY.ケ);
        expect(valuesOf(CARRIED)).toEqual([WRONG, KEY.ケ, '']);
        expect(state().answerProblem[BLANK].values).toEqual({ ク: WRONG, ケ: KEY.ケ });
    });

    // 長い励ましは、初めて答えを書く人向け。最低の大きさの画面で、ボタンが隠れないようにもする
    test('the first problem does not have the long words for beginners, as the other courses have', async () => {
        const { unmount } = await setup(TABLE);
        expect(id('panel')).not.toHaveTextContent(ja['gui.lessons.answer.leadFirst']);
        unmount();
        await setup('trace-table-l1-table');
        expect(id('panel')).toHaveTextContent(ja['gui.lessons.answer.leadFirst']);
    });

    test('the first answer is not counted', async () => {
        await setup(TABLE);
        document
            .querySelectorAll('[data-testid="lesson-answer-panel"] input[data-field]')
            .forEach((field) => fireEvent.change(field, { target: { value: '1' } }));
        document
            .querySelectorAll('[data-testid="lesson-answer-panel"] select[data-field]')
            .forEach((field) => fireEvent.change(field, { target: { value: field.options[1].value } }));
        fireEvent.click(id('check'));
        // 答え合わせはした（まちがいの欄に印が付く）
        expect(document.querySelectorAll('[aria-invalid="true"]').length).toBeGreaterThan(0);
        const actions = analytics.event.mock.calls.map(([event]) => event.action);
        expect(actions.filter((action) => action.startsWith('first_answer'))).toEqual([]);
    });
});
