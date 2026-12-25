/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonReadinessCheck from '../../../src/components/lesson-readiness-check/lesson-readiness-check.jsx';
import LessonReadinessOffer from '../../../src/components/lesson-readiness-check/lesson-readiness-offer.jsx';
import { splitScripts } from '../../../src/containers/lesson-readiness-check.jsx';
import { courseReadinessCheck, findCourse } from '../../../src/lib/lessons/courses';
import en from '../../../src/locales/en';

// じゅんびチェックの問いのパネルと「先にじゅんびチェックをする？」（#2299）
const questions = courseReadinessCheck(findCourse('chat-wo-tsukurou')).readinessCheck.questions;

const renderCheck = (props = {}) => {
    const onChoose = jest.fn();
    const onNext = jest.fn();
    const utils = render(
        <IntlProvider locale="en" messages={en}>
            <LessonReadinessCheck
                colorMode="default"
                index={0}
                mediaPath="./static/blocks-media/"
                onChoose={onChoose}
                onNext={onNext}
                questions={questions}
                {...props}
            />
        </IntlProvider>,
    );
    return { ...utils, onChoose, onNext };
};

describe('LessonReadinessCheck', () => {
    test('shows the current question with its number, and no next button before choosing', () => {
        const { getByTestId, queryByTestId } = renderCheck({ index: 1 });
        expect(getByTestId('lesson-readiness-check')).toHaveAttribute(
            'data-base-challenge-id',
            'blocks-l1-ask-answer',
        );
        expect(getByTestId('lesson-quiz-label')).toHaveTextContent('Readiness check 2 / 4');
        expect(getByTestId('lesson-quiz-question')).toHaveTextContent('type "Taro"');
        expect(queryByTestId('lesson-readiness-check-next')).not.toBeInTheDocument();
    });

    test('choosing calls onChoose; after choosing, the next button goes on', () => {
        const { getAllByTestId, onChoose } = renderCheck();
        fireEvent.click(getAllByTestId('lesson-quiz-choice')[2]);
        expect(onChoose).toHaveBeenCalledWith(2);
        const chosen = renderCheck({ choice: 2 });
        expect(chosen.getAllByTestId('lesson-quiz-result')[0]).toHaveTextContent('The right answer is 1.');
        const next = chosen.getAllByTestId('lesson-readiness-check-next')[0];
        expect(next).toHaveTextContent('Next question');
        fireEvent.click(next);
        expect(chosen.onNext).toHaveBeenCalled();
    });

    test('the last question says "See the result"; past the last it shows nothing', () => {
        const { getByTestId } = renderCheck({ index: 3, choice: 0 });
        expect(getByTestId('lesson-readiness-check-next')).toHaveTextContent('See the result');
        expect(getByTestId('lesson-readiness-check-next')).toHaveAttribute('data-last', 'true');
        const done = renderCheck({ index: 4 });
        expect(done.container.ownerDocument.querySelectorAll('[data-testid="lesson-readiness-check"]')).toHaveLength(
            1,
        );
    });
});

describe('LessonReadinessOffer', () => {
    test('asks and calls yes / skip', () => {
        const onYes = jest.fn();
        const onSkip = jest.fn();
        const { getByTestId } = render(
            <IntlProvider locale="en" messages={en}>
                <LessonReadinessOffer count={4} onSkip={onSkip} onYes={onYes} />
            </IntlProvider>,
        );
        expect(getByTestId('lesson-readiness-offer')).toHaveTextContent('Take the readiness check first?');
        expect(getByTestId('lesson-readiness-offer')).toHaveTextContent('4 questions');
        fireEvent.click(getByTestId('lesson-readiness-offer-yes'));
        expect(onYes).toHaveBeenCalled();
        fireEvent.click(getByTestId('lesson-readiness-offer-skip'));
        expect(onSkip).toHaveBeenCalled();
    });
});

describe('without the side rail', () => {
    let codeArea;
    let warn;

    beforeEach(() => {
        codeArea = document.createElement('div');
        codeArea.className = 'blocks_blocks_test';
        codeArea.innerHTML = '<svg class="blocklySvg"></svg>';
        codeArea.firstChild.getBoundingClientRect = () => ({ left: 310, right: 810, top: 92, bottom: 550 });
        document.body.appendChild(codeArea);
        warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        codeArea.remove();
    });

    test('draws the blocks only once when the panel is placed over the code area', () => {
        const inject = jest.fn(() => {
            throw new Error('no workspace in jsdom');
        });
        const { getByTestId, unmount } = renderCheck({
            blocksXmls: ['<xml></xml>'],
            scratchBlocks: { getMainWorkspace: () => null, inject, Theme: jest.fn() },
        });
        expect(getByTestId('lesson-readiness-check').style.left).toBe('560px');
        expect(inject).toHaveBeenCalledTimes(1);
        // コードエリアを消すと測り直すので、先に外す
        unmount();
    });
});

describe('with the side rail of a phone (#4946)', () => {
    const innerWidth = window.innerWidth;
    let rail;

    beforeEach(() => {
        window.innerWidth = 375;
        rail = document.createElement('nav');
        rail.setAttribute('data-testid', 'mobile-side-rail');
        rail.getBoundingClientRect = () => ({ left: 0, right: 56, top: 0, bottom: 667 });
        document.body.appendChild(rail);
    });

    afterEach(() => {
        rail.remove();
        window.innerWidth = innerWidth;
    });

    const renderOffer = () =>
        render(
            <IntlProvider locale="en" messages={en}>
                <LessonReadinessOffer count={4} onSkip={jest.fn()} onYes={jest.fn()} />
            </IntlProvider>,
        );

    test.each([
        ['lesson-readiness-check', renderCheck],
        ['lesson-readiness-offer', renderOffer],
    ])('%s stays right of the rail, also when the screen turns and the rail goes away', async (testId, show) => {
        const { style } = show().getByTestId(testId);
        expect(style.left).toBe('215.5px');
        expect(style.width).toBe('303px');
        // 向きを変えたとき
        window.innerWidth = 400;
        fireEvent(window, new Event('resize'));
        expect(style.left).toBe('228px');
        expect(style.width).toBe('328px');
        await act(async () => {
            rail.remove();
            await Promise.resolve();
        });
        expect(style.left).toBe('');
        expect(style.width).toBe('');
    });
});

describe('splitScripts (the question blocks are drawn script by script)', () => {
    test('splits the Ruby at blank lines', () => {
        expect(splitScripts('when_flag_clicked do\n  $n = 0\nend\n\nwhen_clicked do\n  say($n)\nend\n')).toEqual([
            'when_flag_clicked do\n  $n = 0\nend\n',
            'when_clicked do\n  say($n)\nend\n',
        ]);
        expect(splitScripts('move(10)\n')).toEqual(['move(10)\n']);
    });
});
