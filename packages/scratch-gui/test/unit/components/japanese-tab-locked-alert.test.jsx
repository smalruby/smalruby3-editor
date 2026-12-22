/* eslint-env jest */
/**
 * 日本語のタブを押せないときのお知らせ（lib/japanese-tab-lock.js）。青のお知らせで、
 * 短い 1 行の文と「それでも使う」・閉じるボタンがあり、10 秒で消える（ボタンが折れて大きくならない・#4503）。
 */
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import AlertComponent from '../../../src/components/alerts/alert.jsx';
import alerts, { AlertLevels } from '../../../src/lib/alerts/index.jsx';
import jaMessages from '../../../src/locales/ja.js';

const alert = alerts.find((a) => a.alertId === 'japaneseTabLocked');

describe('japaneseTabLocked alert', () => {
    test('is the blue notice with a close button that goes in 10 seconds', () => {
        expect(alert.level).toBe(AlertLevels.INFO_BLUE);
        expect(alert.closeButton).toBe(true);
        expect(alert.maxDisplaySecs).toBe(10);
    });

    test('says it shortly and switches to the Japanese mode with the button', () => {
        const onSwitchToJapanese = jest.fn();
        render(
            <IntlProvider locale="ja" messages={jaMessages}>
                <AlertComponent
                    closeButton={alert.closeButton}
                    content={alert.content}
                    level={alert.level}
                    showSwitchToJapanese={alert.showSwitchToJapanese}
                    onCloseAlert={jest.fn()}
                    onSwitchToJapanese={onSwitchToJapanese}
                />
            </IntlProvider>,
        );
        expect(screen.getByText('今は日本語タブは使えません')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'それでも使う' }));
        expect(onSwitchToJapanese).toHaveBeenCalledTimes(1);
    });

    test('the other alerts have no button to switch to the Japanese mode', () => {
        render(
            <IntlProvider locale="ja" messages={jaMessages}>
                <AlertComponent content={<span>{'x'}</span>} onCloseAlert={jest.fn()} />
            </IntlProvider>,
        );
        expect(screen.queryByTestId('japanese-tab-locked-switch-button')).toBeNull();
    });
});
