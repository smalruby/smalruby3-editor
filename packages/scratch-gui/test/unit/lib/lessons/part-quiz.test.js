/**
 * 「どこでしょう？」のクイズの判定（src/lib/lessons/part-quiz.js・#2134）。
 */
import { HINT_TARGETS } from '../../../../src/lib/lessons/hint-targets';
import { PART_NAMES } from '../../../../src/lib/lessons/part-names';
import {
    isPartQuizAnswer,
    isPointInRect,
    isRubyLineQuestion,
    partQuizAnswerSprite,
    partQuizPanelPlace,
    partQuizRevealRect,
    partQuizSideRect,
    partQuizTarget,
    validatePartQuiz,
} from '../../../../src/lib/lessons/part-quiz';

describe('part quiz', () => {
    test('the part names are the labels of the name tags', () => {
        expect(partQuizTarget('palette')).toBe(HINT_TARGETS.PALETTE);
        expect(partQuizTarget('soundsTab')).toBe(HINT_TARGETS.SOUNDS_TAB);
        PART_NAMES.forEach(({ label, target }) => expect(partQuizTarget(label)).toBe(target));
        expect(partQuizTarget('nothing')).toBeNull();
    });

    test('validatePartQuiz finds unknown, repeated or missing questions', () => {
        expect(validatePartQuiz({ questions: ['palette', 'stage'] })).toEqual([]);
        expect(validatePartQuiz(null)).toEqual(['partQuiz.questions must be a non-empty array of part names']);
        expect(validatePartQuiz({ questions: [] })).toEqual([
            'partQuiz.questions must be a non-empty array of part names',
        ]);
        expect(validatePartQuiz({ questions: ['palette', 'nothing', 'palette'] })).toEqual([
            'partQuiz.questions[1]: unknown part name nothing',
            'partQuiz.questions must be unique',
        ]);
    });

    test('validatePartQuiz accepts a boolean offerLessonSkip only', () => {
        expect(validatePartQuiz({ questions: ['palette'], offerLessonSkip: true })).toEqual([]);
        expect(validatePartQuiz({ questions: ['palette'], offerLessonSkip: false })).toEqual([]);
        expect(validatePartQuiz({ questions: ['palette'], offerLessonSkip: 'yes' })).toEqual([
            'partQuiz.offerLessonSkip must be a boolean',
        ]);
    });

    test('isPointInRect includes the edges', () => {
        const rect = { left: 10, top: 10, right: 20, bottom: 20 };
        expect(isPointInRect({ x: 10, y: 20 }, rect)).toBe(true);
        expect(isPointInRect({ x: 21, y: 15 }, rect)).toBe(false);
        expect(isPointInRect({ x: 15, y: 15 }, null)).toBe(false);
    });

    test('on a phone, a part cut off by the edge of the screen can be tapped 44px wide (#4936)', () => {
        document.body.innerHTML =
            '<div data-testid="mobile-side-rail"></div><div data-testid="lesson-task-bar-hint"></div>';
        const box = (testId, left, right) => {
            document.querySelector(`[data-testid="${testId}"]`).getBoundingClientRect = () => ({
                left,
                top: 0,
                right,
                bottom: 600,
                width: right - left,
                height: 600,
            });
        };
        const edge = window.innerWidth;
        box('lesson-task-bar-hint', edge - 6, edge + 200);
        box('mobile-side-rail', 0, 56);
        expect(isPartQuizAnswer('hint', { x: edge - 40, y: 20 }, document)).toBe(true);
        expect(isPartQuizAnswer('hint', { x: edge - 50, y: 20 }, document)).toBe(false);
        // PC（サイドレールが無い）では広げない
        document.querySelector('[data-testid="mobile-side-rail"]').remove();
        expect(isPartQuizAnswer('hint', { x: edge - 40, y: 20 }, document)).toBe(false);
    });

    test('isPartQuizAnswer looks for the part on the page', () => {
        document.body.innerHTML = '<div data-testid="lesson-task-bar"></div>';
        const bar = document.querySelector('[data-testid="lesson-task-bar"]');
        bar.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1300, bottom: 40, width: 1300, height: 40 });
        expect(isPartQuizAnswer('taskBar', { x: 100, y: 20 }, document)).toBe(true);
        expect(isPartQuizAnswer('taskBar', { x: 100, y: 60 }, document)).toBe(false);
        // 画面に無い部分は正しくない
        expect(isPartQuizAnswer('palette', { x: 100, y: 20 }, document)).toBe(false);
        document.body.innerHTML = '';
    });

    describe('a question on a line of the Ruby tab (#3046)', () => {
        const name = { id: 'gui.lessons.challenge.x.quiz1', defaultMessage: '10 歩動かす' };
        const lines = ['when_flag_clicked do', '  move(10)', 'end'];
        beforeEach(() => {
            document.body.innerHTML = '<div data-testid="ruby-editor"><div id="monaco"></div></div>';
            const node = document.getElementById('monaco');
            node.getBoundingClientRect = () => ({
                left: 0,
                top: 100,
                right: 600,
                bottom: 500,
                width: 600,
                height: 400,
            });
            document.querySelector('[data-testid="ruby-editor"]').getBoundingClientRect = node.getBoundingClientRect;
            window.monaco = {
                editor: {
                    getEditors: () => [
                        {
                            getDomNode: () => node,
                            getModel: () => ({ getLineCount: () => lines.length }),
                            getScrolledVisiblePosition: ({ lineNumber }) => ({
                                top: (lineNumber - 1) * 20,
                                left: 60,
                                height: 20,
                            }),
                        },
                    ],
                },
            };
        });
        afterEach(() => {
            delete window.monaco;
            document.body.innerHTML = '';
        });

        test('is a line number and the name of the block in it', () => {
            expect(isRubyLineQuestion({ rubyLine: 2, name })).toBe(true);
            expect(isRubyLineQuestion('palette')).toBe(false);
            expect(
                validatePartQuiz({
                    questions: [
                        { rubyLine: 2, name },
                        { rubyLine: 3, name },
                    ],
                }),
            ).toEqual([]);
            expect(validatePartQuiz({ questions: [{ rubyLine: 0, name }, { rubyLine: 2 }] })).toEqual([
                'partQuiz.questions[0]: rubyLine must be a line number (1 and up)',
                'partQuiz.questions[1]: a question on a line needs the name of the block (a message)',
            ]);
            expect(
                validatePartQuiz({
                    questions: [
                        { rubyLine: 2, name },
                        { rubyLine: 2, name },
                    ],
                }),
            ).toEqual(['partQuiz.questions must be unique']);
        });

        test('is answered by a click anywhere on the row of the line', () => {
            const question = { rubyLine: 2, name };
            expect(isPartQuizAnswer(question, { x: 10, y: 125 }, document)).toBe(true);
            expect(isPartQuizAnswer(question, { x: 500, y: 130 }, document)).toBe(true);
            expect(isPartQuizAnswer(question, { x: 10, y: 105 }, document)).toBe(false);
            expect(isPartQuizAnswer(question, { x: 10, y: 300 }, document)).toBe(false);
        });

        test('shows the row of the line when the answer is wrong', () => {
            expect(partQuizRevealRect({ rubyLine: 3, name }, document)).toEqual({
                left: 0,
                top: 140,
                right: 600,
                bottom: 160,
            });
        });
    });

    describe('partQuizAnswerSprite: the sprite whose program the questions on lines ask about (#3316)', () => {
        const sprite = (id, name) => ({ id, isOriginal: true, isStage: false, getName: () => name });
        const stage = { id: 'stage', isOriginal: true, isStage: true, getName: () => 'Stage' };
        const cat = sprite('cat', 'Sprite1');
        const mouse = sprite('mouse', 'Mouse1');
        const vm = { runtime: { targets: [stage, mouse, cat] } };

        test('is the sprite that is not in spriteCodes (the cat), not the mouse', () => {
            expect(partQuizAnswerSprite(vm, { spriteCodes: [{ sprite: 'Mouse1', code: 'x' }] })).toBe(cat);
        });

        test('is the first of setup.sprites when the challenge replaces the cat', () => {
            expect(partQuizAnswerSprite(vm, { sprites: ['Mouse1'] })).toBe(mouse);
        });

        test('is null when the setup does not name the sprite, or without a VM', () => {
            expect(partQuizAnswerSprite(vm, {})).toBeNull();
            expect(partQuizAnswerSprite(vm, null)).toBeNull();
            expect(partQuizAnswerSprite(null, { sprites: ['Mouse1'] })).toBeNull();
            expect(partQuizAnswerSprite({ id: 'vm' }, { sprites: ['Mouse1'] })).toBeNull();
        });
    });

    // 何行目でしょう？の問いの札は、エディタの行を覆わないように右の列（スプライトの一覧）の下に置く（#3352）
    describe('partQuizPanelPlace (#3352)', () => {
        const editor = { left: 0, top: 100, right: 900, bottom: 600 };
        const side = { left: 920, top: 380, right: 1290, bottom: 600 };

        test('puts the panel at the bottom of the side column, as wide as the column at most', () => {
            expect(partQuizPanelPlace({ side, fallback: editor, viewportHeight: 600 })).toEqual({
                left: 1105,
                bottom: 16,
                maxWidth: 354,
            });
        });

        test('puts it at the bottom of the fallback (the editor) without the side column', () => {
            expect(partQuizPanelPlace({ side: null, fallback: editor, viewportHeight: 600 })).toEqual({
                left: 450,
                bottom: 16,
            });
        });

        test('does not use a side column that is too narrow for the panel', () => {
            const narrow = { left: 1150, top: 380, right: 1290, bottom: 600 };
            expect(partQuizPanelPlace({ side: narrow, fallback: editor, viewportHeight: 600 })).toEqual({
                left: 450,
                bottom: 16,
            });
        });

        describe('on a phone (#4936)', () => {
            // 375×667: サイドレール（56px）の右だけが使える。コードエリアはパレットの右で、画面の外まで続く
            const viewport = { left: 56, width: 375 };
            const codeArea = { left: 300, top: 40, right: 600, bottom: 667 };
            const phone = (args) => partQuizPanelPlace({ side: null, viewport, viewportHeight: 667, ...args });

            test('keeps the panel 16px inside the right edge of the screen', () => {
                const { left, maxWidth } = phone({ fallback: codeArea, panelWidth: 240 });
                expect(left + 240 / 2).toBe(375 - 16);
                expect(maxWidth).toBe(375 - 56 - 32);
            });

            test('keeps the panel 16px to the right of the side rail', () => {
                const { left } = phone({ fallback: { ...codeArea, left: 56, right: 120 }, panelWidth: 240 });
                expect(left - 240 / 2).toBe(56 + 16);
            });

            test('fills the usable width when the panel is wider than it', () => {
                const { left, maxWidth } = phone({ fallback: codeArea, panelWidth: 500 });
                expect(left - maxWidth / 2).toBe(56 + 16);
                expect(left + maxWidth / 2).toBe(375 - 16);
            });

            test('does not move a panel that is already inside the screen (1300×600)', () => {
                expect(
                    partQuizPanelPlace({
                        side: null,
                        fallback: editor,
                        viewport: { left: 0, width: 1300 },
                        viewportHeight: 600,
                        panelWidth: 416,
                    }),
                ).toEqual({ left: 450, bottom: 16 });
            });
        });

        test('is null without any place (the CSS puts it at the bottom of the screen)', () => {
            expect(partQuizPanelPlace({ side: null, fallback: null, viewportHeight: 600 })).toBeNull();
        });
    });

    // ステージの小サイズでは、スプライトの一覧だけでは札が入らないので、背景の列まで合わせた幅を使う（#5216）
    describe('partQuizSideRect (#5216)', () => {
        const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
        const addEl = (attrs, r) => {
            const el = document.createElement('div');
            Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value));
            el.getBoundingClientRect = () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top });
            document.body.appendChild(el);
        };
        const addSprites = (r) => addEl({ class: 'sprite-selector_sprite-selector_x' }, r);
        const addBackdrop = (r) => addEl({ class: 'stage-selector_stage-selector_x' }, r);
        beforeEach(() => {
            document.body.innerHTML = '';
        });

        test('is the sprite list and the backdrop together when the list alone is too narrow (the small stage)', () => {
            addSprites(rect(1052, 340, 1216, 600));
            addBackdrop(rect(1220, 340, 1292, 600));
            const side = partQuizSideRect(document);
            expect(side).toEqual(rect(1052, 340, 1292, 600));
            expect(partQuizPanelPlace({ side, fallback: null, viewportHeight: 600 })).toEqual({
                left: 1172,
                bottom: 16,
                maxWidth: 224,
            });
        });

        test('is the sprite list alone when it is wide enough (the medium and the large stage)', () => {
            addSprites(rect(930, 440, 1212, 600));
            addBackdrop(rect(1216, 440, 1292, 600));
            expect(partQuizSideRect(document)).toEqual(rect(930, 440, 1212, 600));
        });

        test('does not add the backdrop on the phone layout', () => {
            addSprites(rect(660, 200, 780, 390));
            addBackdrop(rect(784, 200, 844, 390));
            addEl({ 'data-testid': 'mobile-side-rail' }, rect(0, 0, 60, 390));
            expect(partQuizSideRect(document)).toEqual(rect(660, 200, 780, 390));
        });

        test('is null without the sprite list, and the list alone without the backdrop', () => {
            addBackdrop(rect(1220, 340, 1292, 600));
            expect(partQuizSideRect(document)).toBeNull();
            document.body.innerHTML = '';
            addSprites(rect(1052, 340, 1216, 600));
            expect(partQuizSideRect(document)).toEqual(rect(1052, 340, 1216, 600));
        });
    });
});
