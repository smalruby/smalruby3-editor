/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { LessonMode } from '../../../src/containers/lesson-mode.jsx';
import analytics from '../../../src/lib/analytics';
import { askConfirm } from '../../../src/lib/confirm-dialog';
import { ja } from '../../../src/lib/lessons/answer-problems/answer.locale';
import { isSaveStopped } from '../../../src/lib/lessons/answer-problems/lesson-save-stop';
import { applySetup } from '../../../src/lib/lessons/apply-setup';
import { applyChallengeStart } from '../../../src/lib/lessons/challenge-start';
import * as courses from '../../../src/lib/lessons/courses';
import { findChallenge } from '../../../src/lib/lessons/courses';
import { targetCodeToBlocks } from '../../../src/lib/ruby-to-blocks-converter';
import { saveBeforeReplace } from '../../../src/lib/save-before-replace';

jest.mock('../../../src/lib/analytics', () => ({ event: jest.fn() }));
jest.mock('../../../src/lib/confirm-dialog', () => ({ askConfirm: jest.fn() }));
jest.mock('../../../src/lib/save-before-replace', () => ({ saveBeforeReplace: jest.fn(() => null) }));
jest.mock('../../../src/lib/lessons/apply-setup', () => ({
    ...jest.requireActual('../../../src/lib/lessons/apply-setup'),
    applySetup: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../../src/lib/ruby-to-blocks-converter', () => ({
    __esModule: true,
    ...jest.requireActual('../../../src/lib/ruby-to-blocks-converter'),
    targetCodeToBlocks: jest.fn(() => Promise.resolve({ result: true })),
}));
jest.mock('../../../src/lib/lessons/challenge-start', () => ({
    applyChallengeStart: jest.fn(() => Promise.resolve()),
}));
// 吹き出しのコンテナは Redux の store が要るので、ここでは出さない（containers/lesson-hint.test.jsx で確かめる）
jest.mock('../../../src/containers/lesson-hint.jsx', () => () => null);
jest.mock('../../../src/containers/lesson-practice-partner.jsx', () => () => null);
jest.mock('../../../src/containers/lesson-readiness-check.jsx', () => () => (
    <div data-testid="mock-readiness-check" />
));

const CHALLENGE_ID = 'blocks-l1-click-say';

const baseProps = () => ({
    current: null,
    dispatch: jest.fn(),
    dnclMode: false,
    hint: null,
    isAnyCreatingNewState: false,
    isShowingProject: true,
    isShowingWithoutId: true,
    onCancelStart: jest.fn(),
    onCloseLesson: jest.fn(),
    onDismissCompleted: jest.fn(),
    onEndLesson: jest.fn(),
    onExitDnclMode: jest.fn(),
    onHideCompleted: jest.fn(),
    onHideHint: jest.fn(),
    onMarkReadinessOffered: jest.fn(),
    onMissPartQuiz: jest.fn(),
    onShowCompleted: jest.fn(),
    onOpenChallenge: jest.fn(),
    onOpenStuduinoLessonGuard: jest.fn(),
    onSetMeshConnected: jest.fn(),
    onSetRole: jest.fn(),
    onRequestNewProject: jest.fn(),
    onShowHint: jest.fn(),
    onStartChallenge: jest.fn(),
    pendingChallengeId: null,
    projectChanged: false,
    vm: { id: 'vm' },
});

// 作品を作っている途中（isAnyCreatingNewState）のチャレンジで描くときは、先に作品を表示している状態で描き、
// チャレンジの新しい作品を頼んでから作り始めた形にする（レッスン表からチャレンジを選んだときと同じ）。
// `requested: false` は、頼む前から作っていた作品（`?lesson=` で起動したときの、起動時の作品・#3611）
const renderLessonMode = (props, { requested = true } = {}) => {
    const startsRequested = requested && props.isAnyCreatingNewState && props.pendingChallengeId;
    const first = startsRequested
        ? { ...props, isAnyCreatingNewState: false, isShowingProject: true, isShowingWithoutId: true }
        : props;
    const utils = render(
        <IntlProvider locale="en">
            <LessonMode {...first} />
        </IntlProvider>,
    );
    if (startsRequested) {
        utils.rerender(
            <IntlProvider locale="en">
                <LessonMode {...props} />
            </IntlProvider>,
        );
    }
    const rerender = (next) =>
        utils.rerender(
            <IntlProvider locale="en">
                <LessonMode {...next} />
            </IntlProvider>,
        );
    return { ...utils, rerender };
};

const flush = () => act(() => Promise.resolve());

// チャレンジを始める実際の流れ: 作品を表示しているあいだに開くチャレンジが決まり、LessonMode が新しい作品を
// 頼んでから、作品の作成中になる。props（作成中の形）の前に、表示中の形で描いて新しい作品を頼ませる
const renderCreating = (props) => {
    const utils = renderLessonMode({
        ...props,
        isAnyCreatingNewState: false,
        isShowingProject: true,
        isShowingWithoutId: true,
    });
    utils.rerender(props);
    return utils;
};

describe('LessonMode container', () => {
    beforeEach(() => {
        applySetup.mockClear();
        applyChallengeStart.mockClear();
        askConfirm.mockReset();
        askConfirm.mockResolvedValue(true);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('renders nothing outside lesson mode', () => {
        const { queryByTestId } = renderLessonMode(baseProps());
        expect(queryByTestId('lesson-task-bar')).not.toBeInTheDocument();
    });

    test('tells the reducer when the mesh connects and disconnects (to pass over hint pages)', () => {
        const listeners = {};
        const extension = { connectionState: 'disconnected' };
        const vm = {
            extensionManager: { isExtensionLoaded: () => true },
            runtime: { peripheralExtensions: { meshV2: extension } },
            on: (name, fn) => (listeners[name] = fn),
            removeListener: jest.fn(),
        };
        const props = { ...baseProps(), vm };
        renderLessonMode(props);
        expect(props.onSetMeshConnected).toHaveBeenLastCalledWith(false);
        extension.connectionState = 'connected';
        act(() => listeners.PERIPHERAL_CONNECTED());
        expect(props.onSetMeshConnected).toHaveBeenLastCalledWith(true);
        extension.connectionState = 'error';
        act(() => listeners.PERIPHERAL_DISCONNECTED());
        expect(props.onSetMeshConnected).toHaveBeenLastCalledWith(false);
    });

    test('renders the task bar in lesson mode and leaves it with the "try another challenge" button', () => {
        const props = {
            ...baseProps(),
            current: findChallenge(CHALLENGE_ID),
            hint: { visible: false, index: 0, count: 0, step: null },
        };
        const { getByTestId } = renderLessonMode(props);
        expect(getByTestId('lesson-task-bar-position')).toHaveTextContent('3 of 4');
        fireEvent.click(getByTestId('lesson-task-bar-quit'));
        expect(props.onCloseLesson).toHaveBeenCalledTimes(1);
    });

    test('shows the activity diagram of the answer in the full text when the challenge asks for it', async () => {
        const found = findChallenge('blocks-l1-quiz');
        const props = {
            ...baseProps(),
            current: { ...found, challenge: { ...found.challenge, activityDiagram: true } },
            hint: { visible: false, index: 0, count: 0, step: null },
        };
        const { getByTestId } = renderLessonMode(props);
        const event = new MouseEvent('pointerover', { bubbles: true });
        Object.defineProperty(event, 'pointerType', { value: 'mouse' });
        act(() => {
            getByTestId('lesson-task-bar').dispatchEvent(event);
        });
        await waitFor(() => expect(getByTestId('lesson-task-bar-full-text-diagram')).toBeInTheDocument(), {
            timeout: 5000,
        });
        const svg = getByTestId('lesson-activity-diagram');
        expect(svg.querySelectorAll('[data-shape="decision"]')).toHaveLength(1);
        expect(svg.textContent).toContain('ask "4+3=?" and wait');
    });

    test('shows no activity diagram for a challenge that does not ask for it', async () => {
        const props = {
            ...baseProps(),
            current: findChallenge('blocks-l1-quiz'),
            hint: { visible: false, index: 0, count: 0, step: null },
        };
        const { getByTestId, queryByTestId } = renderLessonMode(props);
        const event = new MouseEvent('pointerover', { bubbles: true });
        Object.defineProperty(event, 'pointerType', { value: 'mouse' });
        act(() => {
            getByTestId('lesson-task-bar').dispatchEvent(event);
        });
        await waitFor(() => expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument());
        expect(queryByTestId('lesson-task-bar-full-text-diagram')).toBeNull();
    });

    test('"End lesson" leaves the lesson without opening the lessons library', () => {
        const props = {
            ...baseProps(),
            current: findChallenge(CHALLENGE_ID),
            hint: { visible: false, index: 0, count: 0, step: null },
        };
        const { getByTestId } = renderLessonMode(props);
        fireEvent.click(getByTestId('lesson-task-bar-end'));
        expect(props.onEndLesson).toHaveBeenCalledTimes(1);
        expect(props.onCloseLesson).not.toHaveBeenCalled();
    });

    test('sends other_challenge / lesson_end to GA with the challenge (no class data)', () => {
        analytics.event.mockClear();
        const props = {
            ...baseProps(),
            current: findChallenge(CHALLENGE_ID),
            fromAssignment: true,
            hint: { visible: false, index: 0, count: 0, step: null },
        };
        const { getByTestId } = renderLessonMode(props);
        fireEvent.click(getByTestId('lesson-task-bar-quit'));
        fireEvent.click(getByTestId('lesson-task-bar-end'));
        const ids = {
            category: 'lessons',
            label: CHALLENGE_ID,
            course_id: 'kyou-kara-programmer',
            lesson_id: findChallenge(CHALLENGE_ID).lesson.id,
            challenge_id: CHALLENGE_ID,
            from_assignment: true,
        };
        expect(analytics.event.mock.calls).toEqual([
            [{ ...ids, action: 'other_challenge' }],
            [{ ...ids, action: 'lesson_end' }],
        ]);
    });

    test('does not send the task bar events to GA while a classroom teacher is logged in', () => {
        analytics.event.mockClear();
        const props = {
            ...baseProps(),
            current: findChallenge(CHALLENGE_ID),
            teacherLoggedIn: true,
            hint: { visible: false, index: 0, count: 0, step: null },
        };
        const { getByTestId } = renderLessonMode(props);
        fireEvent.click(getByTestId('lesson-task-bar-quit'));
        fireEvent.click(getByTestId('lesson-task-bar-end'));
        expect(analytics.event).not.toHaveBeenCalled();
        expect(props.onCloseLesson).toHaveBeenCalledTimes(1);
        expect(props.onEndLesson).toHaveBeenCalledTimes(1);
    });

    // 画面の部分の名前の札（#2133）
    test('the "Guide" button shows the part names for a few seconds, and hides them when pressed again', () => {
        jest.useFakeTimers();
        try {
            const props = {
                ...baseProps(),
                current: findChallenge(CHALLENGE_ID),
                hint: { visible: false, index: 0, count: 2, step: {} },
            };
            const { getByTestId, queryByTestId } = renderLessonMode(props);
            expect(queryByTestId('lesson-part-names')).not.toBeInTheDocument();
            fireEvent.click(getByTestId('lesson-task-bar-part-names'));
            expect(getByTestId('lesson-part-names')).toBeInTheDocument();
            expect(getByTestId('lesson-task-bar-part-names')).toHaveAttribute('aria-pressed', 'true');
            fireEvent.click(getByTestId('lesson-task-bar-part-names'));
            expect(queryByTestId('lesson-part-names')).not.toBeInTheDocument();
            fireEvent.click(getByTestId('lesson-task-bar-part-names'));
            act(() => {
                jest.advanceTimersByTime(6000);
            });
            expect(queryByTestId('lesson-part-names')).not.toBeInTheDocument();
        } finally {
            jest.useRealTimers();
        }
    });

    test('a lesson with showPartNames shows the part names from the start and keeps them', () => {
        jest.useFakeTimers();
        try {
            const found = findChallenge(CHALLENGE_ID);
            const props = {
                ...baseProps(),
                current: { ...found, lesson: { ...found.lesson, showPartNames: true } },
                hint: { visible: false, index: 0, count: 2, step: {} },
            };
            const { getByTestId, queryByTestId } = renderLessonMode(props);
            expect(getByTestId('lesson-part-names')).toBeInTheDocument();
            act(() => {
                jest.advanceTimersByTime(10000);
            });
            fireEvent.pointerDown(document.body);
            expect(getByTestId('lesson-part-names')).toBeInTheDocument();
            fireEvent.click(getByTestId('lesson-task-bar-part-names'));
            expect(queryByTestId('lesson-part-names')).not.toBeInTheDocument();
            fireEvent.click(getByTestId('lesson-task-bar-part-names'));
            act(() => {
                jest.advanceTimersByTime(10000);
            });
            expect(getByTestId('lesson-part-names')).toBeInTheDocument();
        } finally {
            jest.useRealTimers();
        }
    });

    test('lesson 0 starts with the "where is it?" quiz: no part names, and a wrong click is remembered', () => {
        const found = findChallenge('blocks-l0-where');
        // レッスン 0 の最初のチャレンジ（名前の札を出すレッスンでも、クイズのあいだは出さない）
        expect(found.lesson.challenges[0]).toBe(found.challenge);
        expect(found.lesson.showPartNames).toBe(true);
        const onMissPartQuiz = jest.fn();
        const props = {
            ...baseProps(),
            current: found,
            hint: { visible: false, index: 0, count: 1, step: {} },
            onMissPartQuiz,
            onSolvePartQuiz: jest.fn(),
        };
        const { getByTestId, queryByTestId } = renderLessonMode(props);
        expect(queryByTestId('lesson-part-names')).not.toBeInTheDocument();
        expect(queryByTestId('lesson-task-bar-part-names')).not.toBeInTheDocument();
        // jsdom は layout をしないので、どこを押してもまちがい
        fireEvent.pointerDown(getByTestId('lesson-part-quiz-catcher'), { clientX: 5, clientY: 5 });
        expect(onMissPartQuiz).toHaveBeenCalledWith('blocks-l0-where');
    });

    describe('questions on lines while another sprite is in the editor (#3316)', () => {
        const sprite = (id, name) => ({ id, isOriginal: true, isStage: false, getName: () => name });
        const makeVm = (editing) => {
            const cat = sprite('cat', 'Sprite1');
            const mouse = sprite('mouse', 'Mouse1');
            const vm = {
                runtime: { targets: [mouse, cat] },
                editingTarget: editing === 'mouse' ? mouse : cat,
                setEditingTarget: jest.fn(),
            };
            return vm;
        };
        const quizProps = (vm, editingTargetId, extra = {}) => ({
            ...baseProps(),
            current: findChallenge('ruby1-l4-read'),
            hint: { visible: false, index: 0, count: 1, step: {} },
            onSolvePartQuiz: jest.fn(),
            editingTargetId,
            vm,
            ...extra,
        });

        test('puts the cat (the sprite of the program asked about) back in the editor', () => {
            const vm = makeVm('mouse');
            renderLessonMode(quizProps(vm, 'mouse'));
            expect(vm.setEditingTarget).toHaveBeenCalledWith('cat');
        });

        test('does not change the sprite in the editor when the cat is in it', () => {
            const vm = makeVm('cat');
            renderLessonMode(quizProps(vm, 'cat'));
            expect(vm.setEditingTarget).not.toHaveBeenCalled();
        });

        test('does not count a click on a line of the mouse as an answer', () => {
            const vm = makeVm('mouse');
            const onMissPartQuiz = jest.fn();
            const { getByTestId } = renderLessonMode(quizProps(vm, 'mouse', { onMissPartQuiz }));
            fireEvent.pointerDown(getByTestId('lesson-part-quiz-catcher'), { clientX: 5, clientY: 5 });
            expect(onMissPartQuiz).not.toHaveBeenCalled();
        });

        test('does not change the sprite while another challenge is being prepared', () => {
            const vm = makeVm('mouse');
            renderLessonMode(quizProps(vm, 'mouse', { pendingChallengeId: 'ruby1-l4-edit-speed' }));
            expect(vm.setEditingTarget).not.toHaveBeenCalled();
        });

        test('does not change the sprite after all the questions are answered', () => {
            const vm = makeVm('mouse');
            renderLessonMode(quizProps(vm, 'mouse', { partQuizSolved: 3 }));
            expect(vm.setEditingTarget).not.toHaveBeenCalled();
        });
    });

    test('hint button shows the hint, and hides it when it is visible', () => {
        const props = {
            ...baseProps(),
            current: findChallenge(CHALLENGE_ID),
            hint: { visible: false, index: 0, count: 2, step: {} },
        };
        const { getByTestId, rerender } = renderLessonMode(props);
        fireEvent.click(getByTestId('lesson-task-bar-hint'));
        expect(props.onShowHint).toHaveBeenCalledTimes(1);
        rerender({ ...props, hint: { ...props.hint, visible: true } });
        fireEvent.click(getByTestId('lesson-task-bar-hint'));
        expect(props.onHideHint).toHaveBeenCalledTimes(1);
    });

    test('tapping the task to open the full text hides the hint balloon and dismisses the "You did it!" toast', () => {
        const props = {
            ...baseProps(),
            current: findChallenge(CHALLENGE_ID),
            hint: { visible: true, index: 0, count: 2, step: {} },
            toastVisible: true,
        };
        const { getByTestId } = renderLessonMode(props);
        // ポインタの種類が分からない click（タップ・キーボード）で開く
        fireEvent.click(getByTestId('lesson-task-bar-task'));
        expect(props.onHideHint).toHaveBeenCalledTimes(1);
        expect(props.onDismissCompleted).toHaveBeenCalledTimes(1);
    });

    // クイズのある「できた！」は、全文を開いても閉じない。全文のあいだだけ隠し、全文を閉じたら出し直す（#1639 Q1）
    test('the full text hides a toast with a quiz while it is open, and shows it again after', () => {
        const quiz = { question: {}, choices: [], answer: 0, explanation: {} };
        const found = findChallenge(CHALLENGE_ID);
        const onHideCompleted = jest.fn();
        const onShowCompleted = jest.fn();
        const onDismissCompleted = jest.fn();
        // Redux の代わり: completedHidden を持ち、toastVisible はいっとき隠しているあいだ false（mapStateToProps）
        const Harness = () => {
            const [completedHidden, setHidden] = React.useState(false);
            return (
                <IntlProvider locale="en">
                    <LessonMode
                        {...baseProps()}
                        completedHidden={completedHidden}
                        current={{ ...found, challenge: { ...found.challenge, quiz } }}
                        hint={{ visible: false, index: 0, count: 2, step: {} }}
                        onDismissCompleted={onDismissCompleted}
                        onHideCompleted={() => {
                            onHideCompleted();
                            setHidden(true);
                        }}
                        onShowCompleted={() => {
                            onShowCompleted();
                            setHidden(false);
                        }}
                        toastVisible={!completedHidden}
                    />
                </IntlProvider>
            );
        };
        const { getByTestId, queryByTestId } = render(<Harness />);
        fireEvent.click(getByTestId('lesson-task-bar-task'));
        // 「できた！」は閉じずに隠すだけ。全文は開いたまま
        expect(onDismissCompleted).not.toHaveBeenCalled();
        expect(onHideCompleted).toHaveBeenCalledTimes(1);
        expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
        expect(onShowCompleted).not.toHaveBeenCalled();
        // 全文を閉じると「できた！」を出し直す
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
        expect(onShowCompleted).toHaveBeenCalledTimes(1);
    });

    test('closing the full text does not show a toast that was not hidden', () => {
        const props = {
            ...baseProps(),
            current: findChallenge(CHALLENGE_ID),
            hint: { visible: false, index: 0, count: 2, step: {} },
            toastVisible: false,
        };
        const { getByTestId } = renderLessonMode(props);
        fireEvent.click(getByTestId('lesson-task-bar-task'));
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(props.onShowCompleted).not.toHaveBeenCalled();
    });

    test('opening the full text leaves a hidden hint and no toast alone', () => {
        const props = {
            ...baseProps(),
            current: findChallenge(CHALLENGE_ID),
            hint: { visible: false, index: 0, count: 2, step: {} },
            toastVisible: false,
        };
        const { getByTestId } = renderLessonMode(props);
        fireEvent.click(getByTestId('lesson-task-bar-task'));
        expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
        expect(props.onHideHint).not.toHaveBeenCalled();
        expect(props.onDismissCompleted).not.toHaveBeenCalled();
    });

    // 起動のとき（?lesson= の URL）は、既定の作品の読みこみ中に開くチャレンジが決まる。その読みこみの終わりは
    // LessonMode が頼んだ新しい作品ではないので、setup を当てない（当てると、頼んだ作品と 2 回当たり、スプライトが 2 体になる）
    test('does not apply the setup to the default project loaded at startup, only to the new project it asked for', async () => {
        const props = {
            ...baseProps(),
            pendingChallengeId: CHALLENGE_ID,
            isAnyCreatingNewState: true,
            isShowingProject: false,
            isShowingWithoutId: false,
        };
        const { rerender } = renderLessonMode(props, { requested: false });
        // 起動のときの既定の作品が表示された
        rerender({ ...props, isAnyCreatingNewState: false, isShowingProject: true, isShowingWithoutId: true });
        await flush();
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
        expect(applySetup).not.toHaveBeenCalled();
        expect(props.onOpenChallenge).not.toHaveBeenCalled();
        // 頼んだ新しい作品ができたら、1 回だけ setup を当てて開く
        rerender({ ...props, isAnyCreatingNewState: true, isShowingProject: false, isShowingWithoutId: false });
        rerender({ ...props, isAnyCreatingNewState: false, isShowingProject: true, isShowingWithoutId: true });
        await flush();
        await flush();
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
        expect(applySetup).toHaveBeenCalledTimes(1);
        expect(applyChallengeStart).toHaveBeenCalledTimes(1);
        expect(props.onOpenChallenge).toHaveBeenCalledTimes(1);
        expect(props.onOpenChallenge).toHaveBeenCalledWith(CHALLENGE_ID, null);
    });

    test('a pending challenge starts a new project once', () => {
        const props = { ...baseProps(), pendingChallengeId: CHALLENGE_ID };
        const { rerender } = renderLessonMode(props);
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
        expect(askConfirm).not.toHaveBeenCalled();
        rerender({ ...props });
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
    });

    test('does not start a second new project when the pending challenge changes during creation', async () => {
        const props = { ...baseProps(), pendingChallengeId: CHALLENGE_ID };
        const { rerender } = renderLessonMode(props);
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
        // 作品を作っている間に別のチャレンジに変わる
        rerender({
            ...props,
            pendingChallengeId: 'blocks-l1-quiz',
            isAnyCreatingNewState: true,
            isShowingProject: false,
        });
        rerender({
            ...props,
            pendingChallengeId: 'blocks-l1-quiz',
            isAnyCreatingNewState: false,
            isShowingProject: true,
        });
        await flush();
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
        expect(props.onOpenChallenge).toHaveBeenCalledWith('blocks-l1-quiz', null);
    });

    // `?lesson=` で起動すると、起動時の作品を読みこんでいるうちにチャレンジが頼まれる。起動時の作品ができたところで
    // チャレンジの新しい作品を頼むので、起動時の作品には setup を当てない。当てると、チャレンジの作品ができたときに
    // タブがコードタブへ戻り、開始のプログラムが無いチャレンジ（甲子園の Ruby のレッスン 1 の 1）はそのまま
    // コードタブで始まっていた（#3611）
    test('applies the setup to the new project of the challenge, not to the project loading at startup', async () => {
        const props = {
            ...baseProps(),
            pendingChallengeId: CHALLENGE_ID,
            isAnyCreatingNewState: true,
            isShowingProject: false,
            isShowingWithoutId: false,
        };
        const { rerender } = renderLessonMode(props, { requested: false });
        expect(props.onRequestNewProject).not.toHaveBeenCalled();
        // 起動時の作品ができた: ここでチャレンジの新しい作品を頼む
        rerender({ ...props, isAnyCreatingNewState: false, isShowingProject: true, isShowingWithoutId: true });
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
        await flush();
        expect(applySetup).not.toHaveBeenCalled();
        expect(props.onOpenChallenge).not.toHaveBeenCalled();
        // チャレンジの新しい作品を作って、できた
        rerender({ ...props, isAnyCreatingNewState: true, isShowingProject: false, isShowingWithoutId: false });
        rerender({ ...props, isAnyCreatingNewState: false, isShowingProject: true, isShowingWithoutId: true });
        expect(applySetup).toHaveBeenCalledTimes(1);
        expect(applySetup).toHaveBeenCalledWith({ tab: 'code' }, props.dispatch, props.vm);
        await flush();
        await flush();
        expect(props.onOpenChallenge).toHaveBeenCalledTimes(1);
        expect(props.onOpenChallenge).toHaveBeenCalledWith(CHALLENGE_ID, null);
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
    });

    test('the control course in the Studuino mode asks to go back to the normal mode first (#3094)', () => {
        const props = {
            ...baseProps(),
            pendingChallengeId: 'ctrl-l1-measure',
            studuinoMode: true,
            onOpenStuduinoLessonGuard: jest.fn(),
        };
        const { rerender } = renderLessonMode(props);
        expect(props.onOpenStuduinoLessonGuard).toHaveBeenCalledWith({
            kind: 'start',
            courseId: 'jidou-sensor-motor',
        });
        expect(props.onRequestNewProject).not.toHaveBeenCalled();
        // 通常モードにもどしたら始まる
        rerender({ ...props, studuinoMode: false });
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
    });

    // 確かめで止まったとき（始めていない）に、ちょうど終わった作品の読みこみへ setup を当てない（#3615）
    test('does not apply the setup to the project that just loaded while the Studuino guard stops the start', async () => {
        const props = {
            ...baseProps(),
            pendingChallengeId: 'ctrl-l1-measure',
            studuinoMode: true,
            onOpenStuduinoLessonGuard: jest.fn(),
            isAnyCreatingNewState: true,
            isShowingProject: false,
            isShowingWithoutId: false,
        };
        const { rerender } = renderLessonMode(props, { requested: false });
        rerender({ ...props, isAnyCreatingNewState: false, isShowingProject: true, isShowingWithoutId: true });
        await flush();
        expect(props.onOpenStuduinoLessonGuard).toHaveBeenCalledTimes(1);
        expect(props.onRequestNewProject).not.toHaveBeenCalled();
        expect(applySetup).not.toHaveBeenCalled();
        expect(props.onOpenChallenge).not.toHaveBeenCalled();
    });

    // 答えを書く問題は、画面が小さいと解けない（A32）
    describe('on a phone', () => {
        const { matchMedia } = window;
        const setNarrow = (matches) => {
            window.matchMedia = () => ({ matches, addEventListener: () => {}, removeEventListener: () => {} });
        };
        afterEach(() => {
            window.matchMedia = matchMedia;
            window.localStorage.removeItem('smalruby:displayMode');
        });
        const start = (pendingChallengeId) => {
            const props = {
                ...baseProps(),
                onTellLargerScreen: jest.fn(),
                pendingChallengeId,
                projectChanged: true,
            };
            renderLessonMode(props);
            return props;
        };

        test.each(['auto', 'desktop'])(
            'a problem with answers does not start and leaves the project as it is (%s)',
            async (displayMode) => {
                window.localStorage.setItem('smalruby:displayMode', displayMode);
                setNarrow(true);
                const props = start('trace-table-l1-table');
                await flush();
                expect(props.onTellLargerScreen).toHaveBeenCalledTimes(1);
                expect(props.onCancelStart).toHaveBeenCalledTimes(1);
                expect(askConfirm).not.toHaveBeenCalled();
                expect(props.onRequestNewProject).not.toHaveBeenCalled();
            },
        );

        test('the other courses start as before, and so does the problem on a larger screen', async () => {
            setNarrow(true);
            const other = start(CHALLENGE_ID);
            await flush();
            expect(other.onTellLargerScreen).not.toHaveBeenCalled();
            expect(other.onRequestNewProject).toHaveBeenCalledTimes(1);
            cleanup();
            setNarrow(false);
            const larger = start('trace-table-l1-table');
            await flush();
            expect(larger.onTellLargerScreen).not.toHaveBeenCalled();
            expect(larger.onRequestNewProject).toHaveBeenCalledTimes(1);
        });

        test('tells how to go on when the screen becomes small during the problem, and keeps the lesson', () => {
            setNarrow(true);
            const props = {
                ...baseProps(),
                current: findChallenge('trace-table-l1-table'),
                onTellLargerScreen: jest.fn(),
                onTellScreenShrunk: jest.fn(),
            };
            renderLessonMode(props);
            // もうパソコンかタブレットで開いているので、「パソコンかタブレットで」とは言わない
            expect(props.onTellScreenShrunk).toHaveBeenCalledTimes(1);
            expect(props.onTellLargerScreen).not.toHaveBeenCalled();
            expect(props.onEndLesson).not.toHaveBeenCalled();
            expect(props.onCloseLesson).not.toHaveBeenCalled();
        });
    });

    test('other courses start in the Studuino mode as before (#3094)', () => {
        const props = {
            ...baseProps(),
            pendingChallengeId: CHALLENGE_ID,
            studuinoMode: true,
            onOpenStuduinoLessonGuard: jest.fn(),
        };
        renderLessonMode(props);
        expect(props.onOpenStuduinoLessonGuard).not.toHaveBeenCalled();
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
    });

    test('waits until a project is showing before starting a new one', () => {
        const props = { ...baseProps(), pendingChallengeId: CHALLENGE_ID, isShowingProject: false };
        const { rerender } = renderLessonMode(props);
        expect(props.onRequestNewProject).not.toHaveBeenCalled();
        rerender({ ...props, isShowingProject: true });
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
    });

    test('asks before replacing a changed project and cancels when declined', async () => {
        askConfirm.mockResolvedValue(false);
        const props = { ...baseProps(), pendingChallengeId: CHALLENGE_ID, projectChanged: true };
        renderLessonMode(props);
        await flush();
        expect(askConfirm).toHaveBeenCalledTimes(1);
        expect(props.onCancelStart).toHaveBeenCalledTimes(1);
        expect(props.onRequestNewProject).not.toHaveBeenCalled();
    });

    test('replaces a changed project when the user agrees', async () => {
        const props = { ...baseProps(), pendingChallengeId: CHALLENGE_ID, projectChanged: true };
        renderLessonMode(props);
        expect(askConfirm).toHaveBeenCalledTimes(1);
        expect(askConfirm.mock.calls[0][0].confirm.id).toBe('gui.lessons.replaceConfirm.confirm');
        // 答えるまでは何も変えない
        expect(props.onRequestNewProject).not.toHaveBeenCalled();
        await flush();
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
        expect(props.onCancelStart).not.toHaveBeenCalled();
    });

    test('asks once while waiting for the answer, even when the screen is drawn again (#3118)', async () => {
        let answer;
        askConfirm.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
        const props = { ...baseProps(), pendingChallengeId: CHALLENGE_ID, projectChanged: true };
        const { rerender } = renderLessonMode(props);
        rerender({ ...props, dnclMode: true });
        rerender({ ...props, pendingChallengeId: 'blocks-l1-quiz', dnclMode: true });
        expect(askConfirm).toHaveBeenCalledTimes(1);
        await act(async () => answer(true));
        // 答えたときのモードで決める
        expect(props.onExitDnclMode).toHaveBeenCalledTimes(1);
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
    });

    test('ignores the answer to a start that was cancelled in the meantime (#3118)', async () => {
        const answers = [];
        askConfirm.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
        const props = { ...baseProps(), pendingChallengeId: CHALLENGE_ID, projectChanged: true };
        const { rerender } = renderLessonMode(props);
        rerender({ ...props, pendingChallengeId: null });
        rerender({ ...props, pendingChallengeId: 'blocks-l1-quiz' });
        expect(askConfirm).toHaveBeenCalledTimes(2);
        // 前の問いの答えで、いまの始めるのを取り消さない・始めない
        await act(async () => answers[0](false));
        expect(props.onCancelStart).not.toHaveBeenCalled();
        await act(async () => answers[1](true));
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
    });

    // 日本語モードのあいだはパレットが日本語で書けるブロックに絞られ、チャレンジのブロックが出ない（#1735）
    test('leaves the Japanese mode before starting a new project for the challenge', () => {
        const props = { ...baseProps(), pendingChallengeId: CHALLENGE_ID, dnclMode: true };
        renderLessonMode(props);
        expect(props.onExitDnclMode).toHaveBeenCalledTimes(1);
        expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
    });

    test('keeps the Japanese mode when replacing the project is declined', async () => {
        askConfirm.mockResolvedValue(false);
        const props = {
            ...baseProps(),
            pendingChallengeId: CHALLENGE_ID,
            projectChanged: true,
            dnclMode: true,
        };
        renderLessonMode(props);
        await flush();
        expect(props.onCancelStart).toHaveBeenCalledTimes(1);
        expect(props.onExitDnclMode).not.toHaveBeenCalled();
    });

    test('does not touch the mode outside the Japanese mode', () => {
        const props = { ...baseProps(), pendingChallengeId: CHALLENGE_ID };
        renderLessonMode(props);
        expect(props.onExitDnclMode).not.toHaveBeenCalled();
    });

    test('applies the setup and opens the challenge once the new project is showing', async () => {
        const props = {
            ...baseProps(),
            pendingChallengeId: CHALLENGE_ID,
            isAnyCreatingNewState: true,
            isShowingProject: false,
            isShowingWithoutId: false,
        };
        const { rerender } = renderCreating(props);
        expect(applySetup).not.toHaveBeenCalled();
        rerender({ ...props, isAnyCreatingNewState: false, isShowingProject: true, isShowingWithoutId: true });
        expect(applySetup).toHaveBeenCalledWith({ tab: 'code' }, props.dispatch, props.vm);
        await flush();
        // apply-setup（拡張機能）のあとで、スプライトの置きかえと前の段の答え（lib/lessons/challenge-start.js）
        expect(applyChallengeStart).toHaveBeenCalledWith(
            props.vm,
            { tab: 'code' },
            expect.objectContaining({ locale: 'en', toBlocks: expect.any(Function) }),
        );
        await flush();
        expect(props.onOpenChallenge).toHaveBeenCalledWith(CHALLENGE_ID, null);
    });

    const startedProps = (overrides = {}) => ({
        ...baseProps(),
        pendingChallengeId: CHALLENGE_ID,
        isAnyCreatingNewState: true,
        isShowingProject: false,
        isShowingWithoutId: false,
        ...overrides,
    });
    const finishCreating = (rerender, props) =>
        rerender({ ...props, isAnyCreatingNewState: false, isShowingProject: true, isShowingWithoutId: true });

    test('after the start changed the project, redraws the Ruby code and marks the project unchanged', async () => {
        applyChallengeStart.mockImplementationOnce(() => Promise.resolve(true));
        const shimaraby = { id: 'r' };
        const props = startedProps({ vm: { id: 'vm', editingTarget: shimaraby }, rubyVersion: '2' });
        const { rerender } = renderCreating(props);
        finishCreating(rerender, props);
        await flush();
        await flush();
        expect(props.dispatch).toHaveBeenCalledWith(
            expect.objectContaining({ type: expect.stringContaining('RUBYCODE_TARGET'), target: shimaraby }),
        );
        // 準備で変えた分は生徒の変更ではない（選び直しで「置きかえますか」を出さない）
        expect(props.dispatch).toHaveBeenCalledWith({
            type: 'scratch-gui/project-changed/SET_PROJECT_CHANGED',
            changed: false,
        });
        expect(props.onOpenChallenge).toHaveBeenCalledWith(CHALLENGE_ID, null);
    });

    test('does not mark the project unchanged when the start changed nothing', async () => {
        const props = startedProps();
        const { rerender } = renderCreating(props);
        finishCreating(rerender, props);
        await flush();
        await flush();
        expect(props.dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ changed: false }));
        expect(props.onOpenChallenge).toHaveBeenCalledWith(CHALLENGE_ID, null);
    });

    test('opens the challenge even when the start fails', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        applyChallengeStart.mockImplementationOnce(() => Promise.reject(new Error('boom')));
        const props = startedProps();
        const { rerender } = renderCreating(props);
        finishCreating(rerender, props);
        await flush();
        await flush();
        expect(props.onOpenChallenge).toHaveBeenCalledWith(CHALLENGE_ID, null);
    });

    test('converts the starting answer in the Ruby version of the setup, or the current one', async () => {
        const props = startedProps({ rubyVersion: '1' });
        const { rerender } = renderCreating(props);
        finishCreating(rerender, props);
        await flush();
        await applyChallengeStart.mock.calls[0][2].toBlocks({ id: 't' }, 'x');
        expect(targetCodeToBlocks.mock.calls[0][4]).toEqual({ version: '1' });

        applyChallengeStart.mockClear();
        targetCodeToBlocks.mockClear();
        const found = findChallenge(CHALLENGE_ID);
        const spy = jest.spyOn(courses, 'findChallenge').mockReturnValue({
            ...found,
            challenge: { ...found.challenge, setup: { rubyVersion: 2 } },
        });
        const next = startedProps({ rubyVersion: '1' });
        const second = renderCreating(next);
        finishCreating(second.rerender, next);
        await flush();
        await applyChallengeStart.mock.calls[0][2].toBlocks({ id: 't' }, 'x');
        expect(targetCodeToBlocks.mock.calls[0][4]).toEqual({ version: '2' });
        spy.mockRestore();
    });

    test('the start stops once another challenge or another project takes over', async () => {
        const stageA = { id: 'a' };
        const vm = { id: 'vm', runtime: { getTargetForStage: jest.fn(() => stageA) } };
        const props = startedProps({ vm });
        const { rerender } = renderCreating(props);
        finishCreating(rerender, props);
        await flush();
        const { isCurrent } = applyChallengeStart.mock.calls[0][2];
        expect(isCurrent()).toBe(true);
        // 作品が差しかわるとステージも変わる
        vm.runtime.getTargetForStage.mockReturnValue({ id: 'b' });
        expect(isCurrent()).toBe(false);
    });

    describe('moving on to the next challenge inside the lesson (#3350)', () => {
        const NEXT_ID = 'blocks-l1-repeat';
        const hint = { visible: false, index: 0, count: 0, step: null };
        // チャレンジを開いて（ステージ stageA）、そのチャレンジのレッスンモードにいる状態にする
        const openFirst = async () => {
            const stageA = { id: 'a' };
            const vm = { id: 'vm', runtime: { getTargetForStage: jest.fn(() => stageA) } };
            const props = startedProps({ vm });
            const utils = renderCreating(props);
            finishCreating(utils.rerender, props);
            await flush();
            await flush();
            expect(props.onOpenChallenge).toHaveBeenCalledWith(CHALLENGE_ID, null);
            const opened = {
                ...props,
                current: findChallenge(CHALLENGE_ID),
                hint,
                pendingChallengeId: null,
                isAnyCreatingNewState: false,
                isShowingProject: true,
                isShowingWithoutId: true,
            };
            utils.rerender(opened);
            askConfirm.mockClear();
            props.onRequestNewProject.mockClear();
            return { ...utils, opened, vm };
        };

        test('does not ask when the changed project is the one of the previous challenge', async () => {
            const { rerender, opened } = await openFirst();
            rerender({ ...opened, projectChanged: true, pendingChallengeId: NEXT_ID });
            expect(askConfirm).not.toHaveBeenCalled();
            expect(opened.onRequestNewProject).toHaveBeenCalledTimes(1);
        });

        test('does not ask after "try another challenge" closed the lesson', async () => {
            const { rerender, opened } = await openFirst();
            rerender({ ...opened, current: null, projectChanged: true, pendingChallengeId: NEXT_ID });
            expect(askConfirm).not.toHaveBeenCalled();
        });

        test('asks when choosing the same challenge again after "try another challenge" closed the lesson', async () => {
            const { rerender, opened } = await openFirst();
            rerender({ ...opened, current: null, projectChanged: true, pendingChallengeId: CHALLENGE_ID });
            expect(askConfirm).toHaveBeenCalledTimes(1);
        });

        test('asks when another project replaced the one of the lesson', async () => {
            const { rerender, opened, vm } = await openFirst();
            vm.runtime.getTargetForStage.mockReturnValue({ id: 'b' });
            rerender({ ...opened, current: null, projectChanged: true, pendingChallengeId: NEXT_ID });
            expect(askConfirm).toHaveBeenCalledTimes(1);
        });

        test('asks after "End lesson" (the project is outside the lesson from then on)', async () => {
            const { rerender, opened, getByTestId } = await openFirst();
            fireEvent.click(getByTestId('lesson-task-bar-end'));
            rerender({ ...opened, current: null, projectChanged: true, pendingChallengeId: NEXT_ID });
            expect(askConfirm).toHaveBeenCalledTimes(1);
        });

        test('asks when starting the same challenge again (e.g. changing the role)', async () => {
            const { rerender, opened } = await openFirst();
            rerender({ ...opened, projectChanged: true, pendingChallengeId: CHALLENGE_ID });
            expect(askConfirm).toHaveBeenCalledTimes(1);
        });

        // #5854: ファイルにつながっているレッスンの作品は、移る前に保存する
        describe('saving the project to its file first', () => {
            let finishSaving;
            beforeEach(() => {
                saveBeforeReplace.mockReset();
                saveBeforeReplace.mockImplementation(() => new Promise((resolve) => (finishSaving = resolve)));
            });
            afterEach(() => {
                saveBeforeReplace.mockReset();
                saveBeforeReplace.mockReturnValue(null);
            });

            test('asks for the next project once the content was taken, without a question', async () => {
                const { rerender, opened, vm } = await openFirst();
                rerender({ ...opened, projectChanged: true, pendingChallengeId: NEXT_ID });
                expect(saveBeforeReplace).toHaveBeenCalledWith(vm);
                expect(opened.onRequestNewProject).not.toHaveBeenCalled();
                finishSaving();
                await flush();
                expect(opened.onRequestNewProject).toHaveBeenCalledTimes(1);
                expect(askConfirm).not.toHaveBeenCalled();
            });

            test('does not go on when the start was cancelled meanwhile', async () => {
                const { rerender, opened } = await openFirst();
                rerender({ ...opened, projectChanged: true, pendingChallengeId: NEXT_ID });
                rerender({ ...opened, projectChanged: true, pendingChallengeId: null });
                finishSaving();
                await flush();
                expect(opened.onRequestNewProject).not.toHaveBeenCalled();
            });

            test('does not save a project outside the lesson (the question decides)', async () => {
                const { rerender, opened, vm } = await openFirst();
                vm.runtime.getTargetForStage.mockReturnValue({ id: 'b' });
                rerender({ ...opened, current: null, projectChanged: true, pendingChallengeId: NEXT_ID });
                await flush();
                expect(askConfirm).toHaveBeenCalledTimes(1);
                expect(saveBeforeReplace).not.toHaveBeenCalled();
            });
        });
    });

    test('does not open the challenge when it was cancelled during the setup', async () => {
        let resolveSetup;
        applySetup.mockImplementationOnce(() => new Promise((resolve) => (resolveSetup = resolve)));
        const props = {
            ...baseProps(),
            pendingChallengeId: CHALLENGE_ID,
            isAnyCreatingNewState: true,
            isShowingProject: false,
            isShowingWithoutId: false,
        };
        const { rerender } = renderCreating(props);
        rerender({ ...props, isAnyCreatingNewState: false, isShowingProject: true, isShowingWithoutId: true });
        rerender({ ...props, pendingChallengeId: null, isAnyCreatingNewState: false, isShowingProject: true });
        await act(async () => {
            resolveSetup();
            await Promise.resolve();
        });
        expect(props.onOpenChallenge).not.toHaveBeenCalled();
    });

    test('opens the challenge even when the setup fails', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        applySetup.mockImplementationOnce(() => Promise.reject(new Error('boom')));
        const props = {
            ...baseProps(),
            pendingChallengeId: CHALLENGE_ID,
            isAnyCreatingNewState: true,
            isShowingProject: false,
            isShowingWithoutId: false,
        };
        const { rerender } = renderCreating(props);
        rerender({ ...props, isAnyCreatingNewState: false, isShowingProject: true, isShowingWithoutId: true });
        await flush();
        await flush();
        expect(props.onOpenChallenge).toHaveBeenCalledWith(CHALLENGE_ID, null);
    });

    // 課題バーが出る・消えると、ステージの列が上下に動く（大きさは変わらない）。ステージは
    // window の resize / scroll でしか canvas の位置を測り直さないので、知らせないとマウスの
    // 位置が課題バーの高さの分ずれて、ネコにさわっても「さわった」にならない（#1581）
    test('tells the stage to measure again when the task bar appears and disappears', () => {
        const onResize = jest.fn();
        window.addEventListener('resize', onResize);
        try {
            const props = baseProps();
            const { rerender } = renderLessonMode(props);
            expect(onResize).not.toHaveBeenCalled();

            const inLesson = { ...props, current: findChallenge(CHALLENGE_ID), hint: null };
            rerender(inLesson);
            expect(onResize).toHaveBeenCalledTimes(1);

            // 同じチャレンジのまま描き直しても知らせない
            rerender({ ...inLesson, toastVisible: true });
            expect(onResize).toHaveBeenCalledTimes(1);

            rerender(props);
            expect(onResize).toHaveBeenCalledTimes(2);
        } finally {
            window.removeEventListener('resize', onResize);
        }
    });

    test('exposes window.smalruby.startChallenge while mounted', () => {
        const props = baseProps();
        const { unmount } = renderLessonMode(props);
        window.smalruby.startChallenge(CHALLENGE_ID);
        expect(props.onStartChallenge).toHaveBeenCalledWith(CHALLENGE_ID);
        unmount();
        expect(window.smalruby.startChallenge).toBeUndefined();
    });
});

describe('LessonMode container: the role of a pair challenge (#2062)', () => {
    beforeEach(() => {
        window.localStorage.clear();
        applySetup.mockClear();
        applyChallengeStart.mockClear();
    });

    const startRole = (id, overrides = {}) => ({
        ...baseProps(),
        pendingChallengeId: id,
        isAnyCreatingNewState: true,
        isShowingProject: false,
        isShowingWithoutId: false,
        ...overrides,
    });
    const finish = (rerender, props) =>
        rerender({ ...props, isAnyCreatingNewState: false, isShowingProject: true, isShowingWithoutId: true });
    const seatGroupVm = (groupName) => {
        const listeners = {};
        return {
            id: 'vm',
            runtime: {
                peripheralExtensions: { meshV2: { connectionState: 'connected', meshService: { groupName } } },
                on: (name, fn) => {
                    listeners[name] = fn;
                },
                removeListener: () => {},
                getTargetForStage: () => null,
            },
            emit: (name) => listeners[name] && listeners[name](),
        };
    };

    test('a challenge without roles opens without a role', async () => {
        const props = startRole('chat-l3-mesh-signal');
        const { rerender } = renderCreating(props);
        finish(rerender, props);
        await flush();
        await flush();
        expect(props.onOpenChallenge).toHaveBeenCalledWith('chat-l3-mesh-signal', null);
    });

    test('the remembered Shimacat role starts the challenge with the swapped programs', async () => {
        window.localStorage.setItem('smalruby:lessonRole', JSON.stringify({ role: 'shimacat', pair: null }));
        const props = startRole('chat-l4-send-repeat');
        const { rerender } = renderCreating(props);
        finish(rerender, props);
        await flush();
        await flush();
        const setup = applyChallengeStart.mock.calls[0][1];
        expect(setup.sprites).toEqual(['Shimacat', 'Shimaraby']);
        expect(setup.code.ja).toContain('$シマネコのメッセージ');
        expect(props.onOpenChallenge).toHaveBeenCalledWith('chat-l4-send-repeat', {
            role: 'shimacat',
            source: 'remembered',
            pair: null,
        });
    });

    test('in a seat pair, the larger seat plays Shimacat', async () => {
        const { buildGroupName, withSeatSuffix } = jest.requireActual(
            '@smalruby/scratch-vm/src/extensions/scratch3_mesh_v2/seat-naming',
        );
        const vm = seatGroupVm(buildGroupName(withSeatSuffix('abcdef12', 3), { seats: [7], host: 3 }));
        const props = startRole('chat-l3-mesh-variable', { vm, mySeat: 7 });
        const { rerender } = renderCreating(props);
        finish(rerender, props);
        await flush();
        await flush();
        expect(props.onOpenChallenge).toHaveBeenCalledWith('chat-l3-mesh-variable', {
            role: 'shimacat',
            source: 'seat',
            pair: '3-7',
        });
    });

    test('starting again in the chosen role uses that role', async () => {
        const props = startRole('chat-l4-both-ways', { pendingRole: 'shimacat', pendingRoleSource: 'chosen' });
        const { rerender } = renderCreating(props);
        finish(rerender, props);
        await flush();
        await flush();
        expect(props.onOpenChallenge).toHaveBeenCalledWith(
            'chat-l4-both-ways',
            expect.objectContaining({ role: 'shimacat', source: 'chosen' }),
        );
    });

    const openRole = (id, overrides = {}) => {
        const found = findChallenge(id);
        return {
            ...baseProps(),
            current: { course: found.course, lesson: found.lesson, challenge: found.challenge },
            role: { role: 'shimaraby', source: 'default' },
            ...overrides,
        };
    };

    test('the role buttons are shown, and choosing starts again in that role and remembers it', () => {
        const props = openRole('chat-l3-mesh-variable');
        const { getByTestId } = renderLessonMode(props);
        expect(getByTestId('lesson-task-bar-role-shimaraby')).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(getByTestId('lesson-task-bar-role-shimacat'));
        // 3-3 も始めなおす（先に作った変数と、入れかわった練習相手の変数の名前がぶつからないように）
        expect(props.onStartChallenge).toHaveBeenCalledWith('chat-l3-mesh-variable', {
            fromAssignment: false,
            fromReview: false,
            role: 'shimacat',
            roleSource: 'chosen',
        });
        expect(props.onSetRole).not.toHaveBeenCalled();
        // 生徒が選んだ役だけを覚える
        expect(JSON.parse(window.localStorage.getItem('smalruby:lessonRole'))).toEqual({
            role: 'shimacat',
            pair: null,
        });
    });

    test('the default role is not remembered (no "Last time" for a student who never chose)', async () => {
        const props = startRole('chat-l4-send-once');
        const { rerender } = renderCreating(props);
        finish(rerender, props);
        await flush();
        await flush();
        expect(props.onOpenChallenge).toHaveBeenCalledWith('chat-l4-send-once', {
            role: 'shimaraby',
            source: 'default',
            pair: null,
        });
        expect(window.localStorage.getItem('smalruby:lessonRole')).toBeNull();
    });

    test('shows how the role was decided ("Last time" / "Decided by seat number")', () => {
        const props = openRole('chat-l3-mesh-variable', { role: { role: 'shimacat', source: 'remembered' } });
        const { getByTestId, rerender } = renderLessonMode(props);
        expect(getByTestId('lesson-task-bar-role-note')).toHaveTextContent('Last time: Shimacat');
        rerender({ ...props, role: { role: 'shimacat', source: 'seat' } });
        expect(getByTestId('lesson-task-bar-role-note')).toHaveTextContent('Decided by seat number');
    });

    test('connecting to a seat pair decides the role unless the student chose one', () => {
        const { buildGroupName, withSeatSuffix } = jest.requireActual(
            '@smalruby/scratch-vm/src/extensions/scratch3_mesh_v2/seat-naming',
        );
        const vm = seatGroupVm(buildGroupName(withSeatSuffix('abcdef12', 3), { seats: [7], host: 3 }));
        // 出席番号の大きい人: シマネコの役で始めなおす（作品はまだ変えていない）
        const props = openRole('chat-l3-mesh-variable', { vm, mySeat: 7 });
        renderLessonMode(props);
        act(() => vm.emit('PERIPHERAL_CONNECTED'));
        expect(props.onStartChallenge).toHaveBeenCalledWith('chat-l3-mesh-variable', {
            fromAssignment: false,
            fromReview: false,
            role: 'shimacat',
            roleSource: 'seat',
        });

        // このチャレンジで自分で選んだときは、何もしない
        const chosen = openRole('chat-l3-mesh-variable', {
            vm,
            mySeat: 7,
            role: { role: 'shimaraby', source: 'chosen' },
        });
        renderLessonMode(chosen);
        act(() => vm.emit('PERIPHERAL_CONNECTED'));
        expect(chosen.onSetRole).not.toHaveBeenCalled();
        expect(chosen.onStartChallenge).not.toHaveBeenCalled();
    });

    test('the seat role that is the same as now only changes how it was decided', () => {
        const { buildGroupName, withSeatSuffix } = jest.requireActual(
            '@smalruby/scratch-vm/src/extensions/scratch3_mesh_v2/seat-naming',
        );
        const vm = seatGroupVm(buildGroupName(withSeatSuffix('abcdef12', 3), { seats: [7], host: 3 }));
        const props = openRole('chat-l3-mesh-variable', { vm, mySeat: 3 });
        renderLessonMode(props);
        act(() => vm.emit('PERIPHERAL_CONNECTED'));
        expect(props.onSetRole).toHaveBeenCalledWith('shimaraby', { roleSource: 'seat', rolePair: '3-7' });
        expect(props.onStartChallenge).not.toHaveBeenCalled();
    });

    test('a role chosen before with the same pair is not overwritten by the seat role', () => {
        // 読み直しで再現した入力: 同じペア（3-7）で前にシマネコの役を選んだ 3 番が、あとから 7 番のグループにつながる
        window.localStorage.setItem('smalruby:lessonRole', JSON.stringify({ role: 'shimacat', pair: '3-7' }));
        const { buildGroupName, withSeatSuffix } = jest.requireActual(
            '@smalruby/scratch-vm/src/extensions/scratch3_mesh_v2/seat-naming',
        );
        const vm = seatGroupVm(buildGroupName(withSeatSuffix('abcdef12', 3), { seats: [7], host: 3 }));
        const props = openRole('chat-l3-mesh-variable', {
            vm,
            mySeat: 3,
            role: { role: 'shimacat', source: 'remembered' },
        });
        renderLessonMode(props);
        act(() => vm.emit('PERIPHERAL_CONNECTED'));
        expect(props.onSetRole).not.toHaveBeenCalled();
        expect(props.onStartChallenge).not.toHaveBeenCalled();
    });

    test('a seat pair after the student changed the project does not start again', () => {
        const { buildGroupName, withSeatSuffix } = jest.requireActual(
            '@smalruby/scratch-vm/src/extensions/scratch3_mesh_v2/seat-naming',
        );
        const vm = seatGroupVm(buildGroupName(withSeatSuffix('abcdef12', 3), { seats: [7], host: 3 }));
        const props = openRole('chat-l5-stamp', { vm, mySeat: 7, projectChanged: true });
        renderLessonMode(props);
        act(() => vm.emit('PERIPHERAL_CONNECTED'));
        expect(props.onStartChallenge).not.toHaveBeenCalled();
        expect(props.onSetRole).not.toHaveBeenCalled();
    });
});

// 「先にじゅんびチェックをする？」とじゅんびチェックの問い（#2299）
describe('LessonMode container: the readiness check (#2299)', () => {
    const empty = { version: 1, courses: {}, offered: {} };

    test('asks once on the first open of chat 1-1, and yes opens the check', () => {
        const props = { ...baseProps(), current: findChallenge('chat-l1-sequence'), readiness: empty };
        const { getByTestId, queryByTestId } = renderLessonMode(props);
        expect(getByTestId('lesson-readiness-offer')).toBeInTheDocument();
        expect(props.onMarkReadinessOffered).toHaveBeenCalledWith('chat-wo-tsukurou');
        fireEvent.click(getByTestId('lesson-readiness-offer-yes'));
        expect(props.onStartChallenge).toHaveBeenCalledWith('chat-l0-readiness', {
            fromAssignment: false,
            fromReview: false,
        });
        expect(queryByTestId('lesson-readiness-offer')).not.toBeInTheDocument();
    });

    test('also asks in 1-1 opened from an assignment, and opens the check as a review (#2300)', () => {
        const props = {
            ...baseProps(),
            assignmentLesson: {
                courseId: 'chat-wo-tsukurou',
                challengeIds: ['chat-l1-sequence'],
                requiredChallengeIds: [],
                completion: { type: 'all' },
                submitWork: false,
            },
            current: findChallenge('chat-l1-sequence'),
            progress: { challenges: {} },
            fromAssignment: true,
            readiness: empty,
        };
        const { getByTestId } = renderLessonMode(props);
        fireEvent.click(getByTestId('lesson-readiness-offer-yes'));
        expect(props.onStartChallenge).toHaveBeenCalledWith('chat-l0-readiness', {
            fromAssignment: false,
            fromReview: true,
        });
    });

    // 答えないまま「できた！」になると、問いが帯に重なって「次のチャレンジへ」を押せなかった（#4995）
    test('closes when the challenge is done before it is answered', () => {
        const props = { ...baseProps(), current: findChallenge('chat-l1-sequence'), readiness: empty };
        const { getByTestId, queryByTestId, rerender } = renderLessonMode(props);
        expect(getByTestId('lesson-readiness-offer')).toBeInTheDocument();
        rerender({ ...props, toastVisible: true });
        expect(queryByTestId('lesson-readiness-offer')).not.toBeInTheDocument();
        rerender({ ...props, toastVisible: false });
        expect(queryByTestId('lesson-readiness-offer')).not.toBeInTheDocument();
        expect(props.onStartChallenge).not.toHaveBeenCalled();
    });

    test('skip closes it; it is not asked again or elsewhere', () => {
        const props = { ...baseProps(), current: findChallenge('chat-l1-sequence'), readiness: empty };
        const { getByTestId, queryByTestId } = renderLessonMode(props);
        fireEvent.click(getByTestId('lesson-readiness-offer-skip'));
        expect(queryByTestId('lesson-readiness-offer')).not.toBeInTheDocument();
        expect(props.onStartChallenge).not.toHaveBeenCalled();
        cleanup();
        const offered = { ...empty, offered: { 'chat-wo-tsukurou': '2026-11-21T00:00:00.000Z' } };
        const again = renderLessonMode({
            ...baseProps(),
            current: findChallenge('chat-l1-sequence'),
            readiness: offered,
        });
        expect(again.queryByTestId('lesson-readiness-offer')).not.toBeInTheDocument();
        cleanup();
        const other = renderLessonMode({
            ...baseProps(),
            current: findChallenge('chat-l1-repeat'),
            readiness: empty,
        });
        expect(other.queryByTestId('lesson-readiness-offer')).not.toBeInTheDocument();
    });

    test('shows the check panel only in the readiness check challenge', () => {
        const check = renderLessonMode({
            ...baseProps(),
            current: findChallenge('chat-l0-readiness'),
            readiness: empty,
        });
        expect(check.getByTestId('mock-readiness-check')).toBeInTheDocument();
        check.unmount();
        const other = renderLessonMode({
            ...baseProps(),
            current: findChallenge('chat-l1-repeat'),
            readiness: empty,
        });
        expect(other.queryByTestId('mock-readiness-check')).not.toBeInTheDocument();
    });
});

// 課題の「おさらい（課題の外）」（#2300）
describe('LessonMode container: a review outside the assignment (#2300)', () => {
    const assignmentLesson = {
        courseId: 'chat-wo-tsukurou',
        challengeIds: ['chat-l1-sequence', 'chat-l1-repeat'],
        requiredChallengeIds: [],
        completion: { type: 'all' },
        submitWork: false,
    };
    const reviewProps = (overrides = {}) => ({
        ...baseProps(),
        assignmentLesson,
        current: findChallenge('chat-l0-readiness'),
        fromReview: true,
        hint: { visible: false, index: 0, count: 0, step: null },
        lastAssignmentChallengeId: 'chat-l1-repeat',
        progress: { challenges: {} },
        readiness: { version: 1, courses: {}, offered: { 'chat-wo-tsukurou': '2026-11-21T00:00:00.000Z' } },
        ...overrides,
    });

    test('shows "Reviewing" instead of the assignment count, and goes back to the assignment challenge', () => {
        const props = reviewProps();
        const { getByTestId, queryByTestId } = renderLessonMode(props);
        expect(getByTestId('lesson-task-bar-review')).toHaveTextContent(
            'Reviewing — does not count toward the assignment',
        );
        expect(queryByTestId('lesson-task-bar-assignment')).not.toBeInTheDocument();
        fireEvent.click(getByTestId('lesson-task-bar-review-back'));
        expect(props.onStartChallenge).toHaveBeenCalledWith('chat-l1-repeat', { fromAssignment: true });
    });

    test('goes back to the assignment lessons when that challenge is done, and "another" stays in them', () => {
        const done = { completedAt: '2026-11-21T00:00:00.000Z', courseId: 'chat-wo-tsukurou', lessonId: 'chat-l1' };
        const props = reviewProps({ progress: { challenges: { 'chat-l1-repeat': done } } });
        const { getByTestId } = renderLessonMode(props);
        fireEvent.click(getByTestId('lesson-task-bar-review-back'));
        expect(props.onStartChallenge).not.toHaveBeenCalled();
        expect(props.onCloseLesson).toHaveBeenLastCalledWith({ assignmentOnly: true, afterId: 'chat-l1-repeat' });
        fireEvent.click(getByTestId('lesson-task-bar-quit'));
        expect(props.onCloseLesson).toHaveBeenLastCalledWith({ assignmentOnly: true, afterId: 'chat-l1-repeat' });
    });

    test('shows nothing about the review outside a class assignment', () => {
        const { queryByTestId } = renderLessonMode(reviewProps({ assignmentLesson: null }));
        expect(queryByTestId('lesson-task-bar-review')).not.toBeInTheDocument();
    });

    // 答えを書く問題（#5620）: エディタの上に画面を重ねるので、画面の部分の名前の札とヒントのボタンは出さない
    test('an answer problem to write a program has the hint button (#5621)', () => {
        const { getByTestId } = renderLessonMode({
            ...baseProps(),
            current: findChallenge('trace-table-l1-edit'),
            hint: { visible: false, index: 0, count: 3 },
        });
        expect(getByTestId('lesson-task-bar-hint')).toBeInTheDocument();
    });

    test('an answer problem has no guide and no hint button in the task bar', () => {
        const { getByTestId, queryByTestId } = renderLessonMode({
            ...baseProps(),
            current: findChallenge('trace-table-l1-table'),
            hint: { visible: false, index: 0, count: 0 },
        });
        expect(getByTestId('lesson-task-bar-task')).toBeInTheDocument();
        expect(getByTestId('lesson-task-bar-quit')).toBeInTheDocument();
        expect(getByTestId('lesson-task-bar-end')).toBeInTheDocument();
        expect(queryByTestId('lesson-task-bar-part-names')).toBeNull();
        expect(queryByTestId('lesson-task-bar-hint')).toBeNull();
    });
});

describe('［どこがまだ？］（#5858）', () => {
    const props = (extra = {}) => ({
        ...baseProps(),
        current: findChallenge('blocks-l1-click-say'),
        hint: { visible: true, index: 2, stepIndex: 2, count: 9, step: {} },
        notYetOffered: true,
        taskPartsDone: [true, true, false, false],
        ...extra,
    });

    test('is on the bar only after the student ran it in vain', () => {
        const { queryByTestId, rerender } = renderLessonMode(props({ notYetOffered: false }));
        expect(queryByTestId('lesson-task-bar-not-yet')).not.toBeInTheDocument();
        rerender(props());
        expect(queryByTestId('lesson-task-bar-not-yet')).toBeInTheDocument();
    });

    test('makes the hint small, and sends which phrase was marked', () => {
        const { event } = analytics;
        event.mockClear();
        const all = props();
        const { getByTestId } = renderLessonMode(all);
        fireEvent.click(getByTestId('lesson-task-bar-not-yet'));
        expect(all.onHideHint).toHaveBeenCalledTimes(1);
        expect(event).toHaveBeenCalledTimes(1);
        expect(event).toHaveBeenCalledWith(
            expect.objectContaining({
                action: 'not_yet_view',
                challenge_id: 'blocks-l1-click-say',
                page: 3,
            }),
        );
    });
});

describe('LessonMode container — the practice with a time (通し練習)', () => {
    const practiceProps = (practiceMode) => ({
        ...baseProps(),
        current: findChallenge('full-practice-l1-blank'),
        hint: { visible: false, index: 0, count: 0, step: null },
        practiceMode,
    });

    test('the task bar says what to do in each part', () => {
        const { getByTestId, rerender } = renderLessonMode(practiceProps('choose'));
        const task = () => getByTestId('lesson-task-bar').textContent;
        expect(task()).toContain(ja['gui.lessons.answer.practice.startTask']);
        rerender(practiceProps('timed'));
        expect(task()).not.toContain(ja['gui.lessons.answer.practice.startTask']);
        expect(task()).not.toContain('Choose what goes into the blanks');
        rerender(practiceProps('result'));
        expect(task()).toContain(ja['gui.lessons.answer.practice.resultTask']);
    });

    describe('leaving while the time is measured', () => {
        const leaveTitle = 'gui.lessons.answer.practice.leaveTitle';

        beforeEach(() => {
            analytics.event.mockClear();
            askConfirm.mockReset();
            askConfirm.mockResolvedValue(true);
        });

        test('ending the lesson asks first, and goes on when it is declined', async () => {
            askConfirm.mockResolvedValue(false);
            const props = practiceProps('timed');
            const { getByTestId } = renderLessonMode(props);
            fireEvent.click(getByTestId('lesson-task-bar-end'));
            expect(askConfirm.mock.calls[0][0].title.id).toBe(leaveTitle);
            await flush();
            expect(props.onEndLesson).not.toHaveBeenCalled();
            expect(analytics.event).not.toHaveBeenCalled();
            askConfirm.mockResolvedValue(true);
            fireEvent.click(getByTestId('lesson-task-bar-end'));
            await flush();
            expect(props.onEndLesson).toHaveBeenCalledWith({ quitsPractice: true });
        });

        test.each(['choose', 'open', 'result', 'review'])('ending does not ask in "%s"', (mode) => {
            const props = practiceProps(mode);
            const { getByTestId } = renderLessonMode(props);
            fireEvent.click(getByTestId('lesson-task-bar-end'));
            expect(askConfirm).not.toHaveBeenCalled();
            expect(props.onEndLesson).toHaveBeenCalledTimes(1);
        });

        test.each(['full-practice-l2-table', 'trace-table-l1-table', CHALLENGE_ID])(
            'starting %s asks once, and does not ask about the project',
            async (pendingChallengeId) => {
                const stage = {};
                const vm = { runtime: { getTargetForStage: () => stage } };
                const props = { ...practiceProps('timed'), pendingChallengeId, vm };
                renderLessonMode(props);
                expect(askConfirm).toHaveBeenCalledTimes(1);
                expect(askConfirm.mock.calls[0][0].title.id).toBe(leaveTitle);
                expect(props.onRequestNewProject).not.toHaveBeenCalled();
                await flush();
                expect(askConfirm).toHaveBeenCalledTimes(1);
                expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
            },
        );

        test('going on cancels the other lesson', async () => {
            askConfirm.mockResolvedValue(false);
            const props = { ...practiceProps('timed'), pendingChallengeId: 'full-practice-l2-table' };
            renderLessonMode(props);
            await flush();
            expect(props.onCancelStart).toHaveBeenCalledTimes(1);
            expect(props.onRequestNewProject).not.toHaveBeenCalled();
        });

        test('the other questions of the round, and the other parts of the practice, do not ask', () => {
            renderLessonMode({ ...practiceProps('timed'), pendingChallengeId: 'full-practice-l1-extend' });
            ['open', 'result', 'review'].forEach((mode) =>
                renderLessonMode({ ...practiceProps(mode), pendingChallengeId: 'full-practice-l2-table' }),
            );
            expect(askConfirm).not.toHaveBeenCalled();
        });

        test('asks about the practice, then about a project which is not of the lesson', async () => {
            const props = {
                ...practiceProps('timed'),
                pendingChallengeId: CHALLENGE_ID,
                projectChanged: true,
            };
            renderLessonMode(props);
            await flush();
            expect(askConfirm.mock.calls.map(([{ title }]) => title.id)).toEqual([
                leaveTitle,
                'gui.lessons.replaceConfirm.title',
            ]);
            expect(props.onRequestNewProject).toHaveBeenCalledTimes(1);
        });
    });

    test('saving is stopped only while the time is measured, also when the lesson ends in the middle', () => {
        const { rerender, unmount } = renderLessonMode(practiceProps('choose'));
        expect(isSaveStopped()).toBe(false);
        rerender(practiceProps('timed'));
        expect(isSaveStopped()).toBe(true);
        rerender(practiceProps('result'));
        expect(isSaveStopped()).toBe(false);
        rerender(practiceProps('timed'));
        unmount();
        expect(isSaveStopped()).toBe(false);
    });

    test('"another challenge" only shows the lessons while the time is measured and in the result', () => {
        const timed = practiceProps('timed');
        const { getByTestId, rerender } = renderLessonMode(timed);
        fireEvent.click(getByTestId('lesson-task-bar-quit'));
        expect(timed.onCloseLesson).toHaveBeenLastCalledWith({ keepsLesson: true });
        const result = practiceProps('result');
        rerender(result);
        fireEvent.click(getByTestId('lesson-task-bar-quit'));
        expect(result.onCloseLesson).toHaveBeenLastCalledWith({ keepsLesson: true });
    });
});
