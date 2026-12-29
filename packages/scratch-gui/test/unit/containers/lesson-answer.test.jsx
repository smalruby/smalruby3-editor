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
import { findChallenge } from '../../../src/lib/lessons/courses';
import { hintStepTitle } from '../../../src/lib/lessons/hint-text';
import { ja } from '../../../src/lib/lessons/lessons.locale';
import answerProblem from '../../../src/reducers/answer-problem';
import lessonMode, {
    clearProgress,
    closeLesson,
    getCurrentHint,
    nextHint,
    openChallenge,
    showHint,
    startChallenge,
} from '../../../src/reducers/lesson-mode';

const setup = (challengeId, options) => {
    const vm = { runtime: new EventEmitter() };
    const store = createStore(
        combineReducers({
            scratchGui: combineReducers({
                answerProblem,
                lessonMode,
                classroom: (s = {}) => s,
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
                <div>
                    <LessonAnswer />
                    <main data-testid="editor" />
                    <aside data-testid="stage" />
                </div>
            </IntlProvider>
        </Provider>,
    );
    return { store, vm, state: () => store.getState().scratchGui, ...utils };
};
const id = (name) => screen.queryByTestId(`lesson-answer-${name}`);

beforeEach(() => window.localStorage.clear());

// jsdom には無い（scratch-vm が作品を読みこむときに呼ぶ）
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

test('covers the editor only while an answer problem is open', () => {
    const { store } = setup('trace-table-l1-table');
    expect(id('screen')).toHaveFocus();
    expect(screen.getByTestId('editor')).toHaveAttribute('inert');
    expect(screen.getByTestId('stage')).toHaveAttribute('inert');
    act(() => {
        store.dispatch(closeLesson());
    });
    expect(id('screen')).toBeNull();
    expect(screen.getByTestId('editor')).not.toHaveAttribute('inert');
    expect(screen.getByTestId('stage')).not.toHaveAttribute('inert');
});

test('is not shown for the other challenges', () => {
    setup('blocks-l1-click-say');
    expect(id('screen')).toBeNull();
    expect(screen.getByTestId('editor')).not.toHaveAttribute('inert');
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
    expect(id('screen')).toBeInTheDocument();
    act(() => {
        store.dispatch(openChallenge('trace-table-l1-count'));
    });
    act(() => {
        vm.runtime.emit('PROJECT_LOADED');
    });
    expect(id('screen')).toBeNull();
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
