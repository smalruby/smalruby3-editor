/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import MobileModeNotice, {
    DISMISS_STORAGE_KEY,
    NOTICE_OFFSET_VAR,
    NOTICE_OPEN_CLASS,
} from '../../../src/components/mobile-mode-notice/mobile-mode-notice.jsx';

const renderWithIntl = (ui) =>
    render(
        <IntlProvider locale="en" messages={{}}>
            {ui}
        </IntlProvider>,
    );

describe('MobileModeNotice (Issue #865)', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    test('renders the notice with switch and dismiss actions by default', () => {
        const { getByTestId } = renderWithIntl(<MobileModeNotice />);
        expect(getByTestId('mobile-mode-notice')).toBeInTheDocument();
        expect(getByTestId('mobile-mode-notice-switch')).toBeInTheDocument();
        expect(getByTestId('mobile-mode-notice-dismiss')).toBeInTheDocument();
        expect(getByTestId('mobile-mode-notice-close')).toBeInTheDocument();
    });

    test('does not render when previously dismissed (persisted per machine)', () => {
        window.localStorage.setItem(DISMISS_STORAGE_KEY, 'true');
        const { queryByTestId } = renderWithIntl(<MobileModeNotice />);
        expect(queryByTestId('mobile-mode-notice')).not.toBeInTheDocument();
    });

    test('clicking dismiss hides the notice and records the dismissal', () => {
        const { getByTestId, queryByTestId } = renderWithIntl(<MobileModeNotice />);
        fireEvent.click(getByTestId('mobile-mode-notice-dismiss'));
        expect(queryByTestId('mobile-mode-notice')).not.toBeInTheDocument();
        expect(window.localStorage.getItem(DISMISS_STORAGE_KEY)).toBe('true');
    });

    test('clicking the close (x) button hides the notice and records the dismissal', () => {
        const { getByTestId, queryByTestId } = renderWithIntl(<MobileModeNotice />);
        fireEvent.click(getByTestId('mobile-mode-notice-close'));
        expect(queryByTestId('mobile-mode-notice')).not.toBeInTheDocument();
        expect(window.localStorage.getItem(DISMISS_STORAGE_KEY)).toBe('true');
    });

    test('clicking "switch to PC mode" persists desktop mode and dismisses the notice', () => {
        const { getByTestId, queryByTestId } = renderWithIntl(<MobileModeNotice />);
        fireEvent.click(getByTestId('mobile-mode-notice-switch'));
        expect(window.localStorage.getItem('smalruby:displayMode')).toBe('desktop');
        expect(window.localStorage.getItem(DISMISS_STORAGE_KEY)).toBe('true');
        expect(queryByTestId('mobile-mode-notice')).not.toBeInTheDocument();
    });

    // Issue #1498: レッスンモードでは課題バー・全文パネルに重なるので、入ったら閉じる
    test('closes and records the dismissal when lesson mode is active', () => {
        const { queryByTestId } = renderWithIntl(<MobileModeNotice lessonModeActive />);
        expect(queryByTestId('mobile-mode-notice')).not.toBeInTheDocument();
        expect(window.localStorage.getItem(DISMISS_STORAGE_KEY)).toBe('true');
    });

    test('closes when lesson mode starts while the notice is shown', () => {
        const { getByTestId, queryByTestId, rerender } = renderWithIntl(
            <MobileModeNotice lessonModeActive={false} />,
        );
        expect(getByTestId('mobile-mode-notice')).toBeInTheDocument();
        rerender(
            <IntlProvider locale="en" messages={{}}>
                <MobileModeNotice lessonModeActive />
            </IntlProvider>,
        );
        expect(queryByTestId('mobile-mode-notice')).not.toBeInTheDocument();
        expect(window.localStorage.getItem(DISMISS_STORAGE_KEY)).toBe('true');
    });

    // Issue #4130: お知らせは fixed で画面の上に出るので、ルビー（日本語）タブのツールバーを覆う。
    // 出ているあいだは body に印と、お知らせの下端の高さを CSS 変数で出し、mobile-gui.css がエディタを下げる。
    describe('offset for the editor under the notice (Issue #4130)', () => {
        afterEach(() => {
            document.body.classList.remove(NOTICE_OPEN_CLASS);
            document.documentElement.style.removeProperty(NOTICE_OFFSET_VAR);
        });

        test('marks the body and sets the offset from the bottom of the notice while shown', () => {
            const spy = jest
                .spyOn(window.HTMLElement.prototype, 'getBoundingClientRect')
                .mockReturnValue({ top: 8, bottom: 60.4, left: 0, right: 0, width: 0, height: 52.4 });
            try {
                renderWithIntl(<MobileModeNotice />);
                expect(document.body.classList.contains(NOTICE_OPEN_CLASS)).toBe(true);
                // 下端（61px に切り上げ）+ すき間 8px
                expect(document.documentElement.style.getPropertyValue(NOTICE_OFFSET_VAR)).toBe('69px');
            } finally {
                spy.mockRestore();
            }
        });

        test('removes the mark and the offset when the notice is dismissed', () => {
            const { getByTestId } = renderWithIntl(<MobileModeNotice />);
            expect(document.body.classList.contains(NOTICE_OPEN_CLASS)).toBe(true);
            fireEvent.click(getByTestId('mobile-mode-notice-close'));
            expect(document.body.classList.contains(NOTICE_OPEN_CLASS)).toBe(false);
            expect(document.documentElement.style.getPropertyValue(NOTICE_OFFSET_VAR)).toBe('');
        });

        test('removes the mark when unmounted (leaving smartphone mode)', () => {
            const { unmount } = renderWithIntl(<MobileModeNotice />);
            unmount();
            expect(document.body.classList.contains(NOTICE_OPEN_CLASS)).toBe(false);
            expect(document.documentElement.style.getPropertyValue(NOTICE_OFFSET_VAR)).toBe('');
        });

        test('removes the mark and the offset when lesson mode starts while the notice is shown', () => {
            const { rerender } = renderWithIntl(<MobileModeNotice lessonModeActive={false} />);
            expect(document.body.classList.contains(NOTICE_OPEN_CLASS)).toBe(true);
            rerender(
                <IntlProvider locale="en" messages={{}}>
                    <MobileModeNotice lessonModeActive />
                </IntlProvider>,
            );
            expect(document.body.classList.contains(NOTICE_OPEN_CLASS)).toBe(false);
            expect(document.documentElement.style.getPropertyValue(NOTICE_OFFSET_VAR)).toBe('');
        });

        test('does not mark the body when previously dismissed or in lesson mode', () => {
            window.localStorage.setItem(DISMISS_STORAGE_KEY, 'true');
            const first = renderWithIntl(<MobileModeNotice />);
            expect(document.body.classList.contains(NOTICE_OPEN_CLASS)).toBe(false);
            first.unmount();
            window.localStorage.clear();
            renderWithIntl(<MobileModeNotice lessonModeActive />);
            expect(document.body.classList.contains(NOTICE_OPEN_CLASS)).toBe(false);
        });
    });
});

// Issue #4358: 帯が出ているあいだは、保存の知らせ（アラート）を帯の下に出す。
// 帯は body に印（class）と下端の位置（CSS の変数）を出し、CSS がアラートの容器を下げる。
describe('MobileModeNotice publishes its place for the alerts (Issue #4358)', () => {
    const VISIBLE_CLASS = 'smalruby-mobile-notice-visible';
    const BOTTOM_VAR = '--smalruby-mobile-notice-bottom';

    beforeEach(() => {
        window.localStorage.clear();
        document.body.classList.remove(VISIBLE_CLASS);
        document.documentElement.style.removeProperty(BOTTOM_VAR);
    });

    test('marks the body and sets the bottom of the notice while it is shown', () => {
        renderWithIntl(<MobileModeNotice />);
        expect(document.body.classList.contains(VISIBLE_CLASS)).toBe(true);
        expect(document.documentElement.style.getPropertyValue(BOTTOM_VAR)).toMatch(/^\d+(\.\d+)?px$/);
    });

    test('clears the mark and the bottom when the notice is dismissed', () => {
        const { getByTestId } = renderWithIntl(<MobileModeNotice />);
        expect(document.body.classList.contains(VISIBLE_CLASS)).toBe(true);
        fireEvent.click(getByTestId('mobile-mode-notice-dismiss'));
        expect(document.body.classList.contains(VISIBLE_CLASS)).toBe(false);
        expect(document.documentElement.style.getPropertyValue(BOTTOM_VAR)).toBe('');
    });

    test('clears the mark when it is unmounted (the screen switches to PC)', () => {
        const { unmount } = renderWithIntl(<MobileModeNotice />);
        expect(document.body.classList.contains(VISIBLE_CLASS)).toBe(true);
        unmount();
        expect(document.body.classList.contains(VISIBLE_CLASS)).toBe(false);
        expect(document.documentElement.style.getPropertyValue(BOTTOM_VAR)).toBe('');
    });

    test('clears the mark when lesson mode starts while the notice is shown', () => {
        const { rerender } = renderWithIntl(<MobileModeNotice lessonModeActive={false} />);
        expect(document.body.classList.contains(VISIBLE_CLASS)).toBe(true);
        rerender(
            <IntlProvider locale="en" messages={{}}>
                <MobileModeNotice lessonModeActive />
            </IntlProvider>,
        );
        expect(document.body.classList.contains(VISIBLE_CLASS)).toBe(false);
        expect(document.documentElement.style.getPropertyValue(BOTTOM_VAR)).toBe('');
    });

    test('does not mark the body when the notice was dismissed before', () => {
        window.localStorage.setItem(DISMISS_STORAGE_KEY, 'true');
        renderWithIntl(<MobileModeNotice />);
        expect(document.body.classList.contains(VISIBLE_CLASS)).toBe(false);
    });
});
