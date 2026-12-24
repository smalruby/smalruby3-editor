import { fireEvent } from '@testing-library/react';
import React from 'react';
import ResetAllDialog from '../../../src/components/reset-all-dialog/reset-all-dialog.jsx';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children, contentLabel, onRequestClose }) => (
        <div aria-label={contentLabel} role="dialog">
            <button data-testid="modal-close" type="button" onClick={onRequestClose} />
            {children}
        </div>
    ),
}));

const none = { challengeCount: 0, joined: null, teacherLogin: false, overallGrade: false };

const renderDialog = (props) => {
    const handlers = { onCancel: jest.fn(), onConfirm: jest.fn(), onSave: jest.fn() };
    const view = renderWithIntl(<ResetAllDialog records={none} {...handlers} {...props} />);
    return { ...view, ...handlers };
};

const items = (view) => Array.from(view.getByTestId('reset-all-list').children).map((li) => li.textContent);

describe('ResetAllDialog', () => {
    test('says first that saved projects stay, and lists only what this device has', () => {
        const view = renderDialog();
        expect(view.getByTestId('reset-all-dialog').querySelector('p').textContent).toMatch(/saved are not deleted/);
        expect(items(view)).toHaveLength(2);
    });

    test('lists the lessons, the class and what the teacher keeps here', () => {
        const view = renderDialog({
            records: {
                challengeCount: 7,
                joined: { name: '3-2', seatNumber: 12 },
                teacherLogin: true,
                overallGrade: true,
            },
        });
        const texts = items(view);
        expect(texts).toHaveLength(5);
        expect(texts[1]).toMatch(/7/);
        expect(texts[2]).toMatch(/3-2.*12/);
        expect(texts[3]).toMatch(/overall grade/i);
    });

    test('names the overall grade settings also after the teacher logged out', () => {
        const view = renderDialog({ records: { ...none, overallGrade: true } });
        expect(items(view)[1]).toMatch(/overall grade/i);
    });

    test('resets when the deciding button is pressed', () => {
        const view = renderDialog();
        expect(view.queryByTestId('reset-all-unsaved')).toBeNull();
        fireEvent.click(view.getByTestId('reset-all-confirm'));
        expect(view.onConfirm).toHaveBeenCalledTimes(1);
    });

    test('cannot reset while the open project has unsaved changes, and offers saving', () => {
        const view = renderDialog({ unsavedProject: true });
        expect(view.getByTestId('reset-all-confirm').disabled).toBe(true);
        fireEvent.click(view.getByTestId('reset-all-save'));
        expect(view.onSave).toHaveBeenCalledTimes(1);
    });

    test('cannot reset while class management has work that is not saved', () => {
        const view = renderDialog({ unsavedTeacherWork: true });
        expect(view.getByTestId('reset-all-confirm').disabled).toBe(true);
        expect(view.getByTestId('reset-all-teacher-work')).toBeTruthy();
    });

    test('neither closes nor resets twice while it is working', () => {
        const view = renderDialog({ busy: true });
        expect(view.getByTestId('reset-all-confirm').disabled).toBe(true);
        expect(view.getByTestId('reset-all-cancel').disabled).toBe(true);
        fireEvent.click(view.getByTestId('modal-close'));
        expect(view.onCancel).not.toHaveBeenCalled();
    });
});
