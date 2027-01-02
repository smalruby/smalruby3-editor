/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { LessonGoalWatcher } from '../../../src/containers/lesson-goal-watcher.jsx';
import analytics from '../../../src/lib/analytics';

jest.mock('../../../src/lib/lessons/courses.js', () => {
    const makeChallenge = (id, name) => ({
        id,
        name: { id: `gui.lessons.challenge.${id}.name`, defaultMessage: name },
        goal: [{ type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: ['looks_say'] }],
    });
    const lesson = {
        id: 'l',
        name: { id: 'gui.lessons.lesson.l.name', defaultMessage: 'Move it' },
        challenges: [makeChallenge('test-challenge', 'Test challenge'), makeChallenge('last-challenge', 'Last')],
    };
    // ふりかえりのクイズ（#1639）を持つチャレンジ
    lesson.challenges[1].quiz = {
        question: { id: 'test.quiz.question', defaultMessage: 'Which one?' },
        choices: ['A', 'B', 'C'].map((c) => ({ id: `test.quiz.${c}`, defaultMessage: c })),
        answer: 2,
        explanation: { id: 'test.quiz.explanation', defaultMessage: 'Because C.' },
    };
    // 課題の文の言葉と条件の組があるチャレンジ（#5858）。レッスンの並びには入れない
    const parts = makeChallenge('parts-challenge', 'Parts');
    parts.taskParts = [{ words: { ja: 'a', 'ja-Hira': 'a', en: 'a' }, goal: parts.goal }];
    // ペアの役で条件がちがう言葉があるチャレンジ（#5947）。シマラビの役は「言う」、シマネコの役は「考える」
    const rolesChallenge = makeChallenge('roles-challenge', 'Roles');
    rolesChallenge.roles = true;
    rolesChallenge.taskParts = [
        {
            words: { ja: 'a', 'ja-Hira': 'a', en: 'a' },
            goal: rolesChallenge.goal,
            goalAsShimacat: [{ ...rolesChallenge.goal[0], blocks: ['looks_think'] }],
        },
        // まだのまま残る言葉（「できた！」で見張りが外れないように）
        {
            words: { ja: 'b', 'ja-Hira': 'b', en: 'b' },
            goal: [{ ...rolesChallenge.goal[0], blocks: ['motion_movesteps'] }],
        },
    ];
    // レッスン 0（warmup）: 1 回もまちがえずに答えたらレッスンを飛ばせる「どこでしょう？」と、もう 1 つ
    const warmup = {
        id: 'w',
        warmup: true,
        name: { id: 'gui.lessons.lesson.w.name', defaultMessage: 'Explore' },
        challenges: [
            {
                id: 'where-challenge',
                name: { id: 'gui.lessons.challenge.where-challenge.name', defaultMessage: 'Where is it?' },
                partQuiz: { questions: ['palette'], offerLessonSkip: true },
                goal: [{ type: 'partQuiz', count: 1 }],
            },
            makeChallenge('drag-challenge', 'Drag'),
            // じゅんびチェック（#2299）: 土台は drag-challenge と test-challenge
            {
                id: 'check-challenge',
                name: { id: 'gui.lessons.challenge.check-challenge.name', defaultMessage: 'Check' },
                readinessCheck: { questions: [] },
                goal: [{ type: 'readinessCheck', count: 2 }],
                number: 3,
            },
            // 答えを書く問題（goal は無く、画面が「できた」を決める）
            {
                id: 'answer-challenge',
                name: { id: 'gui.lessons.challenge.answer-challenge.name', defaultMessage: 'Answer' },
                answerProblem: { course: {}, step: {} },
                goal: null,
                number: 4,
            },
        ],
    };
    const course = {
        id: 'c',
        language: 'blocks',
        name: { id: 'gui.lessons.course.c.name', defaultMessage: 'Starter course' },
        lessons: [lesson],
        warmupLessons: [warmup],
        baseChallenges: ['drag-challenge', 'test-challenge'],
        // 関連する教材（#2795）
        materials: [
            {
                id: 'test-worksheet',
                kind: 'worksheet',
                url: 'https://smalruby.app/assignments/',
                title: { id: 'test.material.title', defaultMessage: 'Worksheet' },
                note: { id: 'test.material.note', defaultMessage: 'Look back' },
            },
        ],
    };
    return {
        COURSES: [course],
        courseLessons: (c) => [...(c.warmupLessons || []), ...c.lessons],
        lessonNumberOf: (c, l) => (l.warmup ? 0 : c.lessons.indexOf(l) + 1),
        findChallenge: (id) => {
            const extra = [parts, rolesChallenge].find((c) => c.id === id);
            if (extra) return { course, lesson, challenge: extra };
            const owner = [warmup, lesson].find((l) => l.challenges.some((c) => c.id === id));
            return owner ? { course, lesson: owner, challenge: owner.challenges.find((c) => c.id === id) } : null;
        },
    };
});

const makeVm = () => {
    const runtime = new EventEmitter();
    const sprite = {
        id: 'cat',
        isStage: false,
        isOriginal: true,
        variables: {},
        blocks: { resetCache: () => {}, getBlock: () => ({ opcode: 'event_whenflagclicked', fields: {} }) },
        getCostumes: () => [{}],
    };
    runtime.targets = [sprite];
    runtime.getTargetForStage = () => null;
    runtime._primitives = { looks_say: () => {}, looks_think: () => {}, motion_movesteps: () => {} };
    runtime.getOpcodeFunction = function (opcode) {
        return this._primitives[opcode];
    };
    return { runtime, sprite, extensionManager: { isExtensionLoaded: () => false } };
};

const noProgress = { version: 1, challenges: {} };
const doneRecord = { completedAt: '2026-11-10T00:00:00.000Z', courseId: 'c', lessonId: 'l' };

const renderWatcher = (props) =>
    render(
        <IntlProvider locale="en">
            <LessonGoalWatcher
                onCompleted={jest.fn()}
                onDismiss={jest.fn()}
                onNextChallenge={jest.fn()}
                onSubmitAssignment={jest.fn()}
                progress={noProgress}
                {...props}
            />
        </IntlProvider>,
    );

const runFlagScript = (vm, opcode = 'looks_say') => {
    const thread = { topBlock: 'hat', target: vm.sprite, blockContainer: vm.sprite.blocks };
    vm.runtime.getOpcodeFunction(opcode)({ MESSAGE: 'hi' }, { thread, target: vm.sprite });
    vm.runtime.emit('BEFORE_STEP');
};

describe('LessonGoalWatcher', () => {
    afterEach(() => {
        delete window.smalruby;
    });

    test('watches the VM while a challenge is open and reports completion', () => {
        const vm = makeVm();
        const onCompleted = jest.fn();
        const { queryByTestId } = renderWatcher({
            vm,
            challengeId: 'test-challenge',
            justCompletedId: null,
            onCompleted,
        });
        expect(queryByTestId('lesson-completed-toast')).not.toBeInTheDocument();
        runFlagScript(vm);
        expect(onCompleted).toHaveBeenCalledWith('test-challenge');
        expect(onCompleted).toHaveBeenCalledTimes(1);
    });

    test('does not watch outside lesson mode and stops watching when the challenge closes', () => {
        const vm = makeVm();
        const onCompleted = jest.fn();
        const { rerender } = renderWatcher({ vm, challengeId: null, justCompletedId: null, onCompleted });
        runFlagScript(vm);
        expect(onCompleted).not.toHaveBeenCalled();

        rerender(
            <IntlProvider locale="en">
                <LessonGoalWatcher
                    vm={vm}
                    challengeId="test-challenge"
                    justCompletedId={null}
                    onCompleted={onCompleted}
                    onDismiss={jest.fn()}
                    onNextChallenge={jest.fn()}
                    progress={noProgress}
                />
            </IntlProvider>,
        );
        rerender(
            <IntlProvider locale="en">
                <LessonGoalWatcher
                    vm={vm}
                    challengeId={null}
                    justCompletedId={null}
                    onCompleted={onCompleted}
                    onDismiss={jest.fn()}
                    onNextChallenge={jest.fn()}
                    progress={noProgress}
                />
            </IntlProvider>,
        );
        expect(vm.runtime.listenerCount('BEFORE_STEP')).toBe(0);
        runFlagScript(vm);
        expect(onCompleted).not.toHaveBeenCalled();
    });

    // 始めなおし（hintSession が変わる）と役の変更では、前の見張りの記録を持ちこさない（#5856）
    test.each([
        ['the same challenge is started again', { hintSession: 1 }, { hintSession: 2 }],
        ['the role changes', { role: 'shimaraby' }, { role: 'shimacat' }],
    ])('watches again from the start when %s', (name, before, after) => {
        const vm = makeVm();
        const onCompleted = jest.fn();
        const watcher = (props) => (
            <IntlProvider locale="en">
                <LessonGoalWatcher
                    vm={vm}
                    challengeId="test-challenge"
                    justCompletedId={null}
                    onCompleted={onCompleted}
                    onDismiss={jest.fn()}
                    onNextChallenge={jest.fn()}
                    onSubmitAssignment={jest.fn()}
                    progress={noProgress}
                    {...props}
                />
            </IntlProvider>
        );
        const { rerender } = render(watcher(before));
        runFlagScript(vm);
        expect(onCompleted).toHaveBeenCalledTimes(1);
        // 「できた！」のあとは見張りが外れている
        rerender(watcher(before));
        runFlagScript(vm);
        expect(onCompleted).toHaveBeenCalledTimes(1);
        rerender(watcher(after));
        vm.runtime.emit('BEFORE_STEP');
        expect(onCompleted).toHaveBeenCalledTimes(1);
        runFlagScript(vm);
        expect(onCompleted).toHaveBeenCalledTimes(2);
        expect(vm.runtime.listenerCount('BEFORE_STEP')).toBe(0);
    });

    test('shows the toast for the just-completed challenge and dismisses it', () => {
        const vm = makeVm();
        const onDismiss = jest.fn();
        const { getByTestId } = renderWatcher({
            vm,
            challengeId: 'test-challenge',
            justCompletedId: 'test-challenge',
            onDismiss,
        });
        const toast = getByTestId('lesson-completed-toast');
        expect(toast).toHaveAttribute('data-challenge-id', 'test-challenge');
        // チャレンジの名前は出さない（課題バーに出ている）
        expect(toast).not.toHaveTextContent('Test challenge');
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('You did it!');
        fireEvent.click(getByTestId('lesson-completed-toast-close'));
        expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    test('moves the toast left of the practice board, also when the board opens after the toast (#2672)', async () => {
        const width = window.innerWidth;
        window.innerWidth = 1300;
        try {
            const { getByTestId } = renderWatcher({
                vm: makeVm(),
                challengeId: 'test-challenge',
                justCompletedId: 'test-challenge',
            });
            const toast = getByTestId('lesson-completed-toast');
            expect(toast.style.left).toBe('');
            // 練習用の基板は document.body の直下に portal で描かれる（ひらく・たたむで要素が入れ替わる）
            const board = document.createElement('div');
            board.setAttribute('data-testid', 'studuino-practice-board');
            board.getBoundingClientRect = () => ({ left: 580, right: 804, top: 100, bottom: 400 });
            await act(async () => {
                document.body.appendChild(board);
                await Promise.resolve();
            });
            expect(toast.style.left).not.toBe('');
            expect(parseInt(toast.style.left, 10) + parseInt(toast.style.maxWidth, 10) / 2).toBeLessThanOrEqual(572);
            await act(async () => {
                board.remove();
                await Promise.resolve();
            });
            expect(toast.style.left).toBe('');
        } finally {
            window.innerWidth = width;
        }
    });

    test('keeps the toast right of the side rail of the phone, also when the rail comes and goes (#4943)', async () => {
        const width = window.innerWidth;
        window.innerWidth = 375;
        // サイドレールは document.body の直下に portal で描かれる
        const rail = document.createElement('nav');
        rail.setAttribute('data-testid', 'mobile-side-rail');
        rail.getBoundingClientRect = () => ({ left: 0, right: 56, top: 0, bottom: 667 });
        document.body.appendChild(rail);
        try {
            const { getByTestId } = renderWatcher({
                vm: makeVm(),
                challengeId: 'test-challenge',
                justCompletedId: 'test-challenge',
            });
            const toast = getByTestId('lesson-completed-toast');
            expect(toast.style.left).toBe('215.5px');
            expect(toast.style.maxWidth).toBe('303px');
            // 向きを変えたとき
            window.innerWidth = 667;
            fireEvent(window, new Event('resize'));
            expect(toast.style.left).toBe('361.5px');
            expect(toast.style.maxWidth).toBe('560px');
            await act(async () => {
                rail.remove();
                await Promise.resolve();
            });
            expect(toast.style.left).toBe('');
        } finally {
            rail.remove();
            window.innerWidth = width;
        }
    });

    test('"Next challenge" dismisses the toast and opens the library at the current challenge', () => {
        const onDismiss = jest.fn();
        const onNextChallenge = jest.fn();
        const { getByTestId } = renderWatcher({
            vm: makeVm(),
            challengeId: 'test-challenge',
            justCompletedId: 'test-challenge',
            onDismiss,
            onNextChallenge,
        });
        const next = getByTestId('lesson-completed-toast-next');
        expect(next).toHaveAttribute('data-action', 'next');
        fireEvent.click(next);
        expect(onDismiss).toHaveBeenCalledTimes(1);
        expect(onNextChallenge).toHaveBeenCalledWith('test-challenge', false);
    });

    test('the last challenge keeps "Next challenge" while the lesson has challenges not done', () => {
        const { getByTestId, queryByTestId } = renderWatcher({
            vm: makeVm(),
            challengeId: 'last-challenge',
            justCompletedId: 'last-challenge',
            progress: { version: 1, challenges: { 'last-challenge': doneRecord } },
        });
        expect(queryByTestId('lesson-completed-toast-detail')).not.toBeInTheDocument();
        expect(getByTestId('lesson-completed-toast-next')).toHaveAttribute('data-action', 'next');
        expect(getByTestId('lesson-completed-toast-remaining')).toHaveTextContent('1 more in this lesson');
        const dots = getByTestId('lesson-completed-toast-dots').children;
        expect(Array.from(dots).map((d) => [d.dataset.completed, d.dataset.current])).toEqual([
            ['false', 'false'],
            ['true', 'true'],
        ]);
    });

    test('when every challenge of the lesson is done (no next lesson), points to the lessons library', () => {
        const { getByTestId } = renderWatcher({
            vm: makeVm(),
            challengeId: 'test-challenge',
            justCompletedId: 'test-challenge',
            progress: { version: 1, challenges: { 'test-challenge': doneRecord, 'last-challenge': doneRecord } },
        });
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Lesson 1 complete!');
        expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent(
            'That was every lesson in "Starter course".',
        );
        expect(getByTestId('lesson-completed-toast-next')).toHaveAttribute('data-action', 'library');
    });

    test('the lesson done toast shows the related materials and sends material_open, but not for a teacher', () => {
        const spy = jest.spyOn(analytics, 'event').mockImplementation(() => {});
        const done = { version: 1, challenges: { 'test-challenge': doneRecord, 'last-challenge': doneRecord } };
        try {
            const student = renderWatcher({
                vm: makeVm(),
                challengeId: 'test-challenge',
                justCompletedId: 'test-challenge',
                progress: done,
            });
            fireEvent.click(student.getByTestId('lesson-materials-link'));
            expect(spy).toHaveBeenCalledTimes(1);
            expect(spy).toHaveBeenCalledWith(
                expect.objectContaining({
                    category: 'lessons',
                    action: 'material_open',
                    label: 'test-worksheet',
                    course_id: 'c',
                }),
            );
            student.unmount();
            const teacher = renderWatcher({
                vm: makeVm(),
                challengeId: 'test-challenge',
                justCompletedId: 'test-challenge',
                progress: done,
                teacherLoggedIn: true,
            });
            fireEvent.click(teacher.getByTestId('lesson-materials-link'));
            expect(spy).toHaveBeenCalledTimes(1);
        } finally {
            spy.mockRestore();
        }
    });

    test('a challenge done in the middle of the lesson has no related materials', () => {
        const { queryByTestId } = renderWatcher({
            vm: makeVm(),
            challengeId: 'test-challenge',
            justCompletedId: 'test-challenge',
            progress: { version: 1, challenges: { 'test-challenge': doneRecord } },
        });
        expect(queryByTestId('lesson-completed-toast')).toBeInTheDocument();
        expect(queryByTestId('lesson-materials')).toBeNull();
    });

    test('exposes window.smalruby.lessonGoal while mounted with a VM', () => {
        const vm = makeVm();
        const { unmount } = renderWatcher({ vm, challengeId: null, justCompletedId: null });
        expect(typeof window.smalruby.lessonGoal.attach).toBe('function');
        const onSatisfied = jest.fn();
        const detach = window.smalruby.lessonGoal.attach(
            [{ type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: ['looks_say'] }],
            onSatisfied,
        );
        runFlagScript(vm);
        expect(onSatisfied).toHaveBeenCalledTimes(1);
        detach();
        unmount();
        expect(window.smalruby.lessonGoal).toBeUndefined();
    });

    // 全文を開いているあいだは隠すだけで、クイズで選んだものは消さない（#1639 Q1）
    test('a hidden toast keeps the choice of the quiz and shows it again', () => {
        const props = { vm: makeVm(), challengeId: 'last-challenge', justCompletedId: 'last-challenge' };
        const { getAllByTestId, getByTestId, rerender } = renderWatcher(props);
        fireEvent.click(getAllByTestId('lesson-quiz-choice')[2]);
        const again = (completedHidden) =>
            rerender(
                <IntlProvider locale="en">
                    <LessonGoalWatcher
                        {...props}
                        completedHidden={completedHidden}
                        onCompleted={jest.fn()}
                        onDismiss={jest.fn()}
                        onNextChallenge={jest.fn()}
                        onSubmitAssignment={jest.fn()}
                        progress={noProgress}
                    />
                </IntlProvider>,
            );
        again(true);
        expect(getByTestId('lesson-completed-toast')).not.toBeVisible();
        again(false);
        expect(getByTestId('lesson-completed-toast')).toBeVisible();
        expect(getByTestId('lesson-quiz-result')).toHaveAttribute('data-correct', 'true');
    });

    test('passes the quiz of the challenge to the toast (#1639)', () => {
        const withQuiz = renderWatcher({
            vm: makeVm(),
            challengeId: 'last-challenge',
            justCompletedId: 'last-challenge',
        });
        expect(withQuiz.getByTestId('lesson-quiz-question')).toHaveTextContent('Which one?');
        withQuiz.unmount();
        const without = renderWatcher({
            vm: makeVm(),
            challengeId: 'test-challenge',
            justCompletedId: 'test-challenge',
        });
        expect(without.queryByTestId('lesson-quiz')).toBeNull();
    });

    describe('the readiness check result (#2299)', () => {
        const checkDone = { version: 1, challenges: { 'check-challenge': { ...doneRecord, lessonId: 'w' } } };
        const answers = (a, b) => ({
            version: 1,
            courses: {
                c: {
                    answers: {
                        'drag-challenge': { correct: a, answeredAt: '2026-11-21T00:00:00.000Z' },
                        'test-challenge': { correct: b, answeredAt: '2026-11-21T00:00:00.000Z' },
                    },
                },
            },
            offered: {},
        });
        const checkWatcher = (props) =>
            renderWatcher({
                vm: makeVm(),
                challengeId: 'check-challenge',
                justCompletedId: 'check-challenge',
                justCompletedNew: true,
                progress: checkDone,
                ...props,
            });

        test('all right shows "Ready to go!"', () => {
            const { getByTestId } = checkWatcher({ readiness: answers(true, true) });
            expect(getByTestId('lesson-readiness-result')).toHaveAttribute('data-all-correct', 'true');
        });

        test('a miss recommends the challenge and opens it', () => {
            const onDismiss = jest.fn();
            const onStartChallenge = jest.fn();
            const { getAllByTestId } = checkWatcher({ readiness: answers(true, false), onDismiss, onStartChallenge });
            const buttons = getAllByTestId('lesson-readiness-recommended');
            expect(buttons.map((b) => b.dataset.challengeId)).toEqual(['test-challenge']);
            fireEvent.click(buttons[0]);
            expect(onDismiss).toHaveBeenCalled();
            expect(onStartChallenge).toHaveBeenCalledWith('test-challenge', {
                fromAssignment: false,
                fromReview: false,
            });
        });

        test('in a review of an assignment, opens a recommended challenge as a review too (#2300)', () => {
            const onStartChallenge = jest.fn();
            const onNextChallenge = jest.fn();
            const { getAllByTestId, getByTestId } = checkWatcher({
                readiness: answers(true, false),
                fromReview: true,
                lastAssignmentChallengeId: 'drag-challenge',
                lesson: {
                    courseId: 'c',
                    challengeIds: ['drag-challenge'],
                    requiredChallengeIds: [],
                    completion: { type: 'all' },
                    submitWork: false,
                },
                onNextChallenge,
                onStartChallenge,
            });
            fireEvent.click(getAllByTestId('lesson-readiness-recommended')[0]);
            expect(onStartChallenge).toHaveBeenCalledWith('test-challenge', {
                fromAssignment: false,
                fromReview: true,
            });
            // 「次のチャレンジ」は課題だけのレッスン表（おさらいの前の課題のチャレンジの次から）
            const next = getByTestId('lesson-completed-toast-next');
            fireEvent.click(next);
            expect(onNextChallenge).toHaveBeenCalledWith('drag-challenge', true);
        });

        test('other challenges show no readiness result', () => {
            const { queryByTestId } = renderWatcher({
                vm: makeVm(),
                challengeId: 'drag-challenge',
                justCompletedId: 'drag-challenge',
                progress: checkDone,
                readiness: answers(false, false),
            });
            expect(queryByTestId('lesson-readiness-result')).not.toBeInTheDocument();
        });
    });

    describe('the lesson skip after a perfect "where is it?" quiz', () => {
        const whereDone = {
            version: 1,
            challenges: { 'where-challenge': { ...doneRecord, lessonId: 'w' } },
        };
        const skipWatcher = (props) =>
            renderWatcher({
                vm: makeVm(),
                challengeId: 'where-challenge',
                justCompletedId: 'where-challenge',
                justCompletedNew: true,
                progress: whereDone,
                ...props,
            });

        test('offers the next lesson and starts its first challenge not done', () => {
            const onDismiss = jest.fn();
            const onSkipLesson = jest.fn();
            const { getByTestId } = skipWatcher({ onDismiss, onSkipLesson });
            expect(getByTestId('lesson-completed-toast-skip')).toHaveTextContent('Go to lesson 1');
            fireEvent.click(getByTestId('lesson-completed-toast-skip'));
            expect(onDismiss).toHaveBeenCalled();
            expect(onSkipLesson).toHaveBeenCalledWith('test-challenge', false);
        });

        test('sends lesson_skip to GA when skipping, but not for a teacher', () => {
            const spy = jest.spyOn(analytics, 'event').mockImplementation(() => {});
            try {
                const student = skipWatcher({ onSkipLesson: jest.fn() });
                fireEvent.click(student.getByTestId('lesson-completed-toast-skip'));
                expect(spy).toHaveBeenCalledTimes(1);
                expect(spy).toHaveBeenCalledWith(
                    expect.objectContaining({
                        category: 'lessons',
                        action: 'lesson_skip',
                        label: 'where-challenge',
                        lesson_id: 'w',
                        from_assignment: false,
                    }),
                );
                student.unmount();
                const teacher = skipWatcher({ onSkipLesson: jest.fn(), teacherLoggedIn: true });
                fireEvent.click(teacher.getByTestId('lesson-completed-toast-skip'));
                expect(spy).toHaveBeenCalledTimes(1);
            } finally {
                spy.mockRestore();
            }
        });

        test('keeps "from the assignment" only when the next challenge is in the assignment', () => {
            const onSkipLesson = jest.fn();
            const assignment = (challengeIds) => ({
                courseId: 'c',
                challengeIds,
                requiredChallengeIds: [],
                completion: { type: 'all' },
                submitWork: false,
                scoring: null,
            });
            const inIt = skipWatcher({
                onSkipLesson,
                fromAssignment: true,
                lesson: assignment(['where-challenge', 'test-challenge']),
            });
            fireEvent.click(inIt.getByTestId('lesson-completed-toast-skip'));
            expect(onSkipLesson).toHaveBeenLastCalledWith('test-challenge', true);
            inIt.unmount();
            const outside = skipWatcher({
                onSkipLesson,
                fromAssignment: true,
                lesson: assignment(['where-challenge', 'drag-challenge']),
            });
            fireEvent.click(outside.getByTestId('lesson-completed-toast-skip'));
            expect(onSkipLesson).toHaveBeenLastCalledWith('test-challenge', false);
        });

        test('is not offered when the quiz clears the assignment ("Assignment cleared!" comes first)', () => {
            const cleared = skipWatcher({
                onSkipLesson: jest.fn(),
                lesson: {
                    courseId: 'c',
                    challengeIds: ['where-challenge'],
                    requiredChallengeIds: [],
                    completion: { type: 'all' },
                    submitWork: false,
                    scoring: null,
                },
            });
            expect(cleared.getByTestId('lesson-completed-toast')).toHaveAttribute('data-assignment-cleared', 'true');
            expect(cleared.queryByTestId('lesson-completed-toast-skip')).toBeNull();
        });

        test('is not offered after a mistake or when a lesson 0 challenge of the assignment is required', () => {
            const missed = skipWatcher({ onSkipLesson: jest.fn(), partQuizMissed: true });
            expect(missed.queryByTestId('lesson-completed-toast-skip')).toBeNull();
            missed.unmount();
            const required = skipWatcher({
                onSkipLesson: jest.fn(),
                lesson: {
                    courseId: 'c',
                    challengeIds: ['where-challenge', 'drag-challenge'],
                    requiredChallengeIds: ['drag-challenge'],
                    completion: { type: 'all' },
                    submitWork: false,
                    scoring: null,
                },
            });
            expect(required.queryByTestId('lesson-completed-toast-skip')).toBeNull();
        });
    });

    describe('answer problems (#5620)', () => {
        const answerWatcher = (props) =>
            renderWatcher({
                vm: makeVm(),
                challengeId: 'answer-challenge',
                justCompletedId: 'answer-challenge',
                justCompletedNew: true,
                progress: { version: 1, challenges: { 'answer-challenge': doneRecord } },
                ...props,
            });

        test('the answer screen tells the result, so the toast is not shown and is dismissed', () => {
            const onDismiss = jest.fn();
            const { queryByTestId } = answerWatcher({ onDismiss });
            expect(queryByTestId('lesson-completed-toast')).toBeNull();
            expect(onDismiss).toHaveBeenCalledTimes(1);
        });

        test('"Assignment cleared!" is still shown', () => {
            const onDismiss = jest.fn();
            const { getByTestId } = answerWatcher({
                onDismiss,
                lesson: {
                    courseId: 'c',
                    challengeIds: ['answer-challenge'],
                    requiredChallengeIds: [],
                    completion: { type: 'all' },
                    submitWork: false,
                    scoring: null,
                },
            });
            expect(getByTestId('lesson-completed-toast')).toHaveAttribute('data-assignment-cleared', 'true');
            expect(onDismiss).not.toHaveBeenCalled();
        });

        // 通し練習を計って解くと、1 回分が一度にできる。開いている問だけ、前にできていることがある
        test.each([
            [true, 'true'],
            [false, null],
        ])('an assignment cleared by another challenge done at once (new: %s)', (isNew, cleared) => {
            const challenges = { 'answer-challenge': doneRecord, 'drag-challenge': doneRecord };
            const { queryByTestId } = answerWatcher({
                justCompletedNew: false,
                justCompletedWith: [{ id: 'drag-challenge', isNew }],
                progress: { version: 1, challenges },
                lesson: {
                    courseId: 'c',
                    challengeIds: ['answer-challenge', 'drag-challenge'],
                    requiredChallengeIds: [],
                    completion: { type: 'all' },
                    submitWork: false,
                    scoring: null,
                },
            });
            const toast = queryByTestId('lesson-completed-toast');
            expect(toast && toast.getAttribute('data-assignment-cleared')).toBe(cleared);
        });
    });

    test('tells which phrases are done and that the student ran it in vain (#5858)', () => {
        const vm = makeVm();
        const onTaskPartsDone = jest.fn();
        const onNotYet = jest.fn();
        renderWatcher({ vm, challengeId: 'parts-challenge', justCompletedId: null, onTaskPartsDone, onNotYet });
        vm.runtime.emit('BEFORE_STEP');
        expect(onTaskPartsDone).toHaveBeenLastCalledWith('parts-challenge', [false]);
        expect(onNotYet).not.toHaveBeenCalled();
        // ハットが無く、旗を押しても何も始まらない
        vm.runtime.emit('PROJECT_START');
        vm.runtime.emit('BEFORE_STEP');
        expect(onNotYet).toHaveBeenCalledTimes(1);
        expect(onNotYet).toHaveBeenCalledWith('parts-challenge');
    });

    // 画面では challengeForRole を通さない課題がここに届く。役の条件に入れかえるのは見張りの仕事（#5947）
    test.each([
        [null, 'looks_say', 'looks_think'],
        ['shimaraby', 'looks_say', 'looks_think'],
        ['shimacat', 'looks_think', 'looks_say'],
    ])('uses the conditions of the role %s for the phrases', (role, right, wrong) => {
        const vm = makeVm();
        const onTaskPartsDone = jest.fn();
        renderWatcher({ vm, challengeId: 'roles-challenge', justCompletedId: null, onTaskPartsDone, role });
        runFlagScript(vm, wrong);
        expect(onTaskPartsDone).toHaveBeenLastCalledWith('roles-challenge', [false, false]);
        runFlagScript(vm, right);
        expect(onTaskPartsDone).toHaveBeenLastCalledWith('roles-challenge', [true, false]);
    });

    test('tells nothing for a challenge without the phrases', () => {
        const vm = makeVm();
        const onNotYet = jest.fn();
        renderWatcher({ vm, challengeId: 'test-challenge', justCompletedId: null, onNotYet });
        vm.runtime.emit('PROJECT_START');
        vm.runtime.emit('BEFORE_STEP');
        expect(onNotYet).not.toHaveBeenCalled();
    });
});
