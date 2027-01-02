/* eslint-env jest */
import { render } from '@testing-library/react';
import React from 'react';
import { LessonUrlOpener, resetLessonUrlOpener } from '../../../src/containers/lesson-url-opener.jsx';
import {
    clearPracticeRecords,
    keepAttempt,
    shelveAttempt,
} from '../../../src/lib/lessons/answer-problems/practice-store';

describe('LessonUrlOpener container', () => {
    beforeEach(() => {
        resetLessonUrlOpener();
    });

    test('opens the lesson of the URL once, also after a remount (PC <-> SP layout switch)', () => {
        const onOpenLessonUrl = jest.fn();
        const first = render(
            <LessonUrlOpener lessonParam="kyou-kara-programmer/blocks-l1" onOpenLessonUrl={onOpenLessonUrl} />,
        );
        expect(onOpenLessonUrl).toHaveBeenCalledTimes(1);
        expect(onOpenLessonUrl).toHaveBeenCalledWith('kyou-kara-programmer/blocks-l1', { teacherLoggedIn: false });
        first.rerender(
            <LessonUrlOpener
                lessonParam="kyou-kara-programmer/blocks-l1"
                teacherLoggedIn
                onOpenLessonUrl={onOpenLessonUrl}
            />,
        );
        first.unmount();
        render(<LessonUrlOpener lessonParam="kyou-kara-programmer/blocks-l1" onOpenLessonUrl={onOpenLessonUrl} />);
        expect(onOpenLessonUrl).toHaveBeenCalledTimes(1);
    });

    test('does nothing without the parameter', () => {
        const onOpenLessonUrl = jest.fn();
        render(<LessonUrlOpener onOpenLessonUrl={onOpenLessonUrl} />);
        expect(onOpenLessonUrl).not.toHaveBeenCalled();
    });

    test('tells that a teacher is logged in (not counted on GA)', () => {
        const onOpenLessonUrl = jest.fn();
        render(
            <LessonUrlOpener lessonParam="kyou-kara-programmer" teacherLoggedIn onOpenLessonUrl={onOpenLessonUrl} />,
        );
        expect(onOpenLessonUrl).toHaveBeenCalledWith('kyou-kara-programmer', { teacherLoggedIn: true });
    });

    test('treats a teacher login kept on this browser as a teacher (it comes back after the start)', () => {
        const onOpenLessonUrl = jest.fn();
        render(
            <LessonUrlOpener
                lessonParam="kyou-kara-programmer"
                teacherLoginStored={() => true}
                onOpenLessonUrl={onOpenLessonUrl}
            />,
        );
        expect(onOpenLessonUrl).toHaveBeenCalledWith('kyou-kara-programmer', { teacherLoggedIn: true });
    });

    test('reads the teacher login kept in localStorage', () => {
        window.localStorage.setItem('smalruby:classroomTeacher', JSON.stringify({ provider: 'google' }));
        try {
            const onOpenLessonUrl = jest.fn();
            render(<LessonUrlOpener lessonParam="kyou-kara-programmer" onOpenLessonUrl={onOpenLessonUrl} />);
            expect(onOpenLessonUrl).toHaveBeenCalledWith('kyou-kara-programmer', { teacherLoggedIn: true });
        } finally {
            window.localStorage.clear();
        }
    });

    describe('a practice which was going on when the page was closed', () => {
        const LESSON = 'full-practice-l1';
        const AT = 'full-practice-l1-blank';
        const keep = () =>
            keepAttempt({
                lessonId: LESSON,
                mode: 'timed',
                at: AT,
                answers: {},
                ms: 1000,
                startedAt: '2027-01-02T10:00:00.000Z',
            });
        const start = (props = {}) => {
            const onOpenLessonUrl = jest.fn();
            const onResume = jest.fn();
            render(<LessonUrlOpener onOpenLessonUrl={onOpenLessonUrl} onResume={onResume} {...props} />);
            return { onOpenLessonUrl, onResume };
        };
        const reloaded = () => {
            performance.getEntriesByType = () => [{ type: 'reload' }];
        };
        const { getEntriesByType } = performance;
        beforeEach(() => {
            window.localStorage.clear();
            clearPracticeRecords('');
            keep();
        });
        afterEach(() => {
            performance.getEntriesByType = getEntriesByType;
            window.history.replaceState(null, '', '/');
            window.localStorage.clear();
        });

        test('opens by itself at the same question', () => {
            const { onOpenLessonUrl, onResume } = start();
            expect(onResume).toHaveBeenCalledWith(AT, false);
            expect(onOpenLessonUrl).not.toHaveBeenCalled();
        });

        test('opens at the same question also from the URL of another question of the round', () => {
            const url = `full-practice/${LESSON}/full-practice-l1-table`;
            const opened = start({ lessonParam: url });
            expect(opened.onOpenLessonUrl).toHaveBeenCalledWith(url, { teacherLoggedIn: false });
            expect(opened.onResume).toHaveBeenCalledWith(AT, false);
        });

        test('the URL of another lesson wins, except when the page is only loaded again', () => {
            const lessonParam = 'trace-table/trace-table-l1/trace-table-l1-table';
            const opened = start({ lessonParam });
            expect(opened.onOpenLessonUrl).toHaveBeenCalledTimes(1);
            expect(opened.onResume).not.toHaveBeenCalled();
            resetLessonUrlOpener();
            reloaded();
            const again = start({ lessonParam });
            expect(again.onOpenLessonUrl).not.toHaveBeenCalled();
            expect(again.onResume).toHaveBeenCalledWith(AT, false);
        });

        test('a link to a project or to a class is opened as usual', () => {
            expect(start({ classcode: 'abc' }).onResume).not.toHaveBeenCalled();
            resetLessonUrlOpener();
            window.location.hash = '#123';
            expect(start().onResume).not.toHaveBeenCalled();
        });

        test('a link to a tutorial is opened as usual, except when the page is only loaded again', () => {
            window.history.replaceState(null, '', '?tutorial=getStarted');
            expect(start().onResume).not.toHaveBeenCalled();
            resetLessonUrlOpener();
            reloaded();
            expect(start().onResume).toHaveBeenCalledWith(AT, false);
        });

        test('only when the page is opened: not by a remount (PC <-> SP layout switch) after it began', () => {
            clearPracticeRecords('');
            const first = render(<LessonUrlOpener onOpenLessonUrl={jest.fn()} onResume={jest.fn()} />);
            keep();
            first.unmount();
            expect(start().onResume).not.toHaveBeenCalled();
        });

        test('does not open when another project ended the lesson', () => {
            shelveAttempt();
            expect(start().onResume).not.toHaveBeenCalled();
        });

        test('does not open on a phone', () => {
            const { matchMedia } = window;
            window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
            try {
                expect(start().onResume).not.toHaveBeenCalled();
            } finally {
                window.matchMedia = matchMedia;
            }
        });
    });
});
