/* eslint-env jest */
/**
 * 課題の［説明］タブの［スターターから説明を作る］（#2517）。
 *
 * - AI のボタン（「AI」の印つき）。スターターがあるときだけ押せ、無いときは理由を 1 行出す。
 * - 作っているあいだは「説明を作っています…」にして押せなくする。
 * - 1 ページめに文があるときは、確認の枠で［やめる］［置きかえる］を聞く。
 * - 案を入れたら「AI の案です…」、失敗したら何が起きたかを 1 行出す。
 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherAssignmentEditor from '../../../src/components/classroom-modal/teacher-assignment-editor.jsx';

const renderEditor = (props = {}) => {
    const handlers = {
        onDescribeFromStarter: jest.fn(),
        onCancelDescribeFromStarter: jest.fn(),
    };
    render(
        <IntlProvider locale="en">
            <TeacherAssignmentEditor
                editorPages={[{ text: '' }]}
                starterMode="new"
                starterSource={{ source: 'current-project' }}
                starterDescribe={{ status: 'idle', message: '' }}
                onAddPage={jest.fn()}
                onAttachPageImage={jest.fn()}
                onChangePageText={jest.fn()}
                onMovePage={jest.fn()}
                onRemovePage={jest.fn()}
                onRemovePageImage={jest.fn()}
                onRemoveStarter={jest.fn()}
                onUseCurrentProject={jest.fn()}
                onUseFile={jest.fn()}
                {...handlers}
                {...props}
            />
        </IntlProvider>,
    );
    return handlers;
};

const button = () => screen.getByTestId('classroom-assignment-describe-starter');

describe('TeacherAssignmentEditor — the description drafted from the starter (#2517)', () => {
    test('is an AI button that can be pressed when there is a starter', () => {
        const { onDescribeFromStarter } = renderEditor();
        expect(button()).toBeEnabled();
        expect(button()).toHaveTextContent('Draft the description from the starter');
        expect(button().querySelector('[data-testid="ask-ai-mark"]')).not.toBeNull();
        expect(screen.queryByTestId('classroom-assignment-describe-starter-reason')).toBeNull();
        fireEvent.click(button());
        expect(onDescribeFromStarter).toHaveBeenCalledTimes(1);
    });

    test('cannot be pressed without a starter, and says why', () => {
        renderEditor({ starterMode: 'none', starterSource: null });
        expect(button()).toBeDisabled();
        expect(screen.getByTestId('classroom-assignment-describe-starter-reason')).toHaveTextContent(
            'Set a starter project to use this.',
        );
    });

    test('a kept starter can be used too', () => {
        renderEditor({ starterMode: 'keep', starterSource: null, hasExistingStarter: true });
        expect(button()).toBeEnabled();
    });

    test('while drafting the button says so and cannot be pressed', () => {
        renderEditor({ starterDescribe: { status: 'running', message: '' } });
        expect(button()).toBeDisabled();
        expect(button()).toHaveAttribute('aria-busy', 'true');
        expect(button()).toHaveTextContent('Drafting the description…');
    });

    test('asks before replacing page 1', () => {
        const { onDescribeFromStarter, onCancelDescribeFromStarter } = renderEditor({
            starterDescribe: { status: 'confirm', message: '' },
        });
        expect(screen.getByTestId('classroom-assignment-describe-starter-confirm')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('classroom-assignment-describe-starter-cancel'));
        expect(onCancelDescribeFromStarter).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByTestId('classroom-assignment-describe-starter-replace'));
        expect(onDescribeFromStarter).toHaveBeenCalledWith({ confirmed: true });
    });

    test('after the draft, tells the teacher to read and fix it before saving', () => {
        renderEditor({ starterDescribe: { status: 'drafted', message: '' } });
        expect(screen.getByTestId('classroom-assignment-describe-starter-drafted')).toHaveTextContent(
            "This is the AI's draft. Read it, fix it, and then save.",
        );
    });

    test('a failure shows its message in one line', () => {
        renderEditor({ starterDescribe: { status: 'failed', message: 'もう一度押してください。' } });
        expect(screen.getByTestId('classroom-assignment-describe-starter-error')).toHaveTextContent(
            'もう一度押してください。',
        );
    });

    test('is not shown when the screen does not offer it', () => {
        renderEditor({ onDescribeFromStarter: undefined });
        expect(screen.queryByTestId('classroom-assignment-describe-starter')).toBeNull();
    });
});
