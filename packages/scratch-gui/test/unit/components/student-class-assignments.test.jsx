/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StudentClassAssignments from '../../../src/components/classroom-modal/student-class-assignments.jsx';

const data = {
    groupId: 'g1',
    className: '6年1組',
    topics: ['ゲーム'],
    todayAssignmentId: 'a2',
    assignments: [
        { classroomId: 'a1', name: 'はじめに', topic: null, sortDate: '2026-10-20', status: 'submitted' },
        { classroomId: 'a2', name: 'めいろ', topic: 'ゲーム', sortDate: '2026-10-27', status: 'todo' },
    ],
};

const noop = () => {};
const renderScreen = (props = {}) =>
    render(
        <IntlProvider locale="en">
            <StudentClassAssignments
                classAssignments={data}
                currentClassroomId="a1"
                now={Date.parse('2026-10-27T03:00:00Z')}
                seatNumber={3}
                onBack={noop}
                onCancelSwitch={noop}
                onCancelSwitchKick={noop}
                onConfirmSwitchKick={noop}
                onSelect={noop}
                onSubmitThenSwitch={noop}
                onSwitchWithoutSubmit={noop}
                {...props}
            />
        </IntlProvider>,
    );

describe('StudentClassAssignments (EPIC #2704)', () => {
    test('shows the pinned assignment above the list and moves to it', () => {
        const onSelect = jest.fn();
        renderScreen({ onSelect });
        expect(screen.getByTestId('class-assignments-today')).toHaveTextContent('めいろ');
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
        expect(screen.getByTestId('class-assignment-row-a1')).toBeDisabled();
        expect(screen.getByTestId('class-assignment-row-a1')).toHaveTextContent('Submitted');
        fireEvent.click(screen.getByTestId('class-assignment-row-a2'));
        expect(onSelect).toHaveBeenCalledWith(data.assignments[1]);
        expect(screen.getByTestId('class-assignment-row-a2')).toHaveTextContent('10/27');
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

    test('a taken seat opens the kick request dialog', () => {
        renderScreen({ switchKickDialog: { seatNumber: 3 } });
        expect(screen.getByTestId('kick-request-confirm-dialog')).toBeInTheDocument();
    });
});
