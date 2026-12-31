/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StudentClassAssignments from '../../../src/components/classroom-modal/student-class-assignments.jsx';
import { resetStandardIndexCache } from '../../../src/containers/use-standard-source.js';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';

const data = {
    groupId: 'g1',
    className: '6年1組',
    topics: ['ゲーム'],
    todayAssignmentId: 'a2',
    assignments: [
        { classroomId: 'a1', name: 'はじめに', topic: null, sortDate: '2026-10-20', status: 'submitted' },
        { classroomId: 'a2', name: 'めいろ', topic: 'ゲーム', sortDate: '2026-10-27', status: 'todo' },
        { classroomId: 'a0', name: 'ねこ', topic: 'ゲーム', sortDate: '2026-10-13', status: 'returned' },
    ],
};

const noop = () => {};
const renderScreen = (props = {}, { locale = 'en', messages = {} } = {}) =>
    render(
        <IntlProvider locale={locale} messages={messages}>
            <StudentClassAssignments
                classAssignments={data}
                currentClassroomId="a1"
                now={Date.parse('2026-10-27T03:00:00Z')}
                seatNumber={3}
                onBack={noop}
                onCancelSwitch={noop}
                onSelect={noop}
                onSubmitThenSwitch={noop}
                onSwitchWithoutSubmit={noop}
                {...props}
            />
        </IntlProvider>,
    );

const openPast = () => fireEvent.click(screen.getByTestId('class-assignments-past-toggle'));

describe('StudentClassAssignments (EPIC #2704)', () => {
    test("past assignments are folded, so that today's assignment stands out (#5374)", () => {
        renderScreen();
        const toggle = screen.getByTestId('class-assignments-past-toggle');
        expect(toggle).toHaveTextContent('Past assignments (2)');
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryAllByTestId(/^class-assignment-row-/)).toHaveLength(0);
        expect(screen.queryByTestId('class-assignments-legend')).toBeNull();
        expect(screen.getByTestId('class-assignments-today-open')).toBeEnabled();
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getAllByTestId(/^class-assignment-row-/)).toHaveLength(2);
        expect(screen.getByTestId('class-assignments-legend')).toBeInTheDocument();
        fireEvent.click(toggle);
        expect(screen.queryAllByTestId(/^class-assignment-row-/)).toHaveLength(0);
    });

    test.each([
        ['en', {}, '6年1組·Seat No.'],
        ['ja', ja, '6年1組・出席番号'],
        ['ja-Hira', jaHira, '6年1組・'],
    ])('the separator before the seat number (%s, #5194)', (locale, messages, expected) => {
        renderScreen({}, { locale: locale === 'en' ? 'en' : 'ja', messages });
        const line = screen.getByTestId('student-class-assignments').firstChild.textContent.replace(/ · /g, '·');
        expect(line).toContain(expected);
    });

    test('shows the pinned assignment above the list and moves to it', () => {
        const onSelect = jest.fn();
        renderScreen({ onSelect });
        expect(screen.getByTestId('class-assignments-today')).toHaveTextContent('めいろ');
        // 📌 は帯にだけ出る（凡例の「📌 = 先生が決めた今日の課題」と対。今日の課題は行に出さない・#3808）
        expect(screen.getByTestId('class-assignments-today')).toHaveTextContent('📌');
        expect(screen.getByTestId('class-assignments-list')).not.toHaveTextContent('📌');
        fireEvent.click(screen.getByTestId('class-assignments-today-open'));
        expect(onSelect).toHaveBeenCalledWith(data.assignments[1]);
    });

    test('says "working on it" instead of the main button for the current one', () => {
        renderScreen({ currentClassroomId: 'a2' });
        expect(screen.queryByTestId('class-assignments-today-open')).toBeNull();
        expect(screen.getByTestId('class-assignments-today-current')).toBeInTheDocument();
    });

    test('rows carry the status text and the current row cannot be pressed', () => {
        const onSelect = jest.fn();
        renderScreen({ onSelect });
        openPast();
        expect(screen.getByTestId('class-assignment-row-a1')).toBeDisabled();
        expect(screen.getByTestId('class-assignment-row-a1')).toHaveTextContent('Submitted');
        fireEvent.click(screen.getByTestId('class-assignment-row-a0'));
        expect(onSelect).toHaveBeenCalledWith(data.assignments[2]);
    });

    test('choosing a row folds the list again, for when the move has to wait (#5374)', () => {
        renderScreen();
        openPast();
        expect(screen.getByTestId('class-assignment-row-a0')).toHaveTextContent('10/13');
        fireEvent.click(screen.getByTestId('class-assignment-row-a0'));
        expect(screen.getByTestId('class-assignments-past-toggle')).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryAllByTestId(/^class-assignment-row-/)).toHaveLength(0);
    });

    test("today's assignment is only in the band; past rows come newest first (#3808)", () => {
        const assignments = data.assignments.map((a) => ({ ...a, topic: null }));
        renderScreen({ classAssignments: { ...data, topics: [], todayAssignmentId: null, assignments } });
        expect(screen.getByTestId('class-assignments-today')).toHaveTextContent('めいろ');
        expect(screen.getByTestId('class-assignments-today')).not.toHaveTextContent('📌');
        openPast();
        expect(screen.queryByTestId('class-assignment-row-a2')).toBeNull();
        const rows = screen.getAllByTestId(/^class-assignment-row-/).map((el) => el.dataset.testid);
        expect(rows).toEqual(['class-assignment-row-a1', 'class-assignment-row-a0']);
    });

    test('the band has no lesson date when it is a lesson of today (#4364)', () => {
        renderScreen();
        // 📌 のめいろは授業日が今日（10/27）なので、帯に授業日を出さない。
        expect(screen.queryByTestId('class-assignments-today-date')).toBeNull();
    });

    test('with no lesson today, the band of the nearest lesson says its lesson date (#4364)', () => {
        const assignments = data.assignments
            .filter((a) => a.classroomId !== 'a2')
            .map((a) => ({ ...a, topic: null }));
        renderScreen({ classAssignments: { ...data, topics: [], todayAssignmentId: null, assignments } });
        expect(screen.getByTestId('class-assignments-today')).toHaveTextContent('はじめに');
        expect(screen.getByTestId('class-assignments-today-date')).toHaveTextContent('Lesson date 10/20');
    });

    test('later and undecided assignments are folded in "Upcoming assignments (N)" at the bottom (#3808)', () => {
        const later = [
            { classroomId: 'f1', name: 'シューティング', topic: 'ゲーム', sortDate: '2026-11-03', status: 'todo' },
            {
                classroomId: 'u1',
                name: 'まとめ',
                topic: 'ゲーム',
                sortDate: '2026-10-01T01:00:00.000Z',
                lessonDateUndecided: true,
                status: 'todo',
            },
        ];
        renderScreen({ classAssignments: { ...data, assignments: [...data.assignments, ...later] } });
        const toggle = screen.getByTestId('class-assignments-later-toggle');
        expect(toggle).toHaveTextContent('Upcoming assignments (2)');
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(toggle).not.toHaveAttribute('aria-controls');
        expect(screen.queryByTestId('class-assignment-row-f1')).toBeNull();
        expect(screen.queryByTestId('class-assignment-row-u1')).toBeNull();
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(document.getElementById(toggle.getAttribute('aria-controls'))).toBe(
            screen.getByTestId('class-assignments-later'),
        );
        const rows = screen.getAllByTestId(/^class-assignment-row-/).map((el) => el.dataset.testid);
        expect(rows.slice(-2)).toEqual(['class-assignment-row-f1', 'class-assignment-row-u1']);
        fireEvent.click(toggle);
        expect(screen.queryByTestId('class-assignment-row-f1')).toBeNull();
    });

    test('only a list of 3 lines or more keeps a minimum height when it shrinks (#3863)', () => {
        renderScreen();
        // 閉じているあいだは「これまでの課題」の 1 行だけ
        expect(screen.getByTestId('class-assignments-list')).not.toHaveAttribute('data-shrink-guard');
        openPast();
        // 開くと、その行 + a1（トピックなし）+ a0（トピック「ゲーム」の見出し + 1 行）= 4 行
        expect(screen.getByTestId('class-assignments-list')).toHaveAttribute('data-shrink-guard', 'true');
    });

    test('a short list does not get the minimum height, so no blank space is left in it (#3863)', () => {
        // 今日の課題（帯にだけ出る）と「これからの課題」1 つ: 枠の中は「これからの課題」の 1 行だけ
        const assignments = [
            { classroomId: 'a2', name: 'めいろ', topic: null, sortDate: '2026-10-27', status: 'todo' },
            { classroomId: 'f1', name: 'シューティング', topic: null, sortDate: '2026-11-03', status: 'todo' },
        ];
        renderScreen({ classAssignments: { ...data, topics: [], assignments } });
        const list = screen.getByTestId('class-assignments-list');
        expect(list).not.toHaveAttribute('data-shrink-guard');
        fireEvent.click(screen.getByTestId('class-assignments-later-toggle'));
        // 開くと「これからの課題」の行 + シューティング = 2 行のまま
        expect(list).not.toHaveAttribute('data-shrink-guard');
    });

    test('no "Upcoming assignments" when every assignment has been taught', () => {
        renderScreen();
        expect(screen.queryByTestId('class-assignments-later-toggle')).toBeNull();
    });

    test('an undecided lesson date reads "undecided", not the day it was made (#3604)', () => {
        const undecided = {
            classroomId: 'u1',
            name: '第1時',
            topic: 'ゲーム',
            sortDate: '2026-10-27T01:00:00.000Z',
            lessonDateUndecided: true,
            status: 'todo',
        };
        renderScreen({
            classAssignments: { ...data, todayAssignmentId: null, assignments: [...data.assignments, undecided] },
        });
        fireEvent.click(screen.getByTestId('class-assignments-later-toggle'));
        const row = screen.getByTestId('class-assignment-row-u1');
        expect(row).toHaveTextContent('Lesson date undecided');
        expect(row).not.toHaveTextContent('10/27');
        expect(screen.getByTestId('class-assignments-today')).toHaveTextContent('めいろ');
    });

    test('the confirmation offers submit-then-move as the main button', () => {
        const onSubmitThenSwitch = jest.fn();
        const onSwitchWithoutSubmit = jest.fn();
        renderScreen({
            switchConfirm: { to: data.assignments[1], fromName: 'はじめに' },
            onSubmitThenSwitch,
            onSwitchWithoutSubmit,
        });
        expect(screen.getByTestId('class-assignment-switch-confirm')).toHaveTextContent('めいろ');
        fireEvent.click(screen.getByTestId('class-assignment-submit-then-switch'));
        expect(onSubmitThenSwitch).toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('class-assignment-switch-without-submit'));
        expect(onSwitchWithoutSubmit).toHaveBeenCalled();
    });

    test('the confirmation says the work is not submitted yet when moving from an unsubmitted assignment', () => {
        renderScreen({ switchConfirm: { to: data.assignments[1], fromName: 'はじめに', fromSubmitted: false } });
        const body = screen.getByTestId('class-assignment-switch-confirm-body');
        expect(body).toHaveTextContent('You have not submitted your work for “はじめに”.');
        expect(body).not.toHaveTextContent('since you submitted');
    });

    test('the confirmation says the changes since submitting are not submitted when moving from a submitted one', () => {
        renderScreen({ switchConfirm: { to: data.assignments[1], fromName: 'はじめに', fromSubmitted: true } });
        const body = screen.getByTestId('class-assignment-switch-confirm-body');
        expect(body).toHaveTextContent('since you submitted');
        expect(body).not.toHaveTextContent('You have not submitted your work');
        expect(screen.getByTestId('class-assignment-submit-then-switch')).toBeInTheDocument();
        expect(screen.getByTestId('class-assignment-switch-without-submit')).toBeInTheDocument();
        expect(screen.getByTestId('class-assignment-switch-cancel')).toBeInTheDocument();
    });

    // 移るだけでは作品は閉じない。閉じるのは、移った先で別の作品を開いたとき（#5624）
    test.each([
        ['not submitted', {}],
        ['submitted', { fromSubmitted: true }],
        ['expired', { fromExpired: true }],
        ['expired, on the phone screen', { fromExpired: true }, 'mobile'],
    ])('the confirmation does not say that moving closes the work: %s', (_name, over, displayMode = null) => {
        if (displayMode) window.localStorage.setItem('smalruby:displayMode', displayMode);
        try {
            renderScreen({ switchConfirm: { to: data.assignments[1], fromName: 'はじめに', ...over } });
            const body = screen.getByTestId('class-assignment-switch-confirm-body');
            expect(body).not.toHaveTextContent('If you move, your current work will be closed');
            expect(body).toHaveTextContent(
                'Your current work will be closed if you open another one after you move.',
            );
        } finally {
            window.localStorage.clear();
        }
    });

    test.each([
        ['ja', ja, '移った先で別の作品を開くと、いまの作品は閉じます。'],
        ['ja-Hira', jaHira, 'うつった さきで べつの さくひんを ひらくと、いまの さくひんは とじます。'],
    ])('all four explanations say when the work is closed: %s', (_locale, messages, text) => {
        ['body', 'bodySubmitted', 'bodyExpired', 'bodyExpiredMobile'].forEach((key) => {
            expect(messages[`gui.classroom.classAssignments.confirm.${key}`].endsWith(text)).toBe(true);
        });
    });

    describe('the current assignment is past its storage period (#3877)', () => {
        const live = { ...data, currentExpired: true, assignments: data.assignments.slice(1) };

        test('says why in one line above the usual list of the live assignments', () => {
            const onSelect = jest.fn();
            renderScreen({ classAssignments: live, currentName: 'はじめに', onSelect });
            openPast();
            expect(screen.getByTestId('class-assignments-expired')).toHaveTextContent(
                'The storage period of your current assignment “はじめに” has ended. Choose another assignment.',
            );
            expect(screen.getByTestId('class-assignments-today')).toHaveTextContent('めいろ');
            fireEvent.click(screen.getByTestId('class-assignment-row-a0'));
            expect(onSelect).toHaveBeenCalledWith(data.assignments[2]);
            fireEvent.click(screen.getByTestId('class-assignments-today-open'));
            expect(onSelect).toHaveBeenCalledWith(data.assignments[1]);
        });

        test('without the name of the current assignment, says it without the name', () => {
            renderScreen({ classAssignments: live, currentName: null });
            expect(screen.getByTestId('class-assignments-expired')).toHaveTextContent(
                'The storage period of your current assignment has ended. Choose another assignment.',
            );
        });

        test('no such line while the current assignment is live', () => {
            renderScreen({ currentName: 'はじめに' });
            expect(screen.queryByTestId('class-assignments-expired')).toBeNull();
        });

        test('the confirmation does not offer to submit, and points to saving the work to the computer', () => {
            const onSwitchWithoutSubmit = jest.fn();
            renderScreen({
                classAssignments: live,
                switchConfirm: {
                    to: data.assignments[1],
                    fromName: 'はじめに',
                    fromSubmitted: false,
                    fromExpired: true,
                },
                onSwitchWithoutSubmit,
            });
            const body = screen.getByTestId('class-assignment-switch-confirm-body');
            expect(body).toHaveTextContent('cannot be submitted');
            expect(body).toHaveTextContent('[File] → [Save to your computer]');
            expect(body).not.toHaveTextContent('You have not submitted your work');
            expect(screen.queryByTestId('class-assignment-submit-then-switch')).toBeNull();
            expect(screen.queryByTestId('class-assignment-switch-without-submit')).toBeNull();
            expect(screen.getByTestId('class-assignment-switch-cancel')).toBeInTheDocument();
            fireEvent.click(screen.getByTestId('class-assignment-switch-move'));
            expect(onSwitchWithoutSubmit).toHaveBeenCalled();
        });

        test('on the phone screen, points to the menu of the phone screen (#4630)', () => {
            window.localStorage.setItem('smalruby:displayMode', 'mobile');
            try {
                renderScreen({
                    classAssignments: live,
                    switchConfirm: {
                        to: data.assignments[1],
                        fromName: 'はじめに',
                        fromSubmitted: false,
                        fromExpired: true,
                    },
                });
                const body = screen.getByTestId('class-assignment-switch-confirm-body');
                expect(body).toHaveTextContent('cannot be submitted');
                expect(body).toHaveTextContent('[File] → [Save As...]');
                expect(body).not.toHaveTextContent('Save to your computer');
            } finally {
                window.localStorage.clear();
            }
        });

        test('the list read after the confirmation was made says it expired: still no offer to submit', () => {
            renderScreen({
                classAssignments: live,
                switchConfirm: { to: data.assignments[1], fromName: 'はじめに', fromSubmitted: false },
            });
            expect(screen.getByTestId('class-assignment-switch-confirm-body')).toHaveTextContent(
                'cannot be submitted',
            );
            expect(screen.queryByTestId('class-assignment-submit-then-switch')).toBeNull();
            expect(screen.getByTestId('class-assignment-switch-move')).toBeInTheDocument();
        });
    });

    test('the heading shows the class name with the school year like the other student screens', () => {
        renderScreen({ classYear: 2026 });
        expect(screen.getByTestId('student-class-assignments')).toHaveTextContent('6年1組 2026 school year');
    });

    test('the heading keeps the bare class name when the school year is unknown', () => {
        renderScreen({ classYear: null });
        const text = screen.getByTestId('student-class-assignments').textContent;
        expect(text).toContain('6年1組');
        expect(text).not.toContain('school year');
    });

    test('the heading follows the school year the list returns when the teacher changed it (#3915)', () => {
        renderScreen({ classAssignments: { ...data, classYear: 2027 }, classYear: 2026 });
        const text = screen.getByTestId('student-class-assignments').textContent;
        expect(text).toContain('6年1組 2027 school year');
        expect(text).not.toContain('2026 school year');
    });

    test('the heading drops the year when the list says the class has none (#3915)', () => {
        renderScreen({ classAssignments: { ...data, classYear: null }, classYear: 2026 });
        expect(screen.getByTestId('student-class-assignments').textContent).not.toContain('school year');
    });

    test('the heading falls back to the session class name when the list returns none (#4196)', () => {
        const { className: _omit, ...withoutName } = data;
        renderScreen({
            classAssignments: { ...withoutName, classYear: 2027 },
            classDisplayName: '6年2組',
            classYear: 2026,
        });
        const text = screen.getByTestId('student-class-assignments').textContent;
        expect(text).toContain('6年2組 2027 school year');
    });

    test('the heading falls back to the session class name and year before the list is loaded (#4196)', () => {
        renderScreen({ classAssignments: null, classDisplayName: '6年2組', classYear: 2026 });
        expect(screen.getByTestId('student-class-assignments').textContent).toContain('6年2組 2026 school year');
    });

    test('the heading prefers the name the list returns over the session name (#4142)', () => {
        renderScreen({ classDisplayName: '旧6年1組', classYear: 2026 });
        const text = screen.getByTestId('student-class-assignments').textContent;
        expect(text).toContain('6年1組 2026 school year');
        expect(text).not.toContain('旧6年1組');
    });

    test('while the teacher gets the seat ready, the list says to keep working (#5374)', () => {
        renderScreen({ switchKickPending: { seatNumber: 3, toName: 'めいろ' } });
        expect(screen.getByTestId('class-assignments-kick-pending')).toHaveTextContent(
            'Your teacher is getting seat 03 of “めいろ” ready. You can keep working while you wait.',
        );
    });

    test('after one minute the notice says to call the teacher, and the wait can be stopped (#5374)', () => {
        const onStopSwitchWaiting = jest.fn();
        const createdAt = new Date(Date.now() - 61000).toISOString();
        renderScreen({ switchKickPending: { seatNumber: 3, toName: 'めいろ', createdAt }, onStopSwitchWaiting });
        expect(screen.getByTestId('class-assignments-kick-pending')).toHaveTextContent('call your teacher');
        fireEvent.click(screen.getByTestId('class-assignments-kick-stop'));
        expect(onStopSwitchWaiting).toHaveBeenCalledTimes(1);
    });
});

// 同じ授業日の課題は、先生の［授業］と同じく第何時で並べる（#3874）。第何時は目録（index.json）で引く。
describe('StudentClassAssignments — same lesson date by the session number (#3874)', () => {
    const INDEX = {
        units: [
            {
                name: 'chat',
                version: '0.1.1',
                title: 'チャットを作ろう',
                schoolType: 'jhs',
                times: [
                    { id: 'chat-3', name: 'three', number: 3, title: '3 時間め' },
                    { id: 'chat-5', name: 'five', number: 5, title: '5 時間め' },
                ],
            },
        ],
    };
    const sameDay = {
        groupId: 'g1',
        className: '6年1組',
        topics: [],
        todayAssignmentId: 'pin',
        assignments: [
            { classroomId: 'pin', name: '今日', topic: null, sortDate: '2026-12-16', status: 'todo' },
            // 第 5 時を先に作った（サーバーは作った順で返す）。目録が無くても、名前の逆の順で第 5 時が先（#4140）。
            {
                classroomId: 's5',
                name: '第5時',
                topic: null,
                sortDate: '2026-12-15',
                status: 'submitted',
                standardSource: { id: 'chat-5', version: '0.1.1' },
            },
            {
                classroomId: 's3',
                name: '第3時',
                topic: null,
                sortDate: '2026-12-15',
                status: 'submitted',
                standardSource: { id: 'chat-3', version: '0.1.1' },
            },
        ],
    };
    const rowIds = () =>
        screen
            .getAllByTestId(/^class-assignment-row-/)
            .map((el) => el.getAttribute('data-testid').replace('class-assignment-row-', ''));

    beforeEach(() => resetStandardIndexCache());
    afterEach(() => {
        delete global.fetch;
    });

    test('past lessons on the same day go by the larger session number first, like the teacher board', async () => {
        global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(INDEX) }));
        renderScreen({ classAssignments: sameDay, now: Date.parse('2026-12-16T03:00:00Z') });
        openPast();
        await waitFor(() => expect(rowIds()).toEqual(['s5', 's3']));
        expect(global.fetch.mock.calls[0][0]).toMatch(/index\.json$/);
    });

    test('goes by the name (newest first) when the catalog cannot be read, like the teacher board (#4140)', async () => {
        global.fetch = jest.fn(() => Promise.reject(new Error('offline')));
        renderScreen({ classAssignments: sameDay, now: Date.parse('2026-12-16T03:00:00Z') });
        openPast();
        await waitFor(() => expect(global.fetch).toHaveBeenCalled());
        // 第何時が分からなければ名前で比べ、過ぎた課題は逆の順（サーバーの順ではない）。
        expect(rowIds()).toEqual(['s5', 's3']);
    });
});
