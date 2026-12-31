/* eslint-env jest */
/**
 * 提出確認と「提出できました ✓」(#1795)。主ボタンは 1 つ（右）・「やめる」は小さなリンク（左）。
 * 提出済み・返却済みからは「もう一度提出します」の再提出の流れになる。
 */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StudentSubmitConfirm from '../../../src/components/classroom-modal/student-submit-confirm.jsx';
import StudentSubmitDone from '../../../src/components/classroom-modal/student-submit-done.jsx';

const withIntl = (node) => render(<IntlProvider locale="en">{node}</IntlProvider>);

const props = (extra = {}) => ({
    onCancelSubmit: jest.fn(),
    onConfirmSubmit: jest.fn(),
    thumbnailDataUrl: 'data:image/png;base64,x',
    workName: '第5時',
    onChangeWorkName: jest.fn(),
    onLeaveWorkName: jest.fn(),
    ...extra,
});

describe('StudentSubmitConfirm', () => {
    test('提出の失敗の文が出たら、その文を見える所へ寄せる (#4630)', () => {
        const scrollIntoView = jest.fn();
        const original = window.HTMLElement.prototype.scrollIntoView;
        window.HTMLElement.prototype.scrollIntoView = scrollIntoView;
        try {
            const { rerender, getByTestId } = withIntl(<StudentSubmitConfirm {...props()} />);
            expect(scrollIntoView).not.toHaveBeenCalled();
            rerender(
                <IntlProvider locale="en">
                    <StudentSubmitConfirm {...props({ error: 'Could not send your project.' })} />
                </IntlProvider>,
            );
            expect(getByTestId('classroom-error')).toHaveTextContent('Could not send your project.');
            expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
        } finally {
            window.HTMLElement.prototype.scrollIntoView = original;
        }
    });

    test('確かめ中に出たエラーも、確かめが終わって文が出たら見える所へ寄せる (#4630)', () => {
        const scrollIntoView = jest.fn();
        const original = window.HTMLElement.prototype.scrollIntoView;
        window.HTMLElement.prototype.scrollIntoView = scrollIntoView;
        try {
            const { rerender } = withIntl(<StudentSubmitConfirm {...props({ checking: true, error: 'Oops.' })} />);
            expect(scrollIntoView).not.toHaveBeenCalled();
            rerender(
                <IntlProvider locale="en">
                    <StudentSubmitConfirm {...props({ checking: false, error: 'Oops.' })} />
                </IntlProvider>,
            );
            expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
        } finally {
            window.HTMLElement.prototype.scrollIntoView = original;
        }
    });

    test('はじめての提出は「作品を提出します」と主ボタン「提出する」', () => {
        const p = props();
        const { getByTestId } = withIntl(<StudentSubmitConfirm {...p} />);
        expect(getByTestId('classroom-phase-submit-confirm')).toHaveTextContent('Submit your project');
        expect(getByTestId('classroom-submit-confirm')).toHaveTextContent('Submit');
        expect(getByTestId('classroom-submit-confirm')).not.toHaveTextContent('Submit again');
        fireEvent.click(getByTestId('classroom-submit-confirm'));
        expect(p.onConfirmSubmit).toHaveBeenCalledTimes(1);
    });

    test('再提出は「もう一度提出します」・置きかわる案内・主ボタン「もう一度提出する」', () => {
        const { getByTestId } = withIntl(<StudentSubmitConfirm {...props({ resubmit: true })} />);
        const phase = getByTestId('classroom-phase-submit-confirm');
        expect(phase).toHaveTextContent('Submit again');
        expect(phase).toHaveTextContent('replaced');
        expect(getByTestId('classroom-submit-confirm')).toHaveTextContent('Submit again');
    });

    test('返却済みの再提出では先生のコメントを出す', () => {
        const { getByTestId, queryByTestId, rerender } = withIntl(
            <StudentSubmitConfirm {...props({ resubmit: true, teacherComment: 'よくできました' })} />,
        );
        expect(getByTestId('classroom-submit-teacher-comment')).toHaveTextContent('よくできました');
        rerender(
            <IntlProvider locale="en">
                <StudentSubmitConfirm {...props()} />
            </IntlProvider>,
        );
        expect(queryByTestId('classroom-submit-teacher-comment')).toBeNull();
    });

    test('「やめる」は小さなリンクで、押すと onCancelSubmit', () => {
        const p = props();
        const { getByTestId } = withIntl(<StudentSubmitConfirm {...p} />);
        fireEvent.click(getByTestId('classroom-submit-cancel'));
        expect(p.onCancelSubmit).toHaveBeenCalledTimes(1);
    });

    test('送信中は主ボタンを押せない', () => {
        const { getByTestId } = withIntl(<StudentSubmitConfirm {...props({ isSubmitting: true })} />);
        expect(getByTestId('classroom-submit-confirm')).toBeDisabled();
        expect(getByTestId('classroom-submit-confirm')).toHaveTextContent('Submitting...');
    });
});

// EPIC #5545 の A1・A4
describe('StudentSubmitConfirm — 作品の名前', () => {
    test('見えるラベルの付いた欄に名前が入り、書き方と「人の名前は書かない」が欄に結びつく', () => {
        const p = props();
        const { getByLabelText } = withIntl(<StudentSubmitConfirm {...p} />);
        const input = getByLabelText('Project name');
        expect(input).toHaveValue('第5時');
        expect(input).toHaveAttribute('maxlength', '100');
        expect(input).toHaveAccessibleDescription(/do not write/i);
        fireEvent.change(input, { target: { value: 'ねこの絵本' } });
        expect(p.onChangeWorkName).toHaveBeenCalledWith('ねこの絵本');
        expect(p.onLeaveWorkName).not.toHaveBeenCalled();
        fireEvent.blur(input);
        expect(p.onLeaveWorkName).toHaveBeenCalledTimes(1);
    });

    test('Esc などで欄のまま画面が閉じても、欄を離れたことにする', () => {
        const p = props();
        const { unmount } = withIntl(<StudentSubmitConfirm {...p} />);
        unmount();
        expect(p.onLeaveWorkName).toHaveBeenCalledTimes(1);
    });

    test('送っているあいだ、欄は押せない', () => {
        const { getByTestId } = withIntl(<StudentSubmitConfirm {...props({ isSubmitting: true })} />);
        expect(getByTestId('classroom-submit-work-name')).toBeDisabled();
    });
});

// #1795 M1: verify-session の読み込みは送信ではない。確かめ中は見出しと主ボタンを出さず、
// 「提出中...」も出さない（あとで「もう一度提出します」に切りかわらないように）。
describe('StudentSubmitConfirm — 提出の状態を確かめている途中', () => {
    test('静かな 1 行と「やめる」だけを出し、「提出中...」も見出しも出さない', () => {
        const p = props({ checking: true });
        const { getByTestId, queryByTestId } = withIntl(<StudentSubmitConfirm {...p} />);
        const phase = getByTestId('classroom-phase-submit-confirm');
        expect(getByTestId('classroom-submit-checking')).toHaveTextContent('Checking your submission...');
        expect(phase).not.toHaveTextContent('Submitting...');
        expect(phase).not.toHaveTextContent('Submit your project');
        expect(queryByTestId('classroom-submit-confirm')).toBeNull();
        fireEvent.click(getByTestId('classroom-submit-cancel'));
        expect(p.onCancelSubmit).toHaveBeenCalledTimes(1);
    });

    test('確かめ終わってから送信するまでは、ふつうの字で押せる', () => {
        const { getByTestId } = withIntl(<StudentSubmitConfirm {...props()} />);
        expect(getByTestId('classroom-submit-confirm')).toBeEnabled();
        expect(getByTestId('classroom-submit-confirm')).toHaveTextContent('Submit');
        expect(getByTestId('classroom-submit-cancel')).toBeEnabled();
    });
});

describe('StudentSubmitDone', () => {
    test('大きく「提出できました ✓」と主ボタン「つづける」。押すと onContinue', () => {
        const onContinue = jest.fn();
        const { getByTestId } = withIntl(<StudentSubmitDone onContinue={onContinue} />);
        expect(getByTestId('classroom-submit-done-title')).toHaveTextContent('submitted ✓');
        fireEvent.click(getByTestId('classroom-submit-done-continue'));
        expect(onContinue).toHaveBeenCalledTimes(1);
    });
});
