/* eslint-env jest */
/**
 * The two floating panels of the assignment's［説明］(「詳しい設定」and the
 * lesson's panel) close the same way as the menus (#4337): they use
 * use-dismiss-menu.js with their toggle as the opener, and
 * - a click in the panel keeps it open,
 * - a click outside closes it,
 * - pressing the toggle again closes it,
 * - Escape closes it and puts the focus back on the toggle.
 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonSettingsField from '../../../src/components/classroom-modal/lesson-settings-field.jsx';
import TeacherAssignmentEditor from '../../../src/components/classroom-modal/teacher-assignment-editor.jsx';
import useDismissMenu from '../../../src/components/classroom-modal/use-dismiss-menu.js';
import { createLessonDraft } from '../../../src/lib/classroom-lesson-settings.js';
import TeacherEscapeScope, { pressEscape } from '../../helpers/teacher-escape-scope.jsx';

jest.mock('../../../src/components/classroom-modal/use-dismiss-menu.js', () => {
    const actual = jest.requireActual('../../../src/components/classroom-modal/use-dismiss-menu.js');
    return { __esModule: true, default: jest.fn(actual.default) };
});

const inTeacherScope = (node) =>
    render(
        <IntlProvider locale="en">
            <TeacherEscapeScope>
                <div data-testid="outside">outside</div>
                {node}
            </TeacherEscapeScope>
        </IntlProvider>,
    );

const renderEditor = () =>
    inTeacherScope(
        <TeacherAssignmentEditor
            editorPages={[{ text: '' }]}
            savedSettings={{ peerView: 'none', meshGroupLimit: 6 }}
            starterMode="none"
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
        />,
    );

const renderLesson = (onClose = jest.fn()) =>
    inTeacherScope(
        <LessonSettingsField
            draft={createLessonDraft('kyou-kara-programmer')}
            saved={null}
            onChange={jest.fn()}
            onClose={onClose}
        />,
    );

const PANELS = [
    {
        name: '「詳しい設定」of the assignment editor',
        renderIt: renderEditor,
        toggle: 'classroom-assignment-advanced-toggle',
        panel: 'classroom-assignment-advanced-panel',
    },
    {
        name: 'the lesson panel',
        renderIt: renderLesson,
        toggle: 'classroom-lesson-toggle',
        panel: 'classroom-lesson-panel',
    },
];

beforeEach(() => {
    useDismissMenu.mockClear();
});

describe.each(PANELS)('$name closes like the menus (#4337)', ({ renderIt, toggle, panel }) => {
    test('uses use-dismiss-menu.js with the toggle as the opener', () => {
        renderIt();
        fireEvent.click(screen.getByTestId(toggle));
        const call = useDismissMenu.mock.calls.find(([open]) => open === true);
        expect(call).toBeDefined();
        const [, setOpen, ref, options] = call;
        expect(typeof setOpen).toBe('function');
        expect(ref.current).toContainElement(screen.getByTestId(toggle));
        expect(options.opener.current).toBe(screen.getByTestId(toggle));
    });

    test('a click in the panel keeps it open', () => {
        renderIt();
        fireEvent.click(screen.getByTestId(toggle));
        fireEvent.mouseDown(screen.getByTestId(panel));
        expect(screen.getByTestId(panel)).toBeInTheDocument();
    });

    test('a click outside closes it', () => {
        renderIt();
        fireEvent.click(screen.getByTestId(toggle));
        fireEvent.mouseDown(screen.getByTestId('outside'));
        expect(screen.queryByTestId(panel)).toBeNull();
    });

    test('pressing the toggle again closes it', () => {
        renderIt();
        const button = screen.getByTestId(toggle);
        fireEvent.click(button);
        fireEvent.mouseDown(button);
        fireEvent.click(button);
        expect(screen.queryByTestId(panel)).toBeNull();
    });

    test('Escape closes it and puts the focus back on the toggle', () => {
        renderIt();
        fireEvent.click(screen.getByTestId(toggle));
        pressEscape(fireEvent);
        expect(screen.queryByTestId(panel)).toBeNull();
        expect(screen.getByTestId(toggle)).toHaveFocus();
    });
});

test('the lesson panel still tells the editor it closed, after a click outside (#1780)', () => {
    const onClose = jest.fn();
    renderLesson(onClose);
    fireEvent.click(screen.getByTestId('classroom-lesson-toggle'));
    fireEvent.mouseDown(screen.getByTestId('outside'));
    expect(onClose).toHaveBeenCalledTimes(1);
});

test('the lesson panel still tells the editor it closed, after Escape (#1780)', () => {
    const onClose = jest.fn();
    renderLesson(onClose);
    fireEvent.click(screen.getByTestId('classroom-lesson-toggle'));
    pressEscape(fireEvent);
    expect(onClose).toHaveBeenCalledTimes(1);
});
