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
import { findChallenge } from '../../../src/lib/lessons/courses';
import { hintStepTitle } from '../../../src/lib/lessons/hint-text';
import { ja } from '../../../src/lib/lessons/lessons.locale';
import answerProblem from '../../../src/reducers/answer-problem';
import editorTab, { BLOCKS_TAB_INDEX, JAPANESE_TAB_INDEX, activateTab } from '../../../src/reducers/editor-tab';
import lessonMode, {
    clearProgress,
    closeLesson,
    getCurrentHint,
    nextHint,
    openChallenge,
    showHint,
    startChallenge,
} from '../../../src/reducers/lesson-mode';
import LessonProgramStub from '../../helpers/lesson-program-stub.jsx';

jest.mock('../../../src/lib/analytics', () => ({ __esModule: true, default: { event: jest.fn() } }));

const setup = (challengeId, options, classroom = {}) => {
    const vm = { runtime: new EventEmitter() };
    const store = createStore(
        combineReducers({
            scratchGui: combineReducers({
                answerProblem,
                editorTab,
                lessonMode,
                classroom: (s = classroom) => s,
                modals: (s = {}) => s,
                vm: (s = vm) => s,
            }),
        }),
    );
    if (options) store.dispatch(startChallenge(challengeId, options));
    store.dispatch(openChallenge(challengeId));
    const utils = render(
        <Provider store={store}>
            <IntlProvider locale="ja" messages={ja} onError={() => {}}>
                <LessonAnswer>
                    <aside data-testid="column" />
                </LessonAnswer>
                <LessonProgramStub />
            </IntlProvider>
        </Provider>,
    );
    return { store, vm, state: () => store.getState().scratchGui, ...utils };
};
const id = (name) => screen.queryByTestId(`lesson-answer-${name}`);

beforeEach(() => {
    window.localStorage.clear();
    analytics.event.mockClear();
});

// jsdom には無い（scratch-vm が作品を読みこむときに呼ぶ）
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

test('takes the right column only while an answer problem is open, and tells the editor its program', () => {
    const { store } = setup('trace-table-l1-table');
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

test('keeps the Japanese tab open, also when another tab is asked for after it starts', () => {
    const { state, store } = setup('trace-table-l1-table');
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

test('is not shown for the other challenges', () => {
    setup('blocks-l1-click-say');
    expect(id('panel')).toBeNull();
    expect(screen.getByTestId('column')).toBeVisible();
    expect(getLessonProgram()).toBeNull();
});

test('seeing the answer records the challenge as done, and next starts the next challenge', () => {
    const { state } = setup('trace-table-l1-table');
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
    const first = setup('trace-table-l1-edit');
    await solveEdit('trace-table-l1-edit');
    expect(id('next')).toHaveTextContent('次のレッスン');
    first.unmount();
    setup('array-index-l3-edit');
    await solveEdit('array-index-l3-edit');
    expect(id('next')).toHaveTextContent('ほかのチャレンジへ');
});

test('after the records are cleared, nothing of the person before is left and the challenge can be done again', () => {
    const { store, state } = setup('trace-table-l1-table');
    fireEvent.click(id('reveal'));
    act(() => {
        store.dispatch(clearProgress());
    });
    expect(id('message')).toBeNull();
    expect(id('follow')).toBeNull();
    expect(id('field-1-1')).toHaveValue('');
    fireEvent.click(id('reveal'));
    expect(state().lessonMode.progress.challenges).toHaveProperty('trace-table-l1-table');
    expect(id('next')).toBeInTheDocument();
});

test('opening another project ends the lesson, so the project is not hidden under the screen', () => {
    const { state, store, vm } = setup('trace-table-l1-table');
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

test('what is written stays while the page is open, after going to another challenge and back', () => {
    const { store } = setup('trace-table-l1-edit');
    fireEvent.change(id('editor'), { target: { value: 'a = 1' } });
    act(() => {
        store.dispatch(openChallenge('trace-table-l1-table'));
    });
    expect(id('editor')).toBeNull();
    act(() => {
        store.dispatch(openChallenge('trace-table-l1-edit'));
    });
    expect(id('editor')).toHaveValue('a = 1');
    expect(id('reveal')).toBeInTheDocument();
});

test('the 3 hints of a program to write are read one by one, and only after they are asked for', () => {
    const { store } = setup('trace-table-l1-edit');
    const hint = () => getCurrentHint(store.getState());
    expect(hint()).toMatchObject({ visible: false, count: 3, index: 0, lastResort: false });
    store.dispatch(showHint());
    expect(hint()).toMatchObject({ visible: true });
    expect(hintStepTitle(hint().step)).toMatch(/^左のプログラムを書きかえる問題です。/);
    store.dispatch(nextHint());
    store.dispatch(nextHint());
    expect(hintStepTitle(hint().step)).toBe('(04) 行目の先頭で Tab キーを 1 回押します。');
});

describe('the first answer is counted once (first_answer_ok / first_answer_ng)', () => {
    const TABLE = 'trace-table-l1-table';
    const RIGHT = { '1-1': '30', '2-1': '60', '3-1': '100', '4-1': '150' };
    const writeAll = (values) =>
        Object.entries(values).forEach(([key, value]) => fireEvent.change(id(`field-${key}`), { target: { value } }));
    const check = () => fireEvent.click(id('check'));
    const sent = () => analytics.event.mock.calls.map(([event]) => event);

    test('right: sends the ids of the challenge, and nothing of what was written', () => {
        setup(TABLE);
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

    test('wrong, then right: only the first one, also after the page is opened again', () => {
        const { unmount } = setup(TABLE, { fromAssignment: true });
        writeAll({ ...RIGHT, '4-1': '99' });
        check();
        writeAll(RIGHT);
        check();
        unmount();
        setup(TABLE);
        writeAll(RIGHT);
        check();
        expect(sent().map((e) => [e.action, e.from_assignment])).toEqual([['first_answer_ng', true]]);
    });

    test('an empty field and a word are not an answer', () => {
        setup(TABLE);
        check();
        writeAll({ ...RIGHT, '1-1': 'abc' });
        check();
        expect(sent()).toEqual([]);
        writeAll(RIGHT);
        check();
        expect(sent().map((e) => e.action)).toEqual(['first_answer_ok']);
    });

    test('after seeing the answer, nothing is counted', () => {
        setup(TABLE);
        fireEvent.click(id('reveal'));
        fireEvent.click(id('again'));
        writeAll(RIGHT);
        check();
        expect(sent()).toEqual([]);
    });

    test('a program: running it as it is given is not an answer, the first change is', async () => {
        setup('trace-table-l1-edit');
        check();
        await waitFor(() => expect(id('message')).toBeInTheDocument());
        expect(sent()).toEqual([]);
        await solveEdit('trace-table-l1-edit');
        expect(sent().map((e) => e.action)).toEqual(['first_answer_ok']);
    });

    test('a program: after seeing the program of the answer, nothing is counted', async () => {
        setup('trace-table-l1-edit');
        fireEvent.click(id('reveal'));
        await solveEdit('trace-table-l1-edit');
        expect(sent()).toEqual([]);
    });

    test('another person after the records are cleared is counted again', () => {
        const { store } = setup(TABLE);
        writeAll(RIGHT);
        check();
        act(() => {
            store.dispatch(clearProgress());
        });
        writeAll({ ...RIGHT, '4-1': '99' });
        check();
        expect(sent().map((e) => e.action)).toEqual(['first_answer_ok', 'first_answer_ng']);
    });

    test('nothing is sent while a teacher is logged in', () => {
        setup(TABLE, null, { teacherLoggedIn: true });
        writeAll(RIGHT);
        check();
        expect(sent()).toEqual([]);
    });
});
