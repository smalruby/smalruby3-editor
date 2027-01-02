/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherClassList from '../../../src/components/classroom-modal/teacher-class-list.jsx';
import { classColorFor } from '../../../src/lib/classroom-class-color.js';
import jaMessages from '../../../src/locales/ja.js';

// The class names themselves, so that a test can tell the main button of the screen.
jest.mock('../../../src/components/classroom-modal/classroom-modal.css', () => ({
    primaryButton: 'primaryButton',
}));

const group = (over = {}) => ({
    groupId: 'g1',
    name: '2年1組',
    year: 2026,
    status: 'active',
    topics: [],
    googleClassroomCourseId: null,
    role: 'owner',
    ...over,
});

const defaultProps = () => ({
    classrooms: [
        { classroomId: 'c1', groupId: 'g1' },
        { classroomId: 'c2', groupId: 'g1' },
        { classroomId: 'c3', groupId: 'other' },
    ],
    groups: [group()],
    isLoading: false,
    onCreateClassWithAssignment: jest.fn(),
    onOpenUngrouped: jest.fn(),
    onSelectGroup: jest.fn(),
    onShowEvaluation: jest.fn(),
    onUpdateGroup: jest.fn(),
});

const renderList = (props) =>
    render(
        <IntlProvider locale="en">
            <TeacherClassList {...defaultProps()} {...props} />
        </IntlProvider>,
    );

describe('TeacherClassList', () => {
    test('should render one card per active class with its assignment count', () => {
        renderList({
            groups: [group(), group({ groupId: 'g2', name: '2年2組', status: 'archived' })],
        });
        expect(document.querySelector('[data-testid="classroom-class-card-g1"]')).toBeInTheDocument();
        // Archived classes are hidden from the landing list
        expect(document.querySelector('[data-testid="classroom-class-card-g2"]')).not.toBeInTheDocument();
        expect(document.querySelector('[data-testid="classroom-class-open-g1"]')).toHaveTextContent('2 assignments');
    });

    test('should call onSelectGroup with the group when a card is opened', () => {
        const onSelectGroup = jest.fn();
        renderList({ onSelectGroup });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-open-g1"]'));
        expect(onSelectGroup).toHaveBeenCalledWith(expect.objectContaining({ groupId: 'g1' }));
    });

    test('should call onShowEvaluation with the group from the evaluate button', () => {
        const onShowEvaluation = jest.fn();
        renderList({ onShowEvaluation });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-evaluate-g1"]'));
        expect(onShowEvaluation).toHaveBeenCalledWith(expect.objectContaining({ groupId: 'g1' }));
    });

    test('should show the empty state when there are no active classes', () => {
        renderList({ groups: [] });
        expect(document.querySelector('[data-testid="classroom-class-list-empty"]')).toBeInTheDocument();
    });

    test('should show co-managed badge for co-teacher classes', () => {
        renderList({ groups: [group({ role: 'co-teacher' })] });
        expect(document.querySelector('[data-testid="classroom-class-card-g1"]')).toHaveTextContent('Co-managed');
    });

    test('Cancel in the "Create a class" dialog gives the focus back to its button (#5482)', () => {
        renderList();
        const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
        byTestId('classroom-class-create').focus();
        fireEvent.click(byTestId('classroom-class-create'));
        byTestId('classroom-class-create-cancel').focus();
        fireEvent.click(byTestId('classroom-class-create-cancel'));
        expect(byTestId('classroom-class-create-dialog')).toBeNull();
        expect(document.activeElement).toBe(byTestId('classroom-class-create'));
    });

    test('opens a small "Create a class" dialog over the class list with labelled fields', () => {
        renderList();
        const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
        fireEvent.click(byTestId('classroom-class-create'));

        const dialog = byTestId('classroom-class-create-dialog');
        expect(dialog).toBeInTheDocument();
        expect(dialog).toHaveAttribute('role', 'dialog');
        // The class list stays behind the dialog (no screen transition).
        expect(byTestId('classroom-class-list')).toBeInTheDocument();
        // Every field has a visible label (R1), not just a placeholder.
        for (const field of ['name', 'section', 'year', 'count']) {
            const input = byTestId(`classroom-class-create-${field}`);
            expect(input.closest('label')).not.toBeNull();
        }
        expect(dialog).toHaveTextContent('Class name (required)');
        expect(dialog).toHaveTextContent('Section');
        expect(dialog).toHaveTextContent('School year');
        expect(dialog).toHaveTextContent('Number of students (seat numbers)');
        // The first-assignment field is gone (K3).
        expect(byTestId('classroom-class-create-assignment')).toBeNull();
    });

    test('submits only the class fields with fixed Cancel / Create buttons', () => {
        const onCreateClassWithAssignment = jest.fn();
        renderList({ onCreateClassWithAssignment });
        const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
        fireEvent.click(byTestId('classroom-class-create'));

        const submit = byTestId('classroom-class-create-submit');
        expect(submit).toBeDisabled();
        expect(submit).toHaveTextContent(/^Create$/);
        expect(byTestId('classroom-class-create-cancel')).toHaveTextContent(/^Cancel$/);

        fireEvent.change(byTestId('classroom-class-create-name'), { target: { value: ' 技術 ' } });
        fireEvent.change(byTestId('classroom-class-create-count'), { target: { value: '30' } });
        expect(submit).not.toBeDisabled();
        // The button label never changes with the input.
        expect(submit).toHaveTextContent(/^Create$/);

        fireEvent.change(byTestId('classroom-class-create-section'), { target: { value: '1組' } });
        fireEvent.click(submit);
        expect(onCreateClassWithAssignment).toHaveBeenCalledWith({
            name: '技術',
            year: expect.any(Number),
            section: '1組',
            studentCount: 30,
        });
    });

    test.each([['cancel', (byTestId) => fireEvent.click(byTestId('classroom-class-create-cancel'))]])(
        'closes and resets the create dialog when it is left by %s',
        (_label, leave) => {
            renderList();
            const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
            fireEvent.click(byTestId('classroom-class-create'));
            const defaultYear = byTestId('classroom-class-create-year').value;
            fireEvent.change(byTestId('classroom-class-create-name'), { target: { value: '技術' } });
            fireEvent.change(byTestId('classroom-class-create-year'), { target: { value: '2030' } });
            fireEvent.change(byTestId('classroom-class-create-section'), { target: { value: '2年1組' } });
            fireEvent.change(byTestId('classroom-class-create-count'), { target: { value: '30' } });
            leave(byTestId);
            expect(byTestId('classroom-class-create-dialog')).toBeNull();

            fireEvent.click(byTestId('classroom-class-create'));
            expect(byTestId('classroom-class-create-name').value).toBe('');
            expect(byTestId('classroom-class-create-year').value).toBe(defaultYear);
            expect(byTestId('classroom-class-create-section').value).toBe('');
            expect(byTestId('classroom-class-create-count').value).toBe('');
        },
    );

    test('shows a failed create in the dialog, not behind it', () => {
        const { rerender } = renderList();
        const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
        fireEvent.click(byTestId('classroom-class-create'));
        rerender(
            <IntlProvider locale="en">
                <TeacherClassList {...defaultProps()} error="Network error" />
            </IntlProvider>,
        );
        const errors = document.querySelectorAll('[data-testid="classroom-error"]');
        expect(errors).toHaveLength(1);
        expect(byTestId('classroom-class-create-dialog')).toContainElement(errors[0]);
    });

    test('shows "Loading…" next to the create button while loading', () => {
        renderList({ isLoading: true });
        expect(document.querySelector('[data-testid="classroom-class-list-loading"]')).toHaveTextContent('Loading');
    });

    test('shows no loading text when idle', () => {
        renderList();
        expect(document.querySelector('[data-testid="classroom-class-list-loading"]')).toBeNull();
    });

    test('summarizes the class on its card: students, with the generative AI as a small label', () => {
        renderList({
            groups: [
                group({
                    studentCount: 8,
                    genai: {
                        enabled: true,
                        service: 'gemini',
                        url: 'https://gemini.google.com/app',
                        confirmed: true,
                    },
                }),
            ],
        });
        const summary = document.querySelector('[data-testid="classroom-class-summary-g1"]');
        expect(summary).toHaveTextContent('8 students');
        expect(document.querySelector('[data-testid="classroom-class-genai-g1"]')).toHaveTextContent(
            'Generative AI: Gemini',
        );
    });

    test('a class with one student says "1 student" in English (#4363)', () => {
        renderList({ groups: [group({ studentCount: 1 })] });
        const summary = document.querySelector('[data-testid="classroom-class-summary-g1"]');
        expect(summary).toHaveTextContent('1 student');
        expect(summary).not.toHaveTextContent('1 students');
    });

    test.each([
        ['en', {}, '2 assignments · 8 students'],
        ['ja', jaMessages, '課題 2 件・生徒 8 人'],
    ])('the separator of the summary is in the text, not in the CSS (%s, #5194)', (locale, messages, expected) => {
        render(
            <IntlProvider locale={locale} messages={messages}>
                <TeacherClassList {...defaultProps()} groups={[group({ studentCount: 8 })]} />
            </IntlProvider>,
        );
        expect(document.querySelector('[data-testid="classroom-class-summary-g1"]').textContent).toBe(expected);
    });

    test('leaves the generative AI out of the summary when it is not used', () => {
        renderList({ groups: [group({ studentCount: 8, genai: { enabled: false } })] });
        const summary = document.querySelector('[data-testid="classroom-class-summary-g1"]');
        expect(summary).toHaveTextContent('8 students');
        expect(document.querySelector('[data-testid="classroom-class-card-g1"]')).not.toHaveTextContent(
            'Generative AI',
        );
    });

    test('labels the year, section and student count in the class settings (K1)', () => {
        renderList({ groups: [group({ studentCount: 30, section: '1組' })] });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-open-g1"]'));
        for (const field of ['name', 'year', 'section', 'count']) {
            const input = document.querySelector(`[data-testid="classroom-class-settings-${field}"]`);
            expect(input.closest('label')).not.toBeNull();
        }
        const form = document.querySelector('[data-testid="classroom-class-settings-g1"]');
        expect(form).toHaveTextContent('School year');
        expect(form).toHaveTextContent('Number of students (seat numbers)');
    });

    test('shows the name, then the year and section on the class color band (#1959)', () => {
        renderList({ groups: [group({ name: '技術', section: '2年1組' })] });
        const band = document.querySelector('[data-testid="classroom-class-band-g1"]');
        expect(band).toHaveTextContent('技術');
        expect(band).toHaveTextContent('2026 school year · 2年1組');
        // The color comes from classColorFor (the class's place among the teacher's classes).
        expect(band).toHaveStyle({ backgroundColor: classColorFor('g1', [group()]), color: '#FFFFFF' });
        // The full label stays readable when the name is cut with「…」.
        expect(document.querySelector('[data-testid="classroom-class-open-g1"]')).toHaveAttribute(
            'title',
            '技術 2026 school year / 2年1組',
        );
    });

    test('says the next lesson is undecided when no assignment has a lesson date (#3470・#5494)', () => {
        const undecided = (id) => ({
            classroomId: id,
            groupId: 'g1',
            assignmentName: id,
            sortDate: new Date().toISOString(),
            lessonDateUndecided: true,
        });
        renderList({ classrooms: [undecided('c1'), undecided('c2')], groups: [group()] });
        expect(document.querySelector('[data-testid="classroom-class-next-undecided-g1"]')).toHaveTextContent(
            'Next lesson undecided (2 assignments without a lesson date)',
        );
    });

    test('titles the list 「Classes」 (#1956 Q12)', () => {
        renderList();
        expect(document.querySelector('[data-testid="classroom-phase-teacher-class-list"] h2')).toHaveTextContent(
            /^Classes$/,
        );
    });

    // クラスの一覧も、ストリーム・生徒の画面と同じ今日の課題を出す（EPIC #5480 の A11）。
    test("shows today's assignment of the class, or why there is none (#5487)", () => {
        const day = 24 * 60 * 60 * 1000;
        const at = (n) => new Date(Date.now() + n * day).toISOString();
        const one = (classroomId, groupId, assignmentName, over) => ({
            classroomId,
            groupId,
            assignmentName,
            ...over,
        });
        const next = (id) => document.querySelector(`[data-testid="classroom-class-next-${id}"]`);
        renderList({
            classrooms: [
                one('c1', 'g1', 'Next week', { sortDate: at(7) }),
                one('c2', 'g1', 'Yesterday', { sortDate: at(-1) }),
                one('c3', 'g2', 'Pinned', { sortDate: at(-14) }),
                one('c4', 'g2', 'Tomorrow', { sortDate: at(1) }),
                one('c5', 'g4', 'Now', { sortDate: at(0) }),
                one('c6', 'g5', 'Expired', { sortDate: at(0), expiresAt: at(-1) }),
            ],
            groups: [
                group(),
                group({ groupId: 'g2', todayAssignmentId: 'c3' }),
                group({ groupId: 'g3' }),
                group({ groupId: 'g4' }),
                group({ groupId: 'g5' }),
            ],
        });
        // 決めていなければ授業日がいちばん近い課題（過ぎた課題も）、決めていればそれ。
        expect(next('g1')).toHaveTextContent(/^Today's assignment \(last lesson \d+\/\d+\): Yesterday$/);
        expect(next('g2')).toHaveTextContent(/^Today's assignment \(last lesson \d+\/\d+\): Pinned$/);
        expect(next('g3')).toHaveTextContent('No assignments yet');
        // 授業日が今日なら日付を付けない。
        expect(next('g4')).toHaveTextContent(/^Today's assignment: Now$/);
        // 期限の切れた課題だけなら「未定」と言わない（ストリームの「保存期限の切れた課題しかありません」と食い違わない）。
        expect(next('g5')).toHaveTextContent('No upcoming lesson');
    });

    // 過ぎた授業日には「前回」を付ける（ストリームの「前回 11/14 の課題」の印と同じ決まり・EPIC #5480 の A5・#5502）。
    describe("the mark of the last lesson on today's assignment (#5502)", () => {
        const now = new Date(2026, 10, 15, 9, 0, 0).getTime();
        const cardLine = (over, { locale = 'en', messages } = {}) => {
            render(
                <IntlProvider locale={locale} messages={messages}>
                    <TeacherClassList
                        {...defaultProps()}
                        classrooms={[{ classroomId: 'c1', groupId: 'g1', assignmentName: 'Cat', ...over }]}
                        groups={[group({ todayAssignmentId: 'c1' })]}
                    />
                </IntlProvider>,
            );
            return document.querySelector('[data-testid="classroom-class-next-g1"]').textContent;
        };

        beforeEach(() => {
            jest.spyOn(Date, 'now').mockReturnValue(now);
        });

        afterEach(() => {
            jest.restoreAllMocks();
        });

        test('is shown with the date from the day after the lesson', () => {
            expect(cardLine({ sortDate: '2026-11-14' })).toBe("Today's assignment (last lesson 11/14): Cat");
        });

        test('is not shown on the day of the lesson, which has no date either', () => {
            expect(cardLine({ sortDate: '2026-11-15' })).toBe("Today's assignment: Cat");
        });

        test('is not shown before the lesson, which keeps its date', () => {
            expect(cardLine({ sortDate: '2026-11-21' })).toBe("Today's assignment (11/21): Cat");
        });

        test('is not shown when the lesson date is undecided, which has no date either', () => {
            expect(cardLine({ sortDate: '2026-11-14', lessonDateUndecided: true })).toBe("Today's assignment: Cat");
        });

        // The line is cut with 「…」 on the card, and the mark leaves less room for the name.
        test('can be read in full on hover', () => {
            const text = cardLine({ sortDate: '2026-11-14', assignmentName: 'Make the cat move' });
            expect(document.querySelector('[data-testid="classroom-class-next-g1"]').title).toBe(text);
            expect(text).toBe("Today's assignment (last lesson 11/14): Make the cat move");
        });

        test('reads 「前回 11/14」 in Japanese', () => {
            expect(cardLine({ sortDate: '2026-11-14' }, { locale: 'ja', messages: jaMessages })).toBe(
                '今日の課題 前回 11/14「Cat」',
            );
        });
    });

    // 今日の課題の授業日が過ぎているときだけ、次の授業日の行を足す（EPIC #5480 の S1・#5494）。
    describe('the next lesson under the assignment for today (#5494)', () => {
        const day = 24 * 60 * 60 * 1000;
        const at = (n) => new Date(Date.now() + n * day).toISOString();
        const one = (classroomId, n, over) => ({
            classroomId,
            groupId: 'g1',
            assignmentName: classroomId,
            sortDate: at(n),
            ...over,
        });
        const line = (name) => document.querySelector(`[data-testid="classroom-class-${name}-g1"]`);

        test('is not added when the lesson of the assignment for today is today or later', () => {
            renderList({ classrooms: [one('Soon', 2), one('Later', 9)], groups: [group()] });
            expect(line('next')).toHaveTextContent(/^Today's assignment \(\d+\/\d+\): Soon$/);
            expect(line('next-lesson')).toBeNull();
        });

        test('is not added when the lesson of the assignment for today is today', () => {
            renderList({ classrooms: [one('Now', 0), one('Later', 7)], groups: [group()] });
            expect(line('next')).toHaveTextContent(/^Today's assignment: Now$/);
            expect(line('next-lesson')).toBeNull();
        });

        test('is added when that lesson is over and another lesson is ahead', () => {
            renderList({
                classrooms: [one('Yesterday', -1), one('Later', 14), one('Next', 7)],
                groups: [group()],
            });
            expect(line('next')).toHaveTextContent(/^Today's assignment \(last lesson \d+\/\d+\): Yesterday$/);
            expect(line('next-lesson')).toHaveTextContent(/^Next lesson \d+\/\d+: Next$/);
            expect(line('next-lesson').title).toBe(line('next-lesson').textContent);
        });

        test('is not added when no lesson is ahead', () => {
            renderList({
                classrooms: [one('Yesterday', -1), one('Undecided', 0, { lessonDateUndecided: true })],
                groups: [group()],
            });
            expect(line('next')).toHaveTextContent(/: Yesterday$/);
            expect(line('next-lesson')).toBeNull();
        });

        test('is added when the pinned assignment has no lesson date', () => {
            renderList({
                classrooms: [one('Pinned', 0, { lessonDateUndecided: true }), one('Next', 7)],
                groups: [group({ todayAssignmentId: 'Pinned' })],
            });
            expect(line('next')).toHaveTextContent(/^Today's assignment: Pinned$/);
            expect(line('next-lesson')).toHaveTextContent(/^Next lesson \d+\/\d+: Next$/);
        });

        test('keeps the words of the next lesson when there is no assignment for today', () => {
            renderList({ classrooms: [one('Expired', -3, { expiresAt: at(-1) })], groups: [group()] });
            expect(line('next')).toHaveTextContent(/^No upcoming lesson$/);
            expect(line('next-lesson')).toBeNull();
        });
    });

    test('puts Archive in the card ⋮ menu behind a confirmation (#1959)', async () => {
        const onUpdateGroup = jest.fn(() => Promise.resolve(true));
        renderList({ onUpdateGroup });
        const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
        // Not on the card itself.
        expect(byTestId('classroom-class-archive-g1')).toBeNull();
        fireEvent.click(byTestId('classroom-class-menu-g1'));
        fireEvent.click(byTestId('classroom-class-archive-g1'));
        expect(onUpdateGroup).not.toHaveBeenCalled();
        expect(byTestId('classroom-class-archive-dialog')).toBeInTheDocument();
        fireEvent.click(byTestId('classroom-class-archive-cancel'));
        expect(byTestId('classroom-class-archive-dialog')).toBeNull();
        expect(onUpdateGroup).not.toHaveBeenCalled();
        // Cancelling gives the focus back to the card's ⋮.
        expect(document.activeElement).toBe(byTestId('classroom-class-menu-g1'));

        fireEvent.click(byTestId('classroom-class-menu-g1'));
        fireEvent.click(byTestId('classroom-class-archive-g1'));
        await act(async () => {
            fireEvent.click(byTestId('classroom-class-archive-confirm'));
        });
        expect(onUpdateGroup).toHaveBeenCalledWith('g1', { status: 'archived' });
        expect(byTestId('classroom-class-archive-dialog')).toBeNull();
        // The card may be gone: the focus goes to the title.
        expect(document.activeElement).toBe(document.querySelector('h2'));
    });

    test('keeps the archive confirmation open with the error when archiving fails', async () => {
        let finish;
        const onUpdateGroup = jest.fn(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );
        const { rerender } = renderList({ onUpdateGroup });
        const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
        fireEvent.click(byTestId('classroom-class-menu-g1'));
        fireEvent.click(byTestId('classroom-class-archive-g1'));
        fireEvent.click(byTestId('classroom-class-archive-confirm'));
        // While waiting, the buttons cannot be pressed.
        expect(byTestId('classroom-class-archive-confirm')).toBeDisabled();
        expect(byTestId('classroom-class-archive-cancel')).toBeDisabled();
        await act(async () => {
            finish(false);
        });
        rerender(
            <IntlProvider locale="en">
                <TeacherClassList {...defaultProps()} error="Could not save" onUpdateGroup={onUpdateGroup} />
            </IntlProvider>,
        );
        expect(byTestId('classroom-class-archive-dialog')).toBeInTheDocument();
        expect(byTestId('classroom-class-archive-dialog')).toHaveTextContent('Could not save');
        expect(byTestId('classroom-class-archive-confirm')).not.toBeDisabled();
    });

    test('goes back to the classes when the last archived class is restored', () => {
        const { rerender } = renderList({ groups: [group(), group({ groupId: 'g2', status: 'archived' })] });
        const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
        fireEvent.click(byTestId('classroom-show-archived'));
        expect(byTestId('classroom-archived-class-list')).toBeInTheDocument();
        rerender(
            <IntlProvider locale="en">
                <TeacherClassList {...defaultProps()} groups={[group(), group({ groupId: 'g2' })]} />
            </IntlProvider>,
        );
        expect(byTestId('classroom-class-list')).toBeInTheDocument();
        // A class archived again later does not reopen the archived view by itself.
        rerender(
            <IntlProvider locale="en">
                <TeacherClassList
                    {...defaultProps()}
                    groups={[group(), group({ groupId: 'g2', status: 'archived' })]}
                />
            </IntlProvider>,
        );
        expect(byTestId('classroom-archived-class-list')).toBeNull();
    });

    test('should open inline settings and save the edited fields', () => {
        const onUpdateGroup = jest.fn();
        renderList({ onUpdateGroup });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-open-g1"]'));
        expect(document.querySelector('[data-testid="classroom-class-settings-g1"]')).toBeInTheDocument();

        fireEvent.change(document.querySelector('[data-testid="classroom-class-settings-section"]'), {
            target: { value: '2年3組' },
        });
        fireEvent.change(document.querySelector('[data-testid="classroom-class-settings-co-teacher-input"]'), {
            target: { value: 'co@example.com' },
        });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-add-co-teacher"]'));
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-save"]'));

        expect(onUpdateGroup).toHaveBeenCalledWith(
            'g1',
            expect.objectContaining({
                name: '2年1組',
                section: '2年3組',
                coTeacherEmails: ['co@example.com'],
            }),
        );
        // The form closes back to the card
        expect(document.querySelector('[data-testid="classroom-class-settings-g1"]')).not.toBeInTheDocument();
    });

    // 「作品をスマホで見せる」（EPIC #5707 A1）
    test.each([
        ['a class without the setting', {}, 'false', true],
        ['a class with it off', { playShare: { enabled: false } }, 'false', true],
        ['a class with it on', { playShare: { enabled: true } }, 'true', false],
    ])('switches showing works on a phone and saves it only when changed (%s)', (_name, stored, shown, next) => {
        const onUpdateGroup = jest.fn();
        renderList({ groups: [group(stored)], onUpdateGroup });
        const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        expect(byTestId('classroom-class-play-share')).toHaveAttribute('aria-checked', shown);
        expect(byTestId('classroom-class-play-share-unsaved')).toBeNull();
        fireEvent.click(byTestId('classroom-class-settings-save'));
        expect(onUpdateGroup.mock.calls[0][1]).not.toHaveProperty('playShare');

        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        fireEvent.click(byTestId('classroom-class-play-share'));
        expect(byTestId('classroom-class-play-share-unsaved')).toBeInTheDocument();
        fireEvent.click(byTestId('classroom-class-settings-save'));
        expect(onUpdateGroup.mock.calls[1][1].playShare).toEqual({ enabled: next });
    });

    test('saves the class AI settings once the conditions are confirmed, with the preview beside the form', () => {
        const onUpdateGroup = jest.fn();
        renderList({ onUpdateGroup });
        const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        expect(byTestId('classroom-class-ai-preview')).toBeInTheDocument();
        expect(byTestId('classroom-class-ai-preview-consult')).toBeNull();

        fireEvent.click(byTestId('classroom-class-ai-service-gemini'));
        expect(byTestId('classroom-class-ai-preview-consult')).toBeInTheDocument();
        // The teacher has to confirm the conditions before saving.
        expect(byTestId('classroom-class-settings-save')).toBeDisabled();
        fireEvent.click(byTestId('classroom-class-ai-confirm'));
        fireEvent.click(byTestId('classroom-class-ai-rubytee'));
        // Rubytee asks for its own confirmation.
        expect(byTestId('classroom-class-settings-save')).toBeDisabled();
        fireEvent.click(byTestId('classroom-class-ai-rubytee-confirm'));
        fireEvent.click(byTestId('classroom-class-settings-save'));

        expect(onUpdateGroup).toHaveBeenCalledWith(
            'g1',
            expect.objectContaining({
                genai: { enabled: true, service: 'gemini', url: 'https://gemini.google.com/app', confirmed: true },
                rubytee: { enabled: true, confirmed: true },
            }),
        );
    });

    test('a class that turned Rubytee on before the confirmation existed asks for it on the next save', () => {
        const onUpdateGroup = jest.fn();
        renderList({ groups: [group({ rubytee: { enabled: true } })], onUpdateGroup });
        const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        expect(byTestId('classroom-class-ai-rubytee')).toBeChecked();
        expect(byTestId('classroom-class-ai-rubytee-unconfirmed')).toBeInTheDocument();
        fireEvent.change(byTestId('classroom-class-settings-section'), { target: { value: '2年3組' } });
        expect(byTestId('classroom-class-settings-save')).toBeDisabled();

        fireEvent.click(byTestId('classroom-class-ai-rubytee-confirm'));
        fireEvent.click(byTestId('classroom-class-settings-save'));
        expect(onUpdateGroup).toHaveBeenCalledWith(
            'g1',
            expect.objectContaining({ section: '2年3組', rubytee: { enabled: true, confirmed: true } }),
        );
    });

    test('when a confirmation is missing, the footer says which one and takes the teacher to it', () => {
        renderList();
        const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        expect(byTestId('classroom-class-settings-save-hint')).toBeNull();

        fireEvent.click(byTestId('classroom-class-ai-service-gemini'));
        const genaiHint = byTestId('classroom-class-settings-save-hint');
        expect(genaiHint).toHaveTextContent('generative AI');
        byTestId('classroom-class-ai-confirm').scrollIntoView = jest.fn();
        fireEvent.click(genaiHint);
        expect(byTestId('classroom-class-ai-confirm')).toHaveFocus();
        fireEvent.click(byTestId('classroom-class-ai-confirm'));
        expect(byTestId('classroom-class-settings-save-hint')).toBeNull();

        fireEvent.click(byTestId('classroom-class-ai-rubytee'));
        const hint = byTestId('classroom-class-settings-save-hint');
        expect(hint).toHaveTextContent('Rubytee');
        const scrollIntoView = jest.fn();
        byTestId('classroom-class-ai-rubytee-confirm').scrollIntoView = scrollIntoView;
        fireEvent.click(hint);
        expect(scrollIntoView).toHaveBeenCalled();
        expect(byTestId('classroom-class-ai-rubytee-confirm')).toHaveFocus();

        fireEvent.click(byTestId('classroom-class-ai-rubytee-confirm'));
        expect(byTestId('classroom-class-settings-save-hint')).toBeNull();
        expect(byTestId('classroom-class-settings-save')).toBeEnabled();
    });

    describe('the co-teachers in the class settings (#5707)', () => {
        const openSettings = (role) => {
            const onUpdateGroup = jest.fn();
            const opened = group({ role, studentCount: 40, coTeacherEmails: ['co@example.com'] });
            const utils = renderList({ groups: [opened], onUpdateGroup });
            fireEvent.click(utils.getByTestId('classroom-class-settings-open-g1'));
            return { ...utils, onUpdateGroup };
        };

        test('are not sent when a co-teacher saves, because only the owner can change them', () => {
            const { getByTestId, onUpdateGroup } = openSettings('co-teacher');
            fireEvent.change(getByTestId('classroom-class-settings-name'), { target: { value: '新しい名前' } });
            fireEvent.click(getByTestId('classroom-class-play-share'));
            fireEvent.click(getByTestId('classroom-class-settings-save'));
            expect(onUpdateGroup).toHaveBeenCalledTimes(1);
            const updates = onUpdateGroup.mock.calls[0][1];
            expect(updates).not.toHaveProperty('coTeacherEmails');
            expect(updates).toMatchObject({ name: '新しい名前', studentCount: 40, playShare: { enabled: true } });
        });

        test('can be read but not changed by a co-teacher', () => {
            const { getByTestId, getByText } = openSettings('co-teacher');
            expect(getByText('co@example.com')).toBeTruthy();
            expect(getByTestId('classroom-class-settings-co-teacher-input').disabled).toBe(true);
            expect(getByTestId('classroom-class-settings-add-co-teacher').disabled).toBe(true);
            expect(getByTestId('classroom-class-settings-remove-co-teacher-co@example.com').disabled).toBe(true);
            expect(getByTestId('classroom-class-settings-name').disabled).toBe(false);
        });

        test('are sent when the owner saves', () => {
            const { getByTestId, onUpdateGroup } = openSettings('owner');
            fireEvent.change(getByTestId('classroom-class-settings-co-teacher-input'), {
                target: { value: 'new@example.com' },
            });
            fireEvent.click(getByTestId('classroom-class-settings-add-co-teacher'));
            fireEvent.click(getByTestId('classroom-class-settings-save'));
            expect(onUpdateGroup.mock.calls[0][1].coTeacherEmails).toEqual(['co@example.com', 'new@example.com']);
        });
    });

    test('increasing the student count saves immediately without a warning', () => {
        const onUpdateGroup = jest.fn();
        renderList({ groups: [group({ studentCount: 30 })], onUpdateGroup });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-open-g1"]'));
        fireEvent.change(document.querySelector('[data-testid="classroom-class-settings-count"]'), {
            target: { value: '35' },
        });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-save"]'));

        expect(
            document.querySelector('[data-testid="classroom-class-settings-decrease-confirm-message"]'),
        ).not.toBeInTheDocument();
        expect(onUpdateGroup).toHaveBeenCalledWith('g1', expect.objectContaining({ studentCount: 35 }));
    });

    test('decreasing the student count warns first, then saves on confirm', () => {
        const onUpdateGroup = jest.fn();
        renderList({ groups: [group({ studentCount: 30 })], onUpdateGroup });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-open-g1"]'));
        fireEvent.change(document.querySelector('[data-testid="classroom-class-settings-count"]'), {
            target: { value: '20' },
        });

        // First save shows the warning and does NOT call the API.
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-save"]'));
        expect(onUpdateGroup).not.toHaveBeenCalled();
        expect(
            document.querySelector('[data-testid="classroom-class-settings-decrease-confirm-message"]'),
        ).toBeInTheDocument();

        // Confirming saves the reduced count.
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-save"]'));
        expect(onUpdateGroup).toHaveBeenCalledWith('g1', expect.objectContaining({ studentCount: 20 }));
    });

    test('cancelling the decrease warning keeps the count and calls nothing', () => {
        const onUpdateGroup = jest.fn();
        renderList({ groups: [group({ studentCount: 30 })], onUpdateGroup });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-open-g1"]'));
        fireEvent.change(document.querySelector('[data-testid="classroom-class-settings-count"]'), {
            target: { value: '20' },
        });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-save"]'));
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-cancel"]'));

        expect(onUpdateGroup).not.toHaveBeenCalled();
        expect(
            document.querySelector('[data-testid="classroom-class-settings-decrease-confirm-message"]'),
        ).not.toBeInTheDocument();
        // The form stays open (only the warning was dismissed).
        expect(document.querySelector('[data-testid="classroom-class-settings-g1"]')).toBeInTheDocument();
    });

    // #3585: the warning was worded from the live field, so raising the count back while it
    // showed read "Reduce the class to 8 students? Seats 9–8 ...". It now closes on any edit.
    test('editing the count while the decrease warning shows closes the warning', () => {
        const onUpdateGroup = jest.fn();
        const message = () =>
            document.querySelector('[data-testid="classroom-class-settings-decrease-confirm-message"]');
        renderList({ groups: [group({ studentCount: 8 })], onUpdateGroup });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-open-g1"]'));
        const count = document.querySelector('[data-testid="classroom-class-settings-count"]');
        fireEvent.change(count, { target: { value: '1' } });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-save"]'));
        expect(message()).toBeInTheDocument();

        fireEvent.change(count, { target: { value: '8' } });
        expect(message()).not.toBeInTheDocument();
        expect(onUpdateGroup).not.toHaveBeenCalled();
        // Back to the original count: saving needs no warning.
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-save"]'));
        expect(message()).not.toBeInTheDocument();
        expect(onUpdateGroup).toHaveBeenCalledWith('g1', expect.objectContaining({ studentCount: 8 }));
    });

    test('a different decrease made while the warning shows asks again with the new numbers', () => {
        const onUpdateGroup = jest.fn();
        const message = () =>
            document.querySelector('[data-testid="classroom-class-settings-decrease-confirm-message"]');
        renderList({ groups: [group({ studentCount: 8 })], onUpdateGroup });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-open-g1"]'));
        const count = document.querySelector('[data-testid="classroom-class-settings-count"]');
        fireEvent.change(count, { target: { value: '1' } });
        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-save"]'));
        fireEvent.change(count, { target: { value: '5' } });
        expect(message()).not.toBeInTheDocument();

        fireEvent.click(document.querySelector('[data-testid="classroom-class-settings-save"]'));
        expect(onUpdateGroup).not.toHaveBeenCalled();
        expect(message()).toHaveTextContent(/\b5\b/);
        expect(message()).toHaveTextContent(/6.8/);
    });
});

describe('TeacherClassList — co-teachers who sign in with Microsoft', () => {
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

    test('the class settings tell that a Microsoft teacher needs an email address', () => {
        renderList();
        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        const hint = byTestId('classroom-class-settings-co-teacher-hint');
        expect(hint).toHaveTextContent('Microsoft');
        expect(byTestId('classroom-class-settings-co-teacher-input')).toHaveAttribute('aria-describedby', hint.id);
    });

    test('tells a teacher without a usable email, and nobody else', () => {
        const { unmount } = renderList({ lacksEmail: true });
        expect(byTestId('classroom-class-list-no-email')).toBeInTheDocument();
        unmount();
        renderList();
        expect(byTestId('classroom-class-list-no-email')).not.toBeInTheDocument();
    });
});

describe('TeacherClassList — archived classes section (issue #1051)', () => {
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

    test('shows no archived section when every class is active', () => {
        renderList();
        expect(byTestId('classroom-show-archived')).not.toBeInTheDocument();
    });

    test('archived classes are revealed by the toggle with a restore button', () => {
        renderList({
            groups: [group(), group({ groupId: 'g2', name: '2年2組', status: 'archived' })],
        });

        fireEvent.click(byTestId('classroom-show-archived'));
        expect(byTestId('classroom-archived-class-list')).toBeInTheDocument();
        expect(byTestId('classroom-class-card-g2')).toBeInTheDocument();
        expect(byTestId('classroom-class-card-g2')).toHaveTextContent('Archived');
        expect(byTestId('classroom-class-restore-g2')).toBeInTheDocument();
    });

    test('restore button unarchives the class via onUpdateGroup', () => {
        const onUpdateGroup = jest.fn();
        renderList({
            groups: [group({ groupId: 'g2', status: 'archived' })],
            onUpdateGroup,
        });

        fireEvent.click(byTestId('classroom-show-archived'));
        fireEvent.click(byTestId('classroom-class-restore-g2'));

        expect(onUpdateGroup).toHaveBeenCalledWith('g2', { status: 'active' });
    });

    test('archiving from settings requires an explicit confirmation step', () => {
        const onUpdateGroup = jest.fn();
        renderList({ onUpdateGroup });

        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        // First click arms the confirmation instead of archiving.
        fireEvent.click(byTestId('classroom-class-settings-archive'));
        expect(onUpdateGroup).not.toHaveBeenCalled();
        expect(byTestId('classroom-class-settings-archive-confirm-message')).toBeInTheDocument();

        // Second click actually archives.
        fireEvent.click(byTestId('classroom-class-settings-archive'));
        expect(onUpdateGroup).toHaveBeenCalledWith('g1', { status: 'archived' });
    });

    test('the confirmation can be cancelled without archiving', () => {
        const onUpdateGroup = jest.fn();
        renderList({ onUpdateGroup });

        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        fireEvent.click(byTestId('classroom-class-settings-archive'));
        fireEvent.click(byTestId('classroom-class-settings-archive-cancel'));

        expect(onUpdateGroup).not.toHaveBeenCalled();
        expect(byTestId('classroom-class-settings-archive-confirm-message')).not.toBeInTheDocument();
    });

    test('pressing Archive hides cancel/save and shows only archive yes/no (review feedback)', () => {
        renderList();
        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        expect(byTestId('classroom-class-settings-cancel')).toBeInTheDocument();
        expect(byTestId('classroom-class-settings-save')).toBeInTheDocument();

        fireEvent.click(byTestId('classroom-class-settings-archive'));
        // Only the archive yes/no buttons remain.
        expect(byTestId('classroom-class-settings-cancel')).not.toBeInTheDocument();
        expect(byTestId('classroom-class-settings-save')).not.toBeInTheDocument();
        expect(byTestId('classroom-class-settings-archive-cancel')).toBeInTheDocument();
        expect(byTestId('classroom-class-settings-archive')).toBeInTheDocument();

        // "Keep the class" restores cancel/save.
        fireEvent.click(byTestId('classroom-class-settings-archive-cancel'));
        expect(byTestId('classroom-class-settings-cancel')).toBeInTheDocument();
        expect(byTestId('classroom-class-settings-save')).toBeInTheDocument();
    });

    test('archived classes have no settings button — only restore (review feedback)', () => {
        renderList({ groups: [group({ groupId: 'g2', status: 'archived' })] });
        fireEvent.click(byTestId('classroom-show-archived'));
        expect(byTestId('classroom-class-settings-open-g2')).not.toBeInTheDocument();
        expect(byTestId('classroom-class-restore-g2')).toBeInTheDocument();
    });
});

describe('TeacherClassList — 「確認が必要な課題」 band (#1959)', () => {
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

    test('lists the assignments with submissions not returned and opens one on its members', () => {
        const onOpenUngrouped = jest.fn();
        renderList({
            classrooms: [
                { classroomId: 'c1', groupId: 'g1', assignmentName: 'Cat', unreturnedCount: 12 },
                { classroomId: 'c2', groupId: 'g1', assignmentName: 'Chat', unreturnedCount: 0 },
            ],
            onOpenUngrouped,
        });
        expect(byTestId('classroom-review-item-c1')).toHaveTextContent('2年1組 · Cat');
        expect(byTestId('classroom-review-item-c1')).toHaveTextContent('Not returned 12');
        // An assignment whose submissions are all returned is left out.
        expect(byTestId('classroom-review-item-c2')).toBeNull();
        fireEvent.click(byTestId('classroom-review-open-c1'));
        expect(onOpenUngrouped).toHaveBeenCalledWith('c1', { tab: 'members' });
    });

    test('says so when every count is there and zero', () => {
        renderList({ classrooms: [{ classroomId: 'c1', groupId: 'g1', unreturnedCount: 0 }] });
        expect(byTestId('classroom-review-none')).toHaveTextContent('Every submission has been returned.');
    });

    test('is hidden when the API has no counts (older API)', () => {
        renderList({
            classrooms: [
                { classroomId: 'c1', groupId: 'g1' },
                { classroomId: 'c2', groupId: 'g1' },
            ],
        });
        expect(byTestId('classroom-review-band')).toBeNull();
    });

    test('leaves out an assignment without a count (a lesson)', () => {
        renderList({
            classrooms: [
                { classroomId: 'c1', groupId: 'g1', assignmentName: 'Cat', unreturnedCount: 3 },
                { classroomId: 'c2', groupId: 'g1', assignmentName: 'Lesson' },
            ],
        });
        expect(byTestId('classroom-review-item-c1')).toBeInTheDocument();
        expect(byTestId('classroom-review-item-c2')).toBeNull();
    });
});

describe('TeacherClassList — the class settings are kept while class management is hidden (#3243)', () => {
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
    // Hiding: the container marks the memory hidden, then the screen unmounts.
    const hideAndShow = (first, memory, props) => {
        memory.hidden = true;
        first.unmount();
        memory.hidden = false;
        return renderList({ ...props, screenMemory: memory });
    };

    test('comes back on the settings of the same class, with the fields typed in', () => {
        const memory = { hidden: false, stores: new Map() };
        const first = renderList({ screenMemory: memory });
        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        fireEvent.change(byTestId('classroom-class-settings-name'), { target: { value: '技術' } });
        fireEvent.change(byTestId('classroom-class-settings-section'), { target: { value: '2年3組' } });
        fireEvent.change(byTestId('classroom-class-settings-count'), { target: { value: '12' } });
        fireEvent.change(byTestId('classroom-class-settings-co-teacher-input'), {
            target: { value: 'co@example.com' },
        });
        fireEvent.click(byTestId('classroom-class-settings-add-co-teacher'));
        fireEvent.change(byTestId('classroom-class-settings-co-teacher-input'), {
            target: { value: 'next@example.com' },
        });
        fireEvent.click(byTestId('classroom-class-ai-service-gemini'));

        hideAndShow(first, memory, {});

        expect(byTestId('classroom-class-settings-g1')).toBeInTheDocument();
        expect(byTestId('classroom-class-settings-name').value).toBe('技術');
        expect(byTestId('classroom-class-settings-section').value).toBe('2年3組');
        expect(byTestId('classroom-class-settings-count').value).toBe('12');
        expect(byTestId('classroom-class-settings-co-teacher-input').value).toBe('next@example.com');
        expect(byTestId('classroom-class-settings-g1')).toHaveTextContent('co@example.com');
        expect(byTestId('classroom-class-ai-preview-consult')).toBeInTheDocument();
    });

    test('closing the settings while shown forgets them: the list and the saved values come back', () => {
        const memory = { hidden: false, stores: new Map() };
        const first = renderList({ screenMemory: memory });
        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        fireEvent.change(byTestId('classroom-class-settings-name'), { target: { value: '技術' } });
        fireEvent.click(byTestId('classroom-breadcrumb-class-list'));
        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        expect(byTestId('classroom-class-settings-name').value).toBe('2年1組');
        fireEvent.click(byTestId('classroom-breadcrumb-class-list'));

        hideAndShow(first, memory, {});
        expect(byTestId('classroom-class-settings-g1')).toBeNull();
        expect(byTestId('classroom-class-card-g1')).toBeInTheDocument();
    });

    test('leaving the class list while shown (a class opened, a logout) starts on the list', () => {
        const memory = { hidden: false, stores: new Map() };
        const first = renderList({ screenMemory: memory });
        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        first.unmount();
        renderList({ screenMemory: memory });
        expect(byTestId('classroom-class-settings-g1')).toBeNull();
    });
});

describe('TeacherClassList — while loading (#3572)', () => {
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

    test('a card shows the loading shape, not "0 assignments", until the assignments arrive', () => {
        renderList({ classrooms: [], classroomsLoaded: false });
        const card = byTestId('classroom-class-card-g1');
        expect(card).not.toHaveTextContent('0 assignments');
        expect(card).not.toHaveTextContent('No assignments yet');
        expect(byTestId('classroom-class-summary-g1')).toBeNull();
        expect(byTestId('classroom-class-next-g1')).toBeNull();
        const body = byTestId('classroom-class-loading-g1');
        expect(body).toBeInTheDocument();
        expect(body.closest('[aria-busy="true"]')).not.toBeNull();
        // The class itself is known: its name stays on the card.
        expect(card).toHaveTextContent('2年1組');
        // Screen readers hear it once for the whole list, not once per card.
        expect(byTestId('classroom-class-list-assignments-loading')).toHaveTextContent('Loading assignments');
    });

    test('a class with no assignment says so once the assignments arrived', () => {
        renderList({ classrooms: [], classroomsLoaded: true });
        expect(byTestId('classroom-class-loading-g1')).toBeNull();
        expect(byTestId('classroom-class-summary-g1')).toHaveTextContent('0 assignments');
        expect(byTestId('classroom-class-next-g1')).toHaveTextContent('No assignments yet');
        expect(byTestId('classroom-class-list-assignments-loading')).toBeNull();
        expect(byTestId('classroom-class-card-g1').querySelector('[aria-busy="true"]')).toBeNull();
    });

    test('a class with one assignment says "1 assignment" in English (#4363)', () => {
        renderList({ classrooms: [{ classroomId: 'c1', groupId: 'g1' }], classroomsLoaded: true });
        expect(byTestId('classroom-class-summary-g1')).toHaveTextContent('1 assignment');
        expect(byTestId('classroom-class-summary-g1')).not.toHaveTextContent('1 assignments');
    });

    test('a class with assignments shows their count once they arrived', () => {
        renderList({ classroomsLoaded: true });
        expect(byTestId('classroom-class-summary-g1')).toHaveTextContent('2 assignments');
    });

    test('shows the whole loading shape, not "No classes yet", until the classes arrive', () => {
        renderList({ groups: [], groupsLoaded: false, isLoading: true });
        expect(byTestId('classroom-class-list-empty')).toBeNull();
        const whole = byTestId('classroom-class-list-loading-whole');
        expect(whole).toHaveTextContent('Loading');
        expect(whole).toHaveAttribute('role', 'status');
        // One "Loading…" on the screen: the small one next to the title gives way to the whole shape.
        expect(byTestId('classroom-class-list-loading')).toBeNull();
    });

    test('says "No classes yet" once the classes arrived and there are none', () => {
        renderList({ groups: [], groupsLoaded: true });
        expect(byTestId('classroom-class-list-loading-whole')).toBeNull();
        expect(byTestId('classroom-class-list-empty')).toBeInTheDocument();
        expect(byTestId('classroom-class-list-failed')).toBeNull();
    });

    test('says that the classes could not be read, and reads them again (#5483)', () => {
        const onReloadGroups = jest.fn();
        renderList({ groups: [], groupsKnown: false, onReloadGroups });
        expect(byTestId('classroom-class-list-empty')).toBeNull();
        expect(byTestId('classroom-class-list-failed')).toHaveAttribute('role', 'alert');
        expect(byTestId('classroom-class-list-failed')).toHaveTextContent('Could not load your classes.');
        // The assignments are not said to be in no class: nobody knows their classes yet.
        expect(byTestId('classroom-ungrouped-list')).toBeNull();
        fireEvent.click(byTestId('classroom-class-list-reload'));
        expect(onReloadGroups).toHaveBeenCalledTimes(1);
        // The button goes away while loading: the focus stays on the screen.
        expect(document.activeElement).toHaveTextContent('Classes');
    });

    test('keeps the classes made after a failure, next to what could not be read (#5483)', () => {
        renderList({ groupsKnown: false, onReloadGroups: jest.fn() });
        expect(byTestId('classroom-class-card-g1')).toBeInTheDocument();
        expect(byTestId('classroom-class-list-failed')).toBeInTheDocument();
        expect(byTestId('classroom-ungrouped-list')).toBeNull();
    });
});

describe('TeacherClassList without a class of this year (#5414)', () => {
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
    const google = { onShowGoogleCourses: () => {} };
    beforeEach(() => jest.useFakeTimers({ now: new Date(2027, 3, 5) }));
    afterEach(() => jest.useRealTimers());

    test.each([
        ['there is no class', []],
        ['every class is of an earlier year', [group()]],
        ['the co-managed class is of an earlier year', [group({ role: 'co-teacher' })]],
        ['the class of this year is archived', [group({ year: 2027, status: 'archived' })]],
    ])('leads with the import when %s', (_label, groups) => {
        const onShowGoogleCourses = jest.fn();
        renderList({ groups, onShowGoogleCourses });
        expect(byTestId('classroom-class-import-hero')).toHaveTextContent('2027');
        expect(document.querySelectorAll('.primaryButton')).toHaveLength(1);
        const button = byTestId('classroom-class-import-gc');
        expect(button).toHaveClass('primaryButton');
        expect(byTestId('classroom-class-create')).not.toHaveClass('primaryButton');
        expect(byTestId('classroom-class-list-empty')).toBeNull();
        fireEvent.click(button);
        expect(onShowGoogleCourses).toHaveBeenCalled();
    });

    test('keeps the classes of earlier years, and the class can still be made by hand', () => {
        renderList({ ...google, groups: [group()] });
        expect(byTestId('classroom-class-card-g1')).toBeInTheDocument();
        fireEvent.click(byTestId('classroom-class-create'));
        expect(byTestId('classroom-class-create-dialog')).toBeInTheDocument();
    });

    test.each([
        ['a class of this year', { ...google, groups: [group({ year: 2027 })] }],
        ['a co-managed class of this year', { ...google, groups: [group({ year: 2027, role: 'co-teacher' })] }],
        ['a Microsoft teacher without a class', { groups: [] }],
        ['a Microsoft teacher with an earlier year only', { groups: [group()] }],
    ])('leaves the screen as it was for %s', (_label, props) => {
        renderList(props);
        expect(byTestId('classroom-class-import-hero')).toBeNull();
        expect(byTestId('classroom-class-create')).toHaveClass('primaryButton');
        expect(!!byTestId('classroom-class-import-gc')).toBe(!!props.onShowGoogleCourses);
    });

    test('keeps both buttons in the heading while the archived classes are shown', () => {
        renderList({ ...google, groups: [group({ year: 2027, status: 'archived' })] });
        fireEvent.click(byTestId('classroom-show-archived'));
        expect(byTestId('classroom-class-import-hero')).toBeNull();
        expect(byTestId('classroom-class-create')).toBeInTheDocument();
        expect(byTestId('classroom-class-import-gc')).toBeInTheDocument();
    });

    test('does not lead with the import until the classes arrive', () => {
        renderList({ ...google, groups: [], groupsLoaded: false });
        expect(byTestId('classroom-class-import-hero')).toBeNull();
    });

    test('does not lead with the import when the classes could not be read', () => {
        renderList({ ...google, groups: [], groupsKnown: false });
        expect(byTestId('classroom-class-import-hero')).toBeNull();
        expect(byTestId('classroom-class-import-gc')).toBeInTheDocument();
    });

    test('opens the create dialog when asked from the import screen', () => {
        const onCreateFormOpened = jest.fn();
        renderList({ ...google, groups: [], openCreateForm: true, onCreateFormOpened });
        expect(byTestId('classroom-class-create-dialog')).toBeInTheDocument();
        expect(onCreateFormOpened).toHaveBeenCalled();
    });
});

describe('TeacherClassList — going on with the standard assignments (#5416)', () => {
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

    test('leaves the list as it was when there is nothing to go on with', () => {
        renderList();
        expect(byTestId('classroom-class-unassigned')).toBeNull();
        expect(byTestId('classroom-class-left-g1')).toBeNull();
        renderList({ standardLeft: {}, unassignedGroups: [], onAssignStandard: jest.fn() });
        expect(byTestId('classroom-class-unassigned')).toBeNull();
    });

    test('offers the classes without an assignment together; the main button stays "Create a class"', () => {
        const onAssignStandard = jest.fn();
        const unassignedGroups = [group(), group({ groupId: 'g2' })];
        renderList({ groups: unassignedGroups, unassignedGroups, onAssignStandard });
        expect(byTestId('classroom-class-unassigned')).toHaveTextContent(
            '2 classes have no standard assignment yet.',
        );
        expect(document.querySelectorAll('.primaryButton')).toHaveLength(1);
        expect(byTestId('classroom-class-create')).toHaveClass('primaryButton');
        fireEvent.click(byTestId('classroom-class-unassigned-action'));
        expect(onAssignStandard).toHaveBeenCalledWith(unassignedGroups);
    });

    test('a class stopped in the middle says how many are left, and goes on', () => {
        const onContinueStandard = jest.fn();
        const standardLeft = { g1: { units: ['chat'], left: 5 }, g2: { units: ['chat'], left: 1 } };
        const groups = [group(), group({ groupId: 'g2', status: 'archived' })];
        renderList({ groups, standardLeft, onContinueStandard });
        expect(byTestId('classroom-class-left-g1')).toHaveTextContent('Not finished: 5 left');
        const button = byTestId('classroom-class-continue-g1');
        expect(button).toHaveAccessibleName(/2年1組/);
        fireEvent.click(button);
        expect(onContinueStandard).toHaveBeenCalledWith(groups[0]);
        fireEvent.click(byTestId('classroom-show-archived'));
        expect(byTestId('classroom-class-left-g2')).toBeNull();
    });

    test('while the archived classes are shown, or while busy, nothing can be started', () => {
        const props = { unassignedGroups: [group()], standardLeft: { g1: { units: ['chat'], left: 5 } } };
        const groups = [group(), group({ groupId: 'g2', status: 'archived' })];
        renderList({ ...props, groups, isLoading: true, onAssignStandard: jest.fn() });
        expect(byTestId('classroom-class-unassigned-action')).toBeDisabled();
        expect(byTestId('classroom-class-continue-g1')).toBeDisabled();
        fireEvent.click(byTestId('classroom-show-archived'));
        expect(byTestId('classroom-class-unassigned')).toBeNull();
    });
});
