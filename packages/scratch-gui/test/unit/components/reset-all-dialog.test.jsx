import { fireEvent } from '@testing-library/react';
import React from 'react';
import ResetAllDialog from '../../../src/components/reset-all-dialog/reset-all-dialog.jsx';
import en from '../../../src/locales/en.js';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children, contentLabel, headerTitle, onRequestClose }) => (
        <div aria-label={contentLabel} role="dialog">
            <button data-testid="modal-close" type="button" onClick={onRequestClose} />
            <div data-testid="modal-title">{headerTitle}</div>
            {children}
        </div>
    ),
}));

jest.mock('../../../src/components/reset-all-dialog/reset-all-dialog.css', () => ({ title: 'title' }));

const none = { challengeCount: 0, joined: null, teacherLogin: false, overallGrade: false };

const renderDialog = (props, intlOptions) => {
    const handlers = { onCancel: jest.fn(), onConfirm: jest.fn(), onSave: jest.fn() };
    const view = renderWithIntl(<ResetAllDialog records={none} {...handlers} {...props} />, intlOptions);
    return { ...view, ...handlers };
};

const items = (view) => Array.from(view.getByTestId('reset-all-list').children).map((li) => li.textContent);

describe('ResetAllDialog', () => {
    test('says first that saved projects stay, and lists only what this device has', () => {
        const view = renderDialog();
        expect(view.getByTestId('reset-all-dialog').querySelector('p').textContent).toMatch(/saved are not deleted/);
        expect(items(view)).toHaveLength(2);
    });

    test.each([
        ['en', en, ['Reset all settings and records?']],
        ['ja', ja, ['すべての設定と記録を', 'リセットしますか？']],
        ['ja-Hira', jaHira, ['すべてのせっていときろくを', 'リセットしますか？']],
    ])(
        'the title in %s can wrap between the phrases, and names the dialog without the marks',
        (locale, messages, phrases) => {
            const view = renderDialog({}, { locale, messages });
            const title = view.getByTestId('modal-title').firstElementChild;
            expect(title.className).toBe('title');
            expect(title.textContent.split('\u200B')).toEqual(phrases);
            expect(view.getByRole('dialog').getAttribute('aria-label')).toBe(phrases.join(''));
        },
    );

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

    describe.each([
        [
            'en',
            en,
            {
                both: 'Joining the class (3-2, seat number 7)',
                nameOnly: 'Joining the class (3-2)',
                seatOnly: 'Joining the class (seat number 7)',
                neither: 'Joining the class',
            },
        ],
        [
            'ja',
            ja,
            {
                both: 'クラスへの参加（3-2・出席番号7）',
                nameOnly: 'クラスへの参加（3-2）',
                seatOnly: 'クラスへの参加（出席番号7）',
                neither: 'クラスへの参加',
            },
        ],
        [
            'ja-Hira',
            jaHira,
            {
                both: 'クラスへのさんか（3-2・しゅっせきばんごう7）',
                nameOnly: 'クラスへのさんか（3-2）',
                seatOnly: 'クラスへのさんか（しゅっせきばんごう7）',
                neither: 'クラスへのさんか',
            },
        ],
    ])('the class in %s', (locale, messages, expected) => {
        test.each([
            ['both', { name: '3-2', seatNumber: 7 }],
            ['nameOnly', { name: '3-2', seatNumber: null }],
            ['seatOnly', { name: null, seatNumber: 7 }],
            ['neither', { name: null, seatNumber: null }],
        ])('names only what the record has: %s', (key, joined) => {
            const view = renderDialog({ records: { ...none, joined } }, { locale, messages });
            // The first node is the line itself; the note about leaving follows it.
            const line = view.getByTestId('reset-all-list').children[1].firstChild.textContent;
            expect(line).toBe(expected[key]);
        });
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
