/* eslint-env jest */
import '@testing-library/jest-dom';
import { render, fireEvent } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StudentJoinForm from '../../../src/components/classroom-modal/student-join-form.jsx';

const renderForm = (props = {}) =>
    render(
        <IntlProvider locale="en">
            <StudentJoinForm onJoin={jest.fn()} {...props} />
        </IntlProvider>,
    );

const getInput = (container) => container.querySelector('[data-testid="classroom-join-code-input"]');

const getSubmitButton = (container) => container.querySelector('[data-testid="classroom-join-submit"]');

describe('StudentJoinForm', () => {
    describe('input normalization', () => {
        test('should convert half-width uppercase to lowercase', () => {
            const { container } = renderForm();
            fireEvent.change(getInput(container), {
                target: { value: 'ABC234' },
            });
            expect(getInput(container).value).toBe('abc234');
        });

        test('should keep half-width lowercase as-is', () => {
            const { container } = renderForm();
            fireEvent.change(getInput(container), {
                target: { value: 'abc234' },
            });
            expect(getInput(container).value).toBe('abc234');
        });

        test('should convert full-width digits to half-width', () => {
            const { container } = renderForm();
            // \uFF12\uFF13\uFF14 = ２３４
            fireEvent.change(getInput(container), {
                target: { value: '\uFF12\uFF13\uFF14abc' },
            });
            expect(getInput(container).value).toBe('234abc');
        });

        test('should convert full-width uppercase to half-width lowercase', () => {
            const { container } = renderForm();
            // \uFF21\uFF22\uFF23 = ＡＢＣ
            fireEvent.change(getInput(container), {
                target: { value: '\uFF21\uFF22\uFF23234' },
            });
            expect(getInput(container).value).toBe('abc234');
        });

        test('should convert full-width lowercase to half-width lowercase', () => {
            const { container } = renderForm();
            // \uFF41\uFF42\uFF43 = ａｂｃ
            fireEvent.change(getInput(container), {
                target: { value: '\uFF41\uFF42\uFF43234' },
            });
            expect(getInput(container).value).toBe('abc234');
        });

        test('should reject non-alphanumeric characters', () => {
            const { container } = renderForm();
            fireEvent.change(getInput(container), {
                target: { value: 'あいうabc' },
            });
            expect(getInput(container).value).toBe('abc');
        });

        test('should reject special characters', () => {
            const { container } = renderForm();
            fireEvent.change(getInput(container), {
                target: { value: 'a-b.c!2@3#4' },
            });
            expect(getInput(container).value).toBe('abc234');
        });

        test('should handle full-width mixed with hiragana', () => {
            const { container } = renderForm();
            // ＡあＢいＣう234
            fireEvent.change(getInput(container), {
                target: {
                    value: '\uFF21\u3042\uFF22\u3044\uFF23\u3046234',
                },
            });
            expect(getInput(container).value).toBe('abc234');
        });

        test('should have maxLength of 6', () => {
            const { container } = renderForm();
            expect(getInput(container).maxLength).toBe(6);
        });
    });

    describe('submit behavior', () => {
        test('should call onJoin with lowercase code on click', () => {
            const onJoin = jest.fn();
            const { container } = renderForm({ onJoin });
            fireEvent.change(getInput(container), {
                target: { value: 'abc234' },
            });
            fireEvent.click(getSubmitButton(container));
            expect(onJoin).toHaveBeenCalledWith('abc234');
        });

        test('should disable submit when code is less than 6 chars', () => {
            const { container } = renderForm();
            fireEvent.change(getInput(container), {
                target: { value: 'abc' },
            });
            expect(getSubmitButton(container).disabled).toBe(true);
        });

        test('should call onJoin on Enter key', () => {
            const onJoin = jest.fn();
            const { container } = renderForm({ onJoin });
            fireEvent.change(getInput(container), {
                target: { value: 'abc234' },
            });
            fireEvent.keyDown(getInput(container), { key: 'Enter' });
            expect(onJoin).toHaveBeenCalledWith('abc234');
        });
    });

    describe('label and hints (#1963)', () => {
        test('the code input has a visible label', () => {
            const { getByLabelText } = renderForm();
            expect(getByLabelText('Join code (the 6 letters your teacher shows)')).toHaveAttribute(
                'data-testid',
                'classroom-join-code-input',
            );
        });

        test('the hint tells a student where the join code is', () => {
            const { getByTestId } = renderForm();
            expect(getByTestId('classroom-join-hint')).toHaveTextContent('on the board or on the screen');
        });

        test('a teacher who came here can open class management', () => {
            const onTeacherLink = jest.fn();
            const { getByTestId } = renderForm({ onTeacherLink });
            expect(getByTestId('classroom-join-teacher-hint')).toHaveTextContent('Are you a teacher?');
            fireEvent.click(getByTestId('classroom-teacher-link'));
            expect(onTeacherLink).toHaveBeenCalledTimes(1);
        });

        test('without the handler the teacher note is not shown', () => {
            const { queryByTestId } = renderForm();
            expect(queryByTestId('classroom-join-teacher-hint')).toBeNull();
        });
    });
});

describe('StudentJoinForm draft kept outside the form (#4144)', () => {
    test('starts from initialCode', () => {
        const { container } = renderForm({ initialCode: 'ab3' });
        expect(getInput(container).value).toBe('ab3');
    });

    test('tells every change (normalized) to onCodeChange', () => {
        const onCodeChange = jest.fn();
        const { container } = renderForm({ onCodeChange });
        fireEvent.change(getInput(container), { target: { value: 'AB３' } });
        expect(onCodeChange).toHaveBeenLastCalledWith('ab3');
    });

    test('a code picked from the history is told to onCodeChange', () => {
        const onCodeChange = jest.fn();
        const { container } = renderForm({
            onCodeChange,
            joinCodeHistory: [{ joinCode: 'xyz789', className: '1年1組' }],
        });
        fireEvent.change(container.querySelector('[data-testid="classroom-join-history"]'), {
            target: { value: 'xyz789' },
        });
        expect(onCodeChange).toHaveBeenLastCalledWith('xyz789');
    });
});

// The form made again with the code typed so far (#4365): the student goes on typing where they
// stopped. The input is centered, so a click in its middle would put the next letter in the middle.
describe('StudentJoinForm made again with a code typed so far (#4365)', () => {
    test('puts the focus on the input with the caret at the end', () => {
        const { container } = renderForm({ initialCode: 'ab3' });
        const input = getInput(container);
        expect(document.activeElement).toBe(input);
        expect(input.selectionStart).toBe(3);
        expect(input.selectionEnd).toBe(3);
    });

    test('does not take the focus when nothing was typed', () => {
        const { container } = renderForm();
        expect(document.activeElement).not.toBe(getInput(container));
    });
});
