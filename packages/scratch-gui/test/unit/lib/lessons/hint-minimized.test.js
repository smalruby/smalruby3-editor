import {
    MINIMIZED_HEADING_MAX,
    minimizedHintPosition,
    shortHintHeading,
} from '../../../../src/lib/lessons/hint-minimized';

describe('shortHintHeading', () => {
    test('takes the first sentence and drops the emphasis marks', () => {
        expect(shortHintHeading('**イベント**のブロックを置こう。つぎに…')).toBe('イベントのブロックを置こう。');
        expect(shortHintHeading('Drag the **hat** block. Then…')).toBe('Drag the hat block.');
    });

    test('takes the first line', () => {
        expect(shortHintHeading('旗を押そう\nネコが動くよ')).toBe('旗を押そう');
    });

    test('cuts a long heading with …', () => {
        const long = 'あ'.repeat(MINIMIZED_HEADING_MAX + 5);
        expect(shortHintHeading(long)).toBe(`${'あ'.repeat(MINIMIZED_HEADING_MAX)}…`);
    });

    test('empty without text', () => {
        expect(shortHintHeading(null)).toBe('');
        expect(shortHintHeading('')).toBe('');
    });
});

describe('minimizedHintPosition', () => {
    // 1300×600・課題バーは 48〜88px・「ヒント」ボタンは右の端の近く・ステージの列は右（中サイズ）
    const viewport = { left: 0, top: 88, width: 1300, height: 600 };
    const bar = { left: 0, top: 48, right: 1300, bottom: 88 };
    const hintButton = { left: 1000, top: 56, right: 1060, bottom: 80 };
    const chip = { width: 200, height: 28 };

    test('just under the bar, the right end under the hint button when nothing is below', () => {
        expect(minimizedHintPosition({ bar, hintButton, stage: null, chip, viewport })).toEqual({
            left: 860,
            top: 94,
        });
    });

    test('moves to the left of the stage column so the stage buttons stay free', () => {
        const stage = { left: 820, top: 88, right: 1300, bottom: 600 };
        expect(minimizedHintPosition({ bar, hintButton, stage, chip, viewport })).toEqual({
            left: 614,
            top: 94,
        });
    });

    test('a stage column that does not reach the band of the tag does not move it', () => {
        const stage = { left: 820, top: 300, right: 1300, bottom: 600 };
        expect(minimizedHintPosition({ bar, hintButton, stage, chip, viewport }).left).toBe(860);
    });

    test('moves to the right of the palette when it would cover the palette (SP)', () => {
        const sp = { left: 56, top: 40, width: 844, height: 390 };
        const spBar = { left: 56, top: 0, right: 844, bottom: 40 };
        const button = { left: 500, top: 8, right: 560, bottom: 32 };
        const palette = { left: 56, top: 40, right: 368, bottom: 390 };
        expect(
            minimizedHintPosition({ bar: spBar, hintButton: button, stage: null, palette, chip, viewport: sp }),
        ).toEqual({ left: 374, top: 46 });
        // パレットの右に入らないときは、ずらさない
        const wide = { width: 500, height: 28 };
        expect(
            minimizedHintPosition({ bar: spBar, hintButton: button, stage: null, palette, chip: wide, viewport: sp })
                .left,
        ).toBe(64);
    });

    test('stays inside the screen (and right of the SP side rail)', () => {
        const narrow = { left: 60, top: 88, width: 360, height: 640 };
        const button = { left: 240, top: 56, right: 300, bottom: 80 };
        const stage = { left: 100, top: 88, right: 360, bottom: 300 };
        expect(minimizedHintPosition({ bar, hintButton: button, stage, chip, viewport: narrow })).toEqual({
            left: 68,
            top: 94,
        });
    });

    // R1 の 0-4 を 844×390 の横向きのスマホで開いたとき（#3376）。ルビータブのツールバーが課題バーのすぐ下にあり、
    // 札を課題バーの下に置くと、ヒントが指す「命令一覧」と「自動置換」のスイッチを覆って押せなかった
    test('moves under the toolbar controls it would cover (SP, the Ruby tab)', () => {
        const sp = { left: 56, top: 40, width: 844, height: 390 };
        const spBar = { left: 56, top: 0, right: 844, bottom: 40 };
        const button = { left: 502, top: 6, right: 562, bottom: 34 };
        const wide = { width: 288, height: 30 };
        const controls = [
            { left: 64, top: 46, right: 100, bottom: 82 }, // ▶
            { left: 231, top: 42, right: 325, bottom: 87 }, // 命令一覧
            { left: 330, top: 42, right: 420, bottom: 87 }, // 自動置換
        ];
        const position = minimizedHintPosition({
            bar: spBar,
            hintButton: button,
            stage: null,
            chip: wide,
            viewport: sp,
            obstacles: controls,
        });
        expect(position).toEqual({ left: 274, top: 93 });
        // どのボタンとも重ならない
        controls.forEach((c) => {
            const apart =
                position.left >= c.right ||
                position.left + wide.width <= c.left ||
                position.top >= c.bottom ||
                position.top + wide.height <= c.top;
            expect(apart).toBe(true);
        });
    });

    // R1 の 0-4 を 844×390 の横向きで開き、命令一覧も開いているとき（#3384）。ツールバーの下へ下げた札が、
    // 命令一覧の見出しの「◀」を覆っていた。命令一覧の右（エディタの上の端）へ横にずらす
    describe('with the command list open (SP, #3384)', () => {
        const sp = { left: 56, top: 40, width: 844, height: 390 };
        const spBar = { left: 56, top: 0, right: 844, bottom: 40 };
        const button = { left: 502, top: 6, right: 562, bottom: 34 };
        const wide = { width: 288, height: 30 };
        const toolbar = [
            { left: 64, top: 46, right: 100, bottom: 82 }, // ▶
            { left: 231, top: 42, right: 325, bottom: 87 }, // 命令一覧
            { left: 330, top: 42, right: 420, bottom: 87 }, // 自動置換
        ];
        const close = { left: 284, top: 93, right: 328, bottom: 137 }; // ◀
        const search = { left: 64, top: 146, right: 328, bottom: 190 }; // 検索の欄
        const panel = { left: 56, top: 88, right: 337, bottom: 390 };
        const apart = (position, c) =>
            position.left >= c.right ||
            position.left + wide.width <= c.left ||
            position.top >= c.bottom ||
            position.top + wide.height <= c.top;

        test('moves to the right of the command list, keeping the ◀, the search box and the switches free', () => {
            const position = minimizedHintPosition({
                bar: spBar,
                hintButton: button,
                stage: null,
                chip: wide,
                viewport: sp,
                obstacles: [...toolbar, close, search],
                panels: [panel],
            });
            expect(position).toEqual({ left: 343, top: 93 });
            [...toolbar, close, search].forEach((c) => expect(apart(position, c)).toBe(true));
        });

        test('moves under the ◀ and the search box when it does not fit right of the list', () => {
            const narrow = { ...sp, width: 600 };
            const position = minimizedHintPosition({
                bar: spBar,
                hintButton: button,
                stage: null,
                chip: wide,
                viewport: narrow,
                obstacles: [...toolbar, close, search],
                panels: [panel],
            });
            expect(position.top).toBe(196);
            [...toolbar, close, search].forEach((c) => expect(apart(position, c)).toBe(true));
        });

        test('does not move onto the stage column right of the list', () => {
            const stage = { left: 500, top: 40, right: 844, bottom: 390 };
            const position = minimizedHintPosition({
                bar: spBar,
                hintButton: button,
                stage,
                chip: wide,
                viewport: sp,
                obstacles: [...toolbar, close, search],
                panels: [panel],
            });
            expect(position.left + wide.width).toBeLessThanOrEqual(stage.left);
            [...toolbar, close, search].forEach((c) => expect(apart(position, c)).toBe(true));
        });

        test('a panel that the tag does not cover does not move it (PC)', () => {
            const side = { left: 0, top: 130, right: 280, bottom: 600 };
            expect(minimizedHintPosition({ bar, hintButton, stage: null, chip, viewport, panels: [side] })).toEqual({
                left: 860,
                top: 94,
            });
        });
    });

    test('controls that the tag does not cover do not move it (PC)', () => {
        const controls = [
            { left: 300, top: 94, right: 400, bottom: 130 },
            { left: 410, top: 94, right: 500, bottom: 130 },
        ];
        expect(minimizedHintPosition({ bar, hintButton, stage: null, chip, viewport, obstacles: controls })).toEqual({
            left: 860,
            top: 94,
        });
    });

    test('stays inside the screen even when the controls push it down', () => {
        const low = { left: 0, top: 88, width: 1300, height: 140 };
        const controls = [{ left: 800, top: 90, right: 1100, bottom: 130 }];
        expect(
            minimizedHintPosition({ bar, hintButton, stage: null, chip, viewport: low, obstacles: controls }).top,
        ).toBe(104);
    });

    test('without the bar: under the top of the usable screen, at the right end', () => {
        expect(
            minimizedHintPosition({
                bar: null,
                hintButton: null,
                stage: null,
                chip,
                viewport: { ...viewport, top: 0 },
            }),
        ).toEqual({ left: 1092, top: 6 });
    });
});
