/* eslint-env jest */
/**
 * チャレンジを開いたときに 1 回だけ、ヒント 1 が直すように言うスクリプトをスクリプトエリアに写す hook（#4898）。
 */
import { act, renderHook } from '@testing-library/react';
import { HINT_TARGETS } from '../../../../src/lib/lessons/hint-targets';
import { useStartScript } from '../../../../src/lib/lessons/use-start-script';

const rectOf = (left, top, right, bottom) => () => ({
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
});
const place = (html, rects) => {
    document.body.innerHTML = html;
    Object.entries(rects).forEach(([selector, r]) => {
        document.querySelector(selector).getBoundingClientRect = rectOf(...r);
    });
};

const drawBlocks = () => {
    document.querySelector('[data-testid="lesson-hint-blocks"]').innerHTML = '<svg><g data-id="b"></g></svg>';
};

// `lowest` はスクリプトを上に動かせる限り（いちばん下の短いスクリプトは、上の端まで上がらない）
const setUp = ({ lowest = -Infinity } = {}) => {
    place(
        '<div class="blocks_blocks_x"><svg class="blocklySvg"><g id="script"><path class="blocklyPath"/></g></svg>' +
            '<svg class="blocklyFlyout"></svg></div><div data-testid="lesson-hint"><div data-testid="lesson-hint-blocks"></div></div>',
        {
            '.blocklySvg': [0, 117, 923, 801],
            '.blocklyFlyout': [62, 117, 313, 801],
            '.blocklyPath': [365, 1192, 527, 1241],
            '[data-testid="lesson-hint"]': [325, 250, 677, 669],
        },
    );
    drawBlocks();
    const workspace = {
        scrollX: 100,
        scrollY: -500,
        scroll: jest.fn((x, y) => {
            const path = document.querySelector('.blocklyPath');
            const r = path.getBoundingClientRect();
            const left = r.left + x - workspace.scrollX;
            const top = Math.max(lowest, r.top + y - workspace.scrollY);
            workspace.scrollX = x;
            workspace.scrollY += top - r.top;
            path.getBoundingClientRect = rectOf(left, top, left + 162, top + 49);
        }),
        getBlockById: (id) => (id === 'click' ? { getSvgRoot: () => document.querySelector('#script') } : null),
    };
    const block = { id: 'click', opcode: 'event_whenthisspriteclicked', fields: {}, inputs: {} };
    const vm = { editingTarget: { blocks: { getScripts: () => ['click'], getBlock: () => block } } };
    return { workspace, vm, scratchBlocks: { getMainWorkspace: () => workspace } };
};

const challenge = (target = HINT_TARGETS.PALETTE, startScript = { hat: 'event_whenthisspriteclicked' }) => ({
    challenge: { startScript, steps: [{ target, blocks: 'when_clicked do\nend\n' }] },
});

describe('useStartScript', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
        jest.useRealTimers();
        document.body.innerHTML = '';
    });
    const wait = (ms = 1000) => act(() => jest.advanceTimersByTime(ms));
    const render = (props) =>
        renderHook((p) => useStartScript(p), { initialProps: { current: null, session: 0, ...props } });

    test('scrolls the script to the right of the balloon when the challenge opens', () => {
        const { workspace, ...rest } = setUp();
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(), session: 1 });
        wait();
        expect(workspace.scroll).toHaveBeenCalledTimes(1);
        expect(workspace.scroll).toHaveBeenCalledWith(100 + (689 - 365), -500 + (129 - 1192));
    });

    test('waits until the blocks in the balloon are drawn, because the balloon gets wider', () => {
        const { workspace, ...rest } = setUp();
        const balloon = document.querySelector('[data-testid="lesson-hint"]');
        const wide = balloon.getBoundingClientRect;
        balloon.getBoundingClientRect = rectOf(325, 300, 606, 600);
        document.querySelector('[data-testid="lesson-hint-blocks"]').innerHTML = '';
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(), session: 1 });
        wait();
        expect(workspace.scroll).not.toHaveBeenCalled();
        balloon.getBoundingClientRect = wide;
        drawBlocks();
        wait();
        expect(workspace.scroll).toHaveBeenCalledWith(100 + (689 - 365), -500 + (129 - 1192));
    });

    test('goes under the balloon when the script cannot scroll up to the top (1024x768)', () => {
        const rest = setUp({ lowest: 346 });
        document.querySelector('.blocklySvg').getBoundingClientRect = rectOf(0, 117, 647, 801);
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(), session: 1 });
        wait();
        expect(document.querySelector('.blocklyPath').getBoundingClientRect()).toMatchObject({ left: 337, top: 681 });
    });

    test('a hint for the code area keeps clear of the scripts by itself, so the balloon is ignored', () => {
        const { workspace, ...rest } = setUp();
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(HINT_TARGETS.CODE_AREA), session: 1 });
        wait();
        expect(workspace.scroll).toHaveBeenCalledWith(100 + (337 - 365), -500 + (129 - 1192));
    });

    test('goes under a balloon for the code area that could not keep clear of the script (1024x768)', () => {
        const { workspace, ...rest } = setUp({ lowest: 346 });
        document.querySelector('.blocklySvg').getBoundingClientRect = rectOf(0, 117, 647, 769);
        document.querySelector('[data-testid="lesson-hint"]').getBoundingClientRect = rectOf(325, 129, 677, 483);
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(HINT_TARGETS.CODE_AREA), session: 1 });
        wait(300);
        // まず左上へ動かし、吹き出しがよけるのを待つ
        expect(workspace.scroll).toHaveBeenCalledTimes(1);
        wait(2000);
        expect(document.querySelector('.blocklyPath').getBoundingClientRect()).toMatchObject({ left: 337, top: 495 });
        expect(jest.getTimerCount()).toBe(0);
    });

    describe('a balloon for the palette that hides the head wherever it goes (1300x600)', () => {
        // いちばん左のスクリプトは、スクリプトエリアの真ん中（618）より右に動かない
        const small = () => {
            const rest = setUp();
            document.querySelector('.blocklySvg').getBoundingClientRect = rectOf(0, 117, 923, 569);
            document.querySelector('[data-testid="lesson-hint"]').getBoundingClientRect = rectOf(325, 125, 677, 592);
            const { scroll } = rest.workspace;
            rest.workspace.scroll = jest.fn((x, y) => {
                const { left } = document.querySelector('.blocklyPath').getBoundingClientRect();
                scroll(Math.min(x, rest.workspace.scrollX + 618 - left), y);
            });
            return rest;
        };
        const head = () => document.querySelector('.blocklyPath').getBoundingClientRect();

        test('asks the balloon to go to the side of the stage, and keeps the script out of the way of the next page', () => {
            const rest = small();
            const { rerender, result } = render(rest);
            expect(result.current).toBe(false);
            rerender({ ...rest, current: challenge(), session: 1 });
            wait(300);
            expect(result.current).toBe(true);
            document.querySelector('[data-testid="lesson-hint"]').getBoundingClientRect = rectOf(940, 125, 1292, 592);
            wait(2000);
            // 2 ページ目の吹き出しはパレットのそば（325〜677）にもどるので、左上（337）に置くとスクリプトが丸ごと隠れる
            expect(head()).toMatchObject({ left: 618, top: 129 });
            expect(jest.getTimerCount()).toBe(0);
            // 開き直したら、はじめの置き方から決め直す
            rerender({ ...rest, current: challenge(), session: 2 });
            expect(result.current).toBe(false);
        });

        test('keeps clear of the balloon as before when it has no room beside the stage', () => {
            const rest = small();
            const { rerender, result } = render(rest);
            rerender({ ...rest, current: challenge(), session: 1 });
            wait(3000);
            expect(head()).toMatchObject({ left: 618, top: 129 });
            expect(jest.getTimerCount()).toBe(0);
            // 移れなかったら、頼むのをやめる（あとでステージの大きさを変えたときに、吹き出しが急に移らないように）
            expect(result.current).toBe(false);
        });

        test('does not ask when the head is in sight', () => {
            const rest = setUp();
            const { rerender, result } = render(rest);
            rerender({ ...rest, current: challenge(), session: 1 });
            wait(2000);
            expect(result.current).toBe(false);
        });
    });

    test('does not scroll again until the challenge is opened again', () => {
        const { workspace, ...rest } = setUp();
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(), session: 1 });
        wait();
        rerender({ ...rest, current: challenge(), session: 1 });
        wait();
        expect(workspace.scroll).toHaveBeenCalledTimes(1);
        rerender({ ...rest, current: challenge(), session: 2 });
        wait();
        expect(workspace.scroll).toHaveBeenCalledTimes(2);
    });

    test('does nothing for a challenge without the mark', () => {
        const { workspace, ...rest } = setUp();
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(HINT_TARGETS.PALETTE, null), session: 1 });
        wait();
        expect(workspace.scroll).not.toHaveBeenCalled();
    });

    test('does not scroll when it is mounted again with a challenge already open', () => {
        const { workspace, ...rest } = setUp();
        render({ ...rest, current: challenge(), session: 1 });
        wait();
        expect(workspace.scroll).not.toHaveBeenCalled();
    });

    test('leaves the code area alone once the student has touched it', () => {
        const { workspace, ...rest } = setUp();
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(), session: 1 });
        document.querySelector('.blocklySvg').dispatchEvent(new Event('pointerdown', { bubbles: true }));
        wait();
        expect(workspace.scroll).not.toHaveBeenCalled();
    });

    test('leaves the code area alone once the student has taken a block from the palette', () => {
        const { workspace, ...rest } = setUp();
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(), session: 1 });
        document.querySelector('.blocklyFlyout').dispatchEvent(new Event('pointerdown', { bubbles: true }));
        wait(10000);
        expect(workspace.scroll).not.toHaveBeenCalled();
    });

    test('still scrolls when the student only turns the wheel over the palette', () => {
        const { workspace, ...rest } = setUp();
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(), session: 1 });
        document.querySelector('.blocklyFlyout').dispatchEvent(new Event('wheel', { bubbles: true }));
        wait();
        expect(workspace.scroll).toHaveBeenCalledTimes(1);
    });

    test('does not keep waiting for the balloon when the student has made it small', () => {
        const { workspace, ...rest } = setUp();
        document.querySelector('[data-testid="lesson-hint-blocks"]').innerHTML = '';
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(), session: 1 });
        wait(300);
        expect(workspace.scroll).not.toHaveBeenCalled();
        document.querySelector('[data-testid="lesson-hint"]').remove();
        wait(300);
        expect(workspace.scroll).toHaveBeenCalledTimes(1);
        expect(workspace.scroll).toHaveBeenCalledWith(100 + (337 - 365), -500 + (129 - 1192));
    });

    test('gives up when the code area is not shown', () => {
        const { workspace, ...rest } = setUp();
        document.querySelector('.blocklySvg').getBoundingClientRect = rectOf(0, 0, 0, 0);
        const { rerender } = render(rest);
        rerender({ ...rest, current: challenge(), session: 1 });
        wait(10000);
        expect(workspace.scroll).not.toHaveBeenCalled();
        expect(jest.getTimerCount()).toBe(0);
    });
});
