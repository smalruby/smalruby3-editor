/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { hintBlocksHeight } from '../../../src/components/lesson-hint/lesson-hint-blocks.jsx';
import LessonHintMinimized from '../../../src/components/lesson-hint/lesson-hint-minimized.jsx';
import LessonHint from '../../../src/components/lesson-hint/lesson-hint.jsx';
import { HINT_FOCUS, HINT_TARGETS } from '../../../src/lib/lessons/hint-targets';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';

const title = { id: 'gui.lessons.challenge.blocks-l1-click-say.step4', defaultMessage: 'ドラッグしよう' };
const debug = [
    { id: 'gui.lessons.challenge.blocks-l1-click-say.debug1', defaultMessage: 'd1' },
    { id: 'gui.lessons.challenge.blocks-l1-click-say.debug2', defaultMessage: 'd2' },
];

const makeScratchBlocks = () => {
    const main = { id: 'main' };
    const workspace = {
        scale: 0.8,
        getTopBlocks: () => [],
        getBlocksBoundingBox: () => ({ left: 0, top: 0, right: 100, bottom: 50 }),
        translate: jest.fn(),
        dispose: jest.fn(),
    };
    return {
        workspace,
        main,
        getMainWorkspace: () => main,
        inject: jest.fn(() => workspace),
        common: { setMainWorkspace: jest.fn() },
        Events: { disable: jest.fn(), enable: jest.fn() },
        utils: { xml: { textToDom: jest.fn((xml) => `dom:${xml}`) } },
        Xml: { domToWorkspace: jest.fn() },
        svgResize: jest.fn(),
        Theme: function Theme() {},
    };
};

const renderHint = (props = {}, { locale = 'en', messages = en } = {}) => {
    const handlers = {
        onClose: jest.fn(),
        onFinish: jest.fn(),
        onInsertCode: jest.fn(),
        onNext: jest.fn(),
        onPrev: jest.fn(),
    };
    const utils = render(
        <IntlProvider locale={locale} messages={messages}>
            <LessonHint count={7} index={1} target={HINT_TARGETS.PALETTE} title={title} {...handlers} {...props} />
        </IntlProvider>,
    );
    return { ...utils, ...handlers };
};

// jsdom は layout をしないので、指す場所の矩形を要素ごとに差し替える
const addTarget = (className, rect) => {
    const el = document.createElement('div');
    el.className = className;
    el.getBoundingClientRect = () => ({ ...rect, width: rect.right - rect.left, height: rect.bottom - rect.top });
    document.body.appendChild(el);
    return el;
};

describe('LessonHint', () => {
    // jsdom には PointerEvent が無い（fireEvent が clientX を持たない Event になる）ので、MouseEvent から作る
    beforeAll(() => {
        if (typeof window.PointerEvent === 'undefined') {
            class PointerEvent extends window.MouseEvent {
                constructor(type, init = {}) {
                    super(type, init);
                    this.pointerId = init.pointerId;
                    this.pointerType = init.pointerType || 'mouse';
                }
            }
            window.PointerEvent = PointerEvent;
        }
    });

    const drag = (handle, from, to, pointerType = 'mouse') => {
        fireEvent.pointerDown(handle, { clientX: from.x, clientY: from.y, button: 0, pointerType, pointerId: 1 });
        fireEvent.pointerMove(window, { clientX: to.x, clientY: to.y, buttons: 1, pointerType, pointerId: 1 });
        fireEvent.pointerUp(window, { clientX: to.x, clientY: to.y, pointerType, pointerId: 1 });
    };

    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        // portal の後始末を先にしてから、テストが足した指す場所の要素を消す
        cleanup();
        jest.useRealTimers();
        document.body.innerHTML = '';
    });

    test('shows a text which is not translated (the hints of the answer problems)', () => {
        const { getByTestId } = renderHint({ title: '「>」を「>=」に書きかえます。' });
        expect(getByTestId('lesson-hint-title')).toHaveTextContent('「>」を「>=」に書きかえます。');
    });

    test('shows the title, the position and the buttons (in the body via a portal)', () => {
        const { getByTestId } = renderHint();
        const balloon = getByTestId('lesson-hint');
        expect(balloon.parentElement).toBe(document.body);
        expect(getByTestId('lesson-hint-title')).toHaveTextContent(
            'Drag "when this sprite clicked" from the yellow "Events" to the Code Area.',
        );
        expect(getByTestId('lesson-hint-position')).toHaveTextContent('Hint 2 of 7');
        expect(getByTestId('lesson-hint-prev')).not.toBeDisabled();
        expect(getByTestId('lesson-hint-next')).not.toBeDisabled();
        expect(balloon.getAttribute('data-target')).toBe('palette');
    });

    test('shows the text between ** emphasized, without the marks', () => {
        const emphasized = { id: 'test.emphasis', defaultMessage: 'まず**シマラビをえらびなおして**、置こう。' };
        const { getByTestId } = renderHint({ title: emphasized }, { locale: 'ja', messages: {} });
        const text = getByTestId('lesson-hint-title');
        expect(text).toHaveTextContent('まずシマラビをえらびなおして、置こう。');
        const strong = text.querySelectorAll('strong');
        expect(strong).toHaveLength(1);
        expect(strong[0]).toHaveTextContent('シマラビをえらびなおして');
        expect(strong[0].getAttribute('data-testid')).toBe('lesson-hint-emphasis');
    });

    test('swaps the names of a message marked for the Shimacat role (#2062)', () => {
        const title = {
            id: 'test.role',
            defaultMessage: '**シマラビをえらんで**、「シマラビのきぶん」を作ろう。',
            roleSwapped: true,
        };
        const { getByTestId } = renderHint({ title }, { locale: 'ja', messages: {} });
        expect(getByTestId('lesson-hint-title')).toHaveTextContent(
            'シマネコをえらんで、「シマネコのきぶん」を作ろう。',
        );
        expect(getByTestId('lesson-hint-emphasis')).toHaveTextContent('シマネコをえらんで');
    });

    test('the emphasis marks do not make HTML of the text', () => {
        const emphasized = { id: 'test.emphasis', defaultMessage: '**<img src=x onerror=alert(1)>**' };
        const { getByTestId } = renderHint({ title: emphasized }, { locale: 'en', messages: {} });
        const text = getByTestId('lesson-hint-title');
        expect(text.querySelector('img')).toBeNull();
        expect(text.querySelector('strong')).toHaveTextContent('<img src=x onerror=alert(1)>');
    });

    test('shows Japanese text', () => {
        const { getByTestId } = renderHint({}, { locale: 'ja', messages: ja });
        expect(getByTestId('lesson-hint-position')).toHaveTextContent('ヒント 2 / 7');
        expect(getByTestId('lesson-hint-next')).toHaveTextContent('進める');
        expect(getByTestId('lesson-hint-prev')).toHaveTextContent('もどる');
    });

    test('shows the activity diagram above the text on the first page only', () => {
        const diagram = <svg data-testid="fake-diagram" />;
        const { getByTestId, unmount } = renderHint({ index: 0, activityDiagram: diagram });
        const wrapper = getByTestId('lesson-hint-activity-diagram');
        expect(wrapper).toContainElement(getByTestId('fake-diagram'));
        expect(
            wrapper.compareDocumentPosition(getByTestId('lesson-hint-title')) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        unmount();
        const second = renderHint({ index: 1, activityDiagram: diagram });
        expect(second.queryByTestId('lesson-hint-activity-diagram')).toBeNull();
    });

    // 「Ruby で読む」のページ（#2108）: ブロックと並べて同じプログラムの Ruby を文で出す
    test('shows the Ruby of the page only when it is given', () => {
        const { queryByTestId, queryAllByTestId, rerender } = renderHint({
            ruby: 'when_clicked do\n  say(@文)\nend\n',
        });
        expect(queryByTestId('lesson-hint-ruby')).not.toBeNull();
        expect(queryAllByTestId('lesson-hint-ruby-line').map((el) => el.textContent)).toEqual([
            'when_clicked do',
            '  say(@文)',
            'end',
        ]);
        rerender(
            <IntlProvider locale="en" messages={en}>
                <LessonHint
                    count={7}
                    index={1}
                    target={HINT_TARGETS.PALETTE}
                    title={title}
                    onClose={jest.fn()}
                    onNext={jest.fn()}
                    onPrev={jest.fn()}
                />
            </IntlProvider>,
        );
        expect(queryByTestId('lesson-hint-ruby')).toBeNull();
    });

    test('back is disabled on the first hint and next on the last', () => {
        const first = renderHint({ index: 0 });
        expect(first.getByTestId('lesson-hint-prev')).toBeDisabled();
        expect(first.getByTestId('lesson-hint-next')).not.toBeDisabled();
        first.unmount();
        const last = renderHint({ index: 6 });
        // 最後のページは「進める」の代わりに「おわり」（押すと閉じる）
        expect(last.queryByTestId('lesson-hint-next')).not.toBeInTheDocument();
        expect(last.getByTestId('lesson-hint-finish')).not.toBeDisabled();
        expect(last.getByTestId('lesson-hint-finish')).toHaveTextContent('Finish');
        fireEvent.click(last.getByTestId('lesson-hint-finish'));
        // 「おわり」は × とちがい、次に開くときは 1 ページ目から（onFinish）
        expect(last.onFinish).toHaveBeenCalledTimes(1);
        expect(last.onClose).not.toHaveBeenCalled();
        expect(last.onNext).not.toHaveBeenCalled();
    });

    test('the finish button says おわり in Japanese', () => {
        const { getByTestId } = renderHint({ index: 6 }, { locale: 'ja', messages: ja });
        expect(getByTestId('lesson-hint-finish')).toHaveTextContent('おわり');
    });

    test('the buttons call their handlers', () => {
        const { getByTestId, onClose, onNext, onPrev } = renderHint();
        fireEvent.click(getByTestId('lesson-hint-next'));
        fireEvent.click(getByTestId('lesson-hint-prev'));
        fireEvent.click(getByTestId('lesson-hint-close'));
        expect(onNext).toHaveBeenCalledTimes(1);
        expect(onPrev).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('the last-resort page shows the debug tips and the insert button', () => {
        const { getByTestId, queryByTestId, onInsertCode } = renderHint({
            index: 6,
            lastResort: true,
            debug,
            hasCode: true,
            title: null,
            target: null,
        });
        expect(getByTestId('lesson-hint-debug-title')).toHaveTextContent('If it does not work');
        expect(getByTestId('lesson-hint-debug').querySelectorAll('li')).toHaveLength(2);
        expect(queryByTestId('lesson-hint-title')).not.toBeInTheDocument();
        expect(getByTestId('lesson-hint-insert-code')).toHaveTextContent('See the correct program');
        // 場所が無いので画面の真ん中
        expect(getByTestId('lesson-hint').getAttribute('data-side')).toBe('center');
        // 押すとすぐには入れず、確認を出す
        fireEvent.click(getByTestId('lesson-hint-insert-code'));
        expect(onInsertCode).not.toHaveBeenCalled();
        expect(getByTestId('lesson-hint-insert-code-confirm')).toHaveTextContent(
            'Replace your program with the correct program? The program you made will be deleted.',
        );
    });

    test('"Cancel" on the confirmation does nothing and brings the button back', () => {
        const { getByTestId, queryByTestId, onInsertCode, onClose } = renderHint({
            index: 6,
            lastResort: true,
            debug,
            hasCode: true,
            title: null,
            target: null,
        });
        fireEvent.click(getByTestId('lesson-hint-insert-code'));
        fireEvent.click(getByTestId('lesson-hint-insert-code-no'));
        expect(onInsertCode).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
        expect(queryByTestId('lesson-hint-insert-code-confirm')).not.toBeInTheDocument();
        expect(getByTestId('lesson-hint-insert-code')).toBeInTheDocument();
    });

    test('"Use the correct program" on the confirmation inserts the program', () => {
        const { getByTestId, queryByTestId, onInsertCode } = renderHint({
            index: 6,
            lastResort: true,
            debug,
            hasCode: true,
            title: null,
            target: null,
        });
        fireEvent.click(getByTestId('lesson-hint-insert-code'));
        fireEvent.click(getByTestId('lesson-hint-insert-code-yes'));
        expect(onInsertCode).toHaveBeenCalledTimes(1);
        expect(queryByTestId('lesson-hint-insert-code-confirm')).not.toBeInTheDocument();
    });

    test('the confirmation stays when only the number of the page changes (a page before it came or went)', () => {
        const props = { count: 7, lastResort: true, debug, hasCode: true, page: 7, title: null, target: null };
        const hint = (index) => (
            <IntlProvider locale="en" messages={en}>
                <LessonHint {...props} index={index} />
            </IntlProvider>
        );
        const { getByTestId, queryByTestId, rerender } = render(hint(6));
        fireEvent.click(getByTestId('lesson-hint-insert-code'));
        rerender(hint(5));
        expect(getByTestId('lesson-hint-position')).toHaveTextContent('Hint 6 of 7');
        expect(queryByTestId('lesson-hint-insert-code-confirm')).toBeInTheDocument();
    });

    test('the confirmation is in Japanese', () => {
        const { getByTestId } = renderHint(
            { index: 6, lastResort: true, debug, hasCode: true, title: null, target: null },
            { locale: 'ja', messages: ja },
        );
        expect(getByTestId('lesson-hint-insert-code')).toHaveTextContent('正解のプログラムを確認する');
        fireEvent.click(getByTestId('lesson-hint-insert-code'));
        expect(getByTestId('lesson-hint-insert-code-confirm')).toHaveTextContent(
            '正解のプログラムで置き換えますか？あなたが作成したプログラムは消えます。',
        );
        // 決める方は何が起きるかを動詞で、やめる方は「やめる」（デザインシステムの「警告と確認の使い分け」）
        expect(getByTestId('lesson-hint-insert-code-yes')).toHaveTextContent('正解のプログラムにする');
        expect(getByTestId('lesson-hint-insert-code-no')).toHaveTextContent('やめる');
    });

    test('the confirmation buttons say what happens in English', () => {
        const { getByTestId } = renderHint({
            index: 6,
            lastResort: true,
            debug,
            hasCode: true,
            title: null,
            target: null,
        });
        fireEvent.click(getByTestId('lesson-hint-insert-code'));
        expect(getByTestId('lesson-hint-insert-code-yes')).toHaveTextContent('Use the correct program');
        expect(getByTestId('lesson-hint-insert-code-no')).toHaveTextContent('Cancel');
    });

    test('the confirmation puts the first focus on the cancel button', () => {
        const { getByTestId } = renderHint({
            index: 6,
            lastResort: true,
            debug,
            hasCode: true,
            title: null,
            target: null,
        });
        fireEvent.click(getByTestId('lesson-hint-insert-code'));
        expect(getByTestId('lesson-hint-insert-code-no')).toHaveFocus();
    });

    test('Esc on the confirmation cancels like the cancel button', () => {
        const { getByTestId, queryByTestId, onInsertCode, onClose } = renderHint({
            index: 6,
            lastResort: true,
            debug,
            hasCode: true,
            title: null,
            target: null,
        });
        fireEvent.click(getByTestId('lesson-hint-insert-code'));
        fireEvent.keyDown(getByTestId('lesson-hint-insert-code-no'), { key: 'Escape' });
        expect(onInsertCode).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
        expect(queryByTestId('lesson-hint-insert-code-confirm')).not.toBeInTheDocument();
        // やめたら、押したボタンにフォーカスを戻す
        expect(getByTestId('lesson-hint-insert-code')).toHaveFocus();
    });

    test('the insert errors still show under the button after replacing', () => {
        const { getByTestId } = renderHint({
            index: 6,
            lastResort: true,
            debug,
            hasCode: true,
            title: null,
            target: null,
            insertErrors: ['音「Owl」は存在しません。'],
        });
        expect(getByTestId('lesson-hint-insert-code-error')).toHaveTextContent('音「Owl」は存在しません。');
    });

    test('without code there is no insert button', () => {
        const { queryByTestId } = renderHint({ index: 6, lastResort: true, debug, hasCode: false, title: null });
        expect(queryByTestId('lesson-hint-insert-code')).not.toBeInTheDocument();
    });

    test('a spotlight hint darkens around the target, but not when the target is not on screen', () => {
        const blocks = addTarget('blocks_blocks_x', { left: 0, top: 0, right: 800, bottom: 600 });
        const flyout = document.createElement('div');
        flyout.className = 'blocklyFlyout';
        flyout.getBoundingClientRect = () => ({
            left: 0,
            top: 100,
            right: 300,
            bottom: 600,
            width: 300,
            height: 500,
        });
        blocks.appendChild(flyout);

        const lit = renderHint({ spotlight: true });
        const hole = lit.getByTestId('lesson-hint-press-ring');
        expect(hole.style.left).toBe('-4px');
        expect(hole.style.width).toBe('308px');
        expect(lit.getByTestId('lesson-hint').getAttribute('data-side')).toBe('right-bottom');
        lit.unmount();

        const notLit = renderHint({ spotlight: false });
        expect(notLit.queryByTestId('lesson-hint-dim')).not.toBeInTheDocument();
        notLit.unmount();

        const noPlace = renderHint({ spotlight: true, target: HINT_TARGETS.KEYBOARD });
        expect(noPlace.queryByTestId('lesson-hint-spotlight')).not.toBeInTheDocument();
        expect(noPlace.queryByTestId('lesson-hint-dim')).not.toBeInTheDocument();
        expect(noPlace.getByTestId('lesson-hint').getAttribute('data-side')).toBe('left-bottom');
    });

    describe('the task bar is never darkened (#5294)', () => {
        const addTaskBar = () => {
            addTarget('x', { left: 0, top: 48, right: 1300, bottom: 88 }).dataset.testid = 'lesson-task-bar';
        };

        test('the dark cover with holes starts below the task bar', () => {
            addTaskBar();
            addTarget('green-flag_green-flag_x', { left: 930, top: 96, right: 962, bottom: 128 });
            addTarget('stage_stage-wrapper_x', { left: 930, top: 134, right: 1292, bottom: 406 });
            const { getByTestId } = renderHint({ spotlight: true, target: HINT_TARGETS.GREEN_FLAG });
            expect(getByTestId('lesson-hint-dim').style.clipPath).toBe('inset(88px 0 0 0)');
        });

        test('the shadow of the spotlight on one place starts below the task bar', () => {
            addTaskBar();
            addTarget('x', { left: 100, top: 96, right: 200, bottom: 130 }).dataset.testid = 'mobile-side-rail-ruby';
            const { getByTestId } = renderHint({ spotlight: true, target: HINT_TARGETS.RUBY_TAB });
            const spotlight = getByTestId('lesson-hint-spotlight');
            expect(spotlight.style.top).toBe('92px');
            // 影は箱の外に出るので、上だけを課題バーの下の端（箱の上の端から -4px）で切り、ほかの 3 辺は切らない
            expect(spotlight.style.clipPath).toBe('inset(-4px -200vmax -200vmax -200vmax)');
        });

        test('nothing is cut off when there is no task bar on the screen', () => {
            addTarget('x', { left: 100, top: 96, right: 200, bottom: 130 }).dataset.testid = 'mobile-side-rail-ruby';
            const { getByTestId } = renderHint({ spotlight: true, target: HINT_TARGETS.RUBY_TAB });
            expect(getByTestId('lesson-hint-spotlight').style.clipPath).toBeFalsy();
        });
    });

    describe('a page of the group of the flag and the stage (#4975)', () => {
        const FLAG = { left: 930, top: 86, right: 962, bottom: 118 };
        const STAGE = { left: 930, top: 124, right: 1292, bottom: 396 };
        const holesOf = (dim) =>
            Array.from(dim.querySelectorAll('[data-hole]')).map((el) =>
                ['x', 'y', 'width', 'height'].map((name) => Number(el.getAttribute(name))),
            );

        beforeEach(() => {
            addTarget('green-flag_green-flag_x', FLAG);
            addTarget('stage_stage-wrapper_x', STAGE);
        });

        test('leaves the place to press and the place to look at lit, and puts a ring on the place to press', () => {
            const { getByTestId, queryByTestId } = renderHint({ spotlight: true, target: HINT_TARGETS.GREEN_FLAG });
            expect(holesOf(getByTestId('lesson-hint-dim'))).toEqual([
                [926, 82, 40, 40],
                [926, 120, 370, 280],
            ]);
            const ring = getByTestId('lesson-hint-press-ring');
            expect([ring.style.left, ring.style.top, ring.style.width]).toEqual(['926px', '82px', '40px']);
            // 1 つだけを照らすスポットライトは重ねない（見る場所まで暗くなる）
            expect(queryByTestId('lesson-hint-spotlight')).not.toBeInTheDocument();
        });

        test('only the balloon is shown when the page is not lit', () => {
            const { getByTestId, queryByTestId } = renderHint({ target: HINT_TARGETS.GREEN_FLAG });
            expect(getByTestId('lesson-hint').getAttribute('data-side')).toBe('left-bottom');
            expect(queryByTestId('lesson-hint-dim')).not.toBeInTheDocument();
            expect(queryByTestId('lesson-hint-press-ring')).not.toBeInTheDocument();
        });

        test('for the keyboard, the stage stays lit and there is no ring (nothing on the screen to press)', () => {
            const { getByTestId, queryByTestId } = renderHint({ spotlight: true, target: HINT_TARGETS.KEYBOARD });
            expect(holesOf(getByTestId('lesson-hint-dim'))).toEqual([[926, 120, 370, 280]]);
            expect(queryByTestId('lesson-hint-press-ring')).not.toBeInTheDocument();
        });

        test.each([
            ['the editor', HINT_TARGETS.RUBY_EDITOR],
            ['the toolbar', HINT_TARGETS.RUBY_TOOLBAR],
        ])('a page of the Ruby tab (%s) is not darkened, even on another tab', (name, target) => {
            const { queryByTestId } = renderHint({ spotlight: true, target });
            expect(queryByTestId('lesson-hint-dim')).not.toBeInTheDocument();
        });

        test('on the small screen (MobileGui) the play button is lit as before', () => {
            addTarget('x', { left: 0, top: 0, right: 60, bottom: 390 }).dataset.testid = 'mobile-side-rail';
            addTarget('x', { left: 8, top: 300, right: 52, bottom: 344 }).dataset.testid = 'mobile-side-rail-play';
            const { getByTestId, queryByTestId } = renderHint({ spotlight: true, target: HINT_TARGETS.GREEN_FLAG });
            expect(getByTestId('lesson-hint-spotlight').style.left).toBe('4px');
            expect(queryByTestId('lesson-hint-dim')).not.toBeInTheDocument();
            expect(getByTestId('lesson-hint').getAttribute('data-side')).not.toBe('left-bottom');
        });

        test('the dark part and the ring let the presses through', () => {
            const css = fs.readFileSync(
                path.resolve(__dirname, '../../../src/components/lesson-hint/lesson-hint.css'),
                'utf8',
            );
            ['.dim', '.press-ring'].forEach((selector) => {
                const rule = css.slice(css.indexOf(`\n${selector} {`)).split('}')[0];
                expect(rule).toContain(selector);
                expect(rule).toContain('pointer-events: none');
            });
        });
    });

    describe('on the small screen (MobileGui), a hint for the code area with a long script (#4756, #5085)', () => {
        const { innerWidth, innerHeight } = window;
        afterEach(() => {
            window.innerWidth = innerWidth;
            window.innerHeight = innerHeight;
        });

        // 844x390 で、スクリプトを読むヒントが出ている並び（headless chromium で測った値。ステージは閉じている）
        const place = (props) => {
            window.innerWidth = 844;
            window.innerHeight = 390;
            addTarget('x', { left: 0, top: 41, right: 56, bottom: 390 }).dataset.testid = 'mobile-side-rail';
            addTarget('blocks_blocks_x', { left: 57, top: 41, right: 845, bottom: 391 }).innerHTML =
                '<svg class="blocklySvg"><g class="blocklyFlyout"></g><g class="blocklyWorkspace">' +
                '<g class="blocklyBlockCanvas"><g class="blocklyBlock"></g></g></g></svg>';
            const setRect = (selector, r) => {
                document.querySelector(selector).getBoundingClientRect = () => ({
                    ...r,
                    width: r.right - r.left,
                    height: r.bottom - r.top,
                });
            };
            setRect('.blocklySvg', { left: 57, top: 41, right: 845, bottom: 391 });
            setRect('.blocklyFlyout', { left: 118, top: 41, right: 369, bottom: 391 });
            setRect('.blocklyBlock', { left: 393, top: 53, right: 571, bottom: 286 });
            addTarget('green-flag_green-flag_x', { left: 844, top: 42, right: 876, bottom: 74 });
            const size = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
                return this.getAttribute('data-testid') === 'lesson-hint'
                    ? { left: 0, top: 0, right: 352, bottom: 334, width: 352, height: 334 }
                    : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
            });
            const { getByTestId } = renderHint({ target: HINT_TARGETS.CODE_AREA, ...props });
            const left = parseFloat(getByTestId('lesson-hint').style.left);
            size.mockRestore();
            return left;
        };

        test('a page that does not use the palette (noPalette) goes to the left edge, over the palette', () => {
            expect(place({ noPalette: true })).toBe(64);
        });
    });

    describe('a page on the Ruby editor while the "which line?" quiz asks (#5207)', () => {
        const page = { target: HINT_TARGETS.RUBY_EDITOR };
        const addPlace = (testId, rect) => addTarget('x', rect).setAttribute('data-testid', testId);

        beforeEach(() => {
            addPlace('ruby-editor', { left: 241, top: 165, right: 645, bottom: 767 });
            document
                .querySelector('[data-testid="ruby-editor"]')
                .appendChild(addTarget('line-numbers', { left: 241, top: 177, right: 289, bottom: 199 }));
        });

        test('stands inside the right edge of the editor, and leaves the line numbers', () => {
            addPlace('lesson-part-quiz-panel', { left: 662, top: 590, right: 928, bottom: 752 });
            const { getByTestId } = renderHint(page);
            expect(getByTestId('lesson-hint').getAttribute('data-side')).toBe('code-area-bottom');
            expect(getByTestId('lesson-hint').style.left).toBe('640px');
            expect(getByTestId('lesson-hint').style.getPropertyValue('--hint-max-width')).toBe('346px');
        });

        test('the blocks and the Ruby are stacked only when the balloon is narrowed, to keep the letters readable', () => {
            const compare = { ...page, ruby: 'move(10)\n', blocksError: true };
            addPlace('lesson-part-quiz-panel', { left: 662, top: 590, right: 928, bottom: 752 });
            const narrow = renderHint(compare);
            expect(narrow.getByTestId('lesson-hint-compare').getAttribute('data-stacked')).toBe('true');
            narrow.unmount();
            const editor = document.querySelector('[data-testid="ruby-editor"]');
            editor.getBoundingClientRect = () => ({ left: 241, top: 165, right: 921, bottom: 599 });
            const panel = document.querySelector('[data-testid="lesson-part-quiz-panel"]');
            panel.getBoundingClientRect = () => ({ left: 938, top: 422, right: 1204, bottom: 584 });
            const wide = renderHint(compare);
            expect(wide.getByTestId('lesson-hint').getAttribute('data-side')).toBe('code-area-bottom');
            expect(wide.getByTestId('lesson-hint-compare').getAttribute('data-stacked')).toBe('false');
        });

        test('without the quiz, it stays on the side of the stage with its own width', () => {
            const { getByTestId } = renderHint(page);
            expect(getByTestId('lesson-hint').getAttribute('data-side')).toBe('right-bottom');
            expect(getByTestId('lesson-hint').style.getPropertyValue('--hint-max-width')).toBe('');
        });
    });

    describe('a page to choose a sprite and use the palette (#5085)', () => {
        beforeEach(() => {
            const blocks = addTarget('blocks_blocks_x', { left: 0, top: 86, right: 923, bottom: 768 });
            blocks.appendChild(addTarget('blocklySvg', { left: 0, top: 117, right: 923, bottom: 700 }));
            blocks.appendChild(addTarget('blocklyFlyout', { left: 62, top: 117, right: 313, bottom: 700 }));
            addTarget('sprite-selector_sprite-selector_x', { left: 930, top: 404, right: 1212, bottom: 700 });
        });
        const page = { target: HINT_TARGETS.SPRITE_LIST, alsoTarget: HINT_TARGETS.PALETTE };

        test('puts the balloon at the bottom of the code area', () => {
            const { getByTestId, queryByTestId } = renderHint(page);
            expect(getByTestId('lesson-hint').getAttribute('data-side')).toBe('code-area-bottom');
            expect(getByTestId('lesson-hint').style.left).toBe('918px');
            expect(queryByTestId('lesson-hint-dim')).not.toBeInTheDocument();
        });

        test('puts a ring on both places, and leaves them and the code area lit', () => {
            const { getByTestId, getAllByTestId } = renderHint({ ...page, spotlight: true });
            expect(getAllByTestId('lesson-hint-press-ring').map((el) => el.style.left)).toEqual(['926px', '58px']);
            const holes = getByTestId('lesson-hint-dim').querySelectorAll('[data-hole]');
            expect(Array.from(holes, (el) => el.getAttribute('x'))).toEqual(['926', '58', '309']);
        });
    });

    test('with a focus, the ring is on the one thing to press, or on the pane when it is not found', () => {
        const blocks = addTarget('blocks_blocks_x', { left: 0, top: 0, right: 800, bottom: 600 });
        blocks.innerHTML = '<svg class="blocklyFlyout"><g class="motion_movesteps blocklyBlock"></g></svg>';
        const setRect = (el, r) => {
            el.getBoundingClientRect = () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top });
        };
        setRect(blocks.querySelector('.blocklyFlyout'), { left: 60, top: 80, right: 300, bottom: 600 });
        setRect(blocks.querySelector('g'), { left: 70, top: 110, right: 184, bottom: 148 });
        const focus = { kind: HINT_FOCUS.PALETTE_BLOCK, opcode: 'motion_movesteps', category: 'motion' };

        const lit = renderHint({ spotlight: true, focus });
        const hole = lit.getByTestId('lesson-hint-press-ring');
        expect(hole.style.left).toBe('66px');
        expect(hole.style.top).toBe('106px');
        expect(hole.style.width).toBe('122px');
        lit.unmount();

        // パレットに無いブロック（なかまのボタンも無い）: パレットの場所を照らす
        const fallback = renderHint({ spotlight: true, focus: { ...focus, opcode: 'looks_say', category: 'x' } });
        const pane = fallback.getByTestId('lesson-hint-press-ring');
        expect(pane.style.left).toBe('56px');
        expect(pane.style.width).toBe('248px');
    });

    test('the Ruby of the step is shown line by line, beside the blocks (the blocks on the left)', () => {
        const scratchBlocks = makeScratchBlocks();
        const { getByTestId, getAllByTestId } = renderHint({
            scratchBlocks,
            blocksXml: '<xml><block type="motion_movesteps"></block></xml>',
            ruby: 'when_flag_clicked do\n  move(10)\nend\n',
        });
        const compare = getByTestId('lesson-hint-compare');
        const lines = getAllByTestId('lesson-hint-ruby-line').map((el) => el.textContent);
        // 字下げを残す。最後の改行で空の行を足さない
        expect(lines).toEqual(['when_flag_clicked do', '  move(10)', 'end']);
        expect(compare.firstChild).toContainElement(getByTestId('lesson-hint-blocks'));
        expect(compare.lastChild).toContainElement(getByTestId('lesson-hint-ruby'));
        // 2 つを並べるので、吹き出しを広げる
        expect(getByTestId('lesson-hint')).toHaveAttribute('data-compare', 'true');
    });

    test('the Ruby is shown alone when the step has no blocks, and nothing when it has none', () => {
        const alone = renderHint({ ruby: 'move(10)' });
        expect(alone.getByTestId('lesson-hint-ruby').textContent).toBe('move(10)');
        expect(alone.queryByTestId('lesson-hint-compare')).not.toBeInTheDocument();
        expect(alone.getByTestId('lesson-hint')).toHaveAttribute('data-compare', 'false');
        alone.unmount();

        const none = renderHint({ ruby: null });
        expect(none.queryByTestId('lesson-hint-ruby')).not.toBeInTheDocument();
    });

    test('a place of the Ruby tab is pointed at with a yellow ring instead of darkening around it', () => {
        const editor = addTarget('', { left: 0, top: 120, right: 900, bottom: 560 });
        editor.setAttribute('data-testid', 'ruby-editor');
        const ringed = renderHint({ target: HINT_TARGETS.RUBY_EDITOR, spotlight: true });
        const ring = ringed.getByTestId('lesson-hint-ring');
        expect(ring.style.left).toBe('-4px');
        expect(ring.style.top).toBe('116px');
        expect(ring.style.width).toBe('908px');
        expect(ringed.queryByTestId('lesson-hint-spotlight')).not.toBeInTheDocument();
        ringed.unmount();

        // ルビータブの外の場所は輪で指さない
        const plain = renderHint({ target: HINT_TARGETS.PALETTE });
        expect(plain.queryByTestId('lesson-hint-ring')).not.toBeInTheDocument();
    });

    test('shows the tip for a click in the wrong place above the title', () => {
        const tip = { id: 'gui.lessons.challenge.blocks-l0-click-block.wrongPlace', defaultMessage: 'Wrong place' };
        const { getByTestId, queryByTestId, rerender } = renderHint({ tip });
        expect(getByTestId('lesson-hint-tip')).toHaveAttribute('role', 'alert');
        expect(getByTestId('lesson-hint-tip').textContent).toContain('Code Area');
        rerender(
            <IntlProvider locale="en" messages={en}>
                <LessonHint
                    count={7}
                    index={1}
                    target={HINT_TARGETS.PALETTE}
                    title={title}
                    onClose={jest.fn()}
                    onNext={jest.fn()}
                    onPrev={jest.fn()}
                />
            </IntlProvider>,
        );
        expect(queryByTestId('lesson-hint-tip')).not.toBeInTheDocument();
    });

    test('re-measures when the target appears later (tab switch)', () => {
        const { getByTestId, queryByTestId } = renderHint({ spotlight: true });
        // 押す場所も見る場所も出ていないあいだは、明るく残すものが無いので暗くしない（画面が全部暗くなる）
        expect(queryByTestId('lesson-hint-dim')).not.toBeInTheDocument();
        expect(queryByTestId('lesson-hint-press-ring')).not.toBeInTheDocument();
        addTarget('blocks_blocks_x', { left: 0, top: 0, right: 800, bottom: 600 }).appendChild(
            (() => {
                const el = document.createElement('div');
                el.className = 'blocklyToolbox';
                el.getBoundingClientRect = () => ({
                    left: 0,
                    top: 100,
                    right: 60,
                    bottom: 600,
                    width: 60,
                    height: 500,
                });
                return el;
            })(),
        );
        act(() => {
            jest.advanceTimersByTime(400);
        });
        expect(getByTestId('lesson-hint-press-ring').style.top).toBe('96px');
    });

    test('draws the blocks in a read-only workspace and gives the editor workspace back', () => {
        const scratchBlocks = makeScratchBlocks();
        const { getByTestId, unmount } = renderHint({
            scratchBlocks,
            blocksXml: '<xml><block type="looks_nextcostume"></block></xml>',
            mediaPath: './static/blocks-media/default/',
        });
        const div = getByTestId('lesson-hint-blocks');
        expect(scratchBlocks.inject).toHaveBeenCalledTimes(1);
        expect(scratchBlocks.inject.mock.calls[0][0]).toBe(div);
        expect(scratchBlocks.inject.mock.calls[0][1]).toEqual(
            expect.objectContaining({ readOnly: true, media: './static/blocks-media/default/' }),
        );
        expect(scratchBlocks.common.setMainWorkspace).toHaveBeenCalledWith(scratchBlocks.main);
        expect(scratchBlocks.Xml.domToWorkspace).toHaveBeenCalledWith(
            'dom:<xml><block type="looks_nextcostume"></block></xml>',
            scratchBlocks.workspace,
        );
        expect(scratchBlocks.Events.enable).toHaveBeenCalled();
        // 中身の大きさ（100×50 を 0.8 倍 + 余白 8px）に合わせて広げる
        expect(div.style.width).toBe('96px');
        expect(div.style.height).toBe('56px');
        expect(scratchBlocks.workspace.translate).toHaveBeenCalledWith(8, 8);
        unmount();
        expect(scratchBlocks.workspace.dispose).toHaveBeenCalledTimes(1);
    });

    test('shrinks the blocks that are wider than the balloon so that their right end is not cut off', () => {
        const scratchBlocks = makeScratchBlocks();
        scratchBlocks.workspace.getBlocksBoundingBox = () => ({ left: 0, top: 0, right: 500, bottom: 50 });
        scratchBlocks.workspace.setScale = jest.fn((scale) => {
            scratchBlocks.workspace.scale = scale;
        });
        // 吹き出しの幅で 216px までしか見えない（.blocks は max-width: 100%）
        const rect = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
            return { width: Math.min(parseFloat(this.style.width) || 0, 216) };
        });
        const { getByTestId } = renderHint({
            scratchBlocks,
            blocksXml: '<xml><block type="looks_sayforsecs"></block></xml>',
            mediaPath: './static/blocks-media/default/',
        });
        rect.mockRestore();
        const div = getByTestId('lesson-hint-blocks');
        // 500×0.8 + 16 = 416px → 見える 216px（中身 200px = 500 × 0.4）に縮める
        expect(scratchBlocks.workspace.setScale).toHaveBeenCalledWith(0.4);
        // 枠の幅は縮める前のまま（見える幅は max-width: 100% が決める。#5217）
        expect(div.style.width).toBe('416px');
        expect(div.style.height).toBe('36px');
    });

    // 0.55 倍より小さいと字が読めない（#5304）
    describe('blocks that do not fit at the readable size (0.55 times)', () => {
        const BLOCKS_XML = '<xml><block type="looks_sayforsecs"></block></xml>';
        let available;
        let mocks;

        const wideBlocks = (width) => {
            const scratchBlocks = makeScratchBlocks();
            scratchBlocks.workspace.getBlocksBoundingBox = () => ({ left: 0, top: 0, right: width, bottom: 50 });
            scratchBlocks.workspace.setScale = jest.fn((scale) => {
                scratchBlocks.workspace.scale = scale;
            });
            return scratchBlocks;
        };

        beforeEach(() => {
            available = 320;
            mocks = [
                // CSS と同じ決まり: 枠は使える幅まで（max-width: 100%）。min-width は max-width より強い
                jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
                    const width = Math.min(parseFloat(this.style.width) || 0, available);
                    return {
                        width: Math.max(width, parseFloat(this.style.minWidth) || 0),
                        height: parseFloat(this.style.height) || 300,
                    };
                }),
                jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => available),
            ];
        });

        afterEach(() => mocks.forEach((mock) => mock.mockRestore()));

        test('are drawn at 0.55 times in a frame that scrolls sideways, not smaller', () => {
            const scratchBlocks = wideBlocks(1000);
            const { getByTestId } = renderHint({ scratchBlocks, blocksXml: BLOCKS_XML });
            expect(scratchBlocks.workspace.scale).toBeCloseTo(0.55);
            // 1000×0.55 + 16 = 566px。右の端まで枠の中にある
            expect(getByTestId('lesson-hint-blocks').style.minWidth).toBe('566px');
            expect(getByTestId('lesson-hint-blocks-frame')).toContainElement(getByTestId('lesson-hint-blocks'));
            const css = fs.readFileSync(
                path.resolve(__dirname, '../../../src/components/lesson-hint/lesson-hint.css'),
                'utf8',
            );
            const rule = css.slice(css.indexOf('\n.blocks-frame {')).split('}')[0];
            expect(rule).toContain('overflow-x: auto');
        });

        test('widen the balloon when there are only blocks', () => {
            const { getByTestId } = renderHint({ scratchBlocks: wideBlocks(1000), blocksXml: BLOCKS_XML });
            expect(getByTestId('lesson-hint').getAttribute('data-roomy')).toBe('true');
        });

        test('do not widen the balloon over the palette', () => {
            // 1024×768: パレットの右が 313px。右の端が 640px の吹き出しは、500px に広げるとパレットを隠す
            const blocks = addTarget('blocks_blocks_x', { left: 0, top: 86, right: 645, bottom: 768 });
            blocks.appendChild(addTarget('blocklyFlyout', { left: 62, top: 117, right: 313, bottom: 768 }));
            blocks.appendChild(addTarget('blocklySvg', { left: 0, top: 117, right: 645, bottom: 768 }));
            addTarget('x', { left: 654, top: 117, right: 1016, bottom: 709 }).setAttribute(
                'data-testid',
                'koshien-practice-game',
            );
            const { getByTestId } = renderHint({ scratchBlocks: wideBlocks(1000), blocksXml: BLOCKS_XML });
            const balloon = getByTestId('lesson-hint');
            expect(balloon.getAttribute('data-roomy')).toBe('true');
            expect(balloon.style.getPropertyValue('--hint-max-width')).toBe('352px');
        });

        test('do not widen the balloon over the practice board, also when it is opened later (#5564)', () => {
            const { getByTestId } = renderHint({ scratchBlocks: wideBlocks(1000), blocksXml: BLOCKS_XML });
            const balloon = getByTestId('lesson-hint');
            const maxWidth = () => parseFloat(balloon.style.getPropertyValue('--hint-max-width'));
            expect(maxWidth()).toBe(500);
            // 右下の角の吹き出しは右の端が画面の端の 8px 手前。ふつうの幅（352px）はパネルにかからず、500px はかかる
            const right = window.innerWidth - 8 - 372;
            const board = addTarget('x', { left: right - 222, top: 0, right, bottom: window.innerHeight });
            board.setAttribute('data-testid', 'studuino-practice-board');
            act(() => {
                jest.advanceTimersByTime(300);
            });
            expect(balloon.getAttribute('data-roomy')).toBe('true');
            expect(maxWidth()).toBeLessThanOrEqual(372);
            expect(maxWidth()).toBeGreaterThan(352);
            // たたむと、また広げる
            board.remove();
            act(() => {
                jest.advanceTimersByTime(300);
            });
            expect(maxWidth()).toBe(500);
        });

        test('a dragged balloon comes back when the practice board is folded and opened again (#5616)', () => {
            const right = window.innerWidth - 8 - 372;
            const addBoard = () => {
                const el = addTarget('x', { left: right - 222, top: 0, right, bottom: window.innerHeight });
                el.setAttribute('data-testid', 'studuino-practice-board');
                return el;
            };
            const board = addBoard();
            const { getByTestId } = renderHint({ scratchBlocks: wideBlocks(1000), blocksXml: BLOCKS_XML });
            const balloon = getByTestId('lesson-hint');
            balloon.getBoundingClientRect = () => {
                const left = parseFloat(balloon.style.left) || 0;
                const top = parseFloat(balloon.style.top) || 0;
                const width =
                    parseFloat(balloon.style.maxWidth) ||
                    parseFloat(balloon.style.getPropertyValue('--hint-max-width')) ||
                    352;
                return { left, top, right: left + width, bottom: top + 300, width, height: 300 };
            };
            // 見張りの間隔を待たずに、同じ描画で直る（ずれた場所を見せない）
            const resize = () => fireEvent(window, new Event('resize'));
            resize();
            const start = parseFloat(balloon.style.left);
            drag(getByTestId('lesson-hint-drag-handle'), { x: start + 10, y: 500 }, { x: start - 10, y: 440 });
            const dragged = balloon.getAttribute('style');
            expect(parseFloat(balloon.style.left)).toBe(start - 20);
            board.remove();
            resize();
            // 500px に広がり、右の端に収めるために左へずれる
            expect(balloon.style.left).toBe(`${window.innerWidth - 8 - 500}px`);
            addBoard();
            resize();
            expect(balloon.getAttribute('style')).toBe(dragged);
        });

        test('a balloon dragged while the practice board is folded does not hide the board when it opens (#5616)', () => {
            const right = window.innerWidth - 8 - 372;
            const { getByTestId } = renderHint({ scratchBlocks: wideBlocks(1000), blocksXml: BLOCKS_XML });
            const balloon = getByTestId('lesson-hint');
            balloon.getBoundingClientRect = () => {
                const left = parseFloat(balloon.style.left) || 0;
                const top = parseFloat(balloon.style.top) || 0;
                const width = parseFloat(balloon.style.getPropertyValue('--hint-max-width')) || 352;
                return { left, top, right: left + width, bottom: top + 300, width, height: 300 };
            };
            const resize = () => fireEvent(window, new Event('resize'));
            resize();
            const edge = () => {
                const { left, right: r } = balloon.getBoundingClientRect();
                return { left, right: r };
            };
            const start = edge();
            expect(start.right - start.left).toBe(500);
            drag(
                getByTestId('lesson-hint-drag-handle'),
                { x: start.left + 10, y: 500 },
                { x: start.left + 6, y: 440 },
            );
            const wide = edge();
            const board = addTarget('x', { left: right - 222, top: 0, right, bottom: window.innerHeight });
            board.setAttribute('data-testid', 'studuino-practice-board');
            resize();
            // 狭くなった分は左をあけ、右の端を保つ。幅も動かした場所で決めるので、少しもかからない（#5636）
            expect(edge()).toEqual({ left: right, right: wide.right });
            board.remove();
            resize();
            expect(edge()).toEqual(wide);
        });

        // 広げる幅は、動かしていないときの置き場所ではなく、生徒が動かした場所で決める（#5636）
        describe('widened after the student dragged the balloon (#5636)', () => {
            const { innerHeight } = window;
            // ふつうの幅（352px）と 372px まではかからず、500px に広げると横に重なるパネル
            const right = window.innerWidth - 8 - 372;
            // はじめの窓では、吹き出し（高さ 300px）の上の端より 50px 下まである
            const bottom = innerHeight - 8 - 300 + 50;
            const resize = (height = window.innerHeight) => {
                window.innerHeight = height;
                fireEvent(window, new Event('resize'));
            };
            const page = (props) => (
                <IntlProvider locale="en" messages={en}>
                    <LessonHint
                        count={7}
                        index={1}
                        target={HINT_TARGETS.PALETTE}
                        title={title}
                        onClose={jest.fn()}
                        onFinish={jest.fn()}
                        onNext={jest.fn()}
                        onPrev={jest.fn()}
                        {...props}
                    />
                </IntlProvider>
            );
            const setup = () => {
                const blocksPage = page({ scratchBlocks: wideBlocks(1000), blocksXml: BLOCKS_XML });
                const utils = render(blocksPage);
                const balloon = utils.getByTestId('lesson-hint');
                balloon.getBoundingClientRect = () => {
                    const left = parseFloat(balloon.style.left) || 0;
                    const top = parseFloat(balloon.style.top) || 0;
                    const width =
                        parseFloat(balloon.style.maxWidth) ||
                        parseFloat(balloon.style.getPropertyValue('--hint-max-width')) ||
                        352;
                    return { left, top, right: left + width, bottom: top + 300, width, height: 300 };
                };
                resize();
                const moveBy = (x, y) => {
                    const { left, top } = balloon.getBoundingClientRect();
                    const from = { x: left + 10, y: top + 10 };
                    drag(utils.getByTestId('lesson-hint-drag-handle'), from, { x: from.x + x, y: from.y + y });
                };
                return { ...utils, balloon, blocksPage, box: () => balloon.getBoundingClientRect(), moveBy };
            };
            const addBoard = () =>
                addTarget('x', { left: right - 222, top: 0, right, bottom }).setAttribute(
                    'data-testid',
                    'studuino-practice-board',
                );
            afterEach(() => {
                window.innerHeight = innerHeight;
            });

            test('does not get wider over the practice board when the window gets higher', () => {
                addBoard();
                const { balloon, box, moveBy } = setup();
                moveBy(0, -60);
                const dragged = balloon.getAttribute('style');
                expect(box().left).toBeGreaterThanOrEqual(right);
                resize(innerHeight + 300);
                expect(balloon.getAttribute('style')).toBe(dragged);
                const { top, width } = box();
                moveBy(0, -10);
                resize();
                expect(box()).toMatchObject({ top: top - 10, width });
                expect(box().left).toBeGreaterThanOrEqual(right);
                resize(innerHeight);
                expect(box()).toMatchObject({ top: top - 10, width });
            });

            test('does not cover the practice board on a page seen before the drag', () => {
                window.innerHeight = innerHeight + 300;
                addBoard();
                const { balloon, blocksPage, box, moveBy, rerender } = setup();
                // 動かす前は基板の下に置くので、広い
                expect(box().width).toBe(500);
                rerender(page({ index: 0 }));
                expect(box().width).toBe(352);
                moveBy(0, -310);
                rerender(blocksPage);
                expect(balloon.getAttribute('data-roomy')).toBe('true');
                expect(box().top).toBeLessThan(bottom);
                expect(box().left).toBeGreaterThanOrEqual(right);
            });

            test('comes back to the width it was dragged at, also over the board', () => {
                window.innerHeight = innerHeight + 300;
                addBoard();
                const { balloon, box, moveBy } = setup();
                moveBy(0, -310);
                expect(box().width).toBe(500);
                const dragged = balloon.getAttribute('style');
                resize(innerHeight + 200);
                resize(innerHeight + 300);
                expect(balloon.getAttribute('style')).toBe(dragged);
            });

            test('keeps the wide width when the student put it over the palette', () => {
                const blocks = addTarget('blocks_blocks_x', { left: 0, top: 86, right: 645, bottom: 768 });
                blocks.appendChild(addTarget('blocklyFlyout', { left: 62, top: 117, right: 313, bottom: 768 }));
                blocks.appendChild(addTarget('blocklySvg', { left: 0, top: 117, right: 645, bottom: 768 }));
                const { box, moveBy } = setup();
                moveBy(100 - box().left, -60);
                resize(innerHeight + 100);
                expect(box()).toMatchObject({ left: 100, width: 500 });
            });

            // 動かした場所の右には、授業で見るステージがある
            describe('with the stage on the right', () => {
                const stageLeft = 660;
                beforeEach(() => {
                    addTarget('stage_stage-wrapper_x', { left: stageLeft, top: 117, right: 1016, bottom: 709 });
                });

                test('does not get wider over the stage on the next page', () => {
                    addBoard();
                    const { balloon, blocksPage, box, moveBy, rerender } = setup();
                    rerender(page({ index: 0 }));
                    // 基板の上で、ステージのすぐ左に置く（基板はもう隠れているので、広げても新しくは隠さない）
                    moveBy(300 - box().left, -60);
                    expect(box().right).toBeLessThanOrEqual(stageLeft);
                    rerender(blocksPage);
                    expect(balloon.getAttribute('data-roomy')).toBe('true');
                    expect(box().left).toBe(300);
                    expect(box().right).toBeLessThanOrEqual(stageLeft);
                });

                test('keeps the wide width when the student put it over the stage', () => {
                    const { box, moveBy } = setup();
                    moveBy(400 - box().left, -60);
                    resize(innerHeight + 100);
                    expect(box()).toMatchObject({ left: 400, width: 500 });
                });
            });
        });

        test('narrow the balloon again when a lower window brings it up to the practice board (#5564)', () => {
            const innerHeight = window.innerHeight;
            // ふつうの幅（352px）はかからず、500px は横に重なるパネル。はじめは吹き出し（高さ 300px）の上にある
            const right = window.innerWidth - 8 - 372;
            addTarget('x', { left: right - 222, top: 0, right, bottom: innerHeight - 8 - 300 }).setAttribute(
                'data-testid',
                'studuino-practice-board',
            );
            const { getByTestId } = renderHint({ scratchBlocks: wideBlocks(1000), blocksXml: BLOCKS_XML });
            const maxWidth = () => parseFloat(getByTestId('lesson-hint').style.getPropertyValue('--hint-max-width'));
            expect(maxWidth()).toBe(500);
            try {
                window.innerHeight = innerHeight - 100;
                act(() => {
                    window.dispatchEvent(new Event('resize'));
                });
                expect(maxWidth()).toBeLessThanOrEqual(372);
                expect(maxWidth()).toBeGreaterThan(352);
            } finally {
                window.innerHeight = innerHeight;
            }
        });

        test('do not widen the balloon until its taller blocks reach the practice board above it (#5564)', () => {
            // 高さ 300px の吹き出しのすぐ上までのパネル。絵が 0.55 倍より大きくなる幅まで広げると、高くなって届く
            addTarget('x', {
                left: 0,
                top: 0,
                right: window.innerWidth,
                bottom: window.innerHeight - 8 - 300,
            }).setAttribute('data-testid', 'studuino-practice-board');
            // 600×0.55 + 16 = 346px。枠（320px）が 26px 広がるまでは、0.55 倍のまま
            const { getByTestId } = renderHint({ scratchBlocks: wideBlocks(600), blocksXml: BLOCKS_XML });
            const maxWidth = parseFloat(getByTestId('lesson-hint').style.getPropertyValue('--hint-max-width'));
            expect(maxWidth).toBeGreaterThan(352);
            expect(maxWidth).toBeLessThanOrEqual(352 + 26);
        });

        test('the height at a frame width is rounded up as it is drawn (#5564)', () => {
            const heightAt = (frameWidth) =>
                hintBlocksHeight({ readableWidth: 346, readableHeight: 117, frameWidth });
            // 枠に入らないあいだは 0.55 倍のまま。上限は 0.8 倍
            expect(heightAt(320)).toBe(117);
            // 101 × 400 / 330 + 16 = 138.4…
            expect(heightAt(416)).toBe(139);
            // 101 × 0.8 / 0.55 + 16 = 162.9…
            expect(heightAt(900)).toBe(163);
        });

        test('widen the balloon when fewer lines of text make up for the taller blocks (#5564)', () => {
            const size = mocks[0].getMockImplementation();
            // 400px より広いと、文の行が減って 20px 低くなる吹き出し。絵が高くなる分（10px）を足しても 300px に届かない
            mocks[0].mockImplementation(function () {
                if (this.getAttribute('data-testid') !== 'lesson-hint') return size.call(this);
                return { width: 352, height: parseFloat(this.style.maxWidth) > 400 ? 280 : 300 };
            });
            addTarget('x', {
                left: 0,
                top: 0,
                right: window.innerWidth,
                bottom: window.innerHeight - 8 - 300,
            }).setAttribute('data-testid', 'studuino-practice-board');
            const { getByTestId } = renderHint({ scratchBlocks: wideBlocks(600), blocksXml: BLOCKS_XML });
            const balloon = getByTestId('lesson-hint');
            expect(balloon.style.getPropertyValue('--hint-max-width')).toBe('500px');
            // 測るために変えた幅を残さない
            expect(balloon.style.maxWidth).toBe('');
        });

        test('do not count the enlarged blocks as the normal height when a panel is opened later (#5564)', () => {
            const { getByTestId } = renderHint({ scratchBlocks: wideBlocks(600), blocksXml: BLOCKS_XML });
            const balloon = getByTestId('lesson-hint');
            const maxWidth = () => parseFloat(balloon.style.getPropertyValue('--hint-max-width'));
            expect(maxWidth()).toBe(500);
            // 広げたあとに描き直した絵（0.55 倍の 44px から 10px 高い。jsdom には ResizeObserver が無いので、ここで書く）
            getByTestId('lesson-hint-blocks').style.height = '54px';
            // いまの高さ（300px）では 5px 届き、ふつうの幅の高さ（290px）では届かないパネル
            addTarget('x', {
                left: 0,
                top: 0,
                right: window.innerWidth,
                bottom: window.innerHeight - 8 - 295,
            }).setAttribute('data-testid', 'studuino-practice-board');
            act(() => {
                jest.advanceTimersByTime(300);
            });
            expect(maxWidth()).toBeGreaterThan(352);
            expect(maxWidth()).toBeLessThan(500);
        });

        // ふつうの幅でもパネルに重なるページ（小さいステージ）。絵を縮めていたとき（#5304 の前）より高くしない（#5600）
        describe('over a practice panel that the normal width already covers', () => {
            const MARGIN = 8;
            // 絵のほか（ヘッダー・文・ボタン）の高さ
            const REST = 200;
            const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
            // 画面の下から `reach` px まで来るパネル
            const addPanel = (reach) => {
                const panel = addTarget('x', {
                    left: 0,
                    top: 0,
                    right: window.innerWidth,
                    bottom: window.innerHeight - MARGIN - reach,
                });
                panel.setAttribute('data-testid', 'studuino-practice-board');
                return panel;
            };
            const blocksOf = (right, bottom) => {
                const scratchBlocks = wideBlocks(right);
                scratchBlocks.workspace.getBlocksBoundingBox = () => ({ left: 0, top: 0, right, bottom });
                return scratchBlocks;
            };
            const frameStyle = () => byTestId('lesson-hint-blocks-frame').style;

            beforeEach(() => {
                const size = mocks[0].getMockImplementation();
                // 吹き出しの高さは、絵の枠の高さで決まる
                mocks[0].mockImplementation(function () {
                    if (this.getAttribute('data-testid') !== 'lesson-hint') return size.call(this);
                    const blocks = parseFloat(byTestId('lesson-hint-blocks').style.height) || 0;
                    const { height, maxHeight } = frameStyle();
                    const frame = parseFloat(height) || Math.min(blocks, parseFloat(maxHeight) || Infinity);
                    return { width: 352, height: REST + frame };
                });
            });

            test('keeps the height it had with the shrunk blocks, and scrolls the frame down', () => {
                addPanel(REST);
                const scratchBlocks = blocksOf(1000, 300);
                const { getByTestId } = renderHint({ scratchBlocks, blocksXml: BLOCKS_XML });
                // 縮めていたとき: 300 × 0.304 + 16 = 107.2。いま: 300 × 0.55 + 16 = 181
                expect(frameStyle().maxHeight).toBe('108px');
                expect(frameStyle().overflowY).toBe('auto');
                expect(getByTestId('lesson-hint').style.getPropertyValue('--hint-max-width')).toBe('352px');
                // 絵は 0.55 倍のまま。測るために変えた高さを残さない
                expect(scratchBlocks.workspace.scale).toBeCloseTo(0.55);
                expect(frameStyle().height).toBe('');
            });

            // 前は、0.8 倍で描いた絵で吹き出しがいっぱいになると、スクロールバーの分だけ狭い枠に合わせて縮めていた
            test('counts the scroll bar of the balloon that the blocks had when they were drawn at 0.8 times', () => {
                mocks[1].mockImplementation(function () {
                    // 0.8 倍: 300 × 0.8 + 16 = 256px
                    return parseFloat(this.style.height) >= 256 ? available - 15 : available;
                });
                addPanel(REST);
                renderHint({ scratchBlocks: blocksOf(1000, 300), blocksXml: BLOCKS_XML });
                // 300 × 0.8 × 289 / 800 + 16 = 102.7
                expect(frameStyle().maxHeight).toBe('103px');
            });

            test('is as tall as the blocks again when the panel is folded', () => {
                const panel = addPanel(REST);
                renderHint({ scratchBlocks: blocksOf(1000, 300), blocksXml: BLOCKS_XML });
                expect(frameStyle().maxHeight).toBe('108px');
                panel.remove();
                act(() => {
                    jest.advanceTimersByTime(300);
                });
                expect(frameStyle().maxHeight).toBe('');
                addPanel(REST);
                act(() => {
                    jest.advanceTimersByTime(300);
                });
                expect(frameStyle().maxHeight).toBe('108px');
            });

            test('is as tall as the blocks when even that does not reach the panel', () => {
                addPanel(REST + 181);
                const { getByTestId } = renderHint({ scratchBlocks: blocksOf(1000, 300), blocksXml: BLOCKS_XML });
                expect(getByTestId('lesson-hint').getAttribute('data-roomy')).toBe('true');
                expect(frameStyle().maxHeight).toBe('');
            });

            test('does not get 1px taller by rounding, without a scroll bar for it', () => {
                addPanel(REST);
                // 500.9 × 0.55 + 16 < 320 なので広げない。300 × 0.6069 + 16 = 198.07、前は 300 × 0.6065 + 16 = 197.95
                const { getByTestId } = renderHint({ scratchBlocks: blocksOf(500.9, 300), blocksXml: BLOCKS_XML });
                expect(getByTestId('lesson-hint').getAttribute('data-roomy')).toBe('false');
                expect(getByTestId('lesson-hint-blocks').style.height).toBe('199px');
                expect(frameStyle().maxHeight).toBe('198px');
                expect(frameStyle().overflowY).toBe('hidden');
            });
        });

        test('are stacked above the Ruby when there is Ruby', () => {
            const { getByTestId } = renderHint({
                scratchBlocks: wideBlocks(1000),
                blocksXml: BLOCKS_XML,
                ruby: 'say("Hello!", 2)',
            });
            expect(getByTestId('lesson-hint-compare').getAttribute('data-stacked')).toBe('true');
        });

        test('change nothing when they fit at 0.55 times', () => {
            // 500×0.55 + 16 = 291px ≤ 320px
            const alone = renderHint({ scratchBlocks: wideBlocks(500), blocksXml: BLOCKS_XML });
            expect(alone.getByTestId('lesson-hint').getAttribute('data-roomy')).toBe('false');
            alone.unmount();
            const beside = renderHint({
                scratchBlocks: wideBlocks(500),
                blocksXml: BLOCKS_XML,
                ruby: 'say("Hello!", 2)',
            });
            expect(beside.getByTestId('lesson-hint-compare').getAttribute('data-stacked')).toBe('false');
        });

        test('the next page starts with its own width again', () => {
            const hint = (scratchBlocks, blocksXml) => (
                <IntlProvider locale="en" messages={en}>
                    <LessonHint
                        count={7}
                        index={1}
                        target={HINT_TARGETS.PALETTE}
                        title={title}
                        scratchBlocks={scratchBlocks}
                        blocksXml={blocksXml}
                        onClose={jest.fn()}
                        onNext={jest.fn()}
                        onPrev={jest.fn()}
                    />
                </IntlProvider>
            );
            const { getByTestId, rerender } = render(hint(wideBlocks(1000), BLOCKS_XML));
            expect(getByTestId('lesson-hint').getAttribute('data-roomy')).toBe('true');
            rerender(hint(wideBlocks(100), '<xml><block type="looks_nextcostume"></block></xml>'));
            expect(getByTestId('lesson-hint').getAttribute('data-roomy')).toBe('false');
        });
    });

    describe('fitting the blocks beside the Ruby', () => {
        const BLOCKS_XML = '<xml><block type="looks_sayforsecs"></block></xml>';
        // 横に並べた Ruby の幅と、2 つを並べる幅。flex は 2 つを style の幅に比例して縮める
        const RUBY_WIDTH = 416;
        let rowWidth;
        let rect;
        let resize;
        let notifyResize;
        let requestFrame;
        let runFrame;
        let cancelFrame;
        let disconnect;
        const originalResizeObserver = window.ResizeObserver;

        const frameWidth = (div) => {
            const width = parseFloat(div.style.width) || 0;
            return Math.min(width, (width * rowWidth) / (width + RUBY_WIDTH));
        };

        const renderWideBlocks = () => {
            const scratchBlocks = makeScratchBlocks();
            scratchBlocks.workspace.getBlocksBoundingBox = () => ({ left: 0, top: 0, right: 500, bottom: 50 });
            scratchBlocks.workspace.setScale = jest.fn((scale) => {
                scratchBlocks.workspace.scale = scale;
            });
            const utils = renderHint({
                scratchBlocks,
                blocksXml: BLOCKS_XML,
                mediaPath: './static/blocks-media/default/',
            });
            const div = utils.getByTestId('lesson-hint-blocks');
            // 描いた中身の幅（左右の余白 8px を含む）
            const drawnWidth = () => 500 * scratchBlocks.workspace.scale + 16;
            return { ...utils, scratchBlocks, div, drawnWidth };
        };

        beforeEach(() => {
            rowWidth = 432;
            rect = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
                return { width: frameWidth(this) };
            });
            // 次の描画（requestAnimationFrame）は、runFrame を呼ぶまで進めない
            let frame = null;
            requestFrame = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
                frame = callback;
                return 1;
            });
            cancelFrame = jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
                frame = null;
            });
            runFrame = () => {
                const callback = frame;
                frame = null;
                if (callback) callback();
            };
            resize = () => {
                notifyResize();
                runFrame();
            };
            disconnect = jest.fn();
            window.ResizeObserver = class {
                constructor(callback) {
                    notifyResize = callback;
                }
                observe() {}
                disconnect() {
                    disconnect();
                }
            };
        });

        afterEach(() => {
            rect.mockRestore();
            requestFrame.mockRestore();
            cancelFrame.mockRestore();
            window.ResizeObserver = originalResizeObserver;
        });

        test('the frame does not get narrower than the drawn blocks after shrinking them (#5217)', () => {
            const { div, drawnWidth } = renderWideBlocks();
            // 500×0.8 + 16 = 416px が、同じ幅の Ruby と並んで 216px になる
            expect(frameWidth(div)).toBe(216);
            expect(drawnWidth()).toBeCloseTo(216);
        });

        test('the blocks keep a readable width beside the Ruby (0.55 times)', () => {
            rowWidth = 2000;
            const { getByTestId } = renderHint({
                blocksXml: BLOCKS_XML,
                ruby: 'say("Hello!", 2)',
                scratchBlocks: makeScratchBlocks(),
            });
            // 100×0.55 + 16。CSS が、並べる幅の半分までこの幅を守る
            expect(
                getByTestId('lesson-hint-compare').firstElementChild.style.getPropertyValue(
                    '--hint-blocks-min-width',
                ),
            ).toBe('71px');
        });

        test('fits the blocks again when the width of the frame changes', () => {
            const { div, drawnWidth, scratchBlocks, unmount } = renderWideBlocks();
            rowWidth = 232;
            act(() => resize());
            expect(frameWidth(div)).toBe(116);
            expect(drawnWidth()).toBeCloseTo(116);
            // 広がったときは元の大きさ（0.8 倍）まで戻し、それより大きくしない
            rowWidth = 2000;
            act(() => resize());
            expect(scratchBlocks.workspace.scale).toBeCloseTo(0.8);
            // 高さを書いただけの知らせでは描き直さない
            scratchBlocks.workspace.setScale.mockClear();
            act(() => resize());
            expect(scratchBlocks.workspace.setScale).not.toHaveBeenCalled();
            unmount();
            expect(disconnect).toHaveBeenCalledTimes(1);
        });

        // 知らせの中で高さを書くと、ブラウザが「ResizeObserver loop completed with undelivered notifications」の
        // エラーを window に上げる（dev server では画面をおおう）
        test('fits the blocks in the next frame, not inside the ResizeObserver callback', () => {
            const { scratchBlocks, unmount } = renderWideBlocks();
            const { setScale } = scratchBlocks.workspace;
            setScale.mockClear();
            rowWidth = 232;
            act(() => notifyResize());
            expect(setScale).not.toHaveBeenCalled();
            act(() => runFrame());
            expect(setScale).toHaveBeenCalledTimes(1);
            // 次の描画の前に吹き出しが消えたら、捨てたワークスペースに描かない
            rowWidth = 432;
            act(() => notifyResize());
            unmount();
            act(() => runFrame());
            expect(setScale).toHaveBeenCalledTimes(1);
        });

        test('a small growth right after shrinking is ignored, so that a scroll bar does not make it flicker', () => {
            const { scratchBlocks } = renderWideBlocks();
            const { setScale } = scratchBlocks.workspace;
            // 縮め直していなければ、少しの広がりにも合わせる
            rowWidth = 452;
            setScale.mockClear();
            act(() => resize());
            expect(setScale).toHaveBeenCalledTimes(1);
            // スクロールバーが出て狭くなり（合わせ直す）、低くなって消えて元の幅に戻る（合わせ直さない）
            rowWidth = 432;
            act(() => resize());
            expect(setScale).toHaveBeenCalledTimes(2);
            rowWidth = 452;
            act(() => resize());
            expect(setScale).toHaveBeenCalledTimes(2);
        });
    });

    test('stacks the scripts vertically so that they do not overlap in the read-only workspace', () => {
        const scratchBlocks = makeScratchBlocks();
        // domToWorkspace は x / y の無いスクリプトを同じ位置（0, 0）に置く。
        // 読み取り専用のワークスペースでは workspace.cleanUp() が動かさない（isMovable() が false）
        const makeBlock = (height, shape) => {
            const block = {
                xy: { x: 0, y: 0 },
                getBoundingRectangle: () => ({
                    left: block.xy.x,
                    top: block.xy.y,
                    right: block.xy.x + 200,
                    bottom: block.xy.y + height,
                }),
                moveBy: jest.fn((dx, dy) => {
                    block.xy = { x: block.xy.x + dx, y: block.xy.y + dy };
                }),
                getSvgRoot: () => ({ getAttribute: () => shape }),
            };
            return block;
        };
        const first = makeBlock(60, 'hat');
        const second = makeBlock(40, 'hat');
        const third = makeBlock(30, null);
        scratchBlocks.workspace.getTopBlocks = () => [first, second, third];
        renderHint({
            scratchBlocks,
            blocksXml:
                '<xml><block type="event_whenkeypressed"></block><block type="event_whenthisspriteclicked"></block></xml>',
            mediaPath: './static/blocks-media/default/',
        });
        const rects = [first, second, third].map((block) => block.getBoundingRectangle());
        expect(rects[0].top).toBe(0);
        // 前のスクリプトの下から始める（ハットは帽子の分も空ける）
        expect(rects[1].top).toBeGreaterThanOrEqual(rects[0].bottom + 16);
        expect(rects[2].top).toBeGreaterThan(rects[1].bottom);
        rects.forEach((rect) => expect(rect.left).toBe(0));
    });

    test('disposes the read-only workspace when drawing fails, and still shows the text', () => {
        const scratchBlocks = makeScratchBlocks();
        scratchBlocks.Xml.domToWorkspace = jest.fn(() => {
            throw new Error('bad xml');
        });
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const { getByTestId, unmount } = renderHint({
            scratchBlocks,
            blocksXml: '<xml><block type="nope"></block></xml>',
            mediaPath: './static/blocks-media/default/',
        });
        expect(getByTestId('lesson-hint-title')).toBeInTheDocument();
        expect(scratchBlocks.Events.enable).toHaveBeenCalledTimes(1);
        expect(scratchBlocks.common.setMainWorkspace).toHaveBeenCalledWith(scratchBlocks.main);
        expect(scratchBlocks.workspace.dispose).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalled();
        unmount();
        // 捨てたワークスペースをもう一度 dispose しない
        expect(scratchBlocks.workspace.dispose).toHaveBeenCalledTimes(1);
        warn.mockRestore();
    });

    describe('dragging', () => {
        // jsdom は layout をしないので、吹き出しの大きさと画面の大きさを決めておく
        let size;
        const { innerWidth, innerHeight } = window;
        afterEach(() => {
            window.innerWidth = innerWidth;
            window.innerHeight = innerHeight;
        });
        const setup = (props = {}) => {
            size = { width: 300, height: 200 };
            window.innerWidth = 1000;
            window.innerHeight = 600;
            const utils = renderHint({ target: null, ...props });
            const balloon = utils.getByTestId('lesson-hint');
            balloon.getBoundingClientRect = () => {
                const left = parseFloat(balloon.style.left) || 0;
                const top = parseFloat(balloon.style.top) || 0;
                return { left, top, right: left + size.width, bottom: top + size.height, ...size };
            };
            act(() => {
                jest.advanceTimersByTime(400);
            });
            return { ...utils, balloon, handle: utils.getByTestId('lesson-hint-drag-handle') };
        };

        test('moves the balloon by the drag (mouse) and hides the tail', () => {
            const { balloon, handle } = setup();
            // 指す場所の無いページなので真ん中: (1000-300)/2, (600-200)/2
            expect(balloon.style.left).toBe('350px');
            expect(balloon.style.top).toBe('200px');
            drag(handle, { x: 400, y: 210 }, { x: 300, y: 110 });
            expect(balloon.style.left).toBe('250px');
            expect(balloon.style.top).toBe('100px');
            expect(balloon.getAttribute('data-dragged')).toBe('true');
        });

        test('a balloon that pointed at a place loses its tail once dragged, but the spotlight stays', () => {
            // しっぽがあるのは、グループの無い場所（どこでしょうのクイズなど）だけ
            addTarget('x', { left: 100, top: 150, right: 400, bottom: 550 }).dataset.testid =
                'lesson-part-quiz-panel';
            const { balloon, handle, getByTestId } = setup({ target: HINT_TARGETS.PART_QUIZ, spotlight: true });
            expect(balloon.querySelector('[data-balloon-arrow]')).not.toBeNull();
            drag(handle, { x: 400, y: 210 }, { x: 450, y: 260 });
            expect(balloon.querySelector('[data-balloon-arrow]')).toBeNull();
            expect(getByTestId('lesson-hint-spotlight')).toBeInTheDocument();
        });

        test('moves the balloon by touch too', () => {
            const { balloon, handle } = setup();
            drag(handle, { x: 400, y: 210 }, { x: 420, y: 260 }, 'touch');
            expect(balloon.style.left).toBe('370px');
            expect(balloon.style.top).toBe('250px');
        });

        test('cannot be dragged off the screen', () => {
            const { balloon, handle } = setup();
            drag(handle, { x: 400, y: 210 }, { x: -500, y: -500 });
            expect(balloon.style.left).toBe('8px');
            expect(balloon.style.top).toBe('8px');
            drag(handle, { x: 10, y: 10 }, { x: 5000, y: 5000 });
            expect(balloon.style.left).toBe('692px');
            expect(balloon.style.top).toBe('392px');
        });

        test('keeps the dragged position on the next page', () => {
            const { balloon, handle, rerender } = setup();
            drag(handle, { x: 400, y: 210 }, { x: 300, y: 110 });
            rerender(
                <IntlProvider locale="en" messages={en}>
                    <LessonHint
                        count={7}
                        index={2}
                        target={null}
                        title={title}
                        onClose={jest.fn()}
                        onInsertCode={jest.fn()}
                        onNext={jest.fn()}
                        onPrev={jest.fn()}
                    />
                </IntlProvider>,
            );
            act(() => {
                jest.advanceTimersByTime(400);
            });
            expect(balloon.style.left).toBe('250px');
            expect(balloon.style.top).toBe('100px');
        });

        const place = (balloon) => [balloon.style.left, balloon.style.top];
        const resizeBalloon = (width, height) => {
            size = { width, height };
            act(() => {
                jest.advanceTimersByTime(400);
            });
        };
        const resizeWindow = (width, height) => {
            window.innerWidth = width;
            window.innerHeight = height;
            fireEvent(window, new Event('resize'));
        };

        test('comes back to the dragged place after a bigger page pushed it inside the screen (#5616)', () => {
            const { balloon, handle } = setup();
            drag(handle, { x: 400, y: 210 }, { x: 700, y: 390 });
            expect(place(balloon)).toEqual(['650px', '380px']);
            resizeBalloon(500, 400);
            expect(place(balloon)).toEqual(['492px', '192px']);
            resizeBalloon(300, 200);
            expect(place(balloon)).toEqual(['650px', '380px']);
        });

        test('comes back to the dragged place after the window was small for a while (#5616)', () => {
            const { balloon, handle } = setup();
            drag(handle, { x: 400, y: 210 }, { x: 700, y: 390 });
            resizeWindow(667, 375);
            expect(place(balloon)).toEqual(['359px', '167px']);
            resizeWindow(1000, 600);
            expect(place(balloon)).toEqual(['650px', '380px']);
        });

        test('dragged while it is pushed inside, starts from the place on the screen and keeps the new place (#5616)', () => {
            const { balloon, handle } = setup();
            drag(handle, { x: 400, y: 210 }, { x: 700, y: 390 });
            resizeBalloon(500, 400);
            // 見えている場所（492, 192）のヘッダーをつかむ。手ぶれだけでは、覚えている場所を変えない
            drag(handle, { x: 600, y: 200 }, { x: 601, y: 201 });
            resizeBalloon(300, 200);
            expect(place(balloon)).toEqual(['650px', '380px']);
            resizeBalloon(500, 400);
            drag(handle, { x: 600, y: 200 }, { x: 580, y: 190 });
            expect(place(balloon)).toEqual(['472px', '182px']);
            resizeBalloon(300, 200);
            expect(place(balloon)).toEqual(['472px', '182px']);
        });

        test('dragged past the edge, remembers the place on the screen, not the place of the pointer (#5616)', () => {
            const { balloon, handle } = setup();
            drag(handle, { x: 400, y: 210 }, { x: 5000, y: 5000 });
            expect(place(balloon)).toEqual(['692px', '392px']);
            resizeBalloon(200, 100);
            expect(place(balloon)).toEqual(['692px', '392px']);
        });

        test('a press with a few pixels of jitter does not move the balloon (the tail stays)', () => {
            const { balloon, handle } = setup();
            drag(handle, { x: 400, y: 210 }, { x: 402, y: 211 });
            expect(balloon.style.left).toBe('350px');
            expect(balloon.getAttribute('data-dragged')).toBe('false');
        });

        test('a mouse released where no pointerup came (outside the window) ends the drag', () => {
            const { balloon, handle } = setup();
            fireEvent.pointerDown(handle, {
                clientX: 400,
                clientY: 210,
                button: 0,
                pointerType: 'mouse',
                pointerId: 1,
            });
            fireEvent.pointerMove(window, {
                clientX: 300,
                clientY: 110,
                buttons: 1,
                pointerType: 'mouse',
                pointerId: 1,
            });
            expect(balloon.style.left).toBe('250px');
            // ボタンを押していない move（pointerup を取りこぼした）では動かさず、ドラッグを終える
            fireEvent.pointerMove(window, {
                clientX: 200,
                clientY: 50,
                buttons: 0,
                pointerType: 'mouse',
                pointerId: 1,
            });
            fireEvent.pointerMove(window, {
                clientX: 100,
                clientY: 50,
                buttons: 1,
                pointerType: 'mouse',
                pointerId: 1,
            });
            expect(balloon.style.left).toBe('250px');
            expect(balloon.style.top).toBe('100px');
        });

        test('pressing the close button in the header does not start a drag', () => {
            const { balloon, getByTestId, onClose } = setup();
            const close = getByTestId('lesson-hint-close');
            fireEvent.pointerDown(close, { clientX: 600, clientY: 210, button: 0, pointerId: 1 });
            fireEvent.pointerMove(window, { clientX: 100, clientY: 100, pointerId: 1 });
            fireEvent.pointerUp(window, { clientX: 100, clientY: 100, pointerId: 1 });
            fireEvent.click(close);
            expect(balloon.style.left).toBe('350px');
            expect(balloon.getAttribute('data-dragged')).toBe('false');
            expect(onClose).toHaveBeenCalledTimes(1);
        });
    });

    test('shows a note when the blocks could not be converted', () => {
        const { getByTestId, queryByTestId } = renderHint({ blocksError: true });
        expect(getByTestId('lesson-hint-blocks-error')).toBeInTheDocument();
        expect(queryByTestId('lesson-hint-blocks')).not.toBeInTheDocument();
    });

    test('shows the note under the title when given (the read-and-build first page)', () => {
        const note = { id: 'gui.lessonHint.readDiagram.answerAtEnd', defaultMessage: 'x' };
        const { getByTestId, unmount } = renderHint({ index: 0, note }, { locale: 'ja', messages: ja });
        expect(getByTestId('lesson-hint-note')).toHaveTextContent('答えはヒントの最後のページにあるよ');
        unmount();
        const { queryByTestId } = renderHint();
        expect(queryByTestId('lesson-hint-note')).toBeNull();
    });

    test('keeps its height below the lesson task bar (inline max-height only when the bar is there)', () => {
        const without = renderHint();
        expect(without.getByTestId('lesson-hint').style.maxHeight).toBe('');
        without.unmount();
        const bar = addTarget('bar', { left: 0, top: 40, right: 1024, bottom: 80 });
        bar.setAttribute('data-testid', 'lesson-task-bar');
        const { getByTestId } = renderHint();
        // 画面の高さ（jsdom は 768）からバーの下端（80）と上下の余白（8 × 2）を引いた高さ
        expect(getByTestId('lesson-hint').style.maxHeight).toBe(`${window.innerHeight - 80 - 16}px`);
    });

    test('shows the label above the blocks naming whose program it is (read-and-build answer page)', () => {
        const label = {
            message: { id: 'gui.lessonHint.readDiagram.answerOf', defaultMessage: 'Program of {name}' },
            name: { id: 'gui.lessons.activityDiagram.codeSprite', defaultMessage: 'Cat' },
        };
        const sb = makeScratchBlocks();
        const shown = renderHint(
            { index: 2, count: 3, label, blocksXml: '<xml></xml>', scratchBlocks: sb },
            { locale: 'ja', messages: ja },
        );
        expect(shown.getByTestId('lesson-hint-blocks-label')).toHaveTextContent('ネコのプログラム');
        shown.unmount();
        const sprite = renderHint({
            index: 2,
            count: 3,
            label: { ...label, name: 'Penguin 2' },
            blocksXml: '<xml></xml>',
            scratchBlocks: makeScratchBlocks(),
        });
        expect(sprite.getByTestId('lesson-hint-blocks-label')).toHaveTextContent('Program of Penguin 2');
        sprite.unmount();
        // ブロックが無いページ・見出しの無いページには出さない
        const none = renderHint({ index: 2, count: 3, label });
        expect(none.queryByTestId('lesson-hint-blocks-label')).toBeNull();
        none.unmount();
        const plain = renderHint({ blocksXml: '<xml></xml>', scratchBlocks: makeScratchBlocks() });
        expect(plain.queryByTestId('lesson-hint-blocks-label')).toBeNull();
    });
});

test('the small tag does not hide the text of an answer problem: it is on the left of the panel (#5621)', () => {
    const rects = {
        'lesson-task-bar': [0, 40, 1024, 80],
        'lesson-task-bar-hint': [678, 46, 740, 74],
        'lesson-answer-panel': [544, 86, 1016, 592],
        'lesson-hint-minimized': [0, 0, 280, 30],
    };
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
        const [left, top, right, bottom] = rects[this.dataset.testid] || [0, 0, 0, 0];
        return { left, top, right, bottom, width: right - left, height: bottom - top };
    };
    try {
        const { getByTestId } = render(
            <IntlProvider locale="ja" messages={{}} onError={() => {}}>
                <div data-testid="lesson-task-bar" />
                <div data-testid="lesson-task-bar-hint" />
                <div data-testid="lesson-answer-panel" />
                <LessonHintMinimized count={3} index={0} title="ヒント" onRestore={() => {}} />
            </IntlProvider>,
        );
        expect(parseFloat(getByTestId('lesson-hint-minimized').style.left) + 280).toBeLessThanOrEqual(544);
    } finally {
        Element.prototype.getBoundingClientRect = original;
    }
});
