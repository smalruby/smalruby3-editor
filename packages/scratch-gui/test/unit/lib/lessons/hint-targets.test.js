/**
 * ヒントの吹き出しが指す場所（DOM の探し方）と置き方（純粋関数）。
 */
import { COURSES } from '../../../../src/lib/lessons/courses';
import {
    HINT_CORNERS,
    HINT_FOCUS,
    HINT_SIDES,
    HINT_TARGETS,
    clampHintPosition,
    settleDraggedHint,
    computeHintCornerPlacement,
    computeHintPlacement,
    findHintAvoidRects,
    findHintFocusElement,
    findHintFocusRect,
    findHintClearance,
    findHintCornerArea,
    findHintLookRects,
    findHintTargetRect,
    findRubyLineAtPoint,
    findRubyLineRowRect,
    focusSides,
    hintCoversMore,
    hintGroup,
    hintGroupMaxWidth,
    hintRing,
    hintViewport,
    hintWideWidth,
    preferredSides,
    revealRubyLine,
    scrollRubyEditorBy,
    stageBoundsToRect,
} from '../../../../src/lib/lessons/hint-targets';
import ja from '../../../../src/locales/ja';

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });

// jsdom は layout をしないので getBoundingClientRect を要素ごとに差し替える
const addEl = (className, r, attrs = {}) => {
    const el = document.createElement('div');
    el.className = className;
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    el.getBoundingClientRect = () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top });
    document.body.appendChild(el);
    return el;
};

// 全コースのヒントのページ（`where` は「チャレンジ id とページの番号」）
const allSteps = () =>
    COURSES.flatMap((course) =>
        course.lessons.flatMap((lesson) =>
            lesson.challenges.flatMap((challenge) =>
                challenge.steps.map((step, i) => ({ step, courseId: course.id, where: `${challenge.id} ${i + 1}` })),
            ),
        ),
    );

describe('hint targets: data', () => {
    test('noPalette marks the pages that explain or edit only the scripts already there (#4896)', () => {
        const marked = allSteps().filter(({ step }) => step.noPalette);
        expect(marked.map(({ where }) => where).sort()).toEqual(
            [
                'blocks-l1-arrow-move 3',
                'blocks-l1-arrow-move 4',
                'blocks-l1-arrow-move 5',
                'blocks-l1-repeat 8',
                'catch-l1-bowl 1',
                'ctrl-l5-doorbell 3',
                'ctrl-l5-slow-car 2',
                'mbit-l1-draw 2',
                'polygon-l1-circle 2',
                'polygon-l1-star 2',
                'polygon-l1-triangle 4',
            ].sort(),
        );
        // 印を見るのは、スクリプトエリアの全体を指すページだけ（findHintClearance）
        marked.forEach(({ step }) => {
            expect(step.target).toBe(HINT_TARGETS.CODE_AREA);
            expect(step.focus).toBeNull();
        });
    });

    test('alsoTarget marks the pages that choose a sprite and then use a block of the palette (#5085)', () => {
        const pages = allSteps();
        const marked = pages.filter(({ step }) => step.alsoTarget);
        expect(marked).toHaveLength(14);
        marked.forEach(({ step }) => {
            const places = [step.target, step.alsoTarget];
            expect(places).toContain(HINT_TARGETS.SPRITE_LIST);
            expect(places.some((p) => [HINT_TARGETS.PALETTE, HINT_TARGETS.CODE_AREA].includes(p))).toBe(true);
        });
        // 文言が「**〜をえらんで**」と、スプライトを先にえらばせるのに、ブロックの場所だけを指すページが無い
        const forgotten = pages.filter(
            ({ step }) =>
                [HINT_TARGETS.PALETTE, HINT_TARGETS.CODE_AREA].includes(step.target) &&
                !step.alsoTarget &&
                /\*\*[^*]+をえら(んで|びなおして|ぼう|びなおそう)\*\*/.test(ja[step.title.id]),
        );
        expect(forgotten.map(({ where }) => where)).toEqual([]);
        // スプライトエリアを指すページで絵のあるものは、置くブロックの絵
        const withBlocks = pages.filter(
            ({ step }) => step.target === HINT_TARGETS.SPRITE_LIST && step.blocks && !step.alsoTarget,
        );
        expect(withBlocks.map(({ where }) => where)).toEqual([]);
    });

    test('a page that asks to move the mouse over the stage points at the stage, not at the flag (#4927)', () => {
        const pages = allSteps().filter(
            ({ step, courseId }) =>
                courseId === 'kyou-kara-programmer' &&
                /緑の旗を押して、マウスを(ネコ|ステージ)/.test(ja[step.title.id]),
        );
        expect(pages.map(({ step }) => [step.title.id, step.target, step.spotlight])).toEqual([
            ['gui.lessons.challenge.blocks-l2-chase.step5', HINT_TARGETS.STAGE, true],
            ['gui.lessons.challenge.blocks-l1-if.step8', HINT_TARGETS.STAGE, true],
        ]);
    });

    test('every hint target in the courses is a known target', () => {
        COURSES.forEach((course) =>
            course.lessons.forEach((lesson) =>
                lesson.challenges.forEach((challenge) =>
                    challenge.steps.forEach((step) => {
                        if (step.target !== null) expect(Object.values(HINT_TARGETS)).toContain(step.target);
                    }),
                ),
            ),
        );
    });

    test('every target but the keyboard has preferred sides', () => {
        Object.values(HINT_TARGETS).forEach((target) => {
            const sides = preferredSides(target);
            if (target === HINT_TARGETS.KEYBOARD) expect(sides).toEqual([]);
            else expect(sides.length).toBeGreaterThan(0);
        });
        expect(preferredSides('unknown')).toEqual([]);
    });
});

describe('findHintTargetRect', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
    });

    test('the keyboard and unknown targets have no place', () => {
        expect(findHintTargetRect(HINT_TARGETS.KEYBOARD, document)).toBeNull();
        expect(findHintTargetRect('unknown', document)).toBeNull();
    });

    test('the palette is the union of the toolbox and the flyout inside the Blocks pane', () => {
        const blocks = addEl('blocks_blocks_abc', rect(0, 0, 800, 600));
        const toolbox = document.createElement('div');
        toolbox.className = 'blocklyToolbox';
        toolbox.getBoundingClientRect = () => rect(0, 50, 60, 600);
        const flyout = document.createElement('div');
        flyout.className = 'blocklyFlyout';
        flyout.getBoundingClientRect = () => rect(60, 50, 310, 600);
        blocks.append(toolbox, flyout);
        // 吹き出しの中のワークスペース（Blocks の外）は数えない
        addEl('blocklyFlyout', rect(500, 500, 600, 600));
        expect(findHintTargetRect(HINT_TARGETS.PALETTE, document)).toEqual(rect(0, 50, 310, 600));
    });

    test('the code area is the workspace svg to the right of the flyout', () => {
        const blocks = addEl('blocks_blocks_abc', rect(0, 0, 800, 600));
        const svg = document.createElement('div');
        svg.className = 'blocklySvg';
        svg.getBoundingClientRect = () => rect(0, 50, 800, 600);
        const flyout = document.createElement('div');
        flyout.className = 'blocklyFlyout';
        flyout.getBoundingClientRect = () => rect(60, 50, 310, 600);
        blocks.append(svg, flyout);
        expect(findHintTargetRect(HINT_TARGETS.CODE_AREA, document)).toEqual(rect(310, 50, 800, 600));
    });

    test('hidden elements (no size) are skipped and the next candidate is used', () => {
        addEl('x', rect(0, 0, 0, 0), { 'data-testid': 'mobile-side-rail-play' });
        addEl('green-flag_green-flag_abc', rect(900, 60, 930, 90));
        expect(findHintTargetRect(HINT_TARGETS.GREEN_FLAG, document)).toEqual(rect(900, 60, 930, 90));
    });

    test('the mobile side rail button wins over the desktop tab when visible', () => {
        addEl('x', rect(0, 100, 48, 148), { 'data-testid': 'mobile-side-rail-costume' });
        const list = document.createElement('ul');
        ['code', 'costumes', 'sounds'].forEach((name) => {
            const li = document.createElement('li');
            li.className = 'gui_tab_abc';
            li.getBoundingClientRect = () => rect(100, 0, 200, 40);
            li.textContent = name;
            list.appendChild(li);
        });
        document.body.appendChild(list);
        expect(findHintTargetRect(HINT_TARGETS.COSTUMES_TAB, document)).toEqual(rect(0, 100, 48, 148));
    });

    test('on SP the sprite list is the side rail button, and the balloon sits beside it with a tail (#4936)', () => {
        addEl('x', rect(4, 318, 51, 359), { 'data-testid': 'mobile-side-rail-sprite' });
        const target = findHintTargetRect(HINT_TARGETS.SPRITE_LIST, document);
        expect(target).toEqual(rect(4, 318, 51, 359));
        const placed = computeHintPlacement({
            target,
            balloon: { width: 256, height: 180, header: 38 },
            viewport: { left: 56, top: 40, width: 375, height: 667 },
            sides: preferredSides(HINT_TARGETS.SPRITE_LIST),
        });
        expect(placed.side).toBe(HINT_SIDES.RIGHT);
        expect(placed.top + placed.arrow.y).toBe((318 + 359) / 2);
    });

    test('desktop tabs are picked by their order in the tab list', () => {
        const list = document.createElement('ul');
        [rect(0, 0, 100, 40), rect(100, 0, 200, 40), rect(200, 0, 300, 40)].forEach((r) => {
            const li = document.createElement('li');
            li.className = 'gui_tab_abc';
            li.getBoundingClientRect = () => r;
            list.appendChild(li);
        });
        document.body.appendChild(list);
        expect(findHintTargetRect(HINT_TARGETS.COSTUMES_TAB, document)).toEqual(rect(100, 0, 200, 40));
        expect(findHintTargetRect(HINT_TARGETS.SOUNDS_TAB, document)).toEqual(rect(200, 0, 300, 40));
    });

    // ルビータブは 4 つめのタブ。SP はサイドレールのボタン（#2142）
    test('the Ruby tab is the 4th desktop tab, or the side rail button on SP', () => {
        const list = document.createElement('ul');
        [rect(0, 88, 92, 120), rect(92, 88, 214, 120), rect(214, 88, 290, 120), rect(290, 88, 372, 120)].forEach(
            (r) => {
                const li = document.createElement('li');
                li.className = 'gui_tab_abc';
                li.getBoundingClientRect = () => r;
                list.appendChild(li);
            },
        );
        document.body.appendChild(list);
        expect(findHintTargetRect(HINT_TARGETS.RUBY_TAB, document)).toEqual(rect(290, 88, 372, 120));
        addEl('x', rect(0, 300, 48, 348), { 'data-testid': 'mobile-side-rail-ruby' });
        expect(findHintTargetRect(HINT_TARGETS.RUBY_TAB, document)).toEqual(rect(0, 300, 48, 348));
    });

    // 名前の札（「ガイド」）でも使う場所（#2133）
    test('the stop button, the code tab, the task bar and the hint button are found', () => {
        addEl('stop-all_stop-all-button_abc', rect(0, 0, 10, 10));
        expect(findHintTargetRect(HINT_TARGETS.STOP_BUTTON, document)).toBeNull();
        addEl('stop-all_stop-all_abc', rect(940, 60, 970, 90));
        expect(findHintTargetRect(HINT_TARGETS.STOP_BUTTON, document)).toEqual(rect(940, 60, 970, 90));
        const list = document.createElement('ul');
        [rect(0, 88, 100, 120), rect(100, 88, 200, 120)].forEach((r) => {
            const li = document.createElement('li');
            li.className = 'gui_tab_abc';
            li.getBoundingClientRect = () => r;
            list.appendChild(li);
        });
        document.body.appendChild(list);
        expect(findHintTargetRect(HINT_TARGETS.CODE_TAB, document)).toEqual(rect(0, 88, 100, 120));
        addEl('', rect(0, 48, 1300, 88), { 'data-testid': 'lesson-task-bar' });
        addEl('', rect(1000, 56, 1050, 80), { 'data-testid': 'lesson-task-bar-hint' });
        expect(findHintTargetRect(HINT_TARGETS.TASK_BAR, document)).toEqual(rect(0, 48, 1300, 88));
        expect(findHintTargetRect(HINT_TARGETS.HINT_BUTTON, document)).toEqual(rect(1000, 56, 1050, 80));
    });

    test('the extension button is found by the data-testid of the Smalruby component', () => {
        addEl('extension-button_extension-button-container_abc', rect(0, 540, 60, 600), {
            'data-testid': 'extension-button',
        });
        expect(findHintTargetRect(HINT_TARGETS.EXTENSION_BUTTON, document)).toEqual(rect(0, 540, 60, 600));
    });

    test('the practice partner panel (or its open button) is found and is avoided (#1643)', () => {
        expect(findHintAvoidRects(document)).toEqual([]);
        addEl('', rect(1180, 540, 1260, 570), { 'data-testid': 'lesson-practice-partner-open' });
        expect(findHintTargetRect(HINT_TARGETS.PRACTICE_PARTNER, document)).toEqual(rect(1180, 540, 1260, 570));
        expect(findHintAvoidRects(document)).toEqual([]);
        addEl('', rect(746, 132, 922, 331), { 'data-testid': 'lesson-practice-partner' });
        expect(findHintTargetRect(HINT_TARGETS.PRACTICE_PARTNER, document)).toEqual(rect(746, 132, 922, 331));
        expect(findHintAvoidRects(document)).toEqual([rect(746, 132, 922, 331)]);
    });

    test('the practice board panel of ArtecRobo (or its open button) is found and is avoided (#2170)', () => {
        addEl('', rect(1100, 540, 1180, 570), { 'data-testid': 'studuino-practice-board-open' });
        expect(findHintTargetRect(HINT_TARGETS.PRACTICE_BOARD, document)).toEqual(rect(1100, 540, 1180, 570));
        expect(findHintAvoidRects(document)).toEqual([]);
        addEl('', rect(560, 132, 740, 420), { 'data-testid': 'studuino-practice-board' });
        expect(findHintTargetRect(HINT_TARGETS.PRACTICE_BOARD, document)).toEqual(rect(560, 132, 740, 420));
        expect(findHintAvoidRects(document)).toEqual([rect(560, 132, 740, 420)]);
    });

    test('the practice board of the Studuino mode is found and is avoided (#2801, #3103)', () => {
        expect(findHintTargetRect(HINT_TARGETS.PRACTICE_BOARD, document)).toBeNull();
        expect(findHintAvoidRects(document)).toEqual([]);
        addEl('', rect(930, 132, 1300, 560), { 'data-testid': 'studuino-mode-practice-board' });
        expect(findHintTargetRect(HINT_TARGETS.PRACTICE_BOARD, document)).toEqual(rect(930, 132, 1300, 560));
        expect(findHintAvoidRects(document)).toEqual([rect(930, 132, 1300, 560)]);
    });

    test('the practice game of the koshien in the right column is avoided, also below the green flag (#4979)', () => {
        const game = rect(930, 116, 1292, 546);
        addEl('', game, { 'data-testid': 'koshien-practice-game' });
        expect(findHintAvoidRects(document, HINT_TARGETS.GREEN_FLAG)).toEqual([game]);
        expect(findHintTargetRect(HINT_TARGETS.PRACTICE_GAME, document)).toEqual(game);
        const placed = computeHintPlacement({
            target: rect(930, 82, 962, 114),
            balloon: { width: 352, height: 260 },
            viewport: { left: 0, top: 80, width: 1300, height: 600 },
            sides: preferredSides(HINT_TARGETS.GREEN_FLAG),
            avoid: findHintAvoidRects(document, HINT_TARGETS.GREEN_FLAG),
        });
        expect(placed.left + 352).toBeLessThanOrEqual(game.left);
    });

    test('the list of costumes or sounds is avoided, so the balloon does not hide the 2nd costume (#2146)', () => {
        expect(findHintAvoidRects(document, HINT_TARGETS.COSTUMES_TAB)).toEqual([]);
        addEl('selector_wrapper_abc', rect(0, 117, 150, 563));
        expect(findHintAvoidRects(document, HINT_TARGETS.COSTUMES_TAB)).toEqual([rect(0, 117, 150, 563)]);
    });

    test('a balloon pointing at the code area does not cover the scripts in it (#2146)', () => {
        const blocks = addEl('blocks_blocks_abc', rect(0, 88, 920, 563));
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'blocklySvg');
        const ws = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        ws.setAttribute('class', 'blocklyWorkspace');
        const canvas = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        canvas.setAttribute('class', 'blocklyBlockCanvas');
        const script = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        script.setAttribute('class', 'event_whenflagclicked blocklyBlock blocklyDraggable');
        script.getBoundingClientRect = () => rect(516, 304, 719, 418);
        canvas.appendChild(script);
        ws.appendChild(canvas);
        svg.appendChild(ws);
        blocks.appendChild(svg);
        expect(findHintAvoidRects(document, HINT_TARGETS.CODE_AREA)).toEqual([rect(516, 304, 719, 418)]);
        expect(findHintAvoidRects(document, HINT_TARGETS.PALETTE)).toEqual([]);
    });

    test('the role buttons in the task bar are found by their data-testid (not the note under them)', () => {
        expect(findHintTargetRect(HINT_TARGETS.ROLE_PICKER, document)).toBeNull();
        addEl('', rect(880, 46, 1040, 66), { 'data-testid': 'lesson-task-bar-role-buttons' });
        expect(findHintTargetRect(HINT_TARGETS.ROLE_PICKER, document)).toEqual(rect(880, 46, 1040, 66));
    });

    test('the balloon pointing at the role buttons may cover the practice partner panel (it sits right under them)', () => {
        addEl('', rect(746, 132, 922, 331), { 'data-testid': 'lesson-practice-partner' });
        expect(findHintAvoidRects(document, HINT_TARGETS.ROLE_PICKER)).toEqual([]);
        expect(findHintAvoidRects(document, HINT_TARGETS.PALETTE)).toEqual([rect(746, 132, 922, 331)]);
    });
});

// 指す 1 つのもの（focus）。jsdom は layout をしないので、HTML で組んでから要素ごとに矩形を差し替える
const setRect = (selector, r) => {
    const el = document.querySelector(selector);
    el.getBoundingClientRect = () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top });
    return el;
};

describe('findHintFocusRect / findHintFocusElement (one thing to press)', () => {
    beforeEach(() => {
        document.body.innerHTML = `
            <div class="blocks_blocks_x">
                <div class="blocklyToolbox">
                    <div class="blocklyToolboxCategory" id="motion"></div>
                    <div class="blocklyToolboxCategory" id="events"></div>
                </div>
                <svg class="blocklySvg"><g class="blocklyWorkspace"><g class="blocklyBlockCanvas">
                    <g class="event_whenflagclicked blocklyBlock" id="hat">
                        <path class="blocklyPath"></path>
                        <g class="motion_turnright blocklyBlock" id="turn">
                            <path class="blocklyPath"></path>
                            <g class="math_number blocklyBlock blocklyShadow" id="num"></g>
                        </g>
                    </g>
                </g></g></svg>
                <svg class="blocklyFlyout">
                    <g class="motion_movesteps blocklyBlock" id="fmove"></g>
                    <g class="event_whenflagclicked blocklyBlock" id="fhat"></g>
                </svg>
            </div>
            <div class="selector_wrapper_x">
                <div class="selector_list-item_x" id="c1"></div><div class="selector_list-item_x" id="c2"></div>
                <div class="selector_new-buttons_x"><button class="action-menu_main-button_x" id="cadd"></button></div>
            </div>
            <div class="sprite-selector_add-button_x"><button class="action-menu_main-button_x" id="sadd"></button></div>
            <div class="stage-selector_add-button_x"><button class="action-menu_main-button_x" id="badd"></button></div>
            <button class="sound-editor_round-button_x" id="play"></button>
            <div class="stage_stage-wrapper_x"><canvas id="canvas"></canvas></div>`;
        setRect('.blocklyFlyout', rect(62, 77, 313, 565));
        setRect('.blocklyToolbox', rect(0, 77, 61, 565));
        setRect('#motion', rect(1, 77, 61, 125));
        setRect('#events', rect(1, 221, 61, 269));
        setRect('.blocklySvg', rect(0, 77, 920, 565));
        setRect('#fmove', rect(70, 110, 184, 148));
        // 「旗が押されたとき」はパレットの見えている範囲の下（スクロールしないと見えない）
        setRect('#fhat', rect(70, 2528, 180, 2577));
        setRect('#hat', rect(500, 300, 700, 420));
        setRect('#hat > path', rect(500, 300, 640, 350));
        setRect('#turn', rect(500, 340, 620, 380));
        setRect('#turn > path', rect(500, 340, 620, 380));
        setRect('#num', rect(543, 345, 578, 375));
        setRect('#c1', rect(36, 125, 116, 205));
        setRect('#c2', rect(36, 221, 116, 301));
        setRect('#cadd', rect(30, 540, 74, 584));
        setRect('#sadd', rect(1151, 544, 1195, 588));
        setRect('#badd', rect(1234, 544, 1278, 588));
        setRect('#play', rect(168, 456, 216, 504));
        setRect('#canvas', rect(931, 85, 1291, 355));
    });

    test('a block in the palette, by its opcode (the class of its g)', () => {
        const focus = { kind: HINT_FOCUS.PALETTE_BLOCK, opcode: 'motion_movesteps', category: 'motion' };
        expect(findHintFocusElement(focus, document).id).toBe('fmove');
        expect(findHintFocusRect(focus, document)).toEqual(rect(70, 110, 184, 148));
    });

    test('a block out of the visible palette points at the button of its category', () => {
        const focus = { kind: HINT_FOCUS.PALETTE_BLOCK, opcode: 'event_whenflagclicked', category: 'events' };
        expect(findHintFocusElement(focus, document).id).toBe('events');
        expect(findHintFocusRect(focus, document)).toEqual(rect(1, 221, 61, 269));
    });

    test('a block in the code area is only that block (its path), not the blocks under it', () => {
        const focus = { kind: HINT_FOCUS.CODE_BLOCK, opcode: 'event_whenflagclicked' };
        expect(findHintFocusRect(focus, document)).toEqual(rect(500, 300, 640, 350));
        // パレットのブロックは数えない
        expect(findHintFocusRect({ kind: HINT_FOCUS.CODE_BLOCK, opcode: 'motion_movesteps' }, document)).toBeNull();
    });

    test('the number (shadow) in a block of the code area', () => {
        const focus = { kind: HINT_FOCUS.CODE_FIELD, opcode: 'motion_turnright', shadow: 'math_number' };
        expect(findHintFocusRect(focus, document)).toEqual(rect(543, 345, 578, 375));
        expect(
            findHintFocusRect({ kind: HINT_FOCUS.CODE_FIELD, opcode: 'motion_turnright', shadow: 'x' }, document),
        ).toBeNull();
    });

    test('the nth costume, the play button, the choose-a-costume, choose-a-sprite and choose-a-backdrop buttons', () => {
        expect(findHintFocusRect({ kind: HINT_FOCUS.COSTUME, number: 2 }, document)).toEqual(rect(36, 221, 116, 301));
        expect(findHintFocusRect({ kind: HINT_FOCUS.COSTUME, number: 3 }, document)).toBeNull();
        expect(findHintFocusRect({ kind: HINT_FOCUS.SOUND_PLAY }, document)).toEqual(rect(168, 456, 216, 504));
        expect(findHintFocusRect({ kind: HINT_FOCUS.SPRITE_ADD }, document)).toEqual(rect(1151, 544, 1195, 588));
        expect(findHintFocusRect({ kind: HINT_FOCUS.BACKDROP_ADD }, document)).toEqual(rect(1234, 544, 1278, 588));
        expect(findHintFocusRect({ kind: HINT_FOCUS.COSTUME_ADD }, document)).toEqual(rect(30, 540, 74, 584));
    });

    // 音タブの左の一覧とボタンは、コスチュームタブと同じ部品（asset-panel/selector）。まちがえて音タブを開いた生徒に、
    // 音を足すボタンを指さない（null なら、コスチュームタブを指す）
    test('the costume list and its button are not found while the Sounds tab is open', () => {
        const tabs = document.createElement('ul');
        tabs.innerHTML = ['false', 'false', 'true']
            .map((selected) => `<li class="gui_tab_x" aria-selected="${selected}"></li>`)
            .join('');
        document.body.appendChild(tabs);
        expect(findHintFocusRect({ kind: HINT_FOCUS.COSTUME_ADD }, document)).toBeNull();
        expect(findHintFocusRect({ kind: HINT_FOCUS.COSTUME, number: 2 }, document)).toBeNull();
        tabs.children[2].setAttribute('aria-selected', 'false');
        expect(findHintFocusRect({ kind: HINT_FOCUS.COSTUME_ADD }, document)).toEqual(rect(30, 540, 74, 584));
    });

    test('the sprite on the stage, from the bounds the renderer gives', () => {
        const sprite = { isStage: false, isOriginal: true, drawableID: 3, visible: true };
        const vm = {
            editingTarget: sprite,
            runtime: { targets: [sprite] },
            renderer: {
                getBounds: (id) => (id === 3 ? { left: -60, right: 60, top: 45, bottom: -45 } : null),
                getNativeSize: () => [480, 360],
            },
        };
        // canvas は 360×270（ステージの 0.75 倍）
        expect(findHintFocusRect({ kind: HINT_FOCUS.STAGE_SPRITE }, document, { vm })).toEqual(
            rect(931 + 180 * 0.75, 85 + 135 * 0.75, 931 + 300 * 0.75, 85 + 225 * 0.75),
        );
        expect(findHintFocusRect({ kind: HINT_FOCUS.STAGE_SPRITE }, document)).toBeNull();
    });

    test('unknown or missing focus is null (the balloon points at the target instead), and never throws', () => {
        expect(findHintFocusRect(null, document)).toBeNull();
        expect(findHintFocusRect({ kind: 'unknown' }, document)).toBeNull();
        expect(findHintFocusRect({ kind: HINT_FOCUS.PALETTE_BLOCK, opcode: 'a"]b' }, document)).toBeNull();
        document.body.innerHTML = '';
        Object.values(HINT_FOCUS).forEach((kind) =>
            expect(findHintFocusRect({ kind, opcode: 'motion_movesteps', number: 1 }, document)).toBeNull(),
        );
    });

    test('every kind has preferred sides', () => {
        Object.values(HINT_FOCUS).forEach((kind) => expect(focusSides({ kind }).length).toBeGreaterThan(0));
        expect(focusSides(null)).toEqual([]);
    });

    test('pointing at a palette block avoids the scripts in the code area', () => {
        const move = { kind: HINT_FOCUS.PALETTE_BLOCK, opcode: 'motion_movesteps', category: 'motion' };
        const hat = { kind: HINT_FOCUS.PALETTE_BLOCK, opcode: 'event_whenflagclicked', category: 'events' };
        expect(findHintAvoidRects(document, HINT_TARGETS.PALETTE, move)).toEqual([rect(500, 300, 700, 420)]);
        expect(findHintAvoidRects(document, HINT_TARGETS.PALETTE, hat)).toEqual([rect(500, 300, 700, 420)]);
        expect(findHintAvoidRects(document, HINT_TARGETS.PALETTE)).not.toContainEqual(rect(500, 300, 700, 420));
    });
});

describe('stageBoundsToRect', () => {
    const canvas = rect(100, 50, 580, 410);

    test('maps the stage coordinates (y up, 0 in the middle) onto the canvas', () => {
        expect(stageBoundsToRect({ left: -240, right: 240, top: 180, bottom: -180 }, canvas)).toEqual(canvas);
        expect(stageBoundsToRect({ left: 0, right: 10, top: 0, bottom: -10 }, canvas)).toEqual(
            rect(340, 230, 350, 240),
        );
    });

    test('cuts what is outside of the canvas, and is null when nothing is on it', () => {
        expect(stageBoundsToRect({ left: 200, right: 300, top: 10, bottom: -10 }, canvas)).toEqual(
            rect(540, 220, 580, 240),
        );
        expect(stageBoundsToRect({ left: 300, right: 400, top: 10, bottom: -10 }, canvas)).toBeNull();
        expect(stageBoundsToRect(null, canvas)).toBeNull();
    });
});

// upstream の部品は data-testid を持たないので CSS Modules のクラス名の接頭辞（`<css ファイル名>_<クラス名>_`）で
// 探している。upstream がクラス名を変えると静かに壊れる（吹き出しが画面の真ん中に出る）ので、
// 使っている接頭辞の一覧と、そのクラスが css にまだあることを見張る
describe('hint targets: CSS Modules class names of upstream components', () => {
    const fs = require('fs');
    const path = require('path');
    const srcDir = path.resolve(__dirname, '../../../../src');
    const source = fs.readFileSync(path.join(srcDir, 'lib/lessons/hint-targets.js'), 'utf8');
    // 接頭辞 → その css ファイル（src/components からの相対）とクラス名
    const classPrefixes = {
        blocks_blocks_: ['blocks/blocks.css', 'blocks'],
        gui_tab_: ['gui/gui.css', 'tab'],
        'stage_stage-wrapper_': ['stage/stage.css', 'stage-wrapper'],
        'sprite-selector_sprite-selector_': ['sprite-selector/sprite-selector.css', 'sprite-selector'],
        'stage-selector_stage-selector_': ['stage-selector/stage-selector.css', 'stage-selector'],
        'green-flag_green-flag_': ['green-flag/green-flag.css', 'green-flag'],
        'stop-all_stop-all_': ['stop-all/stop-all.css', 'stop-all'],
        selector_wrapper_: ['asset-panel/selector.css', 'wrapper'],
        'selector_new-buttons_': ['asset-panel/selector.css', 'new-buttons'],
        'selector_list-item_': ['asset-panel/selector.css', 'list-item'],
        'sound-editor_round-button_': ['sound-editor/sound-editor.css', 'round-button'],
        'sprite-selector_add-button_': ['sprite-selector/sprite-selector.css', 'add-button'],
        'stage-selector_add-button_': ['stage-selector/stage-selector.css', 'add-button'],
        'action-menu_main-button_': ['action-menu/action-menu.css', 'main-button'],
    };

    // タブは並び順（nth-child）で探す。ルビータブ（Smalruby が足したタブ）が 4 つめのままかを見張る（#2142）。
    // 日本語タブ（docs/dncl/design.md 1 章）はルビータブの後ろの 5 つめ
    test('the tabs are Code, Costumes, Sounds, Ruby and Japanese in this order in gui.jsx', () => {
        const gui = fs.readFileSync(path.join(srcDir, 'components/gui/gui.jsx'), 'utf8');
        const ids = [
            'gui.gui.codeTab',
            'gui.gui.costumesTab',
            'gui.gui.soundsTab',
            'gui.smalruby3.gui.rubyTab',
            'gui.smalruby3.gui.japaneseTab',
        ];
        const at = ids.map((id) => gui.indexOf(`id="${id}"`));
        at.forEach((i) => expect(i).toBeGreaterThan(0));
        expect([...at].sort((x, y) => x - y)).toEqual(at);
        const tabList = gui.slice(gui.indexOf('<TabList'), gui.indexOf('</TabList>'));
        expect(tabList.match(/<Tab\b/g)).toHaveLength(5);
    });

    test('every class prefix used by the selectors is listed here', () => {
        const used = new Set(Array.from(source.matchAll(/\[class\*="([^"]+)"\]/g), (m) => m[1]));
        expect(Array.from(used).sort()).toEqual(Object.keys(classPrefixes).sort());
    });

    test.each(Object.entries(classPrefixes))(
        '%s: the class is still defined in %s',
        (prefix, [cssFile, className]) => {
            const [fileName] = cssFile.split('/').slice(-1)[0].split('.');
            expect(prefix).toBe(`${fileName}_${className}_`);
            const css = fs.readFileSync(path.join(srcDir, 'components', cssFile), 'utf8');
            expect(css).toMatch(new RegExp(`\\.${className.replace(/-/g, '\\-')}[\\s.:,{\\[]`));
        },
    );
});

describe('computeHintPlacement', () => {
    const viewport = { width: 1300, height: 600 };
    const balloon = { width: 300, height: 200 };

    test('without a target the balloon is centered with no arrow', () => {
        expect(computeHintPlacement({ target: null, balloon, viewport })).toEqual({
            left: 500,
            top: 200,
            side: HINT_SIDES.CENTER,
            arrow: null,
        });
    });

    test('goes to the right of the palette, with the arrow pointing at its middle', () => {
        const target = rect(0, 100, 310, 600);
        const placed = computeHintPlacement({ target, balloon, viewport, sides: preferredSides('palette') });
        expect(placed.side).toBe(HINT_SIDES.RIGHT);
        expect(placed.left).toBe(322);
        expect(placed.top).toBe(250);
        expect(placed.arrow).toEqual({ x: 12, y: 100 });
    });

    test('falls below when there is no room to the right or left', () => {
        const narrow = { width: 375, height: 667 };
        const target = rect(0, 100, 200, 300);
        const placed = computeHintPlacement({ target, balloon, viewport: narrow, sides: preferredSides('palette') });
        expect(placed.side).toBe(HINT_SIDES.BOTTOM);
        expect(placed.top).toBe(312);
        // 横は画面の中に収める
        expect(placed.left).toBe(8);
        expect(placed.arrow.x).toBe(92);
    });

    test('falls inside when nothing fits, clamped into the viewport', () => {
        const narrow = { width: 375, height: 300 };
        const target = rect(0, 0, 375, 300);
        const placed = computeHintPlacement({ target, balloon, viewport: narrow, sides: preferredSides('palette') });
        expect(placed.side).toBe(HINT_SIDES.INSIDE);
        expect(placed.arrow).toBeNull();
        expect(placed.left).toBe(12);
        expect(placed.top).toBe(12);
    });

    test('to the left of the stage and below a tab', () => {
        const stage = rect(820, 60, 1290, 420);
        const left = computeHintPlacement({ target: stage, balloon, viewport, sides: preferredSides('stage') });
        expect(left.side).toBe(HINT_SIDES.LEFT);
        expect(left.left).toBe(508);
        const tab = rect(100, 40, 200, 80);
        const below = computeHintPlacement({ target: tab, balloon, viewport, sides: preferredSides('costumes-tab') });
        expect(below.side).toBe(HINT_SIDES.BOTTOM);
        expect(below.top).toBe(92);
        expect(below.left).toBe(8);
        expect(below.arrow).toEqual({ x: 142, y: 12 });
    });

    test('below the costumes tab, the balloon moves off the list of costumes (#2146)', () => {
        const tab = rect(100, 88, 230, 116);
        const list = rect(0, 117, 150, 563);
        const placed = computeHintPlacement({
            target: tab,
            balloon,
            viewport: { width: 1300, height: 600, top: 80 },
            sides: preferredSides('costumes-tab'),
            avoid: [list],
        });
        expect(placed.left).toBeGreaterThanOrEqual(list.right);
        expect(placed.top).toBeGreaterThanOrEqual(tab.bottom);
    });

    // 1300×600 のチャットのレッスン 3: 練習相手のパネル（コードエリアの右上）に吹き出しをかぶせない（#1643）
    describe('with the practice partner panel to avoid (#1643)', () => {
        const panel = rect(746, 132, 922, 331);
        const vp = { width: 1300, height: 600, top: 80 };
        const overlaps = (p, b, r) =>
            p.left < r.right && p.left + b.width > r.left && p.top < r.bottom && p.top + b.height > r.top;

        test('a wide balloon right of the palette slides left a little over the palette rather than the panel', () => {
            const palette = rect(0, 117, 311, 563);
            const big = { width: 480, height: 374 };
            const placed = computeHintPlacement({
                target: palette,
                balloon: big,
                viewport: vp,
                sides: preferredSides('palette'),
                avoid: [panel],
            });
            expect(overlaps(placed, big, panel)).toBe(false);
            expect(placed.side).toBe(HINT_SIDES.RIGHT);
            expect(placed.left).toBe(746 - 12 - 480);
        });

        test('a balloon left of the sprite list moves left of the panel', () => {
            const sprites = rect(930, 404, 1212, 600);
            const b = { width: 352, height: 312 };
            const placed = computeHintPlacement({
                target: sprites,
                balloon: b,
                viewport: vp,
                sides: preferredSides('sprite-list'),
                avoid: [panel],
            });
            expect(overlaps(placed, b, panel)).toBe(false);
            expect(placed.side).toBe(HINT_SIDES.LEFT);
            expect(placed.left + b.width).toBeLessThanOrEqual(746);
        });

        test('pointing at the panel puts the balloon to its left, not over it', () => {
            const placed = computeHintPlacement({
                target: panel,
                balloon,
                viewport: vp,
                sides: preferredSides(HINT_TARGETS.PRACTICE_PARTNER),
                avoid: [panel],
            });
            expect(placed.side).toBe(HINT_SIDES.LEFT);
            expect(overlaps(placed, balloon, panel)).toBe(false);
        });

        test('a balloon without a target (centered) moves off the panel too', () => {
            const b = { width: 352, height: 212 };
            const placed = computeHintPlacement({ target: null, balloon: b, viewport: vp, avoid: [panel] });
            expect(placed.side).toBe(HINT_SIDES.CENTER);
            expect(overlaps(placed, b, panel)).toBe(false);
        });

        // 1440×900 のチャットのレッスン 4-3 のヒント 1（ステージを指す・図のある高い吹き出し）: パネルをよけて
        // 下にずらすと、ステージの真ん中の高さは吹き出しの上の端より上になる。しっぽを角に寄せて描くと、
        // 閉じるボタンにかぶる白いひし形になるので、しっぽは出さない
        test('no arrow when the balloon slid off the target so the arrow could only sit at a corner', () => {
            const stage = rect(1070, 132, 1432, 404);
            const partnerPanel = rect(886, 140, 1062, 339);
            const big = { width: 480, height: 476 };
            const placed = computeHintPlacement({
                target: stage,
                balloon: big,
                viewport: { width: 1440, height: 900, top: 88 },
                sides: preferredSides('stage'),
                avoid: [partnerPanel],
            });
            expect(placed.side).toBe(HINT_SIDES.LEFT);
            expect(placed.top).toBeGreaterThan((132 + 404) / 2);
            expect(placed.arrow).toBeNull();
        });

        // 1300×600 のチャットのレッスン 4-3 のヒント 8（旗を指す）: 旗は練習相手のパネルの上にあるので、吹き出しは
        // 旗の左に置かれ、パネルをよけて左へずれる。しっぽの高さ（y = 14）は辺の中だが、ヘッダーの帯（上から 38px）の
        // 中で、閉じるボタンの横に白いひし形が出るので、しっぽは出さない
        test('no arrow when a sideways arrow would sit in the header band', () => {
            const flag = rect(930, 86, 962, 118);
            const partnerPanel = rect(750, 130, 1290, 400);
            const tall = { width: 352, height: 485, header: 38, closeLeft: 318 };
            const placed = computeHintPlacement({
                target: flag,
                balloon: tall,
                viewport: { width: 1300, height: 600, top: 80 },
                sides: preferredSides(HINT_TARGETS.GREEN_FLAG),
                avoid: [partnerPanel],
            });
            expect(placed.side).toBe(HINT_SIDES.LEFT);
            expect(placed.top).toBe(88);
            expect(placed.arrow).toBeNull();
        });

        test('a sideways arrow just below the header band is still drawn', () => {
            const target = rect(930, 140, 962, 172);
            const placed = computeHintPlacement({
                target,
                balloon: { width: 352, height: 300, header: 38, closeLeft: 318 },
                viewport: { width: 1300, height: 600, top: 80 },
                sides: [HINT_SIDES.LEFT],
            });
            expect(placed.side).toBe(HINT_SIDES.LEFT);
            expect(placed.top).toBe(88);
            expect(placed.arrow).toEqual({ x: 340, y: 68 });
        });

        test('no arrow when an arrow on the top edge would sit on the close button', () => {
            // 下に置いた吹き出しを画面の右に収めた結果、しっぽ（上の辺・ヘッダーの色）が閉じるボタンにかかる
            const target = rect(1250, 40, 1290, 80);
            const b = { width: 352, height: 200, header: 38, closeLeft: 318 };
            const placed = computeHintPlacement({ target, balloon: b, viewport, sides: [HINT_SIDES.BOTTOM] });
            expect(placed.side).toBe(HINT_SIDES.BOTTOM);
            expect(placed.left).toBe(1300 - 352 - 8);
            expect(placed.arrow).toBeNull();
            // 閉じるボタンの左なら出す
            const left = computeHintPlacement({
                target: rect(1150, 40, 1190, 80),
                balloon: b,
                viewport,
                sides: [HINT_SIDES.BOTTOM],
            });
            expect(left.arrow).toEqual({ x: 230, y: 12 });
        });

        test('without anything to avoid the placement is as before', () => {
            const target = rect(0, 100, 310, 600);
            expect(computeHintPlacement({ target, balloon, viewport, avoid: [] })).toEqual(
                computeHintPlacement({ target, balloon, viewport }),
            );
        });
    });

    test('no arrow when the target is beside the balloon edge, not along it', () => {
        // 下に置いた吹き出しを画面の左に収めた結果、指す場所の真ん中が吹き出しの右の端より右にある
        const target = rect(700, 40, 760, 80);
        const narrow = { width: 375, height: 667 };
        const placed = computeHintPlacement({ target, balloon, viewport: narrow, sides: [HINT_SIDES.BOTTOM] });
        expect(placed.side).toBe(HINT_SIDES.BOTTOM);
        expect(placed.arrow).toBeNull();
    });

    test('the default order is right, left, bottom, top', () => {
        const target = rect(1000, 250, 1100, 350);
        expect(computeHintPlacement({ target, balloon, viewport }).side).toBe(HINT_SIDES.LEFT);
        const atLeft = rect(10, 250, 110, 350);
        expect(computeHintPlacement({ target: atLeft, balloon, viewport }).side).toBe(HINT_SIDES.RIGHT);
    });
});

// グループの置き場所を使わないスマホで使う置き方
describe('computeHintPlacement: a hint for the code area does not hide the stage', () => {
    const sides = preferredSides(HINT_TARGETS.CODE_AREA);
    const boxOf = (p, b) => rect(p.left, p.top, p.left + b.width, p.top + b.height);
    const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const vp1300 = { width: 1300, height: 800, top: 80 };
    const vp1366 = { width: 1366, height: 768, top: 80 };
    const stage1300 = rect(930, 86, 1292, 396);
    const stage1366 = rect(996, 86, 1358, 396);
    const place = ({ balloon, viewport, stage, scripts, panels = [] }) =>
        computeHintPlacement({
            target: rect(313, 117, stage.left - 8, viewport.height - 32),
            balloon,
            viewport,
            sides,
            avoid: [...panels, ...scripts],
            clearance: { stage, scripts, panels },
        });

    test('among equal candidates, one off the stage is chosen first', () => {
        const scripts = [rect(325, 109, 910, 431), rect(325, 447, 450, 520)];
        const balloon = { width: 352, height: 200 };
        const box = boxOf(place({ balloon, viewport: vp1300, stage: stage1300, scripts }), balloon);
        expect(overlaps(box, stage1300)).toBe(false);
        scripts.forEach((s) => expect(overlaps(box, s)).toBe(false));
    });

    test('the left edge is used also when nothing keeps clear of the scripts (1024x768, #4898)', () => {
        const balloon = { width: 352, height: 672 };
        const viewport = { width: 1024, height: 768, top: 80 };
        const p = computeHintPlacement({
            target: rect(313, 117, 647, 769),
            balloon,
            viewport,
            sides,
            avoid: [rect(337, 129, 760, 380)],
            clearance: { stage: rect(654, 86, 1016, 396), scripts: [rect(337, 129, 760, 380)], panels: [] },
        });
        expect(p.left).toBe(8);
    });

    test.each([
        ['3-2 ja-Hira 1366x768', 560, vp1366, stage1366, [rect(358, 93, 943, 415), rect(358, 536, 846, 858)]],
        ['3-2 ja-Hira 1300x800', 560, vp1300, stage1300, [rect(325, 109, 910, 431), rect(325, 552, 813, 874)]],
        ['3-2 en 1300x800', 558, vp1300, stage1300, [rect(343, 111, 892, 432), rect(343, 554, 779, 875)]],
        [
            '5-3 ja-Hira 1300x800',
            212,
            vp1300,
            stage1300,
            [rect(343, -141, 757, 251), rect(343, 283, 892, 383), rect(343, 416, 831, 737), rect(343, 769, 546, 883)],
        ],
    ])(
        '%s: only the left edge of the scripts is covered, not the stage',
        (name, height, viewport, stage, scripts) => {
            const balloon = { width: 352, height };
            const p = place({ balloon, viewport, stage, scripts });
            expect(p).toMatchObject({ left: 8, top: 129, side: HINT_SIDES.INSIDE, arrow: null });
            expect(overlaps(boxOf(p, balloon), stage)).toBe(false);
        },
    );

    test('when the scripts would be hidden more than their edge, the balloon goes where it went before', () => {
        const scripts = [rect(270, 109, 910, 431), rect(270, 447, 800, 900)];
        const balloon = { width: 352, height: 560 };
        expect(place({ balloon, viewport: vp1300, stage: stage1300, scripts })).toMatchObject({
            left: 922,
            top: 129,
        });
    });

    // キャッチゲームの「得点をつけよう」のヒント 3（1024x768）。スクリプトの左に吹き出しがちょうど入る
    test('a page that may use the palette goes off the palette, even over the stage (#4896)', () => {
        const palette = rect(1, 117, 313, 769);
        const scripts = [rect(367, 287, 592, 639)];
        const balloon = { width: 352, height: 575 };
        const args = {
            target: rect(313, 117, 647, 769),
            balloon,
            viewport: { width: 1024, height: 768, top: 80 },
            sides,
            avoid: scripts,
        };
        expect(computeHintPlacement(args).left).toBe(8);
        const box = boxOf(computeHintPlacement({ ...args, clearance: { palette } }), balloon);
        expect(overlaps(box, palette)).toBe(false);
        expect(overlaps(box, scripts[0])).toBe(false);
    });

    test('when nothing is off the palette, the balloon goes where it went before (#4896)', () => {
        const args = {
            target: rect(313, 117, 647, 769),
            balloon: { width: 352, height: 575 },
            viewport: { width: 700, height: 768, top: 80 },
            sides,
            avoid: [rect(367, 287, 592, 639)],
        };
        const before = computeHintPlacement(args);
        expect(before.left).toBe(8);
        expect(computeHintPlacement({ ...args, clearance: { palette: rect(1, 117, 313, 769) } })).toEqual(before);
    });

    test('a panel is never covered, not even its edge', () => {
        const scripts = [rect(343, 111, 892, 432), rect(343, 554, 779, 875)];
        const balloon = { width: 352, height: 558 };
        const panels = [rect(340, 450, 600, 540)];
        expect(place({ balloon, viewport: vp1300, stage: stage1300, scripts, panels }).left).toBeGreaterThan(600);
    });
});

describe('findHintClearance', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        addEl('stage_stage-wrapper_abc', rect(930, 124, 1292, 396));
        addEl('green-flag_green-flag_abc', rect(930, 86, 962, 118));
        addEl('stop-all_stop-all_abc', rect(966, 86, 998, 118));
    });

    test('a marked page (noPalette) for the code area keeps the stage, the flag and the stop button clear', () => {
        expect(findHintClearance(document, HINT_TARGETS.CODE_AREA, null, true)).toEqual({
            stage: rect(930, 86, 1292, 396),
            scripts: [],
            panels: [],
        });
    });

    test('a page without the mark may use the palette, so it keeps the palette clear, not the stage (#4896)', () => {
        expect(findHintClearance(document, HINT_TARGETS.CODE_AREA)).toBeNull();
        const blocks = addEl('blocks_blocks_abc', rect(0, 86, 922, 800));
        blocks.appendChild(addEl('blocklyToolbox', rect(1, 117, 62, 716)));
        blocks.appendChild(addEl('blocklyFlyout', rect(62, 117, 313, 769)));
        expect(findHintClearance(document, HINT_TARGETS.CODE_AREA)).toEqual({ palette: rect(1, 117, 313, 769) });
    });

    test('other targets (the flag has the balloon over the stage) are placed as before', () => {
        [HINT_TARGETS.GREEN_FLAG, HINT_TARGETS.STAGE, HINT_TARGETS.PALETTE, null].forEach((target) =>
            expect(findHintClearance(document, target, null, true)).toBeNull(),
        );
    });

    test('pointing at one block in the code area is placed as before', () => {
        const focus = { kind: HINT_FOCUS.CODE_BLOCK, opcode: 'motion_movesteps' };
        expect(findHintClearance(document, HINT_TARGETS.CODE_AREA, focus, true)).toBeNull();
    });

    test('without the stage on the screen there is nothing to keep clear', () => {
        document.body.innerHTML = '';
        expect(findHintClearance(document, HINT_TARGETS.CODE_AREA, null, true)).toBeNull();
    });
});

describe('hint targets: settleDraggedHint (#5616)', () => {
    const viewport = { width: 1300, height: 600 };
    const board = { left: 698, top: 124, right: 922, bottom: 432 };
    const chosen = { left: 792, top: 195, width: 500, clear: true };
    const narrow = { width: 368, height: 340 };

    test('keeps the right edge when the narrowed balloon would hide the board opened after the drag', () => {
        expect(settleDraggedHint(chosen, narrow, viewport, [board])).toEqual({ left: 924, top: 195 });
    });

    test('keeps the left edge without a panel, or when the student put the balloon on the panel', () => {
        expect(settleDraggedHint(chosen, narrow, viewport, [])).toEqual({ left: 792, top: 195 });
        expect(settleDraggedHint({ ...chosen, clear: false }, narrow, viewport, [board])).toEqual({
            left: 792,
            top: 195,
        });
    });

    test('keeps the left edge when the panel is on the right, or when the balloon did not get narrower', () => {
        const rightBoard = { left: 1100, top: 124, right: 1280, bottom: 432 };
        expect(settleDraggedHint(chosen, narrow, viewport, [rightBoard]).left).toBe(792);
        expect(settleDraggedHint({ ...chosen, width: 368 }, narrow, viewport, [board]).left).toBe(792);
    });

    test('puts the balloon inside the screen when it got wider', () => {
        expect(
            settleDraggedHint({ ...chosen, left: 924, width: 368 }, { width: 500, height: 340 }, viewport, []),
        ).toEqual({ left: 792, top: 195 });
    });
});

describe('hint targets: clampHintPosition (dragging the balloon)', () => {
    const viewport = { width: 1000, height: 600 };
    const balloon = { width: 300, height: 200 };

    test('keeps a position that is already on screen', () => {
        expect(clampHintPosition({ left: 100, top: 50 }, balloon, viewport)).toEqual({ left: 100, top: 50 });
    });

    test('does not let the balloon go off any edge (8px margin)', () => {
        expect(clampHintPosition({ left: -50, top: -20 }, balloon, viewport)).toEqual({ left: 8, top: 8 });
        expect(clampHintPosition({ left: 900, top: 550 }, balloon, viewport)).toEqual({ left: 692, top: 392 });
    });

    test('a balloon bigger than the screen sticks to the top-left margin', () => {
        expect(clampHintPosition({ left: 300, top: 300 }, { width: 1200, height: 700 }, viewport)).toEqual({
            left: 8,
            top: 8,
        });
    });

    test('uses the given margin', () => {
        expect(clampHintPosition({ left: -5, top: 0 }, balloon, viewport, 0)).toEqual({ left: 0, top: 0 });
    });
});

describe('hint targets: the SP side rail is above the balloon', () => {
    afterEach(() => {
        document.body.innerHTML = '';
    });

    test('hintViewport starts right of the side rail, and is the whole screen without it', () => {
        const win = { innerWidth: 375, innerHeight: 667 };
        expect(hintViewport(document, win)).toEqual({ left: 0, top: 0, width: 375, height: 667 });
        addEl('rail', rect(0, 0, 56, 667), { 'data-testid': 'mobile-side-rail' });
        expect(hintViewport(document, win)).toEqual({ left: 56, top: 0, width: 375, height: 667 });
    });

    test('hintViewport starts below the lesson task bar (the bar is drawn above the balloon)', () => {
        const win = { innerWidth: 1300, innerHeight: 600 };
        addEl('bar', rect(0, 40, 1300, 80), { 'data-testid': 'lesson-task-bar' });
        expect(hintViewport(document, win)).toEqual({ left: 0, top: 80, width: 1300, height: 600 });
    });

    test('with no target, the balloon is centered in the area below the task bar', () => {
        const placed = computeHintPlacement({
            target: null,
            balloon: { width: 300, height: 200 },
            viewport: { left: 0, top: 80, width: 1300, height: 600 },
        });
        expect(placed.side).toBe(HINT_SIDES.CENTER);
        // 横は (1300 - 300) / 2、縦はバーの下（80〜600）の真ん中 80 + (520 - 200) / 2
        expect(placed.left).toBe(500);
        expect(placed.top).toBe(240);
    });

    test('placement and dragging keep a tall balloon below the task bar', () => {
        const viewport = { left: 0, top: 80, width: 1300, height: 600 };
        const balloon = { width: 352, height: 480 };
        // ステージ（y = 125〜395）の左に置くと、真ん中に合わせた上の端がバーの下にもぐる
        const placed = computeHintPlacement({
            target: rect(930, 125, 1290, 395),
            balloon,
            viewport,
            sides: [HINT_SIDES.LEFT],
        });
        expect(placed.side).toBe(HINT_SIDES.LEFT);
        expect(placed.top).toBe(88);
        expect(clampHintPosition({ left: 100, top: 10 }, balloon, viewport).top).toBe(88);
        // 収まらないほど高いときは、下を切っても上（ヘッダーと閉じる）を見せる
        expect(clampHintPosition({ left: 100, top: 10 }, { width: 352, height: 700 }, viewport).top).toBe(88);
    });

    test('pointing at the role buttons in the task bar puts the balloon below the bar, arrow up at the buttons', () => {
        const viewport = { left: 0, top: 80, width: 1300, height: 600 };
        const placed = computeHintPlacement({
            target: rect(880, 46, 1040, 66),
            balloon: { width: 352, height: 200 },
            viewport,
            sides: preferredSides(HINT_TARGETS.ROLE_PICKER),
        });
        expect(placed.side).toBe(HINT_SIDES.BOTTOM);
        // バーの下（80 + 8）から。しっぽは役のボタンの真ん中（x = 960）を指す
        expect(placed.top).toBe(88);
        expect(placed.left + placed.arrow.x).toBe(960);
    });

    test('on a wide screen (1440x900) the arrow still points at the role buttons', () => {
        const placed = computeHintPlacement({
            target: rect(920, 58, 1086, 77),
            balloon: { width: 352, height: 212 },
            viewport: { left: 0, top: 88, width: 1440, height: 900 },
            sides: preferredSides(HINT_TARGETS.ROLE_PICKER),
            avoid: [],
        });
        expect(placed.side).toBe(HINT_SIDES.BOTTOM);
        expect(placed.arrow).not.toBeNull();
        expect(placed.left + placed.arrow.x).toBe(1003);
    });

    test('placement and dragging keep the balloon right of the rail', () => {
        const viewport = { left: 56, width: 375, height: 667 };
        const balloon = { width: 256, height: 200 };
        const placed = computeHintPlacement({
            target: rect(0, 120, 56, 170),
            balloon,
            viewport,
            sides: [HINT_SIDES.BOTTOM],
        });
        expect(placed.left).toBe(64);
        expect(clampHintPosition({ left: 0, top: 100 }, balloon, viewport).left).toBe(64);
        // 場所の無いヒントは、レールの右の範囲の真ん中
        expect(computeHintPlacement({ target: null, balloon, viewport }).left).toBeCloseTo(56 + (375 - 56 - 256) / 2);
    });
});

describe('hint targets: the Ruby tab (the editor, its lines and the toolbar)', () => {
    // Monaco のエディタの代わり。行の位置は getScrolledVisiblePosition（エディタの左上からの位置）で返す
    const fakeEditor = (domNode, lines, { scrollTop = 0, height = 400 } = {}) => ({
        getDomNode: () => domNode,
        getModel: () => ({
            getLineCount: () => lines.length,
            getLineFirstNonWhitespaceColumn: (n) => {
                const m = lines[n - 1].match(/^\s*/)[0].length;
                return lines[n - 1].trim() === '' ? 0 : m + 1;
            },
            getLineMaxColumn: (n) => lines[n - 1].length + 1,
        }),
        getScrolledVisiblePosition: ({ lineNumber, column }) => {
            const top = (lineNumber - 1) * 20 - scrollTop;
            if (top < 0 || top >= height) return null;
            return { top, left: 60 + (column - 1) * 8, height: 20 };
        },
    });

    beforeEach(() => {
        document.body.innerHTML = `
            <div data-testid="ruby-toolbar" id="toolbar">
                <button data-testid="ruby-toolbar-execute" id="run"></button>
                <button data-testid="ruby-toolbar-command-list" id="list"></button>
            </div>
            <div data-testid="ruby-editor" id="editor"><div class="monaco-editor" id="monaco"></div></div>`;
        setRect('#toolbar', rect(0, 80, 900, 120));
        setRect('#run', rect(10, 85, 40, 115));
        setRect('#list', rect(300, 85, 360, 115));
        setRect('#editor', rect(0, 120, 900, 560));
        setRect('#monaco', rect(0, 120, 900, 560));
    });

    afterEach(() => {
        delete window.monaco;
    });

    test('the editor and the toolbar are found by their data-testid', () => {
        expect(findHintTargetRect(HINT_TARGETS.RUBY_EDITOR, document)).toEqual(rect(0, 120, 900, 560));
        expect(findHintTargetRect(HINT_TARGETS.RUBY_TOOLBAR, document)).toEqual(rect(0, 80, 900, 120));
    });

    test('the run button (▶) and the switch of the list of the commands', () => {
        expect(findHintFocusRect({ kind: HINT_FOCUS.RUBY_RUN }, document)).toEqual(rect(10, 85, 40, 115));
        expect(findHintFocusRect({ kind: HINT_FOCUS.RUBY_COMMAND_LIST }, document)).toEqual(rect(300, 85, 360, 115));
    });

    test('a line of the editor is the part with the text (from its first letter to its end)', () => {
        const lines = ['when_flag_clicked do', '  move(10)', 'end'];
        window.monaco = { editor: { getEditors: () => [fakeEditor(document.getElementById('monaco'), lines)] } };
        // 2 行目: 字下げの 2 文字のあとから（列 3）、行の終わり（10 文字のあと・列 11）まで
        expect(findHintFocusRect({ kind: HINT_FOCUS.RUBY_LINE, line: 2 }, document)).toEqual(
            rect(60 + 2 * 8, 120 + 20, 60 + 10 * 8, 120 + 40),
        );
        expect(findHintFocusRect({ kind: HINT_FOCUS.RUBY_LINE, line: 1 }, document)).toEqual(
            rect(60, 120, 60 + 20 * 8, 140),
        );
    });

    test('a line out of the program, out of view or without the editor is null (the balloon points at the editor)', () => {
        const lines = ['when_flag_clicked do', '  move(10)', 'end'];
        expect(findHintFocusRect({ kind: HINT_FOCUS.RUBY_LINE, line: 1 }, document)).toBeNull();
        window.monaco = {
            editor: { getEditors: () => [fakeEditor(document.getElementById('monaco'), lines, { scrollTop: 30 })] },
        };
        expect(findHintFocusRect({ kind: HINT_FOCUS.RUBY_LINE, line: 1 }, document)).toBeNull();
        expect(findHintFocusRect({ kind: HINT_FOCUS.RUBY_LINE, line: 4 }, document)).toBeNull();
        expect(findHintFocusRect({ kind: HINT_FOCUS.RUBY_LINE, line: 0 }, document)).toBeNull();
        expect(findHintFocusRect({ kind: HINT_FOCUS.RUBY_LINE, line: '2' }, document)).toBeNull();
        // ルビータブの外のエディタ（ほかの部品の Monaco）は使わない
        const outside = document.createElement('div');
        document.body.appendChild(outside);
        window.monaco = { editor: { getEditors: () => [fakeEditor(outside, lines)] } };
        expect(findHintFocusRect({ kind: HINT_FOCUS.RUBY_LINE, line: 2 }, document)).toBeNull();
    });

    test('a point on the editor finds its line (anywhere on the row), and the row of a line (#3046)', () => {
        const lines = ['when_flag_clicked do', '  move(10)', 'end'];
        expect(findRubyLineAtPoint(document, { x: 100, y: 125 })).toBeNull();
        window.monaco = { editor: { getEditors: () => [fakeEditor(document.getElementById('monaco'), lines)] } };
        expect(findRubyLineAtPoint(document, { x: 100, y: 125 })).toBe(1);
        // 行の文の外（行番号・行の終わりのうしろ）でも、その行
        expect(findRubyLineAtPoint(document, { x: 5, y: 145 })).toBe(2);
        expect(findRubyLineAtPoint(document, { x: 800, y: 175 })).toBe(3);
        // プログラムの下の空き・エディタの外は行ではない
        expect(findRubyLineAtPoint(document, { x: 100, y: 300 })).toBeNull();
        expect(findRubyLineAtPoint(document, { x: 950, y: 125 })).toBeNull();
        expect(findRubyLineAtPoint(document, { x: 100, y: 100 })).toBeNull();
        expect(findRubyLineRowRect(document, 2)).toEqual(rect(0, 140, 900, 160));
        expect(findRubyLineRowRect(document, 4)).toBeNull();
        expect(findRubyLineRowRect(document, 0)).toBeNull();
    });

    test('the furigana above a line (a view zone) belongs to the line, and the editor scrolls (#3046)', () => {
        // ふりがなモード: 2 行目と 3 行目の上に 12px の帯（ViewZone）がある。行の top は帯のぶん下がる
        const zones = { 2: 12, 3: 12 };
        let scrollTop = 0;
        const revealed = [];
        const editor = {
            getDomNode: () => document.getElementById('monaco'),
            getModel: () => ({ getLineCount: () => 3 }),
            getScrolledVisiblePosition: ({ lineNumber }) => {
                let top = -scrollTop;
                for (let l = 1; l < lineNumber; l++) top += 20 + (zones[l + 1] || 0);
                return { top, left: 60, height: 20 };
            },
            getScrollTop: () => scrollTop,
            setScrollTop: (value) => {
                scrollTop = value;
            },
            revealLineInCenter: (line, scrollType) => revealed.push([line, scrollType]),
        };
        window.monaco = { editor: { getEditors: () => [editor] } };
        // 1 行目 120〜140、2 行目の帯 140〜152・行 152〜172、3 行目の帯 172〜184・行 184〜204
        expect(findRubyLineAtPoint(document, { x: 100, y: 125 })).toBe(1);
        expect(findRubyLineAtPoint(document, { x: 100, y: 145 })).toBe(2);
        expect(findRubyLineAtPoint(document, { x: 100, y: 160 })).toBe(2);
        expect(findRubyLineAtPoint(document, { x: 100, y: 175 })).toBe(3);
        expect(findRubyLineRowRect(document, 2)).toEqual(rect(0, 140, 900, 172));
        // スクロール: 受け皿が受けたホイールをエディタに渡す。上の端より上には行かない
        expect(scrollRubyEditorBy(document, 30)).toBe(true);
        expect(scrollTop).toBe(30);
        expect(scrollRubyEditorBy(document, -100)).toBe(true);
        expect(scrollTop).toBe(0);
        expect(scrollRubyEditorBy(document, 0)).toBe(false);
        // 行をエディタの真ん中に出す（すぐに動かす = ScrollType.Immediate）。無い行は動かさない
        expect(revealRubyLine(document, 3)).toBe(true);
        expect(revealRubyLine(document, 4)).toBe(false);
        expect(revealed).toEqual([[3, 1]]);
        delete window.monaco;
        expect(scrollRubyEditorBy(document, 30)).toBe(false);
        expect(revealRubyLine(document, 1)).toBe(false);
    });

    test('shows a line in the free part of the editor when the middle is under the question panel (#4944)', () => {
        // エディタは 120〜560。20px の行。真ん中は 340。行の高さぶんだけ上下にずれる
        let scrollTop = 0;
        const editor = {
            getDomNode: () => document.getElementById('monaco'),
            getModel: () => ({ getLineCount: () => 40 }),
            getScrolledVisiblePosition: ({ lineNumber }) => ({
                top: (lineNumber - 1) * 20 - scrollTop,
                left: 60,
                height: 20,
            }),
            getScrollTop: () => scrollTop,
            setScrollTop: (value) => {
                scrollTop = value;
            },
            revealLineInCenter: (line) => {
                scrollTop = Math.max(0, (line - 1) * 20 - 210);
            },
        };
        window.monaco = { editor: { getEditors: () => [editor] } };
        // 札が 240 から下を覆う: 見えているのは 120〜240。その真ん中（170〜190）に出す
        expect(revealRubyLine(document, 20, { left: 100, top: 240, right: 500, bottom: 550 })).toBe(true);
        expect(findRubyLineRowRect(document, 20)).toEqual(rect(0, 170, 900, 190));
        // 札が 440 から上を覆う: 見えているのは 440〜560
        revealRubyLine(document, 20, { left: 100, top: 130, right: 500, bottom: 440 });
        expect(findRubyLineRowRect(document, 20)).toEqual(rect(0, 490, 900, 510));
        // 真ん中が札に隠れなければ、真ん中のまま（PC の右の列の札・下の低い札）
        revealRubyLine(document, 20, { left: 920, top: 240, right: 1200, bottom: 550 });
        expect(findRubyLineRowRect(document, 20)).toEqual(rect(0, 330, 900, 350));
        revealRubyLine(document, 20, { left: 100, top: 480, right: 500, bottom: 550 });
        expect(findRubyLineRowRect(document, 20)).toEqual(rect(0, 330, 900, 350));
        delete window.monaco;
    });

    test('a line cut at the edge of the editor is answered by its visible part, but is not lit (#3046)', () => {
        // エディタは 120〜560。10px スクロールして、23 行目（550〜570）が下の端で切れている
        const lines = Array.from({ length: 30 }, (_, i) => `move(${i})`);
        window.monaco = {
            editor: {
                getEditors: () => [
                    fakeEditor(document.getElementById('monaco'), lines, { scrollTop: 10, height: 440 }),
                ],
            },
        };
        expect(findRubyLineAtPoint(document, { x: 100, y: 545 })).toBe(22);
        expect(findRubyLineAtPoint(document, { x: 100, y: 555 })).toBe(23);
        expect(findRubyLineAtPoint(document, { x: 100, y: 565 })).toBeNull();
        // 光らせるのは行ぜんたいが見えているときだけ（切れていれば、クイズはその行をエディタの真ん中に出してから光らせる）
        expect(findRubyLineRowRect(document, 22)).toEqual(rect(0, 530, 900, 550));
        expect(findRubyLineRowRect(document, 23)).toBeNull();
    });

    test('the Ruby tab is pointed at with a ring, the other places are not', () => {
        expect(hintRing(HINT_TARGETS.RUBY_EDITOR)).toBe(true);
        expect(hintRing(HINT_TARGETS.RUBY_TOOLBAR)).toBe(true);
        expect(hintRing(HINT_TARGETS.PALETTE)).toBe(false);
        expect(hintRing(null)).toBe(false);
        expect(hintRing('unknown')).toBe(false);
    });

    test('the balloon pointing at the editor stays inside it, and at the toolbar below it', () => {
        expect(preferredSides(HINT_TARGETS.RUBY_EDITOR)).toContain(HINT_SIDES.INSIDE);
        expect(preferredSides(HINT_TARGETS.RUBY_TOOLBAR)[0]).toBe(HINT_SIDES.BOTTOM);
    });

    test('a balloon in the Ruby tab does not cover the command list and its switch (#3351)', () => {
        // 一覧が閉じているときは、スイッチだけをよける
        const switchRect = rect(300, 85, 360, 115);
        expect(findHintAvoidRects(document, HINT_TARGETS.RUBY_EDITOR)).toEqual([switchRect]);
        addEl('', rect(0, 120, 240, 560), { 'data-testid': 'command-list' });
        const avoid = [rect(0, 120, 240, 560), switchRect];
        expect(findHintAvoidRects(document, HINT_TARGETS.RUBY_EDITOR)).toEqual(avoid);
        expect(findHintAvoidRects(document, HINT_TARGETS.RUBY_TOOLBAR)).toEqual(avoid);
        // ブロックのコースの場所では、命令一覧（日本語タブ）をよけない
        expect(findHintAvoidRects(document, HINT_TARGETS.PALETTE)).toEqual([]);
    });

    test('the balloon under the line of the editor moves to the right of the command list (1300x600, #3351)', () => {
        // R1 0-4 のヒント 2: move(10) の行の下に出す吹き出し（500px）が、左の命令一覧にかぶらない
        const avoid = [rect(1, 165, 241, 566), rect(175, 125, 300, 157)];
        const p = computeHintPlacement({
            target: rect(327, 186, 417, 210),
            balloon: { width: 500, height: 345 },
            viewport: { width: 1300, height: 600 },
            sides: [HINT_SIDES.BOTTOM, HINT_SIDES.TOP, HINT_SIDES.RIGHT],
            avoid,
        });
        expect(p.side).toBe(HINT_SIDES.BOTTOM);
        expect(p.left).toBeGreaterThanOrEqual(241);
        expect(p.top).toBeGreaterThanOrEqual(210);
    });
});

describe('hint groups: the place to press decides the place to look at and the place of the balloon (#4975, #5085)', () => {
    const viewport = { left: 0, top: 80, width: 1300, height: 600 };

    afterEach(() => {
        document.body.innerHTML = '';
    });

    test('the flag, the stage, the keyboard and the practice panels are one group, on the side of the palette', () => {
        [
            HINT_TARGETS.GREEN_FLAG,
            HINT_TARGETS.STOP_BUTTON,
            HINT_TARGETS.RUBY_TOOLBAR,
            HINT_TARGETS.STAGE,
            HINT_TARGETS.KEYBOARD,
            HINT_TARGETS.PRACTICE_PARTNER,
            HINT_TARGETS.PRACTICE_BOARD,
            HINT_TARGETS.PRACTICE_GAME,
        ].forEach((target) => expect(hintGroup(target, document).corner).toBe(HINT_CORNERS.LEFT));
    });

    test.each([
        ['the sprites and the stage area', [HINT_TARGETS.SPRITE_LIST, HINT_TARGETS.BACKDROP], HINT_CORNERS.LEFT],
        [
            'the palette, the extension button and the code area',
            [HINT_TARGETS.PALETTE, HINT_TARGETS.EXTENSION_BUTTON, HINT_TARGETS.CODE_AREA],
            HINT_CORNERS.RIGHT,
        ],
    ])('%s are one group, whose result is seen in the code area', (name, targets, corner) => {
        targets.forEach((target) =>
            expect(hintGroup(target, document)).toMatchObject({ look: HINT_TARGETS.CODE_AREA, corner }),
        );
    });

    test('the Ruby editor is both pressed and looked at, on the side of the stage', () => {
        expect(hintGroup(HINT_TARGETS.RUBY_EDITOR, document)).toMatchObject({
            look: HINT_TARGETS.RUBY_EDITOR,
            corner: HINT_CORNERS.RIGHT,
        });
    });

    test('the program of an answer problem is not hidden by the balloon from its line numbers, nor is the goal', () => {
        expect(hintGroup(HINT_TARGETS.ANSWER_PROGRAM, document)).toMatchObject({
            look: HINT_TARGETS.ANSWER_PROGRAM,
            corner: HINT_CORNERS.CODE_AREA,
            area: HINT_TARGETS.ANSWER_PROGRAM,
        });
    });

    describe('the balloon of an answer problem (1024x600)', () => {
        const group = () => hintGroup(HINT_TARGETS.ANSWER_PROGRAM, document);
        const add = (testId, ...box) => {
            const element = document.createElement('div');
            element.dataset.testid = `lesson-answer-${testId}`;
            element.getBoundingClientRect = () => rect(...box);
            document.body.appendChild(element);
        };
        const place = (height) => {
            const balloon = { width: 352, height };
            const viewport = { width: 1024, height: 600 };
            const area = findHintCornerArea(group(), document, balloon, viewport);
            const { left, top } = computeHintCornerPlacement({ corner: group().corner, balloon, viewport, ...area });
            return [left, top];
        };
        // 左のプログラムの最後の行と、右の欄のボタンの下の端
        const show = ({ lines, buttons, followed = true }) => {
            add('program-area', 9, 86, 536, 592);
            add('panel', 544, 86, 1016, 592);
            // エディタ（Monaco）の行
            const row = document.createElement('div');
            row.className = 'view-line';
            row.getBoundingClientRect = () => rect(9, 178, 60, lines);
            document.querySelector('[data-testid="lesson-answer-program-area"]').appendChild(row);
            add('reveal', 559, buttons - 30, 718, buttons);
            if (followed) add('foot', 9, 532, 535, 591);
        };

        test('stands at the bottom of the program, above the panel to follow line by line while it is shown', () => {
            show({ lines: 274, buttons: 424, followed: false });
            expect(place(214)).toEqual([179, 378]);
            add('foot', 9, 532, 535, 591);
            expect(place(214)).toEqual([179, 318]);
        });

        test('goes to the free place on the right when it would hide lines of the program', () => {
            show({ lines: 418, buttons: 403 });
            expect(place(190)).toEqual([659, 402]);
        });

        test('a balloon of two lines hides neither the program nor the buttons after a run', () => {
            // trace-table-l2-edit（9 行）は右の欄の下、array-index-l2-edit（7 行）は左
            show({ lines: 394, buttons: 404 });
            expect(place(166)).toEqual([659, 426]);
        });

        test('a balloon of two lines stays on the left under a shorter program', () => {
            show({ lines: 346, buttons: 426 });
            expect(place(166)).toEqual([179, 366]);
        });

        test('leaves the lines to change readable while the panel tells the other numbers', () => {
            show({ lines: 394, buttons: 494 });
            // (06) の下の端は 322
            expect(place(166)).toEqual([179, 366]);
        });

        test('stays on the left when it would hide the buttons on the right too', () => {
            show({ lines: 394, buttons: 404 });
            expect(place(214)).toEqual([179, 318]);
        });
    });

    test('a page that uses both the sprites and the palette has its own place, in either order', () => {
        [
            [HINT_TARGETS.SPRITE_LIST, HINT_TARGETS.PALETTE],
            [HINT_TARGETS.PALETTE, HINT_TARGETS.SPRITE_LIST],
        ].forEach(([target, also]) =>
            expect(hintGroup(target, document, also)).toMatchObject({
                look: HINT_TARGETS.CODE_AREA,
                corner: HINT_CORNERS.CODE_AREA,
            }),
        );
    });

    test('the page to look at the command list stays beside the switch, as the list is at the left of the Ruby tab (#5085)', () => {
        const focus = (kind) => ({ kind });
        expect(hintGroup(HINT_TARGETS.RUBY_TOOLBAR, document, null, focus(HINT_FOCUS.RUBY_COMMAND_LIST))).toBeNull();
        expect(hintGroup(HINT_TARGETS.RUBY_TOOLBAR, document, null, focus(HINT_FOCUS.RUBY_RUN)).corner).toBe(
            HINT_CORNERS.LEFT,
        );
    });

    describe('the question panel of the "which line?" quiz is shown under the sprites (#5207)', () => {
        const panel = rect(938, 422, 1204, 584);
        const editor = rect(241, 165, 921, 599);
        // Monaco の行の番号（ルビータブのエディタの中）
        const addEditor = (r, numbersRight) => {
            const el = addEl('x', r, { 'data-testid': 'ruby-editor' });
            el.appendChild(addEl('line-numbers', rect(r.left, r.top, numbersRight, r.top + 22)));
        };
        const quizGroup = () => {
            addEl('x', panel, { 'data-testid': 'lesson-part-quiz-panel' });
            return hintGroup(HINT_TARGETS.RUBY_EDITOR, document);
        };

        test('a page on the Ruby editor goes to the bottom of the editor, not over the panel', () => {
            addEditor(editor, 289);
            const group = quizGroup();
            expect(group).toMatchObject({ look: HINT_TARGETS.RUBY_EDITOR, corner: HINT_CORNERS.CODE_AREA });
            [
                { width: 500, height: 395 },
                { width: 352, height: 188 },
            ].forEach((balloon) => {
                const placed = computeHintCornerPlacement({
                    corner: group.corner,
                    balloon,
                    viewport,
                    codeArea: findHintTargetRect(group.area, document),
                });
                expect(placed.left + balloon.width).toBe(916);
                expect(placed.left + balloon.width).toBeLessThan(panel.left);
                expect(placed.left).toBeGreaterThan(289);
            });
        });

        test('the pages to run and see go to the same place, as the left side would hide the line numbers', () => {
            addEditor(editor, 289);
            quizGroup();
            [HINT_TARGETS.STAGE, HINT_TARGETS.GREEN_FLAG, HINT_TARGETS.KEYBOARD].forEach((target) =>
                expect(hintGroup(target, document)).toMatchObject({
                    look: HINT_TARGETS.STAGE,
                    lookPanels: true,
                    corner: HINT_CORNERS.CODE_AREA,
                    area: HINT_TARGETS.RUBY_EDITOR,
                }),
            );
            expect(hintGroup(HINT_TARGETS.PART_QUIZ, document)).toBeNull();
        });

        test('the "where is it?" quiz of lesson 0 (no Ruby editor) keeps the places', () => {
            const before = hintGroup(HINT_TARGETS.STAGE, document);
            quizGroup();
            expect(hintGroup(HINT_TARGETS.STAGE, document)).toEqual(before);
        });

        test('keeps the places while the panel is on the editor (no room in the right column)', () => {
            const places = [HINT_TARGETS.RUBY_EDITOR, HINT_TARGETS.STAGE];
            const before = places.map((target) => hintGroup(target, document));
            addEditor(rect(241, 165, 1041, 599), 289);
            addEl('x', rect(433, 477, 849, 583), { 'data-testid': 'lesson-part-quiz-panel' });
            const groups = places.map((target) => hintGroup(target, document));
            expect(groups).toEqual(before);
            expect(groups.map((group) => hintGroupMaxWidth(group, document))).toEqual([null, null]);
        });

        test('the small screen (MobileGui) still has no group', () => {
            addEditor(editor, 289);
            addEl('x', rect(0, 0, 60, 390), { 'data-testid': 'mobile-side-rail' });
            expect(quizGroup()).toBeNull();
        });

        test('the balloon is narrowed to leave the line numbers of the editor', () => {
            addEditor(rect(241, 165, 645, 767), 289);
            // 645 - 5（右の端）- 289（行の番号）- 5（番号との間）
            expect(hintGroupMaxWidth(quizGroup(), document)).toBe(346);
        });

        test('the balloon is not narrowed too much to read in a very narrow editor', () => {
            addEditor(rect(241, 165, 400, 767), 289);
            expect(hintGroupMaxWidth(quizGroup(), document)).toBe(256);
        });

        test('the balloon is not narrowed without the panel, or without the line numbers', () => {
            expect(hintGroupMaxWidth(quizGroup(), document)).toBeNull();
            expect(hintGroupMaxWidth(null, document)).toBeNull();
            expect(hintGroupMaxWidth(hintGroup(HINT_TARGETS.STAGE, document), document)).toBeNull();
        });
    });

    // 字が読める大きさで入らない絵のページは吹き出しを広げるが、これから使うブロックのあるパレットは隠さない（#5304）
    describe('the width of the balloon widened for the blocks (hintWideWidth)', () => {
        const palette = rect(0, 117, 313, 700);
        // 右の端をそろえて置く（スクリプトエリアの右下・ステージの左）
        const endingAt = (right) => (width) => ({ left: right - width, side: HINT_CORNERS.CODE_AREA });
        const widen = (place, area = palette) => hintWideWidth({ place, palette: area, normal: 352, wide: 500 });

        test('is the wide width when it does not cover the palette', () => {
            expect(widen(endingAt(918))).toBe(500);
        });

        test('stops at the palette', () => {
            const width = widen(endingAt(686));
            expect(width).toBeLessThanOrEqual(686 - 313);
            expect(width).toBeGreaterThan(352);
        });

        test('is the normal width when even that covers the palette (1024x768)', () => {
            expect(widen(endingAt(642))).toBe(352);
        });

        test('is the wide width without a palette, and in the corner that is over the palette by design', () => {
            expect(widen(endingAt(642), null)).toBe(500);
            expect(widen(() => ({ left: 8, side: HINT_CORNERS.LEFT }))).toBe(500);
        });

        // 生徒が動かした吹き出しは、左の端を保って右へ伸びる（#5636）
        test('stops at the right limit, and is the normal width when even that is over it', () => {
            const dragged = (rightLimit) =>
                hintWideWidth({ place: () => ({ left: 400 }), palette, normal: 352, wide: 500, rightLimit });
            expect(dragged(900)).toBe(500);
            expect(dragged(800)).toBe(400);
            expect(dragged(700)).toBe(352);
        });

        // ヒントを読みながら操作するパネル（練習用の基板・練習相手・練習ゲーム）も隠さない（#5564）
        describe('with a practice panel', () => {
            const board = rect(692, 125, 914, 500);
            const height = 300;
            const top = 292;
            const besidePanels = (place, panels, area = palette) =>
                hintWideWidth({ place, palette: area, panels, heightAt: () => height, normal: 352, wide: 500 });
            // 画面の右下の角（右の端が 1292px）
            const rightCorner = (width) => ({ left: 1292 - width, top, side: HINT_CORNERS.RIGHT });

            test('stops at the panel that the normal width does not cover', () => {
                const width = besidePanels(rightCorner, [board]);
                expect(width).toBeLessThanOrEqual(1292 - 914);
                expect(width).toBeGreaterThan(352);
            });

            test('stops at the panel without a palette, and in the corner over the palette too', () => {
                expect(besidePanels(rightCorner, [board], null)).toBeLessThanOrEqual(1292 - 914);
                const leftCorner = () => ({ left: 8, top, side: HINT_CORNERS.LEFT });
                expect(besidePanels(leftCorner, [rect(400, 125, 640, 500)])).toBeLessThanOrEqual(400 - 8);
            });

            test('is the wide width when the panel is above the balloon', () => {
                expect(besidePanels(rightCorner, [rect(692, 125, 914, 292)])).toBe(500);
            });

            test('does not cover more of a panel that the normal width already covers', () => {
                // ふつうの幅（左の端が 940px）で、もう 20px 重なっている
                expect(besidePanels(rightCorner, [rect(692, 125, 960, 500)])).toBe(352);
                // 広げても重なる広さが変わらない（パネルの全部がもう下にある）なら、広げる
                expect(besidePanels(rightCorner, [rect(1000, 300, 1200, 500)])).toBe(500);
            });

            test('does not trade one panel for another', () => {
                const partner = rect(1000, 300, 1200, 500);
                expect(besidePanels(rightCorner, [partner, board])).toBeLessThanOrEqual(1292 - 914);
            });

            // 絵を縮めていたとき（#5304 の前）の高さ `normalHeight` での重なりと比べる（#5600）
            test('does not cover more of a panel than the lower balloon with the shrunk blocks did', () => {
                const place = (width, h = height) => ({ ...rightCorner(width), top: 592 - h });
                // ふつうの幅でも広げた幅でも、横は全部かかっているパネル。300px の高さでは 20px 重なる
                const above = rect(1000, 125, 1200, 312);
                const widen = (normalHeight) =>
                    hintWideWidth({
                        place,
                        palette,
                        panels: [above],
                        heightAt: () => height,
                        normalHeight,
                        normal: 352,
                        wide: 500,
                    });
                expect(widen(height)).toBe(500);
                expect(widen(height - 10)).toBe(352);
                const more = (h, normalHeight) =>
                    hintCoversMore({ place, panels: [above], height: h, width: 352, normal: 352, normalHeight });
                expect(more(height, height - 10)).toBe(true);
                expect(more(height, height)).toBe(false);
                // どちらの高さでも届かない
                expect(more(270, 260)).toBe(false);
            });

            // 広さは減っても、低く広い吹き出しは、前は触れた左の部品（センサーのスライダー）を隠すことがある（#5600）
            test('does not hide another part of a panel, even when the covered area gets smaller', () => {
                const place = (width, h = height) => ({ ...rightCorner(width), top: 592 - h });
                // ふつうの幅（左の端 940）では右の 102px に、300px の高さで 20px 重なる
                const board = rect(818, 125, 1042, 312);
                const covers = (width, h) =>
                    hintCoversMore({ place, panels: [board], width, height: h, normal: 352, normalHeight: height });
                expect(covers(360, height - 10)).toBe(true);
                expect(covers(352, height - 10)).toBe(false);
                // 届かない高さなら、広くてもよい
                expect(covers(360, height - 20)).toBe(false);
                expect(
                    hintWideWidth({
                        place,
                        palette,
                        panels: [board],
                        heightAt: () => height - 10,
                        normalHeight: height,
                        normal: 352,
                        wide: 500,
                    }),
                ).toBe(352);
            });

            // 広げると絵が大きく描かれて、吹き出しが高くなる。下の端をそろえて置くので、上のパネルに届くことがある
            test('stops at the panel above that only the taller, widened balloon reaches', () => {
                const above = rect(692, 125, 914, 292);
                const bottomRight = (width, h = height) => ({ ...rightCorner(width), top: 592 - h });
                const heightAt = (width) => height + (width - 352) / 4;
                const widen = (panel) =>
                    hintWideWidth({
                        place: bottomRight,
                        palette,
                        panels: [panel],
                        heightAt,
                        normal: 352,
                        wide: 500,
                    });
                expect(widen(above)).toBeLessThanOrEqual(1292 - 914);
                expect(widen(above)).toBeGreaterThan(352);
                // 高くなっても届かないパネルなら、広げる
                expect(widen(rect(692, 125, 914, 250))).toBe(500);
            });
        });
    });

    test('the tabs and the lesson task bar are not in a group (they keep the balloon beside the place)', () => {
        [
            HINT_TARGETS.COSTUMES_TAB,
            HINT_TARGETS.SOUNDS_TAB,
            HINT_TARGETS.CODE_TAB,
            HINT_TARGETS.RUBY_TAB,
            HINT_TARGETS.TASK_BAR,
            HINT_TARGETS.ROLE_PICKER,
            HINT_TARGETS.PART_QUIZ,
            null,
        ].forEach((target) => expect(hintGroup(target, document)).toBeNull());
    });

    test('the small screen (MobileGui, with the side rail) has no groups', () => {
        addEl('x', rect(0, 0, 60, 390), { 'data-testid': 'mobile-side-rail' });
        expect(hintGroup(HINT_TARGETS.GREEN_FLAG, document)).toBeNull();
        expect(hintGroup(HINT_TARGETS.STAGE, document)).toBeNull();
        expect(hintGroup(HINT_TARGETS.PALETTE, document)).toBeNull();
        expect(hintGroup(HINT_TARGETS.PALETTE, document, HINT_TARGETS.SPRITE_LIST)).toBeNull();
    });

    describe('the practice game of Smalruby Koshien is in the right column (#5209)', () => {
        const game = rect(930, 116, 1292, 546);
        const BLOCK_PLACES = [HINT_TARGETS.PALETTE, HINT_TARGETS.EXTENSION_BUTTON, HINT_TARGETS.CODE_AREA];
        const showGame = (attrs = {}) => addEl('x', game, { 'data-testid': 'koshien-practice-game', ...attrs });

        test('blocks are put together with the balloon at the bottom right of the code area, not on the game', () => {
            const blocks = addEl('blocks_blocks_x', rect(0, 86, 922, 600));
            blocks.appendChild(addEl('blocklySvg', rect(0, 117, 922, 568)));
            showGame();
            BLOCK_PLACES.forEach((target) => {
                const group = hintGroup(target, document);
                expect(group).toMatchObject({
                    look: HINT_TARGETS.CODE_AREA,
                    corner: HINT_CORNERS.CODE_AREA,
                    area: HINT_TARGETS.CODE_AREA,
                });
                const balloon = { width: 352, height: 300 };
                const { left } = computeHintCornerPlacement({
                    corner: group.corner,
                    balloon,
                    viewport,
                    codeArea: findHintTargetRect(group.area, document),
                });
                expect(left + balloon.width).toBe(917);
            });
        });

        test('Ruby is written with the balloon at the bottom right of the editor, clear of the line numbers', () => {
            showGame();
            expect(hintGroup(HINT_TARGETS.RUBY_EDITOR, document)).toMatchObject({
                look: HINT_TARGETS.RUBY_EDITOR,
                corner: HINT_CORNERS.CODE_AREA,
                area: HINT_TARGETS.RUBY_EDITOR,
                keepLineNumbers: true,
            });
        });

        test('the pages at the bottom left stay there', () => {
            const places = [HINT_TARGETS.GREEN_FLAG, HINT_TARGETS.PRACTICE_GAME, HINT_TARGETS.SPRITE_LIST];
            const before = places.map((target) => hintGroup(target, document));
            showGame();
            expect(places.map((target) => hintGroup(target, document))).toEqual(before);
        });

        test('nothing moves while the game is hidden, or on the phone layout', () => {
            showGame({ style: 'visibility: hidden' });
            BLOCK_PLACES.forEach((target) => expect(hintGroup(target, document).corner).toBe(HINT_CORNERS.RIGHT));
            document.body.innerHTML = '';
            showGame();
            addEl('x', rect(0, 0, 56, 390), { 'data-testid': 'mobile-side-rail' });
            BLOCK_PLACES.forEach((target) => expect(hintGroup(target, document)).toBeNull());
        });
    });

    test('the place to look at of the palette is the code area, without the palette and the practice panels', () => {
        const blocks = addEl('blocks_blocks_x', rect(0, 86, 922, 600));
        blocks.appendChild(addEl('blocklySvg', rect(0, 117, 922, 568)));
        blocks.appendChild(addEl('blocklyFlyout', rect(62, 117, 313, 568)));
        addEl('x', rect(698, 132, 922, 440), { 'data-testid': 'lesson-practice-partner' });
        expect(findHintLookRects(hintGroup(HINT_TARGETS.PALETTE, document), document)).toEqual([
            rect(313, 117, 922, 568),
        ]);
    });

    test('the places to look at are the stage and the open practice panels, not a closed panel', () => {
        const group = hintGroup(HINT_TARGETS.GREEN_FLAG, document);
        expect(findHintLookRects(group, document)).toEqual([]);
        const stage = rect(930, 124, 1292, 396);
        const board = rect(698, 132, 922, 440);
        addEl('stage_stage-wrapper_x', stage);
        addEl('x', rect(700, 100, 760, 130), { 'data-testid': 'lesson-practice-partner-open' });
        expect(findHintLookRects(group, document)).toEqual([stage]);
        addEl('x', board, { 'data-testid': 'studuino-practice-board' });
        expect(findHintLookRects(group, document)).toEqual([stage, board]);
        expect(findHintLookRects(null, document)).toEqual([]);
    });

    test('a stage hidden behind the practice game (visibility: hidden) is neither pointed at nor looked at', () => {
        const game = rect(930, 116, 1292, 546);
        addEl('stage_stage-wrapper_x', rect(0, 0, 362, 272), { style: 'visibility: hidden' });
        addEl('x', game, { 'data-testid': 'koshien-practice-game' });
        expect(findHintTargetRect(HINT_TARGETS.STAGE, document)).toBeNull();
        expect(findHintLookRects(hintGroup(HINT_TARGETS.PRACTICE_GAME, document), document)).toEqual([game]);
    });

    test('the balloon stands 8px from the bottom and from its side of the screen, without a tail', () => {
        const balloon = { width: 352, height: 188 };
        expect(computeHintCornerPlacement({ corner: HINT_CORNERS.LEFT, balloon, viewport })).toEqual({
            left: 8,
            top: 404,
            side: HINT_CORNERS.LEFT,
            arrow: null,
        });
        expect(computeHintCornerPlacement({ corner: HINT_CORNERS.RIGHT, balloon, viewport })).toEqual({
            left: 940,
            top: 404,
            side: HINT_CORNERS.RIGHT,
            arrow: null,
        });
    });

    test('for two places, the right edge of the balloon stands 5px inside the code area (1300x600)', () => {
        const args = { corner: HINT_CORNERS.CODE_AREA, balloon: { width: 352, height: 333 }, viewport };
        const codeArea = rect(313, 117, 923, 601);
        expect(computeHintCornerPlacement({ ...args, codeArea })).toEqual({
            left: 566,
            top: 259,
            side: HINT_CORNERS.CODE_AREA,
            arrow: null,
        });
        // スクリプトエリアが出ていないとき（ほかのタブ）は、ステージの側の角
        expect(computeHintCornerPlacement(args).left).toBe(940);
    });

    test('a tall balloon does not go above 88px (8px under the lesson task bar)', () => {
        const placed = computeHintCornerPlacement({
            corner: HINT_CORNERS.LEFT,
            balloon: { width: 352, height: 700 },
            viewport,
        });
        expect(placed.top).toBe(88);
    });
});
