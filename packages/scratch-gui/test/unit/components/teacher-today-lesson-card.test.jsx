/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherTodayLessonCard from '../../../src/components/classroom-modal/teacher-today-lesson-card.jsx';
import enMessages from '../../../src/locales/en.js';
import jaHiraMessages from '../../../src/locales/ja-Hira.js';
import jaMessages from '../../../src/locales/ja.js';
import { teacherIntlOverride } from '../../../src/lib/classroom-teacher-intl.js';
import { TODAY_LESSON_REASON } from '../../../src/lib/classroom-today-lesson.js';
import useEscapeLayer from '../../../src/components/classroom-modal/use-escape-layer.js';
import TeacherEscapeScope, { pressEscape } from '../../helpers/teacher-escape-scope.jsx';

// 2026-12-14 の 8:40（利用者の時間帯）。
const NOW = new Date(2026, 11, 14, 8, 40).getTime();

// 先生の画面は、エディタが ja-Hira でも ja の文言で出す（ClassroomTeacherIntl・#3750）。
const HIRA_TEACHER_INTL = teacherIntlOverride({
    locale: 'ja-Hira',
    messagesByLocale: { ja: jaMessages, 'ja-Hira': jaHiraMessages },
});

const lesson = (id, over = {}) => ({
    classroomId: id,
    assignmentName: `第${id}時`,
    className: '技術',
    groupId: 'g1',
    joinCode: 'abc234',
    status: 'active',
    ...over,
});

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

/**
 * Stands for the class screen around the card: an open part that Escape would close.
 * @param {object} props - component props
 * @param {Function} props.onClose - closes the class screen
 * @param {React.ReactNode} props.children - the card
 * @returns {React.ReactElement} the class screen
 */
// eslint-disable-next-line react/prop-types
const ClassScreen = ({ onClose, children }) => {
    useEscapeLayer(true, onClose);
    return (
        <div>
            <p data-testid="outside">stream</p>
            {children}
        </div>
    );
};

const renderCard = (over = {}, onCloseClass = jest.fn(), intl = { locale: 'en' }) => {
    const second = lesson('2', { sortDate: '2026-12-15' });
    const props = {
        choices: [lesson('1', { sortDate: '2026-12-07', taught: true }), second],
        now: NOW,
        suggestion: {
            classroom: second,
            reason: TODAY_LESSON_REASON.NEXT_UNTAUGHT,
            previous: lesson('1', { sortDate: '2026-12-07' }),
        },
        studentToday: second,
        todayId: null,
        onChoose: jest.fn(),
        onDone: jest.fn(),
        onMakeTodayLesson: jest.fn().mockResolvedValue({ posted: null }),
        onOpen: jest.fn(),
        onShowFullscreen: jest.fn(),
        ...over,
    };
    const tree = (cardProps) => (
        <IntlProvider locale={intl.locale} messages={intl.messages}>
            <TeacherEscapeScope>
                <ClassScreen onClose={onCloseClass}>
                    <TeacherTodayLessonCard {...cardProps} />
                </ClassScreen>
            </TeacherEscapeScope>
        </IntlProvider>
    );
    const { rerender } = render(tree(props));
    return { ...props, rerenderWith: (more) => rerender(tree({ ...props, ...more })) };
};

describe('TeacherTodayLessonCard', () => {
    test('shows the suggested assignment, the reason and the last lesson', () => {
        renderCard();
        expect(byTestId('classroom-today-lesson-name')).toHaveTextContent('第2時');
        expect(byTestId('classroom-today-lesson-reason')).toHaveTextContent('Next to teach');
        expect(byTestId('classroom-today-lesson-reason')).toHaveTextContent('第1時');
        expect(byTestId('classroom-today-lesson-make')).toBeInTheDocument();
        expect(byTestId('classroom-today-lesson-fullscreen')).toBeInTheDocument();
    });

    test('keeps the reason on one line: the short last lesson, the full text in title, the link apart (#4100)', () => {
        renderCard();
        const reason = byTestId('classroom-today-lesson-reason');
        // 区切りは翻訳の文の中にある（英語に全角の「・」を混ぜない・R16）。前回は日付を先にし、名前が長くても日付を消さない（R8）。
        const full = 'Next to teach — Last time 12/7 第1時';
        expect(reason).toHaveTextContent(full);
        // 1 行で省略しても全文を読めるように、title に全文を入れる。
        expect(reason).toHaveAttribute('title', full);
        // ［ほかの課題にする］は省略する文の外に置き、単独で 2 行目に落ちないようにする。
        const choose = byTestId('classroom-today-lesson-choose');
        expect(reason).not.toContainElement(choose);
        expect(choose.parentElement).toBe(reason.parentElement);
    });

    // 狭い画面でも理由の句は切らず、後ろの「区切り + 前回」だけを省く（R16・#4349）。
    test('keeps the reason phrase whole and lets only the last lesson be cut (#4349)', () => {
        renderCard();
        const reason = byTestId('classroom-today-lesson-reason');
        const phrase = byTestId('classroom-today-lesson-reason-phrase');
        const previous = byTestId('classroom-today-lesson-reason-previous');
        expect(phrase.textContent).toBe('Next to teach');
        // 区切りは省く側に入れる（句の後ろに区切りだけが残らないように）。
        expect(previous.textContent).toBe(' — Last time 12/7 第1時');
        expect(reason).toContainElement(phrase);
        expect(reason).toContainElement(previous);
        expect(phrase).not.toContainElement(previous);
        expect(reason).toHaveAttribute('title', 'Next to teach — Last time 12/7 第1時');
    });

    test('keeps the phrase and the last lesson apart in Japanese too (#4349)', () => {
        renderCard({}, jest.fn(), { locale: 'ja', messages: jaMessages });
        expect(byTestId('classroom-today-lesson-reason-phrase').textContent).toBe('まだ授業をしていない最初の時間');
        expect(byTestId('classroom-today-lesson-reason-previous').textContent).toBe(' ・ 前回 12/7 第1時');
    });

    test('a reason without the last lesson is the phrase alone (#4349)', () => {
        const suggestion = { classroom: lesson('2'), reason: TODAY_LESSON_REASON.CHOSEN, previous: lesson('1') };
        renderCard({ suggestion });
        expect(byTestId('classroom-today-lesson-reason-phrase').textContent).toBe('You chose this');
        expect(byTestId('classroom-today-lesson-reason-previous')).not.toBeInTheDocument();
    });

    test('the reason line uses the separator of the language (R16)', () => {
        renderCard({}, jest.fn(), { locale: 'ja', messages: jaMessages });
        expect(byTestId('classroom-today-lesson-reason')).toHaveTextContent(
            'まだ授業をしていない最初の時間 ・ 前回 12/7 第1時',
        );
    });

    test('the reason line is in kanji when the editor is ja-Hira, like the other teacher screens (#3750)', () => {
        renderCard({}, jest.fn(), HIRA_TEACHER_INTL);
        expect(byTestId('classroom-today-lesson-reason')).toHaveTextContent(
            'まだ授業をしていない最初の時間 ・ 前回 12/7 第1時',
        );
    });

    // 英語は理由の欄が狭い（ボタンの言葉が長い）ので、844×390 でも切れない短い句にする（R16・#4334）。
    // 日本語の文は、844×390 の欄に収まるものは変えない。
    const SHORT_REASONS = [
        [TODAY_LESSON_REASON.NEXT_UNTAUGHT, 'Next to teach', 'まだ授業をしていない最初の時間'],
        [TODAY_LESSON_REASON.YESTERDAY_UNTAUGHT, 'No one yesterday', '昨日は生徒0人（授業なし）'],
        [TODAY_LESSON_REASON.UNDECIDED_FIRST, 'Earliest undated', '授業日が未定の最初の時間'],
        // 「です。」を付けると、日本語の 844×390 で句の終わりが切れる（#4821）。
        [TODAY_LESSON_REASON.CONTINUE_LAST, 'Continue last time', '前回のつづき（最後に授業をした課題）'],
        // #4334 で替えていなかった句も、844×390 の欄に収まる長さにする（#4349）。
        [TODAY_LESSON_REASON.PINNED, 'Pinned for today', '📌 で決めた今日の課題です。'],
        [TODAY_LESSON_REASON.CHOSEN, 'You chose this', '選んだ課題です。'],
        [TODAY_LESSON_REASON.TODAY, 'Lesson date today', '授業日が今日の課題です。'],
    ];
    test.each(SHORT_REASONS)('the reason %s is a short phrase in English (#4334)', (reason, en, ja) => {
        const suggestion = { classroom: lesson('2', { sortDate: '2026-12-15' }), reason, previous: null };
        const cases = [
            [enMessages, 'en', en],
            [undefined, 'en', en],
            [jaMessages, 'ja', ja],
        ];
        for (const [messages, locale, text] of cases) {
            const { unmount } = render(
                <IntlProvider locale={locale} messages={messages}>
                    <TeacherTodayLessonCard
                        choices={[suggestion.classroom]}
                        now={NOW}
                        suggestion={suggestion}
                        todayId={null}
                        onChoose={jest.fn()}
                        onDone={jest.fn()}
                        onOpen={jest.fn()}
                        onShowFullscreen={jest.fn()}
                    />
                </IntlProvider>,
            );
            expect(byTestId('classroom-today-lesson-reason').textContent).toBe(text);
            unmount();
        }
    });

    test('renders nothing without a suggestion', () => {
        renderCard({ suggestion: null, choices: [] });
        expect(byTestId('classroom-today-lesson')).not.toBeInTheDocument();
    });

    test('[Choose another] lists the assignments and picks one', () => {
        const props = renderCard();
        fireEvent.click(byTestId('classroom-today-lesson-choose'));
        fireEvent.click(byTestId('classroom-today-lesson-choice-1'));
        expect(props.onChoose).toHaveBeenCalledWith('1');
        expect(byTestId('classroom-today-lesson-choices')).not.toBeInTheDocument();
    });

    test('Escape closes only the list and puts the focus back on [Choose another] (#4098)', () => {
        const onCloseClass = jest.fn();
        renderCard({}, onCloseClass);
        fireEvent.click(byTestId('classroom-today-lesson-choose'));
        byTestId('classroom-today-lesson-choice-1').focus();
        pressEscape(fireEvent);
        expect(byTestId('classroom-today-lesson-choices')).not.toBeInTheDocument();
        expect(onCloseClass).not.toHaveBeenCalled();
        expect(byTestId('classroom-today-lesson-choose')).toHaveFocus();
    });

    test('a click outside the list closes it; a click in it does not (#4098)', () => {
        const props = renderCard();
        fireEvent.click(byTestId('classroom-today-lesson-choose'));
        fireEvent.mouseDown(byTestId('classroom-today-lesson-choices'));
        expect(byTestId('classroom-today-lesson-choices')).toBeInTheDocument();
        fireEvent.mouseDown(byTestId('outside'));
        expect(byTestId('classroom-today-lesson-choices')).not.toBeInTheDocument();
        expect(props.onChoose).not.toHaveBeenCalled();
        fireEvent.click(byTestId('classroom-today-lesson-choose'));
        fireEvent.mouseDown(byTestId('classroom-today-lesson-make'));
        expect(byTestId('classroom-today-lesson-choices')).not.toBeInTheDocument();
    });

    test('Escape closes the class screen once the card has nothing to show (#4098 review)', () => {
        const onCloseClass = jest.fn();
        const card = renderCard({}, onCloseClass);
        fireEvent.click(byTestId('classroom-today-lesson-choose'));
        card.rerenderWith({ suggestion: null, choices: [] });
        expect(byTestId('classroom-today-lesson')).not.toBeInTheDocument();
        pressEscape(fireEvent);
        expect(onCloseClass).toHaveBeenCalledTimes(1);
    });

    test('pressing [Close the list] closes it', () => {
        renderCard();
        const toggle = byTestId('classroom-today-lesson-choose');
        fireEvent.mouseDown(toggle);
        fireEvent.click(toggle);
        expect(byTestId('classroom-today-lesson-choices')).toBeInTheDocument();
        fireEvent.mouseDown(toggle);
        fireEvent.click(toggle);
        expect(byTestId('classroom-today-lesson-choices')).not.toBeInTheDocument();
    });

    test('the dialog says the date changes; a Microsoft teacher sees no Google Classroom words', async () => {
        const props = renderCard();
        fireEvent.click(byTestId('classroom-today-lesson-make'));
        const dialog = byTestId('classroom-today-lesson-dialog');
        expect(byTestId('classroom-today-lesson-date-change')).toHaveTextContent('12/15');
        expect(byTestId('classroom-today-lesson-date-change')).toHaveTextContent('12/14');
        expect(dialog).not.toHaveTextContent('Google Classroom');
        expect(byTestId('classroom-today-lesson-post')).not.toBeInTheDocument();
        await act(async () => {
            fireEvent.click(byTestId('classroom-today-lesson-confirm'));
        });
        expect(props.onMakeTodayLesson).toHaveBeenCalledWith(props.suggestion.classroom, { postToGoogle: false });
        expect(props.onChoose).toHaveBeenCalledWith(null);
        expect(props.onDone).toHaveBeenCalledWith(expect.stringContaining('第2時'));
        expect(byTestId('classroom-today-lesson-dialog')).not.toBeInTheDocument();
    });

    test('a Google teacher: posting is checked at first and can be unchecked', async () => {
        const props = renderCard({ canPostToGoogle: true, showGoogleWords: true });
        fireEvent.click(byTestId('classroom-today-lesson-make'));
        expect(byTestId('classroom-today-lesson-post')).toBeChecked();
        await act(async () => {
            fireEvent.click(byTestId('classroom-today-lesson-confirm'));
        });
        expect(props.onMakeTodayLesson).toHaveBeenCalledWith(props.suggestion.classroom, { postToGoogle: true });

        fireEvent.click(byTestId('classroom-today-lesson-make'));
        fireEvent.click(byTestId('classroom-today-lesson-post'));
        await act(async () => {
            fireEvent.click(byTestId('classroom-today-lesson-confirm'));
        });
        expect(props.onMakeTodayLesson).toHaveBeenLastCalledWith(props.suggestion.classroom, {
            postToGoogle: false,
        });
    });

    test('a Google teacher: an assignment posted already says so and is not posted again', async () => {
        const posted = lesson('2', { sortDate: '2026-12-15', googlePostedAt: '2026-12-13T00:00:00Z' });
        const props = renderCard({
            canPostToGoogle: true,
            showGoogleWords: true,
            suggestion: { classroom: posted, reason: TODAY_LESSON_REASON.NEXT_UNTAUGHT, previous: null },
        });
        fireEvent.click(byTestId('classroom-today-lesson-make'));
        expect(byTestId('classroom-today-lesson-posted')).toBeInTheDocument();
        expect(byTestId('classroom-today-lesson-post')).not.toBeInTheDocument();
        await act(async () => {
            fireEvent.click(byTestId('classroom-today-lesson-confirm'));
        });
        expect(props.onMakeTodayLesson).toHaveBeenCalledWith(posted, { postToGoogle: false });
    });

    test('already today\'s lesson (pinned, dated today): no button for a Microsoft teacher', () => {
        const today = lesson('2', { sortDate: '2026-12-14' });
        renderCard({ todayId: '2', suggestion: { classroom: today, reason: TODAY_LESSON_REASON.TODAY, previous: null } });
        expect(byTestId('classroom-today-lesson-applied')).toBeInTheDocument();
        expect(byTestId('classroom-today-lesson-make')).not.toBeInTheDocument();
    });

    const postedToday = () => ({
        showGoogleWords: true,
        todayId: '2',
        suggestion: {
            classroom: lesson('2', { sortDate: '2026-12-14', googlePostedAt: '2026-12-13T00:00:00Z' }),
            reason: TODAY_LESSON_REASON.TODAY_POSTED,
            previous: null,
        },
    });

    test('already today\'s lesson and posted: the separator before "posted" is in the translation (R16)', () => {
        renderCard(postedToday());
        const applied = byTestId('classroom-today-lesson-applied');
        expect(applied).toHaveTextContent("✓ This is today's lesson. 12/14 — Posted to Google Classroom");
        expect(applied.textContent).not.toContain('・');
    });

    test('already today\'s lesson and posted: Japanese keeps its separator (R16)', () => {
        renderCard(postedToday(), jest.fn(), { locale: 'ja', messages: jaMessages });
        expect(byTestId('classroom-today-lesson-applied')).toHaveTextContent(
            '✓ 今日の授業です。 12/14 ・ Google Classroomに投稿済み',
        );
    });

    test('already today\'s lesson but not posted: a Google teacher can still post it', () => {
        const today = lesson('2', { sortDate: '2026-12-14' });
        renderCard({
            canPostToGoogle: true,
            showGoogleWords: true,
            todayId: '2',
            suggestion: { classroom: today, reason: TODAY_LESSON_REASON.TODAY, previous: null },
        });
        expect(byTestId('classroom-today-lesson-make')).toHaveTextContent('Post to Google Classroom');
    });

    test('already today\'s lesson: the dialog\'s button posts, with no checkbox to untick', async () => {
        const today = lesson('2', { sortDate: '2026-12-14' });
        const props = renderCard({
            canPostToGoogle: true,
            showGoogleWords: true,
            todayId: '2',
            suggestion: { classroom: today, reason: TODAY_LESSON_REASON.TODAY, previous: null },
        });
        fireEvent.click(byTestId('classroom-today-lesson-make'));
        expect(byTestId('classroom-today-lesson-confirm')).toHaveTextContent('Post to Google Classroom');
        expect(byTestId('classroom-today-lesson-post')).not.toBeInTheDocument();
        expect(byTestId('classroom-today-lesson-post-line')).toBeInTheDocument();
        await act(async () => {
            fireEvent.click(byTestId('classroom-today-lesson-confirm'));
        });
        expect(props.onMakeTodayLesson).toHaveBeenCalledWith(today, { postToGoogle: true });
    });

    test('the posted reason (C1) is said without Google Classroom to a Microsoft teacher', () => {
        const today = lesson('2', { sortDate: '2026-12-14', googlePostedAt: '2026-12-14T00:00:00Z' });
        renderCard({ suggestion: { classroom: today, reason: TODAY_LESSON_REASON.TODAY_POSTED, previous: null } });
        expect(byTestId('classroom-today-lesson')).not.toHaveTextContent('Google Classroom');
    });

    test('[⛶ Show on the full screen] opens the assignment\'s projection', () => {
        const props = renderCard();
        fireEvent.click(byTestId('classroom-today-lesson-fullscreen'));
        expect(props.onShowFullscreen).toHaveBeenCalledWith(props.suggestion.classroom);
    });

    describe('[⛶ Show on the full screen] while the students see another assignment on top', () => {
        const first = lesson('1', { sortDate: '2026-12-13' });

        test("asks first, and makes it today's lesson before projecting it", async () => {
            const order = [];
            const props = renderCard({
                studentToday: first,
                onMakeTodayLesson: jest.fn(async () => {
                    order.push('make');
                    return { posted: null };
                }),
                onShowFullscreen: jest.fn(() => order.push('project')),
            });
            fireEvent.click(byTestId('classroom-today-lesson-fullscreen'));
            expect(props.onShowFullscreen).not.toHaveBeenCalled();
            expect(byTestId('classroom-today-lesson-student-today')).toHaveTextContent('第1時');
            expect(byTestId('classroom-today-lesson-confirm')).toHaveTextContent("Make it today's lesson and show it");
            await act(async () => {
                fireEvent.click(byTestId('classroom-today-lesson-confirm'));
            });
            expect(order).toEqual(['make', 'project']);
            expect(props.onShowFullscreen).toHaveBeenCalledWith(expect.objectContaining({ classroomId: '2' }));
        });

        test('asks when the students have no assignment for today (every lesson date undecided)', () => {
            const props = renderCard({ studentToday: null });
            fireEvent.click(byTestId('classroom-today-lesson-fullscreen'));
            expect(byTestId('classroom-today-lesson-dialog')).toBeInTheDocument();
            expect(byTestId('classroom-today-lesson-student-today')).not.toBeInTheDocument();
            expect(props.onShowFullscreen).not.toHaveBeenCalled();
        });

        test('cancelling neither projects nor changes anything', () => {
            const props = renderCard({ studentToday: first });
            fireEvent.click(byTestId('classroom-today-lesson-fullscreen'));
            fireEvent.click(byTestId('classroom-today-lesson-cancel'));
            expect(props.onMakeTodayLesson).not.toHaveBeenCalled();
            expect(props.onShowFullscreen).not.toHaveBeenCalled();
        });

        test('does not project when it could not be made, or when the post failed (the error stays on the screen)', async () => {
            for (const answer of [null, { posted: false }]) {
                const props = renderCard({
                    canPostToGoogle: true,
                    studentToday: first,
                    onMakeTodayLesson: jest.fn().mockResolvedValue(answer),
                });
                fireEvent.click(byTestId('classroom-today-lesson-fullscreen'));
                await act(async () => {
                    fireEvent.click(byTestId('classroom-today-lesson-confirm'));
                });
                expect(props.onMakeTodayLesson).toHaveBeenCalled();
                expect(props.onShowFullscreen).not.toHaveBeenCalled();
                cleanup();
            }
        });

        test("[Make it today's lesson] itself does not project", async () => {
            const props = renderCard({ studentToday: first });
            fireEvent.click(byTestId('classroom-today-lesson-make'));
            expect(byTestId('classroom-today-lesson-confirm')).toHaveTextContent(/^Make it today's lesson$/);
            await act(async () => {
                fireEvent.click(byTestId('classroom-today-lesson-confirm'));
            });
            expect(props.onShowFullscreen).not.toHaveBeenCalled();
        });
    });

    test('says the post has no topic when Google did not let the topic be set (#3824)', async () => {
        const props = renderCard({
            canPostToGoogle: true,
            showGoogleWords: true,
            onMakeTodayLesson: jest.fn().mockResolvedValue({ posted: true, topicApplied: false }),
        });
        fireEvent.click(byTestId('classroom-today-lesson-make'));
        await act(async () => {
            fireEvent.click(byTestId('classroom-today-lesson-confirm'));
        });
        expect(props.onDone).toHaveBeenCalledWith(expect.stringContaining('without a topic'));
    });

    test('a post with its topic says only that it was posted (#3824)', async () => {
        const props = renderCard({
            canPostToGoogle: true,
            showGoogleWords: true,
            onMakeTodayLesson: jest.fn().mockResolvedValue({ posted: true, topicApplied: true }),
        });
        fireEvent.click(byTestId('classroom-today-lesson-make'));
        await act(async () => {
            fireEvent.click(byTestId('classroom-today-lesson-confirm'));
        });
        expect(props.onDone).toHaveBeenCalledWith(expect.not.stringContaining('without a topic'));
        expect(props.onDone).toHaveBeenCalledWith(expect.stringContaining('posted it to Google Classroom'));
    });
});
