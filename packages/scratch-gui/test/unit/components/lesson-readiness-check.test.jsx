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

// 答えたあとの「次の問いへ」を見えるようにする（#5049）。jsdom は大きさを測れないので、パネルとボタンの大きさを決めて渡す
describe('LessonReadinessCheck keeps the next button in sight', () => {
    const PANEL_TOP = 100;
    // パネルの見える高さと中身の高さ、中身の上の端からの「次の問いへ」の場所
    let layout;
    let scrollTo;
    let originals;

    const element = (props) => (
        <IntlProvider locale="en" messages={en}>
            <LessonReadinessCheck
                colorMode="default"
                index={0}
                mediaPath="./static/blocks-media/"
                onChoose={jest.fn()}
                onNext={jest.fn()}
                questions={questions}
                {...props}
            />
        </IntlProvider>
    );

    beforeEach(() => {
        layout = { clientHeight: 400, scrollHeight: 520, nextTop: 430 };
        const proto = window.HTMLElement.prototype;
        originals = {
            matchMedia: window.matchMedia,
            rect: proto.getBoundingClientRect,
            scrollTo: proto.scrollTo,
        };
        scrollTo = jest.fn(function ({ top }) {
            this.scrollTop = top;
        });
        proto.scrollTo = scrollTo;
        Object.defineProperty(proto, 'clientHeight', { configurable: true, get: () => layout.clientHeight });
        Object.defineProperty(proto, 'scrollHeight', { configurable: true, get: () => layout.scrollHeight });
        proto.getBoundingClientRect = function () {
            const panel = this.closest('[data-testid="lesson-readiness-check"]');
            const isNext = this.dataset.testid === 'lesson-readiness-check-next';
            const top = isNext ? PANEL_TOP + layout.nextTop - panel.scrollTop : PANEL_TOP;
            const height = isNext ? 36 : layout.clientHeight;
            return { top, bottom: top + height, left: 0, right: 100, width: 100, height };
        };
    });

    afterEach(() => {
        const proto = window.HTMLElement.prototype;
        // clientHeight / scrollHeight は Element.prototype のもの（ここで足した上書きだけを消す）
        delete proto.clientHeight;
        delete proto.scrollHeight;
        proto.getBoundingClientRect = originals.rect;
        if (originals.scrollTo) proto.scrollTo = originals.scrollTo;
        else delete proto.scrollTo;
        window.matchMedia = originals.matchMedia;
    });

    test('answering scrolls the panel to its end, where the next button and the explanation are', () => {
        const { getByTestId, rerender } = render(element());
        expect(scrollTo).not.toHaveBeenCalled();
        rerender(element({ choice: 0 }));
        expect(scrollTo).toHaveBeenCalledWith({ top: 120, behavior: 'smooth' });
        expect(getByTestId('lesson-readiness-check').scrollTop).toBe(120);
    });

    test('does not scroll the next button out at the top when the explanation is long', () => {
        layout = { clientHeight: 100, scrollHeight: 700, nextTop: 430 };
        const { rerender } = render(element());
        rerender(element({ choice: 0 }));
        const { top } = scrollTo.mock.calls[0][0];
        expect(top).toBeLessThanOrEqual(430);
        expect(top + 100).toBeGreaterThanOrEqual(430 + 36);
    });

    test('scrolls without motion when the user asks for less motion', () => {
        window.matchMedia = jest.fn(() => ({ matches: true }));
        const { rerender } = render(element());
        rerender(element({ choice: 0 }));
        expect(scrollTo).toHaveBeenCalledWith({ top: 120, behavior: 'auto' });
    });

    test('scrolls again when the block picture is drawn after answering', () => {
        // 絵は描けなくてよい（LessonHintBlocks は描けなければ警告だけを出す）
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const scratchBlocks = {};
        const { rerender } = render(element({ choice: 0, scratchBlocks }));
        scrollTo.mockClear();
        layout = { clientHeight: 400, scrollHeight: 700, nextTop: 610 };
        rerender(element({ choice: 0, scratchBlocks, blocksXmls: ['<xml></xml>'] }));
        expect(scrollTo).toHaveBeenCalledWith({ top: 300, behavior: 'smooth' });
        warn.mockRestore();
    });

    test('does not scroll when everything fits', () => {
        layout = { clientHeight: 520, scrollHeight: 520, nextTop: 430 };
        const { rerender } = render(element());
        rerender(element({ choice: 0 }));
        expect(scrollTo).not.toHaveBeenCalled();
    });

    test('going to the next question shows it from the top', () => {
        const { getByTestId, rerender } = render(element({ choice: 0 }));
        getByTestId('lesson-readiness-check').scrollTop = 120;
        rerender(element({ index: 1 }));
        expect(getByTestId('lesson-readiness-check').scrollTop).toBe(0);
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
