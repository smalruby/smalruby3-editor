/* eslint-env jest */
/**
 * 標準課題から作った課題の［説明］のタブ（#3037）。
 *
 * - 新しい版があれば、お知らせの色で知らせ、［違いを見る］［新しい版の内容にする］を付ける。
 * - 標準課題の資料を、先生用は「先生だけ」の札で出す（版を固定した URL）。
 * - 「詳しい設定」に、標準課題の id と版を出す。
 */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherAssignmentEditor from '../../../src/components/classroom-modal/teacher-assignment-editor.jsx';

const BASE = 'http://localhost/assignments/';
const ASSIGNMENT = {
    id: 'kyou-kara-programmer-first-step',
    unit: 'kyou-kara-programmer',
    name: 'first-step',
    version: '0.1.0',
    title: 'First step',
    files: [
        { file: 'student/map.pdf', kind: 'map', audience: 'student' },
        { file: 'teacher/script.pdf', kind: 'script', audience: 'teacher' },
    ],
};

const standardOf = (over = {}) => ({
    source: { id: ASSIGNMENT.id, version: '0.1.0' },
    savedSource: { id: ASSIGNMENT.id, version: '0.1.0' },
    status: 'ready',
    assignment: ASSIGNMENT,
    baseUrl: BASE,
    newerVersion: '0.1.2',
    appliedVersion: null,
    diff: null,
    onToggleDiff: jest.fn(),
    onApplyNewVersion: jest.fn(),
    ...over,
});

const renderEditor = (standard) =>
    render(
        <IntlProvider locale="en">
            <TeacherAssignmentEditor
                editorPages={[{ text: '' }]}
                savedSettings={{ peerView: 'none', meshGroupLimit: 6 }}
                starterMode="none"
                standard={standard}
                onAddPage={jest.fn()}
                onAttachPageImage={jest.fn()}
                onChangeMeshGroupLimit={jest.fn()}
                onChangePageText={jest.fn()}
                onChangePeerView={jest.fn()}
                onMovePage={jest.fn()}
                onRemovePage={jest.fn()}
                onRemovePageImage={jest.fn()}
                onRemoveStarter={jest.fn()}
                onUseCurrentProject={jest.fn()}
                onUseFile={jest.fn()}
            />
        </IntlProvider>,
    );

describe('TeacherAssignmentEditor — a standard assignment (#3037)', () => {
    test('nothing of the standard assignments without one', () => {
        renderEditor(null);
        expect(screen.queryByTestId('classroom-standard-new-version')).toBeNull();
        expect(screen.queryByTestId('classroom-standard-materials')).toBeNull();
        expect(screen.getByTestId('classroom-assignment-advanced-summary')).not.toHaveTextContent('Standard');
    });

    test('the notice of a new version with its two buttons', () => {
        const standard = standardOf();
        renderEditor(standard);
        const notice = screen.getByTestId('classroom-standard-new-version');
        expect(notice).toHaveTextContent('A new version 0.1.2 of the standard assignment "First step" is out.');
        fireEvent.click(screen.getByTestId('classroom-standard-diff-toggle'));
        expect(standard.onToggleDiff).toHaveBeenCalledTimes(1);
    });

    test('"Use the new version" asks first; "Replace" puts the new version in (#3427)', () => {
        const standard = standardOf();
        renderEditor(standard);
        fireEvent.click(screen.getByTestId('classroom-standard-apply'));
        expect(standard.onApplyNewVersion).not.toHaveBeenCalled();
        const dialog = screen.getByTestId('classroom-standard-apply-confirm');
        expect(dialog).toHaveAttribute('role', 'dialog');
        // Not inside the notice's live region (role="status"): it is not read out as a status.
        expect(screen.getByTestId('classroom-standard-new-version')).not.toContainElement(dialog);
        expect(dialog).toHaveTextContent('Replace the text of page 1 and the lesson with version 0.1.2?');
        expect(dialog).toHaveTextContent('The image of page 1 and the other pages stay.');
        expect(screen.getByTestId('classroom-standard-apply-ok')).toHaveFocus();
        fireEvent.click(screen.getByTestId('classroom-standard-apply-ok'));
        expect(standard.onApplyNewVersion).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('classroom-standard-apply-confirm')).toBeNull();
    });

    test('"Cancel" in the dialog changes nothing (#3427)', () => {
        const standard = standardOf();
        renderEditor(standard);
        // A real click focuses the button; fireEvent.click does not.
        screen.getByTestId('classroom-standard-apply').focus();
        fireEvent.click(screen.getByTestId('classroom-standard-apply'));
        fireEvent.click(screen.getByTestId('classroom-standard-apply-cancel'));
        expect(screen.queryByTestId('classroom-standard-apply-confirm')).toBeNull();
        expect(standard.onApplyNewVersion).not.toHaveBeenCalled();
        // Back on the button that opened the dialog.
        expect(screen.getByTestId('classroom-standard-apply')).toHaveFocus();
    });

    test('after "Replace" the focus moves to the text of page 1 (#3475)', async () => {
        const standard = standardOf({ onApplyNewVersion: jest.fn(() => Promise.resolve(true)) });
        renderEditor(standard);
        // As a real click: the dialog gives the focus back to this button when it closes, and
        // page 1's text still has to take it after that.
        screen.getByTestId('classroom-standard-apply').focus();
        fireEvent.click(screen.getByTestId('classroom-standard-apply'));
        fireEvent.click(screen.getByTestId('classroom-standard-apply-ok'));
        await waitFor(() => expect(screen.getByTestId('classroom-assignment-page-text-0')).toHaveFocus());
    });

    test('the new version could not be put in: the focus stays on the button (#3475)', async () => {
        const standard = standardOf({ onApplyNewVersion: jest.fn(() => Promise.resolve(false)) });
        renderEditor(standard);
        screen.getByTestId('classroom-standard-apply').focus();
        fireEvent.click(screen.getByTestId('classroom-standard-apply'));
        fireEvent.click(screen.getByTestId('classroom-standard-apply-ok'));
        await act(() => Promise.resolve());
        expect(standard.onApplyNewVersion).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('classroom-standard-apply')).toHaveFocus();
    });

    test('the kept version could not be read: the notice has no "See the differences"', () => {
        renderEditor(standardOf({ status: 'failed', assignment: null }));
        expect(screen.getByTestId('classroom-standard-new-version')).toHaveTextContent(ASSIGNMENT.id);
        expect(screen.queryByTestId('classroom-standard-diff-toggle')).toBeNull();
        expect(screen.getByTestId('classroom-standard-apply')).toBeInTheDocument();
    });

    test('the note says the starter too when the new version put one in', () => {
        renderEditor(
            standardOf({
                source: { id: ASSIGNMENT.id, version: '0.1.2' },
                newerVersion: null,
                appliedVersion: '0.1.2',
                appliedStarter: true,
            }),
        );
        expect(screen.getByTestId('classroom-standard-applied')).toHaveTextContent(
            'page 1, the lesson and the starter',
        );
    });

    test('no notice when the kept version is the latest', () => {
        renderEditor(standardOf({ newerVersion: null }));
        expect(screen.queryByTestId('classroom-standard-new-version')).toBeNull();
    });

    test('the differences, before and after', () => {
        renderEditor(
            standardOf({
                diff: { status: 'ready', version: '0.1.2', items: [{ key: 'goal', before: 'g1', after: '' }] },
            }),
        );
        expect(screen.getByTestId('classroom-standard-diff-toggle')).toHaveTextContent('Hide the differences');
        expect(screen.getByTestId('classroom-standard-diff-goal')).toHaveTextContent('g1 → (none)');
    });

    test('the materials, the teacher one tagged "Teacher only", at the fixed version', () => {
        renderEditor(standardOf());
        const items = within(screen.getByTestId('classroom-standard-materials-files')).getAllByRole('listitem');
        expect(items).toHaveLength(2);
        expect(items[0]).toHaveTextContent('Shown to students');
        expect(items[1]).toHaveTextContent('Teacher only');
        // 先生用の資料も公開の資料（生徒の画面に出さないだけ）であることを添える（#3442）。
        expect(items[1]).toHaveTextContent("Not shown on the students' screen, but a public material");
        expect(items[0]).not.toHaveTextContent('public material');
        expect(within(items[0]).getByRole('link')).toHaveAttribute(
            'href',
            `${BASE}kyou-kara-programmer/v0.1.0/first-step/student/map.pdf`,
        );
        expect(within(items[1]).getByRole('link')).toHaveAttribute(
            'href',
            `${BASE}kyou-kara-programmer/v0.1.0/first-step/teacher/script.pdf`,
        );
    });

    test('the worksheet for the teacher has a name other than the one for the students (#3471)', () => {
        const assignment = {
            ...ASSIGNMENT,
            files: [
                { file: 'student/worksheet.pdf', kind: 'worksheet', audience: 'student' },
                { file: 'teacher/worksheet.pdf', kind: 'worksheet', audience: 'teacher' },
            ],
        };
        renderEditor(standardOf({ assignment }));
        const links = within(screen.getByTestId('classroom-standard-materials-files')).getAllByRole('link');
        expect(links.map((a) => a.textContent)).toEqual(['Worksheet', 'Worksheet (sample answers)']);
    });

    test('the advanced settings show the id and version', () => {
        renderEditor(standardOf());
        expect(screen.getByTestId('classroom-assignment-advanced-summary')).toHaveTextContent(
            'Standard assignment: version 0.1.0',
        );
        fireEvent.click(screen.getByTestId('classroom-assignment-advanced-toggle'));
        expect(screen.getByTestId('classroom-assignment-standard-source')).toHaveTextContent(
            `Standard assignment it comes from: ${ASSIGNMENT.id} version 0.1.0`,
        );
    });

    test('after "Use the new version": a note until it is saved, and the version is marked unsaved', () => {
        renderEditor(
            standardOf({
                source: { id: ASSIGNMENT.id, version: '0.1.2' },
                newerVersion: null,
                appliedVersion: '0.1.2',
            }),
        );
        expect(screen.getByTestId('classroom-standard-applied')).toHaveTextContent('version 0.1.2');
        expect(screen.getByTestId('classroom-assignment-advanced-unsaved')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-assignment-advanced-summary-standard')).toHaveAttribute(
            'data-changed',
            'true',
        );
    });
});
