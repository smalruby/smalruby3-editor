/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonCompletedToast from '../../../src/components/lesson-completed-toast/lesson-completed-toast.jsx';
import { en, ja, jaHira } from '../../../src/lib/lessons/lessons.locale.js';

const lessonName = { id: 'gui.lessons.lesson.blocks-l1.name', defaultMessage: 'Let it move' };
const courseName = { id: 'gui.lessons.course.kyou-kara-programmer.name', defaultMessage: 'Programmer from today' };

// レッスン 1 の 4 つ。1・2 ができていて、いま 2 ができた
const midLesson = [
    { id: 'a', completed: true },
    { id: 'b', completed: true },
    { id: 'c', completed: false },
    { id: 'd', completed: false },
];
const allDone = midLesson.map((c) => ({ ...c, completed: true }));

const renderToast = (props = {}, { locale = 'en', messages = en } = {}) =>
    render(
        <IntlProvider locale={locale} messages={messages}>
            <LessonCompletedToast
                challengeId="b"
                challenges={midLesson}
                courseName={courseName}
                lessonName={lessonName}
                lessonNumber={1}
                onClose={jest.fn()}
                onNextChallenge={jest.fn()}
                {...props}
            />
        </IntlProvider>,
    );

const dotStates = (getByTestId) =>
    Array.from(getByTestId('lesson-completed-toast-dots').children).map((d) => [
        d.dataset.completed,
        d.dataset.current,
    ]);

describe('LessonCompletedToast', () => {
    describe('a challenge is done (the lesson goes on)', () => {
        test('shows "You did it!", the dots and how many are left, without the challenge name', () => {
            const { getByTestId, queryByTestId } = renderToast();
            const toast = getByTestId('lesson-completed-toast');
            expect(toast).toHaveAttribute('data-action', 'next');
            expect(toast).toHaveAttribute('data-challenge-id', 'b');
            expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('You did it!');
            expect(getByTestId('lesson-completed-toast-remaining')).toHaveTextContent('2 more in this lesson');
            expect(queryByTestId('lesson-completed-toast-detail')).not.toBeInTheDocument();
            expect(queryByTestId('lesson-completed-toast-challenge')).not.toBeInTheDocument();
            expect(dotStates(getByTestId)).toEqual([
                ['true', 'false'],
                ['true', 'true'],
                ['false', 'false'],
                ['false', 'false'],
            ]);
        });

        test('"Next challenge" calls onNextChallenge and "Keep looking" calls onClose', () => {
            const onNextChallenge = jest.fn();
            const onClose = jest.fn();
            const { getByTestId } = renderToast({ onNextChallenge, onClose });
            const next = getByTestId('lesson-completed-toast-next');
            expect(next).toHaveTextContent('Next challenge');
            expect(next).toHaveAttribute('data-action', 'next');
            fireEvent.click(next);
            expect(onNextChallenge).toHaveBeenCalledTimes(1);
            const close = getByTestId('lesson-completed-toast-close');
            expect(close).toHaveTextContent('Keep looking');
            fireEvent.click(close);
            expect(onClose).toHaveBeenCalledTimes(1);
        });

        test('uses the Japanese strings', () => {
            const { getByTestId } = renderToast({}, { locale: 'ja', messages: ja });
            expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('できた！');
            expect(getByTestId('lesson-completed-toast-remaining')).toHaveTextContent('このレッスンは、あと 2 こ');
            expect(getByTestId('lesson-completed-toast-next')).toHaveTextContent('次のチャレンジへ');
            expect(getByTestId('lesson-completed-toast-close')).toHaveTextContent('もう少し見る');
        });

        test('uses the hiragana strings', () => {
            const { getByTestId } = renderToast({}, { locale: 'ja-Hira', messages: jaHira });
            expect(getByTestId('lesson-completed-toast-next')).toHaveTextContent('つぎのチャレンジへ');
            expect(getByTestId('lesson-completed-toast-close')).toHaveTextContent('もうすこしみる');
        });
    });

    describe('every challenge of the lesson is done and another lesson is left', () => {
        const props = { action: 'otherLessons', challenges: allDone, challengeId: 'd', lessonNumber: 2 };

        test('shows the lesson title, all dots filled and the lesson line', () => {
            const { getByTestId, queryByTestId } = renderToast(props);
            expect(getByTestId('lesson-completed-toast')).toHaveAttribute('data-action', 'otherLessons');
            expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Lesson 2 complete!');
            expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent(
                `You finished all 4 challenges of "Let's Move".`,
            );
            expect(queryByTestId('lesson-completed-toast-remaining')).not.toBeInTheDocument();
            expect(dotStates(getByTestId).every(([completed]) => completed === 'true')).toBe(true);
            const next = getByTestId('lesson-completed-toast-next');
            expect(next).toHaveTextContent('Next lesson');
            expect(next).toHaveAttribute('data-action', 'otherLessons');
        });

        test('uses the Japanese strings', () => {
            const { getByTestId } = renderToast(props, { locale: 'ja', messages: ja });
            expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('レッスン 2 ぜんぶできた！');
            expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent(
                '「うごかしてみよう」の 4 こ、全部できました',
            );
            expect(getByTestId('lesson-completed-toast-next')).toHaveTextContent('次のレッスンへ');
        });

        test('uses the hiragana strings', () => {
            const { getByTestId } = renderToast(props, { locale: 'ja-Hira', messages: jaHira });
            expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent('の 4 こ、ぜんぶできました');
            expect(getByTestId('lesson-completed-toast-next')).toHaveTextContent('つぎのレッスンへ');
        });
    });

    // テーマを選ぶレッスン（「チャットをつくろう」のレッスン 5・checkCount 1）は 1 つで ✓。「全部」とは言わない（#1645）
    describe('a lesson that needs only some of its challenges is done', () => {
        const props = { action: 'library', challenges: midLesson, challengeId: 'b', lessonNumber: 5 };

        test('says how many are done instead of "all"', () => {
            const { getByTestId, queryByTestId } = renderToast(props);
            expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Lesson 5 cleared!');
            expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent(
                `You finished 2 of the challenges of "Let's Move". That is enough for this lesson.`,
            );
            expect(queryByTestId('lesson-completed-toast-remaining')).not.toBeInTheDocument();
        });

        test('uses the Japanese strings', () => {
            const { getByTestId } = renderToast(props, { locale: 'ja', messages: ja });
            expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('レッスン 5 クリア！');
            expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent(
                '「うごかしてみよう」は 2 こできました。このレッスンはこれでクリア',
            );
        });

        test('uses the hiragana strings', () => {
            const { getByTestId } = renderToast(props, { locale: 'ja-Hira', messages: jaHira });
            expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent(
                'は 2 こ できました。この レッスンは これで クリア',
            );
        });
    });

    describe('every challenge of the lesson is done and no lesson is left', () => {
        const props = {
            action: 'library',
            challenges: allDone,
            challengeId: 'd',
            courseCompleted: true,
            lessonNumber: 3,
        };

        test('shows the course line and "Go to the lessons"', () => {
            const { getByTestId } = renderToast(props);
            expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Lesson 3 complete!');
            expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent(
                'That was every lesson in "Programmer from Today".',
            );
            const next = getByTestId('lesson-completed-toast-next');
            expect(next).toHaveTextContent('Go to the lessons');
            expect(next).toHaveAttribute('data-action', 'library');
        });

        test('uses the Japanese strings', () => {
            const { getByTestId } = renderToast(props, { locale: 'ja', messages: ja });
            expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent(
                '「きょうからプログラマー」のレッスンは、これで全部です',
            );
            expect(getByTestId('lesson-completed-toast-next')).toHaveTextContent('レッスン表へ');
        });

        test('uses the hiragana strings', () => {
            const { getByTestId } = renderToast(props, { locale: 'ja-Hira', messages: jaHira });
            expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent('のレッスンは、これでぜんぶです');
            expect(getByTestId('lesson-completed-toast-next')).toHaveTextContent('レッスンひょうへ');
        });
    });

    test('a skipped earlier lesson: "no lesson left after this" does not say the course is all done', () => {
        const { getByTestId } = renderToast({
            action: 'library',
            challenges: allDone,
            challengeId: 'd',
            courseCompleted: false,
            lessonNumber: 3,
        });
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Lesson 3 complete!');
        expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent(
            'You finished all 4 challenges of "Let\'s Move".',
        );
        expect(getByTestId('lesson-completed-toast-next')).toHaveTextContent('Go to the lessons');
    });

    test('a lesson of 1 challenge does not say "all 1 challenges" (#4279)', () => {
        const props = { action: 'otherLessons', challenges: [{ id: 'a', completed: true }], challengeId: 'a' };
        const { getByTestId } = renderToast(props);
        expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent(
            'You finished the challenge of "Let\'s Move".',
        );
        expect(getByTestId('lesson-completed-toast-detail')).not.toHaveTextContent('all 1 challenges');
        const ja1 = renderToast(props, { locale: 'ja', messages: ja });
        expect(ja1.getAllByTestId('lesson-completed-toast-detail')[1]).toHaveTextContent(
            '「うごかしてみよう」の 1 こ、全部できました',
        );
    });

    test('omits the next button without onNextChallenge but keeps "Keep looking"', () => {
        const { getByTestId, queryByTestId } = renderToast({ onNextChallenge: undefined });
        expect(queryByTestId('lesson-completed-toast-next')).not.toBeInTheDocument();
        expect(getByTestId('lesson-completed-toast-close')).toBeInTheDocument();
    });
});

describe('LessonCompletedToast: assignment cleared (#1599)', () => {
    const assignmentChallenges = [
        { id: 'a', completed: true, required: true },
        { id: 'b', completed: true, required: false },
    ];

    test('shows "Assignment cleared!" before "Lesson n complete!", with the assignment dots and ★', () => {
        const { getByTestId } = renderToast(
            { action: 'otherLessons', assignmentCleared: true, assignmentChallenges, assignmentName: 'Week 1' },
            { locale: 'ja', messages: ja },
        );
        expect(getByTestId('lesson-completed-toast')).toHaveAttribute('data-assignment-cleared', 'true');
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('課題クリア！');
        expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent('「Week 1」の条件を満たしました');
        const dots = getByTestId('lesson-completed-toast-dots').children;
        expect(dots).toHaveLength(2);
        expect(dots[0]).toHaveTextContent('★');
        // no work to submit: the stage 1 button stays
        expect(getByTestId('lesson-completed-toast-next')).toHaveAttribute('data-action', 'otherLessons');
    });

    test('a work-submit assignment shows the guidance and "Submit assignment" as the main button', () => {
        const onSubmitAssignment = jest.fn();
        const { getByTestId, queryByTestId } = renderToast(
            { assignmentCleared: true, assignmentChallenges, onSubmitAssignment },
            { locale: 'ja-Hira', messages: jaHira },
        );
        expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent('じゆうに プログラムを つくろう');
        expect(queryByTestId('lesson-completed-toast-next')).toBeNull();
        fireEvent.click(getByTestId('lesson-completed-toast-submit'));
        expect(onSubmitAssignment).toHaveBeenCalled();
        expect(getByTestId('lesson-completed-toast-submit')).toHaveTextContent('かだいを ていしゅつする');
    });

    test('without assignmentCleared it is the usual toast', () => {
        const { getByTestId, queryByTestId } = renderToast({ assignmentChallenges, onSubmitAssignment: jest.fn() });
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('You did it!');
        expect(queryByTestId('lesson-completed-toast-submit')).toBeNull();
    });
});

// ふりかえりのクイズ（#1639）: 定義に quiz があるチャレンジは「できた！」の中に 3 択を出す
describe('LessonCompletedToast: reflection quiz (#1639)', () => {
    const quiz = {
        question: { id: 'test.quiz.question', defaultMessage: 'What is a protocol?' },
        choices: [
            { id: 'test.quiz.choice1', defaultMessage: 'A rule for talking' },
            { id: 'test.quiz.choice2', defaultMessage: 'A cable' },
            { id: 'test.quiz.choice3', defaultMessage: 'A sprite' },
        ],
        answer: 0,
        explanation: { id: 'test.quiz.explanation', defaultMessage: 'Both sides follow the same rule.' },
    };

    test('without quiz there is no quiz', () => {
        const { queryByTestId } = renderToast();
        expect(queryByTestId('lesson-quiz')).toBeNull();
    });

    test.each([
        ['You did it!', {}],
        ['Lesson 1 complete!', { action: 'otherLessons', challenges: allDone }],
        ['Assignment cleared!', { assignmentCleared: true, assignmentChallenges: allDone }],
    ])('shows the quiz in "%s", and the buttons stay without answering', (title, props) => {
        const onNextChallenge = jest.fn();
        const onClose = jest.fn();
        const { getByTestId, getAllByTestId } = renderToast({ quiz, onClose, onNextChallenge, ...props });
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent(title);
        // 選んでも閉じない・先へ進まない（FYI3）
        getAllByTestId('lesson-quiz-choice').forEach((choice) => fireEvent.click(choice));
        expect(onClose).not.toHaveBeenCalled();
        expect(onNextChallenge).not.toHaveBeenCalled();
        expect(getByTestId('lesson-completed-toast')).toBeInTheDocument();
        expect(getByTestId('lesson-completed-toast')).toHaveAttribute('data-has-quiz', 'true');
        expect(getByTestId('lesson-quiz-question')).toHaveTextContent('What is a protocol?');
        // 答えなくても先へ進める（Q12）
        fireEvent.click(getByTestId('lesson-completed-toast-next'));
        expect(onNextChallenge).toHaveBeenCalledTimes(1);
    });

    test('the choice is reset when another challenge is done', () => {
        const { getAllByTestId, queryByTestId, rerender } = renderToast({ quiz });
        fireEvent.click(getAllByTestId('lesson-quiz-choice')[0]);
        expect(queryByTestId('lesson-quiz-result')).not.toBeNull();
        rerender(
            <IntlProvider locale="en" messages={en}>
                <LessonCompletedToast
                    challengeId="c"
                    challenges={midLesson}
                    onClose={jest.fn()}
                    onNextChallenge={jest.fn()}
                    quiz={quiz}
                />
            </IntlProvider>,
        );
        expect(queryByTestId('lesson-quiz-result')).toBeNull();
    });
});

describe('LessonCompletedToast: skip the rest of lesson 0 after a perfect "where is it?" quiz', () => {
    const skipProps = (props = {}) => ({
        lessonNumber: 0,
        skipLesson: { lessonNumber: 1 },
        onSkipLesson: jest.fn(),
        ...props,
    });

    test('offers "Go to lesson 1" next to "Keep going with lesson 0"', () => {
        const onNextChallenge = jest.fn();
        const props = skipProps({ onNextChallenge });
        const { getByTestId } = renderToast(props);
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('You did it!');
        expect(getByTestId('lesson-completed-toast-skip-detail')).toHaveTextContent('go on to lesson 1');
        expect(getByTestId('lesson-completed-toast-next')).toHaveTextContent('Keep going with lesson 0');
        expect(getByTestId('lesson-completed-toast-skip')).toHaveTextContent('Go to lesson 1');
        fireEvent.click(getByTestId('lesson-completed-toast-skip'));
        expect(props.onSkipLesson).toHaveBeenCalled();
        expect(onNextChallenge).not.toHaveBeenCalled();
        fireEvent.click(getByTestId('lesson-completed-toast-next'));
        expect(onNextChallenge).toHaveBeenCalled();
        expect(getByTestId('lesson-completed-toast-close')).toBeInTheDocument();
    });

    test('uses the Japanese and the hiragana strings', () => {
        const { getByTestId, unmount } = renderToast(skipProps(), { locale: 'ja', messages: ja });
        expect(getByTestId('lesson-completed-toast-next')).toHaveTextContent('続けてレッスン 0 をやる');
        expect(getByTestId('lesson-completed-toast-skip')).toHaveTextContent('レッスン 1 へ進む');
        expect(getByTestId('lesson-completed-toast-skip-detail')).toHaveTextContent('全問正解');
        unmount();
        const hira = renderToast(skipProps(), { locale: 'ja-Hira', messages: jaHira });
        expect(hira.getByTestId('lesson-completed-toast-next')).toHaveTextContent('つづけて レッスン 0 を やる');
        expect(hira.getByTestId('lesson-completed-toast-skip')).toHaveTextContent('レッスン 1 へ すすむ');
        expect(hira.getByTestId('lesson-completed-toast-skip-detail').textContent).not.toMatch(/\p{sc=Han}/u);
    });

    test('is not offered without skipLesson, nor when the lesson is done or the assignment is cleared', () => {
        const none = renderToast({ lessonNumber: 0 });
        expect(none.queryByTestId('lesson-completed-toast-skip')).not.toBeInTheDocument();
        expect(none.getByTestId('lesson-completed-toast-next')).toHaveTextContent('Next challenge');
        none.unmount();
        const lessonDone = renderToast(skipProps({ action: 'otherLessons', challenges: allDone }));
        expect(lessonDone.queryByTestId('lesson-completed-toast-skip')).not.toBeInTheDocument();
        lessonDone.unmount();
        const cleared = renderToast(skipProps({ assignmentCleared: true }));
        expect(cleared.queryByTestId('lesson-completed-toast-skip')).not.toBeInTheDocument();
        expect(cleared.queryByTestId('lesson-completed-toast-skip-detail')).not.toBeInTheDocument();
    });
});

// じゅんびチェックの結果（#2299）
describe('LessonCompletedToast: the readiness check result', () => {
    const recommended = [
        {
            id: 'blocks-l1-count',
            name: { id: 'x.count', defaultMessage: 'Count' },
            courseName: { id: 'x.course', defaultMessage: 'Programmer from Today' },
            lessonNumber: 3,
            number: 1,
        },
    ];

    test('all right shows "Ready to go!" and no recommendation', () => {
        const { getByTestId, queryByTestId } = renderToast({
            readiness: { allCorrect: true, correctCount: 4, total: 4, recommended: [] },
            onOpenRecommended: jest.fn(),
        });
        expect(getByTestId('lesson-readiness-result')).toHaveAttribute('data-all-correct', 'true');
        expect(getByTestId('lesson-readiness-result-ok')).toHaveTextContent('Ready to go!');
        expect(queryByTestId('lesson-readiness-recommended')).not.toBeInTheDocument();
    });

    test('a miss shows the score and the recommended challenges that open on click', () => {
        const onOpenRecommended = jest.fn();
        const { getByTestId, getAllByTestId, queryByTestId } = renderToast({
            readiness: { allCorrect: false, correctCount: 3, total: 4, recommended },
            onOpenRecommended,
        });
        expect(queryByTestId('lesson-readiness-result-ok')).not.toBeInTheDocument();
        expect(getByTestId('lesson-readiness-result-score')).toHaveTextContent('3 of 4 right');
        const buttons = getAllByTestId('lesson-readiness-recommended');
        expect(buttons).toHaveLength(1);
        expect(buttons[0]).toHaveTextContent('Count');
        expect(buttons[0]).toHaveTextContent('Programmer from Today 3-1');
        fireEvent.click(buttons[0]);
        expect(onOpenRecommended).toHaveBeenCalledWith('blocks-l1-count');
    });

    // じゅんびチェックのレッスン（レッスン 0 の 1 こ）を終えた「できた！」（#4006）
    const readinessDone = (readiness, props = {}) =>
        renderToast({
            action: 'otherLessons',
            challengeId: 'r',
            challenges: [{ id: 'r', completed: true }],
            lessonNumber: 0,
            readiness,
            onOpenRecommended: jest.fn(),
            ...props,
        });

    test.each([
        [0, 4],
        [1, 4],
        [3, 4],
    ])('%i of %i right: no "complete!" and no trophy, the score is the main', (correctCount, total) => {
        const { getByTestId, queryByTestId } = readinessDone({ allCorrect: false, correctCount, total, recommended });
        const toast = getByTestId('lesson-completed-toast');
        expect(toast).toHaveAttribute('data-readiness-missed', 'true');
        expect(toast).toHaveAttribute('data-lesson-done', 'false');
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Readiness check done');
        expect(toast).not.toHaveTextContent('🏆');
        expect(toast).not.toHaveTextContent('complete!');
        expect(queryByTestId('lesson-completed-toast-detail')).not.toBeInTheDocument();
        expect(queryByTestId('lesson-completed-toast-remaining')).not.toBeInTheDocument();
        expect(getByTestId('lesson-readiness-result-score')).toHaveTextContent(`${correctCount} of ${total} right`);
    });

    // 説明の行の無い丸が 1 つだけ残ると「できた」の印に見えるので、まちがえたときは丸の行を出さない（#4280）
    test.each([
        [0, 4],
        [1, 4],
        [3, 4],
    ])('%i of %i right: no progress dots under the title', (correctCount, total) => {
        const { getByTestId, queryByTestId } = readinessDone({ allCorrect: false, correctCount, total, recommended });
        expect(queryByTestId('lesson-completed-toast-dots')).not.toBeInTheDocument();
        expect(queryByTestId('lesson-completed-toast-dot')).not.toBeInTheDocument();
        // 丸の行ごと出さない（中の無い行で題の下に余白だけが残らない）
        expect(getByTestId('lesson-completed-toast-title').nextElementSibling).not.toBeEmptyDOMElement();
    });

    // 1300×600 でまちがいが多いと帯が画面の下まで伸びる。ボタンの行を帯の下に固定し、中身だけをスクロールする（#4278）
    test.each([
        [0, 4],
        [1, 4],
    ])('%i of %i right: the buttons are pinned to the bottom of the toast', (correctCount, total) => {
        const { getByTestId } = readinessDone({ allCorrect: false, correctCount, total, recommended });
        const actions = getByTestId('lesson-completed-toast-actions');
        expect(actions).toHaveAttribute('data-pinned', 'true');
        expect(actions).toContainElement(getByTestId('lesson-completed-toast-next'));
        expect(actions).toContainElement(getByTestId('lesson-completed-toast-close'));
    });

    test('a toast without a quiz or a readiness check does not pin the buttons', () => {
        const { getByTestId } = renderToast({ action: 'next' });
        expect(getByTestId('lesson-completed-toast-actions')).toHaveAttribute('data-pinned', 'false');
    });

    test('the pinned buttons stay at the bottom of the scrolling toast (CSS)', () => {
        const css = fs.readFileSync(
            path.join(__dirname, '../../../src/components/lesson-completed-toast/lesson-completed-toast.css'),
            'utf8',
        );
        const rule = css.match(/\.with-quiz \.actions\s*\{([^}]*)\}/);
        expect(rule).not.toBeNull();
        expect(rule[1]).toMatch(/position:\s*sticky/);
        expect(rule[1]).toMatch(/bottom:/);
        expect(rule[1]).toMatch(/background-color:/);
    });

    // Tab のフォーカスが、固定したボタンの行の後ろに隠れない（#4730）。jsdom はスクロールを測れないので CSS を確かめる
    test('the scrolling toast keeps the height of the pinned buttons free for the focus (CSS)', () => {
        const css = fs.readFileSync(
            path.join(__dirname, '../../../src/components/lesson-completed-toast/lesson-completed-toast.css'),
            'utf8',
        );
        const rule = css.match(/\n\.with-quiz\s*\{([^}]*)\}/);
        expect(rule).not.toBeNull();
        const padding = rule[1].match(/scroll-padding-bottom:\s*calc\(([^;]*)\);/);
        expect(padding).not.toBeNull();
        // 行の高さ = 行の上の余白 + ボタンの高さ + 帯の下の padding。行と同じ変数から作る
        const actions = css.match(/\.with-quiz \.actions\s*\{([^}]*)\}/)[1];
        const buttons = css.match(/\n\.next,\s*\.close\s*\{([^}]*)\}/)[1];
        expect(actions).toMatch(/padding:\s*var\(--toast-actions-gap\) 0 var\(--toast-padding-bottom\)/);
        expect(buttons).toMatch(/min-height:\s*var\(--toast-button-height\)/);
        expect(padding[1]).toContain('var(--toast-actions-gap)');
        expect(padding[1]).toContain('var(--toast-button-height)');
        expect(padding[1]).toContain('var(--toast-padding-bottom)');
    });

    test('all right keeps "Lesson 0 complete!" with the trophy', () => {
        const { getByTestId } = readinessDone({ allCorrect: true, correctCount: 4, total: 4, recommended: [] });
        const toast = getByTestId('lesson-completed-toast');
        expect(toast).toHaveAttribute('data-readiness-missed', 'false');
        expect(toast).toHaveAttribute('data-lesson-done', 'true');
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Lesson 0 complete!');
        expect(toast).toHaveTextContent('🏆');
        expect(getByTestId('lesson-completed-toast-detail')).toBeInTheDocument();
        const dots = getByTestId('lesson-completed-toast-dots').children;
        expect(dots).toHaveLength(1);
        expect(dots[0]).toHaveAttribute('data-completed', 'true');
    });

    test('a cleared assignment still wins over a missed readiness check', () => {
        const { getByTestId } = readinessDone(
            { allCorrect: false, correctCount: 1, total: 4, recommended },
            { assignmentCleared: true },
        );
        expect(getByTestId('lesson-completed-toast')).toHaveAttribute('data-readiness-missed', 'false');
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Assignment cleared!');
    });

    test('the "readiness check done" title is in ja, ja-Hira and en', () => {
        expect(ja['gui.lessons.readiness.doneTitle']).toBe('じゅんびチェック おわり');
        expect(jaHira['gui.lessons.readiness.doneTitle']).toBe('じゅんびチェック おわり');
        expect(en['gui.lessons.readiness.doneTitle']).toBe('Readiness check done');
    });

    test('no readiness, no result', () => {
        const { queryByTestId } = renderToast();
        expect(queryByTestId('lesson-readiness-result')).not.toBeInTheDocument();
    });

    test('the words are in ja and ja-Hira (no kanji)', () => {
        expect(ja['gui.lessons.readiness.ok']).toBe('じゅんび OK！');
        expect(ja['gui.lessons.readiness.recommended']).toBe('おすすめ');
        Object.keys(jaHira)
            .filter((id) => id.startsWith('gui.lessons.readiness.'))
            .forEach((id) => {
                expect(typeof ja[id]).toBe('string');
                expect(typeof en[id]).toBe('string');
                expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
            });
    });

    // 練習用の基板のパネルにかぶらないよう、コンテナが測った場所に置く（#2672）
    test('is placed at the given place when placement is set', () => {
        const { getByTestId } = renderToast({ placement: { left: 286, maxWidth: 524 } });
        const toast = getByTestId('lesson-completed-toast');
        expect(toast.style.left).toBe('286px');
        expect(toast.style.maxWidth).toBe('524px');
    });

    test('keeps the default place without placement', () => {
        const { getByTestId } = renderToast();
        expect(getByTestId('lesson-completed-toast').getAttribute('style')).toBeNull();
    });
});

// 必須と発展（#2793）: 発展（`advanced`）は「あと n つ」と「全部できた」に数えない
describe('LessonCompletedToast: required and advanced challenges (#2793)', () => {
    // 3 つが必須、2 つが発展
    const five = (doneIds) =>
        ['r1', 'r2', 'r3', 'a1', 'a2'].map((id) => ({
            id,
            completed: doneIds.includes(id),
            advanced: id.startsWith('a'),
        }));

    test('counts only the required ones left while the lesson goes on, and draws the advanced dots apart', () => {
        const { getByTestId, queryByTestId } = renderToast({ challengeId: 'r1', challenges: five(['r1']) });
        expect(getByTestId('lesson-completed-toast-remaining')).toHaveTextContent('2 more in this lesson');
        expect(queryByTestId('lesson-completed-toast-advanced')).not.toBeInTheDocument();
        expect(
            Array.from(getByTestId('lesson-completed-toast-dots').children).map((d) => d.dataset.advanced),
        ).toEqual(['false', 'false', 'false', 'true', 'true']);
    });

    test('when only the required ones are done, clears the lesson and invites to the advanced ones', () => {
        const { getByTestId } = renderToast({
            action: 'otherLessons',
            challengeId: 'r3',
            challenges: five(['r1', 'r2', 'r3']),
        });
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Lesson 1 cleared!');
        expect(getByTestId('lesson-completed-toast-detail')).toHaveTextContent(
            `You finished 3 of the challenges of "Let's Move". That is enough for this lesson.`,
        );
        const line = getByTestId('lesson-completed-toast-advanced');
        expect(line).toHaveAttribute('data-all-done', 'false');
        expect(line).toHaveTextContent('☆ You can also try the 2 advanced challenges.');
    });

    test('when the advanced ones are done too, praises it in another way', () => {
        const { getByTestId } = renderToast({
            action: 'library',
            challengeId: 'a2',
            challenges: five(['r1', 'r2', 'r3', 'a1', 'a2']),
        });
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Lesson 1: advanced ones done too!');
        const line = getByTestId('lesson-completed-toast-advanced');
        expect(line).toHaveAttribute('data-all-done', 'true');
        expect(line).toHaveTextContent('☆ You did the 2 advanced challenges too. Amazing!');
    });

    test('does not say "all done" while some required ones are left (a lesson with checkCount)', () => {
        const { getByTestId } = renderToast({
            action: 'otherLessons',
            challengeId: 'a2',
            challenges: five(['r1', 'a1', 'a2']),
        });
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Lesson 1 cleared!');
        expect(getByTestId('lesson-completed-toast-advanced')).toHaveAttribute('data-all-done', 'true');
    });

    test('a lesson without advanced challenges has no advanced line (the current courses)', () => {
        const { getByTestId, queryByTestId } = renderToast({ action: 'otherLessons', challenges: allDone });
        expect(getByTestId('lesson-completed-toast-title')).toHaveTextContent('Lesson 1 complete!');
        expect(queryByTestId('lesson-completed-toast-advanced')).not.toBeInTheDocument();
    });

    test('uses the Japanese and the hiragana strings', () => {
        const props = { action: 'otherLessons', challengeId: 'r3', challenges: five(['r1', 'r2', 'r3']) };
        const { getByTestId, unmount } = renderToast(props, { locale: 'ja', messages: ja });
        expect(getByTestId('lesson-completed-toast-advanced')).toHaveTextContent('☆ 発展の 2 こにも挑戦できます');
        unmount();
        const hira = renderToast(
            { ...props, action: 'library', challenges: five(['r1', 'r2', 'r3', 'a1', 'a2']) },
            { locale: 'ja-Hira', messages: jaHira },
        );
        expect(hira.getByTestId('lesson-completed-toast-title')).toHaveTextContent(
            'レッスン 1 はってんまで ぜんぶできた！',
        );
        expect(hira.getByTestId('lesson-completed-toast-advanced')).toHaveTextContent(
            '☆ はってんの 2 こも できました。すごい！',
        );
    });

    describe('related materials (#2795)', () => {
        const materials = [
            {
                id: 'worksheet-d3-control',
                kind: 'worksheet',
                url: 'https://smalruby.app/assignments/',
                title: { id: 'gui.lessons.material.worksheet-d3-control.title', defaultMessage: 'x' },
                note: { id: 'gui.lessons.material.worksheet-d3-control.note', defaultMessage: 'y' },
            },
        ];

        test('not while the lesson goes on', () => {
            const { queryByTestId } = renderToast({ materials });
            expect(queryByTestId('lesson-materials')).toBeNull();
        });

        test('shown when the required ones of the lesson are done, and opening one is told', () => {
            const onOpenMaterial = jest.fn();
            const { getByTestId } = renderToast({
                action: 'library',
                challenges: allDone,
                materials,
                onOpenMaterial,
            });
            expect(getByTestId('lesson-materials')).toBeInTheDocument();
            // 幅が狭いので短い文言の形（「…」で切らない・#3292）
            expect(getByTestId('lesson-materials')).toHaveAttribute('data-compact', 'true');
            fireEvent.click(getByTestId('lesson-materials-link'));
            expect(onOpenMaterial).toHaveBeenCalledWith('worksheet-d3-control');
        });

        test('shown on the assignment cleared toast too', () => {
            const { getByTestId } = renderToast({
                assignmentCleared: true,
                assignmentChallenges: allDone,
                materials,
            });
            expect(getByTestId('lesson-materials')).toBeInTheDocument();
        });
    });
});

// 見出しを語の途中（「ぜんぶでき / た！」）で折り返さない（#3309）。日本語の見出しは語のまとまりを空白で区切り、
// CSS の `word-break: keep-all` で空白の所だけで折り返す（jsdom は折り返しを測れないので、文言と CSS を確かめる）
describe('LessonCompletedToast: the title wraps only between word groups (#3309)', () => {
    test('the title keeps the word groups together', () => {
        const css = fs.readFileSync(
            path.join(__dirname, '../../../src/components/lesson-completed-toast/lesson-completed-toast.css'),
            'utf8',
        );
        const rule = css.match(/\n\.title\s*\{([^}]*)\}/);
        expect(rule).not.toBeNull();
        expect(rule[1]).toMatch(/word-break:\s*keep-all/);
        // 1 つのまとまりが枠より長いときだけ、はみ出さないように語の途中でも折り返す
        expect(rule[1]).toMatch(/overflow-wrap:\s*anywhere/);
    });

    test.each([
        ['ja', ja],
        ['ja-Hira', jaHira],
    ])('the %s titles put a space before "ぜんぶできた！"', (locale, messages) => {
        const { getByTestId } = renderToast(
            { action: 'otherLessons', challenges: allDone, challengeId: 'd', lessonNumber: 1 },
            { locale, messages },
        );
        expect(getByTestId('lesson-completed-toast-title').textContent).toMatch(/ ぜんぶできた！$/);
        for (const id of ['gui.lessons.completed.lessonTitle', 'gui.lessons.completed.lessonTitleAdvanced']) {
            expect(messages[id]).toMatch(/ ぜんぶできた！$/);
        }
    });
});

describe('LessonCompletedToast: the English lines agree with the number (#4757)', () => {
    // messages が無いときに出る defaultMessage も同じ文にする
    const sources = [
        ['the en messages', en],
        ['the default messages', {}],
    ];
    const challenge = (id, completed, advanced = false) => ({ id, completed, advanced });
    const renderLessonDone = (challenges, messages) =>
        renderToast({ action: 'otherLessons', challengeId: 'a', challenges }, { messages });
    let consoleError;

    beforeEach(() => {
        // messages が空だと、react-intl が「訳が無い」と console.error に出す
        consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    test.each(sources)('a lesson with one challenge does not say "all 1 challenges" (%s)', (_name, messages) => {
        const { getByTestId } = renderLessonDone([challenge('a', true)], messages);
        expect(getByTestId('lesson-completed-toast-detail').textContent).toMatch(
            /^You finished the challenge of "[^"]+"\.$/,
        );
    });

    test.each(sources)('a lesson with two or more challenges says "all n challenges" (%s)', (_name, messages) => {
        const two = renderLessonDone([challenge('a', true), challenge('b', true)], messages);
        expect(two.getByTestId('lesson-completed-toast-detail').textContent).toMatch(
            /^You finished all 2 challenges of "[^"]+"\.$/,
        );
        two.unmount();
        const four = renderLessonDone(allDone, messages);
        expect(four.getByTestId('lesson-completed-toast-detail').textContent).toMatch(
            /^You finished all 4 challenges of "[^"]+"\.$/,
        );
    });

    test.each(sources)('one advanced challenge is singular, left or done (%s)', (_name, messages) => {
        const left = renderLessonDone([challenge('a', true), challenge('b', false, true)], messages);
        expect(left.getByTestId('lesson-completed-toast-advanced').textContent).toBe(
            '☆ You can also try 1 advanced challenge.',
        );
        left.unmount();
        const done = renderLessonDone([challenge('a', true), challenge('b', true, true)], messages);
        expect(done.getByTestId('lesson-completed-toast-advanced').textContent).toBe(
            '☆ You did the advanced challenge too. Amazing!',
        );
    });
});

describe('LessonCompletedToast: the invitation to the high school course', () => {
    const props = {
        action: 'library',
        challenges: allDone,
        challengeId: 'd',
        courseCompleted: true,
        lessonNumber: 3,
    };

    test('is not shown unless the container asks for it', () => {
        const { queryByTestId } = renderToast(props, { locale: 'ja', messages: ja });
        expect(queryByTestId('lesson-completed-toast-high-school')).toBeNull();
    });

    test('is one line between the second line and the buttons, and the buttons stay as they are', () => {
        const onOpenHighSchool = jest.fn();
        const { getByTestId } = renderToast({ ...props, onOpenHighSchool }, { locale: 'ja', messages: ja });
        const line = getByTestId('lesson-completed-toast-high-school');
        expect(line).toHaveTextContent(
            'この続きは、高校の「情報」でも学べます。兄弟や先輩にも教えてあげよう。 見てみる',
        );
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        expect(getByTestId('lesson-completed-toast-detail').compareDocumentPosition(line) & follows).toBeTruthy();
        const actions = getByTestId('lesson-completed-toast-actions');
        expect(line.compareDocumentPosition(actions) & follows).toBeTruthy();
        expect(Array.from(actions.children).map((b) => b.textContent)).toEqual(['レッスン表へ', 'もう少し見る']);
        fireEvent.click(getByTestId('lesson-completed-toast-high-school-open'));
        expect(onOpenHighSchool).toHaveBeenCalledTimes(1);
    });

    test('uses the hiragana strings', () => {
        const { getByTestId } = renderToast(
            { ...props, onOpenHighSchool: jest.fn() },
            { locale: 'ja-Hira', messages: jaHira },
        );
        const text = getByTestId('lesson-completed-toast-high-school').textContent;
        expect(text).toContain('こうこうの「じょうほう」');
        expect(text).not.toMatch(/\p{Script=Han}/u);
    });

    const css = fs.readFileSync(
        path.resolve(__dirname, '../../../src/components/lesson-completed-toast/lesson-completed-toast.css'),
        'utf8',
    );

    test('does not widen the toast, so the buttons keep their horizontal place (CSS)', () => {
        const rule = css.match(/\.high-school \{([^}]*)\}/)[1];
        expect(rule).toMatch(/[^-]width: 0;/);
        expect(rule).toMatch(/min-width: 100%;/);
    });

    test('the link can be pressed in a height of 44px (CSS)', () => {
        const rule = css.match(/\.high-school-open::after \{([^}]*)\}/)[1];
        expect(rule).toMatch(/[^-]height: 44px;/);
    });

    test('the readiness result and the materials keep the same left edge (CSS)', () => {
        for (const name of ['readiness', 'materials']) {
            const rule = css.match(new RegExp(`\\.with-quiz\\.with-high-school \\.${name} \\{([^}]*)\\}`))[1];
            expect(rule).toMatch(/margin-left: var\(--quiz-margin-left, 0\);/);
        }
    });
});
