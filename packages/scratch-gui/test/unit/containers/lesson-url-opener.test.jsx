/* eslint-env jest */
import { render } from '@testing-library/react';
import React from 'react';
import { LessonUrlOpener, resetLessonUrlOpener } from '../../../src/containers/lesson-url-opener.jsx';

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
});
