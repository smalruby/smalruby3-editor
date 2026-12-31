/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { LessonHint } from '../../../src/containers/lesson-hint.jsx';
import analytics from '../../../src/lib/analytics';
import { challengeCodeFor, defineChallenge, findChallenge, localizeCode } from '../../../src/lib/lessons/courses';
import { rubyToBlocksXml } from '../../../src/lib/lessons/hint-blocks';
import { findHintClearance } from '../../../src/lib/lessons/hint-targets';
import { targetCodeToBlocks } from '../../../src/lib/ruby-to-blocks-converter';

jest.mock('../../../src/lib/analytics', () => ({ event: jest.fn() }));
jest.mock('../../../src/lib/lessons/hint-blocks', () => ({
    rubyToBlocksXml: jest.fn(() => Promise.resolve({ xml: '<xml><block type="x"></block></xml>', errors: [] })),
}));

jest.mock('../../../src/lib/lessons/hint-targets', () => {
    const actual = jest.requireActual('../../../src/lib/lessons/hint-targets');
    return {
        ...actual,
        findHintClearance: jest.fn(actual.findHintClearance),
    };
});

const applied = [];
jest.mock('../../../src/lib/ruby-to-blocks-converter', () => ({
    targetCodeToBlocks: jest.fn((vm, target) =>
        Promise.resolve({
            result: true,
            errors: [],
            apply: () => {
                applied.push(target.id);
                return Promise.resolve();
            },
        }),
    ),
}));

// 図の変換（本物は Ruby → ブロック）は lib のテストで確かめるので、ここでは置き方を返すだけにする
jest.mock('../../../src/lib/lessons/activity-diagram/use-challenge-activity-diagram', () => ({
    useChallengeActivityDiagram: (challenge) =>
        challenge && challenge.activityDiagram
            ? { width: 40, height: 30, shapes: [{ type: 'end', x: 0, y: 0, w: 16, h: 16 }], edges: [] }
            : null,
}));

const CHALLENGE_ID = 'blocks-l1-click-say';
// 絵（帽子のブロック）のあるページと、手順のあとの「うまく動かないときは」のページ（0 から）
const HAT_PAGE = 3;
const LAST_PAGE = findChallenge(CHALLENGE_ID).challenge.steps.length;

const hintFor = (index, overrides = {}) => {
    const { challenge } = findChallenge(CHALLENGE_ID);
    const step = challenge.steps[index] || null;
    return {
        visible: true,
        index,
        stepIndex: index,
        count: challenge.steps.length + 1,
        step,
        spotlight: false,
        lastResort: step === null,
        debug: challenge.debug,
        code: challenge.code,
        ...overrides,
    };
};

const baseProps = () => ({
    colorMode: 'default',
    current: findChallenge(CHALLENGE_ID),
    hint: hintFor(HAT_PAGE),
    onFinishHint: jest.fn(),
    onHideHint: jest.fn(),
    onInsertCode: jest.fn(),
    onNextHint: jest.fn(),
    onPrevHint: jest.fn(),
    onShowHint: jest.fn(),
    rubyVersion: '2',
    scratchBlocks: null,
    vm: { editingTarget: { id: 'sprite' } },
});

const renderContainer = (props, locale = 'en') =>
    render(
        <IntlProvider locale={locale}>
            <LessonHint {...props} />
        </IntlProvider>,
    );

const flush = () => act(() => Promise.resolve());

test('a page to choose a sprite and use the palette is told so (#5085)', async () => {
    const current = findChallenge('blocks-l1-broadcast');
    const { getByTestId } = renderContainer({
        ...baseProps(),
        current,
        hint: hintFor(1, { step: { ...current.challenge.steps[1], alsoTarget: 'palette' } }),
    });
    await flush();
    expect(getByTestId('lesson-hint').getAttribute('data-side')).toBe('code-area-bottom');
});

// 図を読むページは、パレットを隠さないためにステージを指して右に寄せているだけで、ステージを押すページではない
describe('a page to read the diagram points at the stage but is not a page to run (#4975)', () => {
    test.each([
        ['the first page of a challenge with a diagram', 'chat-l1-sequence', 0, false],
        ['the first page of a read-and-build challenge', 'chat-l1-read-diagram', 0, false],
        ['the page to try of a read-and-build challenge', 'chat-l1-read-diagram', 1, false],
        ['the answer of a read-and-build challenge', 'chat-l1-read-diagram', 2, false],
        ['a page to click the stage', CHALLENGE_ID, LAST_PAGE - 1, true],
    ])('%s', async (name, id, index, corner) => {
        const current = findChallenge(id);
        const step = current.challenge.steps[index];
        expect(step.target).toBe('stage');
        const { getByTestId } = renderContainer({ ...baseProps(), current, hint: hintFor(index, { step }) });
        await flush();
        expect(getByTestId('lesson-hint').getAttribute('data-side') === 'left-bottom').toBe(corner);
    });
});

// スマホ（サイドレールがある画面）だけが見る印
describe('the mark of a hint page that does not use the palette (#4896)', () => {
    let rail;
    beforeEach(() => {
        rail = document.createElement('div');
        rail.dataset.testid = 'mobile-side-rail';
        rail.getBoundingClientRect = () => ({ left: 0, top: 0, right: 60, bottom: 390, width: 60, height: 390 });
        document.body.appendChild(rail);
    });
    afterEach(() => rail.remove());

    test.each([
        ['with the mark', 3, true],
        ['without the mark', 2, false],
    ])('%s, the placement is told so', async (name, index, noPalette) => {
        const current = findChallenge('polygon-l1-triangle');
        findHintClearance.mockClear();
        renderContainer({ ...baseProps(), current, hint: hintFor(index, { step: current.challenge.steps[index] }) });
        await flush();
        expect(findHintClearance.mock.calls.length).toBeGreaterThan(0);
        findHintClearance.mock.calls.forEach((args) => expect(args[3]).toBe(noPalette));
    });
});

// 「正解のプログラムを確認する」→ 確認の「はい」（いまの「プログラムを入れる」と同じ動き）
const insertWithConfirm = (getByTestId) => {
    fireEvent.click(getByTestId('lesson-hint-insert-code'));
    fireEvent.click(getByTestId('lesson-hint-insert-code-yes'));
};

describe('LessonHint container', () => {
    beforeEach(() => {
        rubyToBlocksXml.mockClear();
        targetCodeToBlocks.mockClear();
        applied.length = 0;
    });

    test('renders nothing while the hint is hidden or outside lesson mode', () => {
        const hidden = renderContainer({ ...baseProps(), hint: hintFor(0, { visible: false }) });
        expect(hidden.queryByTestId('lesson-hint')).not.toBeInTheDocument();
        hidden.unmount();
        const outside = renderContainer({ ...baseProps(), current: null, hint: null });
        expect(outside.queryByTestId('lesson-hint')).not.toBeInTheDocument();
    });

    test('a student in a class sees the classroom text of a step that has one', async () => {
        const step = {
            target: 'stage',
            title: { id: 'test.outside', defaultMessage: 'host or join' },
            classroomTitle: { id: 'test.inClass', defaultMessage: 'by seat number' },
        };
        const hint = hintFor(1, { step });
        const inClass = renderContainer({ ...baseProps(), hint, inClassroom: true });
        await flush();
        expect(inClass.getByTestId('lesson-hint-title')).toHaveTextContent('by seat number');
        inClass.unmount();
        const outside = renderContainer({ ...baseProps(), hint, inClassroom: false });
        await flush();
        expect(outside.getByTestId('lesson-hint-title')).toHaveTextContent('host or join');
    });

    test('the role page points at the role buttons and notices when a role was chosen (without blocking)', async () => {
        const current = findChallenge('chat-l4-send-repeat');
        const step = current.challenge.steps[2];
        const hint = { ...hintFor(2, { step }), count: current.challenge.steps.length + 1 };
        const before = renderContainer(
            { ...baseProps(), current, hint, role: 'shimaraby', roleSource: 'default' },
            'ja',
        );
        await flush();
        expect(before.getByTestId('lesson-hint')).toHaveAttribute('data-target', 'role-picker');
        expect(before.getByTestId('lesson-hint-title')).toHaveTextContent(
            '課題バーの「シマラビの役」「シマネコの役」',
        );
        expect(before.queryByTestId('lesson-hint-note')).toBeNull();
        expect(before.getByTestId('lesson-hint-next')).not.toBeDisabled();
        before.unmount();
        const chosen = renderContainer(
            { ...baseProps(), current, hint, role: 'shimacat', roleSource: 'chosen' },
            'ja',
        );
        await flush();
        expect(chosen.getByTestId('lesson-hint-note')).toHaveTextContent('「シマネコの役」を選んだよ');
        chosen.unmount();
    });

    test('shows the activity diagram on the first page of a challenge that asks for it', async () => {
        const found = findChallenge(CHALLENGE_ID);
        const current = { ...found, challenge: { ...found.challenge, activityDiagram: true } };
        const first = renderContainer({ ...baseProps(), current, hint: hintFor(0) });
        await flush();
        expect(first.getByTestId('lesson-hint-activity-diagram')).toContainElement(
            first.getByTestId('lesson-activity-diagram'),
        );
        first.unmount();
        const second = renderContainer({ ...baseProps(), current, hint: hintFor(1) });
        await flush();
        expect(second.queryByTestId('lesson-hint-activity-diagram')).toBeNull();
        second.unmount();
        const off = renderContainer({ ...baseProps(), hint: hintFor(0) });
        await flush();
        expect(off.queryByTestId('lesson-hint-activity-diagram')).toBeNull();
    });

    test('opening the challenge again drops what was going on in the balloon (the confirmation)', async () => {
        const props = baseProps();
        const last = hintFor(LAST_PAGE, { session: 1 });
        const { getByTestId, queryByTestId, rerender } = renderContainer({ ...props, hint: last });
        await flush();
        fireEvent.click(getByTestId('lesson-hint-insert-code'));
        expect(getByTestId('lesson-hint-insert-code-confirm')).toBeInTheDocument();
        // 同じページのまま開き直した（吹き出しは開いたまま）: 確認を持ち越さない
        rerender(
            <IntlProvider locale="en">
                <LessonHint {...props} hint={{ ...last, session: 2 }} />
            </IntlProvider>,
        );
        await flush();
        expect(queryByTestId('lesson-hint-insert-code-confirm')).not.toBeInTheDocument();
        expect(getByTestId('lesson-hint-insert-code')).toBeInTheDocument();
    });

    test('converts the Ruby of the step into blocks with the editing target and shows them', async () => {
        const props = baseProps();
        const { getByTestId } = renderContainer(props);
        expect(getByTestId('lesson-hint-position')).toHaveTextContent('Hint 4 of 9');
        await flush();
        expect(rubyToBlocksXml).toHaveBeenCalledTimes(1);
        expect(rubyToBlocksXml.mock.calls[0].slice(0, 3)).toEqual([
            props.vm,
            props.vm.editingTarget,
            'when_clicked do\nend\n',
        ]);
        expect(rubyToBlocksXml.mock.calls[0][4]).toEqual({ version: '2' });
        expect(getByTestId('lesson-hint-blocks')).toBeInTheDocument();
    });

    test('does not convert again for a step already converted', async () => {
        const props = baseProps();
        const { rerender } = renderContainer(props);
        await flush();
        rerender(
            <IntlProvider locale="en">
                <LessonHint {...props} hint={hintFor(0)} />
            </IntlProvider>,
        );
        await flush();
        rerender(
            <IntlProvider locale="en">
                <LessonHint {...props} hint={hintFor(HAT_PAGE)} />
            </IntlProvider>,
        );
        await flush();
        expect(rubyToBlocksXml).toHaveBeenCalledTimes(1);
    });

    test('shows a note instead of blocks when the Ruby does not convert', async () => {
        rubyToBlocksXml.mockImplementationOnce(() => Promise.resolve({ xml: null, errors: [{ text: 'x' }] }));
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        const { getByTestId, queryByTestId } = renderContainer(baseProps());
        await flush();
        expect(getByTestId('lesson-hint-blocks-error')).toBeInTheDocument();
        expect(queryByTestId('lesson-hint-blocks')).not.toBeInTheDocument();
        console.warn.mockRestore();
    });

    // 日本語のコースでも、コードタブで始めるチャレンジ（H8 の TM2Scratch・#3687）はコードタブに入れる
    test.each([
        ['info1-h8-l1-record', 'blocks'],
        ['info1-h8-l2-accuracy', 'dncl'],
    ])('inserts the code of %s of a Japanese course as %s', async (id, language) => {
        const current = findChallenge(id);
        const code = localizeCode(current.challenge.code, 'ja');
        const hint = hintFor(0, { step: null, lastResort: true, debug: current.challenge.debug, code });
        const props = { ...baseProps(), current, hint };
        const { getByTestId } = renderContainer(props, 'ja');
        insertWithConfirm(getByTestId);
        await flush();
        expect(props.onInsertCode).toHaveBeenCalledWith(code, language, null, '2');
    });

    test('the last page inserts the challenge code for the course language', async () => {
        const props = { ...baseProps(), hint: hintFor(LAST_PAGE) };
        const { getByTestId, queryByTestId } = renderContainer(props);
        expect(getByTestId('lesson-hint-debug').querySelectorAll('li')).toHaveLength(2);
        insertWithConfirm(getByTestId);
        await flush();
        // 入れる前に、音・背景の確かめ込みで同じ変換を試す
        // code は locale ごとに持つので、いまの locale（en）のものを入れる
        const code = localizeCode(props.current.challenge.code, 'en');
        expect(code).toContain('say("Hello!", 2)');
        expect(rubyToBlocksXml).toHaveBeenCalledWith(props.vm, props.vm.editingTarget, code, expect.anything(), {
            version: '2',
            validateAssets: true,
        });
        expect(props.onInsertCode).toHaveBeenCalledWith(code, 'blocks', null, '2');
        expect(queryByTestId('lesson-hint-insert-code-error')).not.toBeInTheDocument();
    });

    test('sends answer_view to GA only when the answer program is inserted', async () => {
        analytics.event.mockClear();
        const props = { ...baseProps(), hint: hintFor(LAST_PAGE) };
        const { getByTestId } = renderContainer(props);
        // 「いいえ」では送らない
        fireEvent.click(getByTestId('lesson-hint-insert-code'));
        fireEvent.click(getByTestId('lesson-hint-insert-code-no'));
        await flush();
        expect(analytics.event).not.toHaveBeenCalled();
        insertWithConfirm(getByTestId);
        await flush();
        expect(analytics.event).toHaveBeenCalledWith(
            expect.objectContaining({
                category: 'lessons',
                action: 'answer_view',
                label: CHALLENGE_ID,
                challenge_id: CHALLENGE_ID,
                from_assignment: false,
            }),
        );
    });

    test('a course that hides the answer shows the debug tips without the insert button (#4437)', () => {
        const current = findChallenge('koshien-l1-walk');
        expect(current.course.hideAnswer).toBe(true);
        const { challenge } = current;
        const hint = {
            ...hintFor(0),
            index: challenge.steps.length,
            count: challenge.steps.length + 1,
            step: null,
            lastResort: true,
            debug: challenge.debug,
            code: null,
        };
        const { getByTestId, queryByTestId } = renderContainer({ ...baseProps(), current, hint });
        expect(getByTestId('lesson-hint-debug')).toBeInTheDocument();
        expect(queryByTestId('lesson-hint-insert-code')).not.toBeInTheDocument();
    });

    test('a course that hides the answer does not insert even when the hint still has the code (#4437)', async () => {
        analytics.event.mockClear();
        const current = findChallenge('koshien-l1-walk');
        const { challenge } = current;
        const hint = {
            ...hintFor(0),
            index: challenge.steps.length,
            count: challenge.steps.length + 1,
            step: null,
            lastResort: true,
            debug: challenge.debug,
            code: challenge.code,
        };
        const props = { ...baseProps(), current, hint };
        const { getByTestId } = renderContainer(props);
        insertWithConfirm(getByTestId);
        await flush();
        expect(props.onInsertCode).not.toHaveBeenCalled();
        expect(analytics.event).not.toHaveBeenCalled();
    });

    test('does not insert and shows why when the program would not convert yet (e.g. Owl not added)', async () => {
        // en の code（"Meow"）も、ほかの locale の code（「ニャー」）も入らない
        const owlMissing = () => Promise.resolve({ xml: null, errors: [{ text: 'sound "Owl" does not exist.' }] });
        rubyToBlocksXml.mockImplementationOnce(owlMissing).mockImplementationOnce(owlMissing);
        const current = findChallenge('blocks-l1-key-sound');
        const { challenge } = current;
        const hint = {
            visible: true,
            index: challenge.steps.length,
            count: challenge.steps.length + 1,
            step: null,
            spotlight: false,
            lastResort: true,
            debug: challenge.debug,
            code: challenge.code,
        };
        analytics.event.mockClear();
        const props = { ...baseProps(), current, hint };
        const { getByTestId } = renderContainer(props);
        insertWithConfirm(getByTestId);
        await flush();
        expect(props.onInsertCode).not.toHaveBeenCalled();
        expect(getByTestId('lesson-hint-insert-code-error')).toHaveTextContent('sound "Owl" does not exist.');
        // 入れられなかったときは「正解のプログラムを確認した」を送らない
        expect(analytics.event).not.toHaveBeenCalled();
    });

    const keySoundLastPage = () => {
        const current = findChallenge('blocks-l1-key-sound');
        const { challenge } = current;
        const hint = {
            visible: true,
            index: challenge.steps.length,
            count: challenge.steps.length + 1,
            step: null,
            spotlight: false,
            lastResort: true,
            debug: challenge.debug,
            code: challenge.code,
        };
        return { ...baseProps(), current, hint };
    };

    test.each([
        ['en', 'play_until_done("Meow")'],
        ['ja', 'play_until_done("ニャー")'],
    ])(
        'inserts the code of the UI locale (%s): the cat sound of the project of that locale',
        async (locale, call) => {
            const props = keySoundLastPage();
            const { getByTestId } = renderContainer(props, locale);
            insertWithConfirm(getByTestId);
            await waitFor(() => expect(props.onInsertCode).toHaveBeenCalled());
            expect(rubyToBlocksXml).toHaveBeenCalledTimes(1);
            expect(props.onInsertCode.mock.calls[0][0]).toContain(call);
        },
    );

    test('falls back to the code of another locale when the project has the names of that locale', async () => {
        // 日本語の作品（ネコの音は「ニャー」）を英語の UI で開いた: en の code は入らないが、ja の code は入る
        rubyToBlocksXml.mockImplementationOnce(() =>
            Promise.resolve({ xml: null, errors: [{ text: 'sound "Meow" does not exist.' }] }),
        );
        const props = keySoundLastPage();
        const { getByTestId, queryByTestId } = renderContainer(props, 'en');
        insertWithConfirm(getByTestId);
        await waitFor(() => expect(props.onInsertCode).toHaveBeenCalled());
        expect(rubyToBlocksXml.mock.calls.map((c) => c[2])).toEqual([
            localizeCode(props.current.challenge.code, 'en'),
            localizeCode(props.current.challenge.code, 'ja'),
        ]);
        expect(props.onInsertCode.mock.calls[0][0]).toContain('play_until_done("ニャー")');
        expect(queryByTestId('lesson-hint-insert-code-error')).not.toBeInTheDocument();
    });

    test('shows the reasons of the locale whose program is closest to the project when none fits', async () => {
        // 日本語の作品を英語の UI で開き、Owl をまだ足していない: en の code は "Meow" と Owl の 2 つ、
        // ja の code は Owl の 1 つが合わない。作品にある「ニャー」を探させないよう、Owl だけを出す
        rubyToBlocksXml
            .mockImplementationOnce(() =>
                Promise.resolve({
                    xml: null,
                    errors: [{ text: 'sound "Meow" does not exist.' }, { text: 'sound "Owl" does not exist.' }],
                }),
            )
            .mockImplementationOnce(() =>
                Promise.resolve({ xml: null, errors: [{ text: 'sound "Owl" does not exist.' }] }),
            );
        const props = keySoundLastPage();
        const { getByTestId } = renderContainer(props, 'en');
        insertWithConfirm(getByTestId);
        await flush();
        expect(props.onInsertCode).not.toHaveBeenCalled();
        const error = getByTestId('lesson-hint-insert-code-error');
        expect(error).toHaveTextContent('sound "Owl" does not exist.');
        expect(error).not.toHaveTextContent('Meow');
    });

    test('draws the hint blocks of the UI locale', async () => {
        const current = findChallenge('blocks-l1-key-sound');
        const step = current.challenge.steps[1];
        const hint = { ...keySoundLastPage().hint, index: 1, step, lastResort: false };
        renderContainer({ ...baseProps(), current, hint }, 'en');
        await flush();
        expect(rubyToBlocksXml.mock.calls[0][2]).toBe(
            'when_key_pressed("space") do\n  play_until_done("Meow")\nend\n',
        );
        rubyToBlocksXml.mockClear();
        renderContainer({ ...baseProps(), current, hint }, 'ja');
        await flush();
        expect(rubyToBlocksXml.mock.calls[0][2]).toBe(
            'when_key_pressed("space") do\n  play_until_done("ニャー")\nend\n',
        );
    });

    test('shows the Ruby of the step (steps[].ruby) of the UI locale beside the blocks', async () => {
        const base = hintFor(HAT_PAGE);
        const ruby = { en: 'say("Hello!")\n', ja: 'say("こんにちは！")\n' };
        const hint = { ...base, step: { ...base.step, ruby } };
        const en = renderContainer({ ...baseProps(), hint }, 'en');
        await flush();
        expect(en.getByTestId('lesson-hint-ruby')).toHaveTextContent('say("Hello!")');
        expect(en.getByTestId('lesson-hint-compare')).toBeInTheDocument();
        en.unmount();
        const ja = renderContainer({ ...baseProps(), hint }, 'ja');
        await flush();
        expect(ja.getByTestId('lesson-hint-ruby')).toHaveTextContent('say("こんにちは！")');
        ja.unmount();
        // ruby の無いステップ（ブロックのコース）は出さない
        const blocksOnly = renderContainer({ ...baseProps(), hint: base }, 'en');
        await flush();
        expect(blocksOnly.queryByTestId('lesson-hint-ruby')).not.toBeInTheDocument();
    });

    test('a challenge with codeTarget "stage" selects the stage and inserts the code there', async () => {
        const stage = { id: 'stage-id', isStage: true };
        const vm = {
            editingTarget: { id: 'sprite' },
            runtime: { getTargetForStage: () => stage },
            setEditingTarget: jest.fn(),
        };
        const current = findChallenge('blocks-l1-repeat');
        expect(current.challenge.codeTarget).toBe('stage');
        const { challenge } = current;
        const hint = {
            visible: true,
            index: challenge.steps.length,
            count: challenge.steps.length + 1,
            step: null,
            spotlight: false,
            lastResort: true,
            debug: challenge.debug,
            code: challenge.code,
        };
        const props = { ...baseProps(), current, hint, vm };
        const { getByTestId } = renderContainer(props);
        insertWithConfirm(getByTestId);
        await flush();
        // 試しの変換もステージを相手にする（背景はステージのもの）
        expect(rubyToBlocksXml.mock.calls[0][1]).toBe(stage);
        expect(vm.setEditingTarget).toHaveBeenCalledWith('stage-id');
        expect(props.onInsertCode).toHaveBeenCalledWith(challenge.code, 'blocks', stage, '2');
    });

    test('a challenge that starts with setup.sprites inserts the code into the first of them', async () => {
        const shimaraby = { id: 'r', isOriginal: true, isStage: false, getName: () => 'Shimaraby' };
        const shimacat = { id: 'c', isOriginal: true, isStage: false, getName: () => 'Shimacat' };
        const stage = { id: 'stage', isOriginal: true, isStage: true, getName: () => 'Stage' };
        // 生徒がシマネコを選んでいても、答えはシマラビ（setup.sprites の 1 つめ）に入る
        const vm = {
            editingTarget: shimacat,
            runtime: { targets: [stage, shimaraby, shimacat], getTargetForStage: () => stage },
            setEditingTarget: jest.fn(),
            addSprite: jest.fn(),
        };
        const base = findChallenge('blocks-l1-click-say');
        const challenge = { ...base.challenge, setup: { sprites: ['Shimaraby', 'Shimacat'] } };
        const current = { ...base, challenge };
        const hint = {
            visible: true,
            index: challenge.steps.length,
            count: challenge.steps.length + 1,
            step: null,
            spotlight: false,
            lastResort: true,
            debug: challenge.debug,
            code: challenge.code,
        };
        const props = { ...baseProps(), current, hint, vm };
        const { getByTestId } = renderContainer(props);
        insertWithConfirm(getByTestId);
        await waitFor(() => expect(props.onInsertCode).toHaveBeenCalled());
        expect(rubyToBlocksXml.mock.calls[0][1]).toBe(shimaraby);
        expect(vm.setEditingTarget).toHaveBeenCalledWith('r');
        expect(props.onInsertCode.mock.calls[0][2]).toBe(shimaraby);
    });

    test('a challenge with spriteCodes puts them in first and inserts the code into the remaining sprite', async () => {
        const cat = { id: 'cat', isOriginal: true, isStage: false, getName: () => 'Sprite1' };
        const penguin = { id: 'penguin', isOriginal: true, isStage: false, getName: () => 'Penguin' };
        const stage = { id: 'stage', isOriginal: true, isStage: true, getName: () => 'Stage' };
        const vm = {
            editingTarget: penguin,
            runtime: { targets: [stage, cat, penguin] },
            setEditingTarget: jest.fn(),
            addSprite: jest.fn(),
        };
        const current = findChallenge('blocks-l1-broadcast');
        const { challenge } = current;
        const hint = {
            visible: true,
            index: challenge.steps.length,
            count: challenge.steps.length + 1,
            step: null,
            spotlight: false,
            lastResort: true,
            debug: challenge.debug,
            code: challenge.code,
        };
        const props = { ...baseProps(), current, hint, vm };
        const { getByTestId } = renderContainer(props);
        insertWithConfirm(getByTestId);
        await waitFor(() => expect(props.onInsertCode).toHaveBeenCalled());
        expect(targetCodeToBlocks).toHaveBeenCalledTimes(1);
        // 9 のメッセージ・セリフは locale ごと。UI は en なので en の組（"hello" / "Hi!"）を入れる
        const en = challengeCodeFor(challenge, 'en');
        expect(targetCodeToBlocks.mock.calls[0].slice(1, 3)).toEqual([penguin, en.spriteCodes[0].code]);
        expect(applied).toEqual(['penguin']);
        expect(vm.addSprite).not.toHaveBeenCalled();
        expect(vm.setEditingTarget).toHaveBeenCalledWith('cat');
        expect(props.onInsertCode).toHaveBeenCalledWith(en.code, 'blocks', cat, '2');
    });

    const spriteCodesSetup = (targets) => {
        const vm = {
            editingTarget: targets[1],
            runtime: { targets },
            setEditingTarget: jest.fn(),
            addSprite: jest.fn(),
        };
        const current = findChallenge('blocks-l1-broadcast');
        const { challenge } = current;
        const hint = {
            visible: true,
            index: challenge.steps.length,
            count: challenge.steps.length + 1,
            step: null,
            spotlight: false,
            lastResort: true,
            debug: challenge.debug,
            code: challenge.code,
        };
        return { ...baseProps(), current, hint, vm };
    };

    test('a challenge with spriteCodes checks every program (penguin and cat) before inserting', async () => {
        const cat = { id: 'cat', isOriginal: true, isStage: false, getName: () => 'Sprite1' };
        const penguin = { id: 'penguin', isOriginal: true, isStage: false, getName: () => 'Penguin' };
        const stage = { id: 'stage', isOriginal: true, isStage: true, getName: () => 'Stage' };
        const props = spriteCodesSetup([stage, penguin, cat]);
        const { challenge } = props.current;
        const { getByTestId } = renderContainer(props);
        insertWithConfirm(getByTestId);
        await waitFor(() => expect(props.onInsertCode).toHaveBeenCalled());
        const checked = rubyToBlocksXml.mock.calls.map((c) => [c[1], c[2], c[4].validateAssets]);
        const en = challengeCodeFor(challenge, 'en');
        expect(checked).toEqual([
            [penguin, en.spriteCodes[0].code, true],
            [cat, en.code, true],
        ]);
    });

    test('pressing "insert the program" twice while it is working inserts (and adds the penguin) once', async () => {
        const cat = { id: 'cat', isOriginal: true, isStage: false, getName: () => 'Sprite1' };
        const stage = { id: 'stage', isOriginal: true, isStage: true, getName: () => 'Stage' };
        const props = spriteCodesSetup([stage, cat]);
        const penguin = { id: 'penguin', isOriginal: true, isStage: false, getName: () => 'Penguin' };
        props.vm.addSprite = jest.fn(() => {
            props.vm.runtime.targets.push(penguin);
            return Promise.resolve();
        });
        const { getByTestId } = renderContainer(props);
        insertWithConfirm(getByTestId);
        insertWithConfirm(getByTestId);
        await waitFor(() => expect(props.onInsertCode).toHaveBeenCalled());
        await flush();
        expect(props.vm.addSprite).toHaveBeenCalledTimes(1);
        expect(props.onInsertCode).toHaveBeenCalledTimes(1);
    });

    test('a challenge with spriteCodes inserts nothing when one of the programs would not convert', async () => {
        // en の組も ja の組（ほかの locale へのフォールバック）も、ネコのプログラムが変換できない
        const ok = () => Promise.resolve({ xml: '<xml></xml>', errors: [] });
        const ng = () => Promise.resolve({ xml: null, errors: [{ text: 'cannot convert' }] });
        rubyToBlocksXml
            .mockImplementationOnce(ok)
            .mockImplementationOnce(ng)
            .mockImplementationOnce(ok)
            .mockImplementationOnce(ng);
        const cat = { id: 'cat', isOriginal: true, isStage: false, getName: () => 'Sprite1' };
        const stage = { id: 'stage', isOriginal: true, isStage: true, getName: () => 'Stage' };
        // ペンギンはまだいない: target なしで確かめ、足さない
        const props = spriteCodesSetup([stage, cat]);
        const { getByTestId } = renderContainer(props);
        insertWithConfirm(getByTestId);
        await waitFor(() => expect(getByTestId('lesson-hint-insert-code-error')).toHaveTextContent('cannot convert'));
        expect(rubyToBlocksXml.mock.calls[0][1]).toBeNull();
        expect(props.vm.addSprite).not.toHaveBeenCalled();
        expect(targetCodeToBlocks).not.toHaveBeenCalled();
        expect(props.onInsertCode).not.toHaveBeenCalled();
    });

    test('a small hint shows only the tag with the page and a short heading; pressing it shows the hint again', () => {
        const props = { ...baseProps(), hint: hintFor(1, { visible: false, minimized: true }) };
        const { getByTestId, queryByTestId } = renderContainer(props);
        expect(queryByTestId('lesson-hint')).not.toBeInTheDocument();
        expect(queryByTestId('lesson-hint-spotlight')).not.toBeInTheDocument();
        const { challenge } = findChallenge(CHALLENGE_ID);
        expect(getByTestId('lesson-hint-minimized-position')).toHaveTextContent(
            `Hint 2/${challenge.steps.length + 1}`,
        );
        expect(getByTestId('lesson-hint-minimized-heading').textContent.length).toBeGreaterThan(0);
        expect(getByTestId('lesson-hint-minimized-heading').textContent).not.toContain('**');
        fireEvent.click(getByTestId('lesson-hint-minimized'));
        expect(props.onShowHint).toHaveBeenCalledTimes(1);
    });

    describe('the small tag during a question on the lines of the program (#4944)', () => {
        const { matchMedia } = window;
        const setPhone = (matches) => {
            window.matchMedia = () => ({ matches, addEventListener: () => {}, removeEventListener: () => {} });
        };
        afterEach(() => {
            window.matchMedia = matchMedia;
        });
        const props = () => ({
            ...baseProps(),
            askingLine: true,
            hint: hintFor(1, { visible: false, minimized: true }),
        });

        test('is only the page number on a phone, and its name keeps the heading', () => {
            setPhone(true);
            const { getByTestId, queryByTestId } = renderContainer(props());
            expect(getByTestId('lesson-hint-minimized-position')).toHaveTextContent('Hint 2/');
            expect(queryByTestId('lesson-hint-minimized-heading')).toBeNull();
            expect(getByTestId('lesson-hint-minimized').getAttribute('aria-label').length).toBeGreaterThan(
                'Show the hint again Hint 2/9 '.length,
            );
        });

        test('keeps the heading on a PC', () => {
            setPhone(false);
            const { getByTestId } = renderContainer(props());
            expect(getByTestId('lesson-hint-minimized-heading')).toBeInTheDocument();
        });
    });

    test('the small tag glows while the student seems stuck (#2132)', () => {
        const props = { ...baseProps(), nudge: true, hint: hintFor(1, { visible: false, minimized: true }) };
        const { getByTestId } = renderContainer(props);
        expect(getByTestId('lesson-hint-minimized')).toHaveAttribute('data-nudge', 'true');
    });

    test('the small tag of the last page says "If it does not work"', () => {
        const { challenge } = findChallenge(CHALLENGE_ID);
        const props = {
            ...baseProps(),
            hint: hintFor(challenge.steps.length, { visible: false, minimized: true }),
        };
        const { getByTestId } = renderContainer(props);
        expect(getByTestId('lesson-hint-minimized-heading')).toHaveTextContent('If it does not work');
    });

    test('the minimize button of the balloon has a minus and says it makes the hint small', () => {
        const { getByTestId } = renderContainer(baseProps());
        expect(getByTestId('lesson-hint-close')).toHaveTextContent('－');
        expect(getByTestId('lesson-hint-close')).toHaveAttribute('aria-label', 'Make the hint small');
    });

    test('next / back / close dispatch', () => {
        const props = baseProps();
        const { getByTestId } = renderContainer(props);
        fireEvent.click(getByTestId('lesson-hint-next'));
        fireEvent.click(getByTestId('lesson-hint-prev'));
        fireEvent.click(getByTestId('lesson-hint-close'));
        expect(props.onNextHint).toHaveBeenCalledTimes(1);
        expect(props.onPrevHint).toHaveBeenCalledTimes(1);
        expect(props.onHideHint).toHaveBeenCalledTimes(1);
    });

    describe('read-and-build challenge (mode readDiagram)', () => {
        const ANSWER = 'when_flag_clicked do\n  say("Hi")\nend\n';
        const readCurrent = () => {
            const found = findChallenge(CHALLENGE_ID);
            return {
                ...found,
                challenge: defineChallenge({
                    id: found.challenge.id,
                    number: found.challenge.number,
                    mode: 'readDiagram',
                    task: found.challenge.task,
                    code: ANSWER,
                    debug: found.challenge.debug,
                }),
            };
        };
        const readHint = (current, index) => ({
            visible: true,
            index,
            count: 3,
            step: current.challenge.steps[index],
            spotlight: false,
            lastResort: false,
            debug: current.challenge.debug,
            code: current.challenge.code,
            session: 1,
        });

        test('page 1 shows the diagram, the explanation and that the answer is on the last page', async () => {
            const current = readCurrent();
            const { getByTestId } = renderContainer({ ...baseProps(), current, hint: readHint(current, 0) });
            await flush();
            expect(getByTestId('lesson-hint-position')).toHaveTextContent('Hint 1 of 3');
            expect(getByTestId('lesson-hint-activity-diagram')).toBeInTheDocument();
            expect(getByTestId('lesson-hint-note')).toHaveTextContent('The answer is on the last page');
        });

        test('page 3 names whose program it draws when there is more than one script', async () => {
            const found = findChallenge(CHALLENGE_ID);
            const current = {
                ...found,
                challenge: defineChallenge({
                    id: found.challenge.id,
                    number: found.challenge.number,
                    mode: 'readDiagram',
                    task: found.challenge.task,
                    code: ANSWER,
                    spriteCodes: [{ sprite: 'Penguin 2', code: 'when_flag_clicked do\n  say("P")\nend\n' }],
                }),
            };
            const { getByTestId } = renderContainer({ ...baseProps(), current, hint: readHint(current, 2) });
            await flush();
            expect(getByTestId('lesson-hint-blocks-label')).toHaveTextContent('Program of Cat');
            expect(rubyToBlocksXml).toHaveBeenCalledWith(
                expect.anything(),
                expect.anything(),
                ANSWER,
                expect.anything(),
                expect.anything(),
            );
        });

        test('page 3 has no label when the answer is one script', async () => {
            const current = readCurrent();
            const { queryByTestId } = renderContainer({ ...baseProps(), current, hint: readHint(current, 2) });
            await flush();
            expect(queryByTestId('lesson-hint-blocks-label')).toBeNull();
        });

        test('page 3 draws the whole answer in the balloon and offers no replacing', async () => {
            const current = readCurrent();
            const props = baseProps();
            const { getByTestId, queryByTestId } = renderContainer({ ...props, current, hint: readHint(current, 2) });
            await flush();
            expect(rubyToBlocksXml).toHaveBeenCalledWith(
                props.vm,
                props.vm.editingTarget,
                ANSWER,
                expect.anything(),
                expect.objectContaining({ version: '2' }),
            );
            expect(getByTestId('lesson-hint-title')).toHaveTextContent('Look at the answer program');
            expect(queryByTestId('lesson-hint-activity-diagram')).toBeNull();
            expect(queryByTestId('lesson-hint-insert-code')).toBeNull();
            expect(queryByTestId('lesson-hint-debug')).toBeNull();
            expect(props.onInsertCode).not.toHaveBeenCalled();
            // 最後のページなので「おわり」
            expect(getByTestId('lesson-hint-finish')).toBeInTheDocument();
        });
    });
});
