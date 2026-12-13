/* eslint-env jest */
/**
 * クラス管理の確認のダイアログ（#3000）: 画面を離れる・取り消せない・外のサイトへ出るときの形。
 * 上に問い、下に説明、右下に［キャンセル］と決める方。決める方にはじめからフォーカス。
 * 先生のクラス管理では、Esc は［キャンセル］と同じ（#3484）。送っているあいだは Esc でも閉じない。
 */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React, { useState } from 'react';
import { IntlProvider } from 'react-intl';
import ClassroomConfirmDialog from '../../../src/components/classroom-modal/classroom-confirm-dialog.jsx';
import TeacherEscapeScope, { pressEscape } from '../../helpers/teacher-escape-scope.jsx';

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

const renderDialog = (props = {}) => {
    const onCancel = jest.fn();
    const onConfirm = jest.fn();
    const onOuterKeyDown = jest.fn();
    render(
        <IntlProvider locale="en">
            {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
            <div onKeyDown={onOuterKeyDown}>
                <ClassroomConfirmDialog
                    cancelLabel="Cancel"
                    cancelTestId="dlg-cancel"
                    confirmLabel="Open"
                    confirmTestId="dlg-confirm"
                    testId="dlg"
                    title="Open an external site?"
                    onCancel={onCancel}
                    onConfirm={onConfirm}
                    {...props}
                >
                    <p>{'docs.google.com'}</p>
                </ClassroomConfirmDialog>
            </div>
        </IntlProvider>,
    );
    return { onCancel, onConfirm, onOuterKeyDown };
};

describe('ClassroomConfirmDialog (#3000)', () => {
    test('is a modal dialog named by its question, with the description under it', () => {
        renderDialog();
        const dialog = byTestId('dlg');
        expect(dialog).toHaveAttribute('role', 'dialog');
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        const titleId = dialog.getAttribute('aria-labelledby');
        expect(document.getElementById(titleId).textContent).toBe('Open an external site?');
        expect(dialog.textContent).toContain('docs.google.com');
    });

    test('the deciding button has the focus from the start, and comes after Cancel', () => {
        renderDialog();
        expect(byTestId('dlg-confirm')).toHaveFocus();
        const buttons = Array.from(byTestId('dlg').querySelectorAll('button, a'));
        expect(buttons.indexOf(byTestId('dlg-cancel'))).toBeLessThan(buttons.indexOf(byTestId('dlg-confirm')));
    });

    test('Cancel closes the dialog; outside the teacher screen Escape is not handled here', () => {
        const { onCancel, onOuterKeyDown } = renderDialog();
        fireEvent.click(byTestId('dlg-cancel'));
        expect(onCancel).toHaveBeenCalledTimes(1);
        fireEvent.keyDown(byTestId('dlg-confirm'), { key: 'Escape' });
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onOuterKeyDown).toHaveBeenCalledTimes(1);
    });

    test('in the teacher screen, Escape is Cancel and the focus goes back to the opener (#3484)', () => {
        const Opener = ({ isLoading }) => {
            const [open, setOpen] = useState(false);
            return (
                <IntlProvider locale="en">
                    <TeacherEscapeScope>
                        <button data-testid="opener" type="button" onClick={() => setOpen(true)}>
                            {'Remove'}
                        </button>
                        {open ? (
                            <ClassroomConfirmDialog
                                cancelLabel="Cancel"
                                cancelTestId="dlg-cancel"
                                confirmLabel="Remove"
                                confirmTestId="dlg-confirm"
                                isLoading={isLoading}
                                testId="dlg"
                                title="Remove?"
                                onCancel={() => setOpen(false)}
                                onConfirm={() => {}}
                            />
                        ) : null}
                    </TeacherEscapeScope>
                </IntlProvider>
            );
        };
        const { unmount } = render(<Opener isLoading={false} />);
        byTestId('opener').focus();
        fireEvent.click(byTestId('opener'));
        pressEscape(fireEvent);
        expect(byTestId('dlg')).toBeNull();
        expect(byTestId('opener')).toHaveFocus();
        unmount();

        // While a request is in flight (both buttons wait), Escape does not close it.
        render(<Opener isLoading />);
        byTestId('opener').focus();
        fireEvent.click(byTestId('opener'));
        pressEscape(fireEvent);
        expect(byTestId('dlg')).not.toBeNull();
    });

    test('after it closes, the focus goes back to the button that opened it', () => {
        const Opener = () => {
            const [open, setOpen] = useState(false);
            return (
                <IntlProvider locale="en">
                    <button data-testid="opener" type="button" onClick={() => setOpen(true)}>
                        {'Supplement'}
                    </button>
                    {open ? (
                        <ClassroomConfirmDialog
                            cancelLabel="Cancel"
                            cancelTestId="dlg-cancel"
                            confirmLabel="Open"
                            confirmTestId="dlg-confirm"
                            testId="dlg"
                            title="Open an external site?"
                            onCancel={() => setOpen(false)}
                            onConfirm={() => setOpen(false)}
                        />
                    ) : null}
                </IntlProvider>
            );
        };
        render(<Opener />);
        byTestId('opener').focus();
        fireEvent.click(byTestId('opener'));
        expect(byTestId('dlg-confirm')).toHaveFocus();
        fireEvent.click(byTestId('dlg-cancel'));
        expect(byTestId('dlg')).toBeNull();
        expect(byTestId('opener')).toHaveFocus();
    });

    test('while a request is in flight both buttons are disabled and the dialog is busy (Escape cannot hide it)', () => {
        renderDialog({ isLoading: true });
        expect(byTestId('dlg-cancel')).toBeDisabled();
        expect(byTestId('dlg-confirm')).toBeDisabled();
        // use-escape-to-close.js does nothing on Escape while a dialog is busy (#3484).
        expect(byTestId('dlg')).toHaveAttribute('aria-busy', 'true');
    });

    test('is not busy without a request in flight', () => {
        renderDialog();
        expect(byTestId('dlg')).toHaveAttribute('aria-busy', 'false');
    });

    test('the deciding button runs onConfirm', () => {
        const { onConfirm } = renderDialog();
        fireEvent.click(byTestId('dlg-confirm'));
        expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    test('with confirmHref the deciding button is a link that opens a new tab, with the external link icon', () => {
        const { onConfirm } = renderDialog({ confirmHref: 'https://docs.google.com/document/d/abc/view' });
        const link = byTestId('dlg-confirm');
        expect(link.tagName).toBe('A');
        expect(link).toHaveAttribute('href', 'https://docs.google.com/document/d/abc/view');
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        expect(link).toHaveFocus();
        expect(link.querySelector('[data-testid="external-link-icon"]')).toBeInTheDocument();
        expect(link.textContent).not.toContain('↗');
        fireEvent.click(link);
        expect(onConfirm).toHaveBeenCalledTimes(1);
    });
    test('confirmDisabled disables only the deciding button (e.g. until a required field is filled #3009)', () => {
        const { onCancel } = renderDialog({ confirmDisabled: true });
        expect(byTestId('dlg-confirm')).toBeDisabled();
        expect(byTestId('dlg-cancel')).not.toBeDisabled();
        fireEvent.click(byTestId('dlg-cancel'));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    test('with focusConfirm false, a field in the body keeps the focus, and it still goes back to the opener', () => {
        const Opener = () => {
            const [open, setOpen] = useState(false);
            return (
                <IntlProvider locale="en">
                    <button data-testid="opener" type="button" onClick={() => setOpen(true)}>
                        {'Report'}
                    </button>
                    {open ? (
                        <ClassroomConfirmDialog
                            cancelLabel="Cancel"
                            cancelTestId="dlg-cancel"
                            confirmLabel="Send"
                            confirmTestId="dlg-confirm"
                            focusConfirm={false}
                            testId="dlg"
                            title="Report this?"
                            onCancel={() => setOpen(false)}
                            onConfirm={() => setOpen(false)}
                        >
                            {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
                            <textarea autoFocus aria-label="Reason" data-testid="dlg-field" />
                        </ClassroomConfirmDialog>
                    ) : null}
                </IntlProvider>
            );
        };
        render(<Opener />);
        byTestId('opener').focus();
        fireEvent.click(byTestId('opener'));
        expect(byTestId('dlg-field')).toHaveFocus();
        fireEvent.click(byTestId('dlg-cancel'));
        expect(byTestId('opener')).toHaveFocus();
    });
});
