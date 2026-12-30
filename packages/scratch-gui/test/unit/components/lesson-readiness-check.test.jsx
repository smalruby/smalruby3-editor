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

// 置き場所（#4879）。画面の部品の矩形を置いて、パネルの左右の真ん中・幅・上・高さを見る
describe('LessonReadinessCheck place', () => {
    const size = { width: window.innerWidth, height: window.innerHeight };
    const setViewport = (width, height) => {
        window.innerWidth = width;
        window.innerHeight = height;
    };
    const setRect = (el, rect) => {
        el.getBoundingClientRect = () => rect || { left: 0, top: 0, right: 0, bottom: 0 };
    };
    const put = (html, selector) => {
        const host = document.createElement('div');
        host.className = 'place-fixture';
        host.innerHTML = html;
        document.body.appendChild(host);
        return host.querySelector(selector);
    };
    const putCode = (rect) => {
        const el = put('<div class="blocks_blocks_x"><svg class="blocklySvg"></svg></div>', '.blocklySvg');
        setRect(el, rect);
        return el;
    };
    const putEditor = (rect) => {
        const el = put('<div data-testid="ruby-editor"></div>', '[data-testid="ruby-editor"]');
        setRect(el, rect);
        return el;
    };
    const putRail = () =>
        setRect(put('<nav data-testid="mobile-side-rail"></nav>', 'nav'), {
            left: 0,
            top: 0,
            right: 56,
            bottom: 390,
        });
    const placeOfPanel = (utils) => {
        const { left, top, width, maxHeight } = utils.getByTestId('lesson-readiness-check').style;
        const [center, w] = [parseFloat(left), parseFloat(width)];
        return {
            left: center - w / 2,
            right: center + w / 2,
            top: parseFloat(top),
            maxHeight: parseFloat(maxHeight),
        };
    };

    afterEach(() => {
        document.querySelectorAll('.place-fixture').forEach((el) => el.remove());
        setViewport(size.width, size.height);
        jest.useRealTimers();
    });

    test('stays at the middle of the code area when it fits', () => {
        setViewport(1300, 600);
        putCode({ left: 310, top: 140, right: 800, bottom: 580 });
        expect(placeOfPanel(renderCheck())).toEqual({ left: 267, right: 843, top: 152, maxHeight: 416 });
    });

    test.each([
        [844, 390],
        [667, 375],
    ])('stays inside a %i x %i phone, clear of the side rail', (width, height) => {
        setViewport(width, height);
        putRail();
        putCode({ left: width * 0.56, top: 40, right: width, bottom: height });
        const place = placeOfPanel(renderCheck());
        expect(place.right).toBe(width - 16);
        expect(place.left).toBe(width - 16 - 576);
        expect(place.left).toBeGreaterThanOrEqual(56 + 16);
    });

    test('gets narrower when the screen is narrower than the panel', () => {
        setViewport(600, 375);
        putRail();
        putCode({ left: 336, top: 40, right: 600, bottom: 375 });
        expect(placeOfPanel(renderCheck())).toMatchObject({ left: 72, right: 584 });
    });

    test('starts at the top of the editor (below the toolbar) in the Ruby tab', () => {
        setViewport(1300, 600);
        putCode(null);
        putEditor({ left: 0, top: 190, right: 800, bottom: 590 });
        expect(placeOfPanel(renderCheck())).toEqual({ left: 112, right: 688, top: 202, maxHeight: 376 });
    });

    test('moves below the toolbar as soon as the tab changes, keeping the answer', () => {
        setViewport(1300, 600);
        const code = putCode({ left: 310, top: 140, right: 800, bottom: 580 });
        const editor = putEditor(null);
        const props = {
            colorMode: 'default',
            index: 1,
            mediaPath: './static/blocks-media/',
            choice: 0,
            onChoose: jest.fn(),
            onNext: jest.fn(),
            questions,
        };
        const wrap = (activeTabIndex) => (
            <IntlProvider locale="en" messages={en}>
                <LessonReadinessCheck {...props} activeTabIndex={activeTabIndex} />
            </IntlProvider>
        );
        const utils = render(wrap(0));
        expect(placeOfPanel(utils).top).toBe(152);
        setRect(code, null);
        setRect(editor, { left: 0, top: 190, right: 800, bottom: 590 });
        utils.rerender(wrap(3));
        expect(placeOfPanel(utils).top).toBe(202);
        expect(utils.getByTestId('lesson-quiz-result')).toBeInTheDocument();
    });

    test('follows a part that gets its size late (without a resize event)', () => {
        jest.useFakeTimers();
        setViewport(1300, 600);
        const editor = putEditor({ left: 0, top: 190, right: 800, bottom: 590 });
        const utils = renderCheck();
        setRect(editor, { left: 0, top: 220, right: 800, bottom: 590 });
        act(() => {
            jest.advanceTimersByTime(300);
        });
        expect(placeOfPanel(utils)).toMatchObject({ top: 232, maxHeight: 346 });
    });

    test('is at the middle of the screen in a tab without the code area or the editor', () => {
        setViewport(1300, 600);
        expect(placeOfPanel(renderCheck())).toEqual({ left: 362, right: 938, top: 100, maxHeight: 488 });
    });

    test('starts below the tabs, which the task bar pushes down, in the costumes and the sounds tab', () => {
        setViewport(768, 1024);
        const tabs = '<ul><li class="gui_tab_x"></li><li class="gui_tab_x"></li></ul>';
        setRect(put(tabs, 'li:nth-child(2)'), { left: 94, top: 93, right: 232, bottom: 133 });
        expect(placeOfPanel(renderCheck())).toEqual({ left: 96, right: 672, top: 145, maxHeight: 867 });
    });

    test('does not take a button of the side rail for the tabs on a phone', () => {
        setViewport(844, 390);
        putRail();
        const button = put('<button data-testid="mobile-side-rail-costume"></button>', 'button');
        setRect(button, { left: 4, top: 200, right: 52, bottom: 240 });
        expect(placeOfPanel(renderCheck())).toMatchObject({ top: 100, maxHeight: 278 });
    });

    test('stops measuring after the last question', () => {
        jest.useFakeTimers();
        renderCheck({ index: questions.length });
        expect(jest.getTimerCount()).toBe(0);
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

// 0.55 倍より小さいと字が読めない（#5542。ヒントの吹き出しの #5304 と同じ）
describe('LessonReadinessCheck keeps the question blocks readable', () => {
    const AVAILABLE = 540;
    let rect;

    // 幅 width のブロックの絵を描く、にせの ScratchBlocks。inject のたびに workspace を足す
    const makeScratchBlocks = (widths) => {
        const workspaces = [];
        return {
            workspaces,
            getMainWorkspace: () => null,
            inject: () => {
                const right = widths[workspaces.length];
                const workspace = {
                    scale: 0.8,
                    getTopBlocks: () => [],
                    getBlocksBoundingBox: () => ({ left: 0, top: 0, right, bottom: 50 }),
                    setScale: (scale) => {
                        workspace.scale = scale;
                    },
                    translate: jest.fn(),
                    dispose: jest.fn(),
                };
                workspaces.push(workspace);
                return workspace;
            },
            Events: { disable: jest.fn(), enable: jest.fn() },
            utils: { xml: { textToDom: jest.fn() } },
            Xml: { domToWorkspace: jest.fn() },
            svgResize: jest.fn(),
            Theme: function Theme() {},
        };
    };

    beforeEach(() => {
        // CSS と同じ決まり: 絵は使える幅まで（max-width: 100%）。min-width は max-width より強い
        rect = jest.spyOn(window.HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
            const width = Math.max(
                Math.min(parseFloat(this.style.width) || 0, AVAILABLE),
                parseFloat(this.style.minWidth) || 0,
            );
            return { left: 0, top: 0, right: width, bottom: 0, width, height: 0 };
        });
    });

    afterEach(() => rect.mockRestore());

    test('blocks that are too wide are drawn at 0.55 times in a frame that scrolls sideways', () => {
        const scratchBlocks = makeScratchBlocks([1165]);
        const { getByTestId } = renderCheck({ blocksXmls: ['<xml></xml>'], scratchBlocks });
        expect(scratchBlocks.workspaces[0].scale).toBeCloseTo(0.55, 2);
        expect(scratchBlocks.workspaces[0].scale).toBeGreaterThanOrEqual(0.55);
        // 1165×0.55 + 16 = 656.75px。右の端まで枠の中にある
        expect(getByTestId('lesson-hint-blocks').style.minWidth).toBe('657px');
        expect(getByTestId('lesson-hint-blocks-frame')).toContainElement(getByTestId('lesson-hint-blocks'));
    });

    test('blocks that fit are drawn as large as before', () => {
        const scratchBlocks = makeScratchBlocks([500, 700]);
        const { getAllByTestId } = renderCheck({ blocksXmls: ['<xml>1</xml>', '<xml>2</xml>'], scratchBlocks });
        expect(scratchBlocks.workspaces[0].scale).toBe(0.8);
        // (540 - 16) / 700
        expect(scratchBlocks.workspaces[1].scale).toBeCloseTo(0.749, 2);
        // 2 つのスクリプトは、別々の枠で動かす
        expect(getAllByTestId('lesson-hint-blocks-frame')).toHaveLength(2);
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

    const turn = (width) => {
        window.innerWidth = width;
        fireEvent(window, new Event('resize'));
    };

    test('the question panel stays right of the rail, also when the screen turns and the rail goes away', () => {
        jest.useFakeTimers();
        const { style } = renderCheck().getByTestId('lesson-readiness-check');
        expect(style.left).toBe('215.5px');
        expect(style.width).toBe('287px');
        turn(400);
        expect(style.left).toBe('228px');
        expect(style.width).toBe('312px');
        rail.remove();
        act(() => {
            jest.advanceTimersByTime(300);
        });
        expect(style.left).toBe('200px');
        expect(style.width).toBe('368px');
        jest.useRealTimers();
    });

    test('the offer stays right of the rail, also when the screen turns and the rail goes away', async () => {
        const { style } = renderOffer().getByTestId('lesson-readiness-offer');
        expect(style.left).toBe('215.5px');
        expect(style.width).toBe('303px');
        turn(400);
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
