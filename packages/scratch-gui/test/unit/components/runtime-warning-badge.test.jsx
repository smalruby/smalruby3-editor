/* eslint-env jest */
// The badge "⚠ count" of the runtime warnings of the Ruby tab (#2920).
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RuntimeWarningBadge from '../../../src/components/runtime-warning-badge/runtime-warning-badge.jsx';
import ja from '../../../src/locales/ja';

const renderBadge = (props) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <RuntimeWarningBadge {...props} />
        </IntlProvider>,
    );

describe('RuntimeWarningBadge', () => {
    test('shows the mark and the count', () => {
        renderBadge({ count: 3 });
        const badge = screen.getByTestId('stage-runtime-warning-badge');
        expect(badge).toHaveTextContent('⚠ 3');
        expect(badge).toHaveAttribute('aria-label', '実行時の警告 3 回');
    });

    test('shows 99+ over 99', () => {
        renderBadge({ count: 120 });
        expect(screen.getByTestId('stage-runtime-warning-badge')).toHaveTextContent('⚠ 99+');
    });

    test('shows nothing without warnings', () => {
        renderBadge({ count: 0 });
        expect(screen.queryByTestId('stage-runtime-warning-badge')).toBeNull();
    });

    test('is a button that goes to the warnings when it can be pressed', () => {
        const onClick = jest.fn();
        renderBadge({ count: 2, targetId: 'cat', onClick });
        const badge = screen.getByRole('button', { name: '実行時の警告 2 回' });
        fireEvent.click(badge);
        expect(onClick).toHaveBeenCalledWith('cat');
    });

    // The keys of a game go to the stage only when nothing takes the focus (#4054).
    test('lets go of the focus after a press with the mouse', () => {
        renderBadge({ count: 2, targetId: 'cat', onClick: jest.fn() });
        const badge = screen.getByRole('button', { name: '実行時の警告 2 回' });
        badge.focus();
        fireEvent.click(badge, { detail: 1 });
        expect(badge).not.toHaveFocus();
    });

    test('keeps the focus after a press with the keyboard', () => {
        renderBadge({ count: 2, targetId: 'cat', onClick: jest.fn() });
        const badge = screen.getByRole('button', { name: '実行時の警告 2 回' });
        badge.focus();
        fireEvent.click(badge, { detail: 0 });
        expect(badge).toHaveFocus();
    });

    test('is not a button without a click', () => {
        renderBadge({ count: 2 });
        expect(screen.queryByRole('button')).toBeNull();
    });
});
