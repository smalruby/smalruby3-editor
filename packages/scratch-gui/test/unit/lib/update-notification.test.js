import {
    isStudentInClass,
    nextUpdateNotification,
    updateNotificationOnFound,
} from '../../../src/lib/update-notification';

describe('update-notification', () => {
    describe('isStudentInClass', () => {
        test('is true when a student has a class name and a seat number', () => {
            expect(
                isStudentInClass({
                    classroomClassName: '1年1組',
                    classroomSeatNumber: 3,
                }),
            ).toBe(true);
        });

        test('is false without a class name or a seat number', () => {
            expect(isStudentInClass({ classroomClassName: '1年1組', classroomSeatNumber: null })).toBe(false);
            expect(isStudentInClass({ classroomClassName: null, classroomSeatNumber: 3 })).toBe(false);
            expect(isStudentInClass({})).toBe(false);
        });

        test('is false while a teacher is logged in', () => {
            expect(
                isStudentInClass({
                    classroomClassName: '1年1組',
                    classroomSeatNumber: 3,
                    classroomTeacherLoggedIn: true,
                }),
            ).toBe(false);
        });
    });

    describe('updateNotificationOnFound', () => {
        test('shows the notification right away when nothing holds it back', () => {
            expect(
                updateNotificationOnFound({
                    shown: false,
                    pending: false,
                    projectChanged: false,
                    studentInClass: false,
                }),
            ).toEqual({ shown: true, pending: false });
        });

        test('holds the notification while the project has unsaved changes', () => {
            expect(
                updateNotificationOnFound({
                    shown: false,
                    pending: false,
                    projectChanged: true,
                    studentInClass: false,
                }),
            ).toEqual({ shown: false, pending: true });
        });

        test('holds the notification while a student is in a class', () => {
            expect(
                updateNotificationOnFound({
                    shown: false,
                    pending: false,
                    projectChanged: false,
                    studentInClass: true,
                }),
            ).toEqual({ shown: false, pending: true });
        });

        test('holds the notification while a teacher is logged in', () => {
            expect(
                updateNotificationOnFound({
                    shown: false,
                    pending: false,
                    projectChanged: false,
                    studentInClass: false,
                    teacherLoggedIn: true,
                }),
            ).toEqual({ shown: false, pending: true });
        });

        test('keeps an already shown notification even with unsaved changes', () => {
            expect(
                updateNotificationOnFound({
                    shown: true,
                    pending: false,
                    projectChanged: true,
                    studentInClass: false,
                }),
            ).toEqual({ shown: true, pending: false });
        });
    });

    describe('nextUpdateNotification', () => {
        // The project was saved, or the student left the class: both end in this state
        test('shows the held notification once nothing holds it back', () => {
            expect(
                nextUpdateNotification({
                    shown: false,
                    pending: true,
                    projectChanged: false,
                    studentInClass: false,
                }),
            ).toEqual({ shown: true, pending: false });
        });

        test('waits for the save after the student leaves with unsaved changes', () => {
            expect(
                nextUpdateNotification({
                    shown: false,
                    pending: true,
                    projectChanged: true,
                    studentInClass: false,
                }),
            ).toEqual({ shown: false, pending: true });
        });

        test('keeps holding while the student stays in the class', () => {
            expect(
                nextUpdateNotification({
                    shown: false,
                    pending: true,
                    projectChanged: false,
                    studentInClass: true,
                }),
            ).toEqual({ shown: false, pending: true });
        });

        test('hides a shown notification when a student joins a class, and holds it', () => {
            expect(
                nextUpdateNotification({
                    shown: true,
                    pending: false,
                    projectChanged: false,
                    studentInClass: true,
                }),
            ).toEqual({ shown: false, pending: true });
        });

        test('hides a shown notification when a teacher logs in, and holds it', () => {
            expect(
                nextUpdateNotification({
                    shown: true,
                    pending: false,
                    projectChanged: false,
                    studentInClass: false,
                    teacherLoggedIn: true,
                }),
            ).toEqual({ shown: false, pending: true });
        });

        test('shows the held notification once the teacher logs out', () => {
            expect(
                nextUpdateNotification({
                    shown: false,
                    pending: true,
                    projectChanged: false,
                    studentInClass: false,
                    teacherLoggedIn: false,
                }),
            ).toEqual({ shown: true, pending: false });
        });

        test('keeps a shown notification when the project gets changed', () => {
            expect(
                nextUpdateNotification({
                    shown: true,
                    pending: false,
                    projectChanged: true,
                    studentInClass: false,
                }),
            ).toEqual({ shown: true, pending: false });
        });

        test('stays empty when no update was found', () => {
            expect(
                nextUpdateNotification({
                    shown: false,
                    pending: false,
                    projectChanged: false,
                    studentInClass: true,
                }),
            ).toEqual({ shown: false, pending: false });
        });
    });

    describe('class hours (textbook layout)', () => {
        test('holds a found update during class hours', () => {
            expect(
                updateNotificationOnFound({
                    shown: false,
                    pending: false,
                    projectChanged: false,
                    studentInClass: false,
                    classHours: true,
                }),
            ).toEqual({ shown: false, pending: true });
        });

        test('hides a shown notification when class hours begin, and shows it after them', () => {
            const held = nextUpdateNotification({
                shown: true,
                pending: false,
                projectChanged: false,
                studentInClass: false,
                classHours: true,
            });
            expect(held).toEqual({ shown: false, pending: true });
            expect(
                nextUpdateNotification({ ...held, projectChanged: false, studentInClass: false, classHours: false }),
            ).toEqual({ shown: true, pending: false });
        });
    });
});
