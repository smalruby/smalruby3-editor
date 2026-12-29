/* eslint-env jest */
// 答えを書く問題の画面を、開いているチャレンジ・記録とつなぐコンテナ。
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import LessonAnswer from '../../../src/containers/lesson-answer.jsx';
import { ja } from '../../../src/lib/lessons/lessons.locale';
import answerProblem from '../../../src/reducers/answer-problem';
import lessonMode, { closeLesson, openChallenge, startChallenge } from '../../../src/reducers/lesson-mode';

const setup = (challengeId, options) => {
    const store = createStore(
        combineReducers({
            scratchGui: combineReducers({
                answerProblem,
                lessonMode,
                classroom: (s = {}) => s,
                modals: (s = {}) => s,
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
    return { store, state: () => store.getState().scratchGui, ...utils };
};
const id = (name) => screen.queryByTestId(`lesson-answer-${name}`);

beforeEach(() => window.localStorage.clear());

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

test('the last challenge of a lesson goes to the next lesson, the last of the course to the library', () => {
    const first = setup('trace-table-l1-count');
    fireEvent.click(id('reveal'));
    expect(id('next')).toHaveTextContent('次のレッスン');
    first.unmount();
    setup('array-index-l3-table');
    fireEvent.click(id('reveal'));
    expect(id('next')).toHaveTextContent('ほかのチャレンジへ');
});
