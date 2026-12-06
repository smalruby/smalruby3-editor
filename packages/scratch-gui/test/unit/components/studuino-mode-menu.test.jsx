/* eslint-env jest */
// アーテックロボのメニューの「つないで動かす／書きこんで動かす」の 2 択と、メニューバーの札 (#2868)。
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import {
    StuduinoModeChip,
    StuduinoModeMenuItems,
} from '../../../src/components/studuino-mode-menu/studuino-mode-menu.jsx';
import en from '../../../src/locales/en';

const withIntl = (node) => (
    <IntlProvider locale="en" messages={en}>
        {node}
    </IntlProvider>
);

const renderMenu = (props) => {
    const handlers = {
        onChooseMode: jest.fn(),
        onOpenPortSettings: jest.fn(),
    };
    render(
        withIntl(
            <ul>
                <StuduinoModeMenuItems studuinoMode={false} {...handlers} {...props} />
            </ul>,
        ),
    );
    return handlers;
};

describe('StuduinoModeMenuItems', () => {
    test('shows the two ways to run with a one-line description each', () => {
        renderMenu();
        expect(screen.getByTestId('menu-smalrubot-s1-mode-normal')).toHaveTextContent('Run while connected');
        expect(screen.getByTestId('menu-smalrubot-s1-mode-normal')).toHaveTextContent(
            'Keep Studuino connected to the computer with USB and run it with blocks',
        );
        expect(screen.getByTestId('menu-smalrubot-s1-mode-studuino')).toHaveTextContent('Write and run');
        expect(screen.getByTestId('menu-smalrubot-s1-mode-studuino')).toHaveTextContent(
            'Write the program to Studuino. It runs even after you unplug the USB cable',
        );
    });

    test('marks the current way (not by color only)', () => {
        renderMenu({ studuinoMode: true });
        const radio = (testId) => within(screen.getByTestId(testId)).getByRole('menuitemradio');
        expect(radio('menu-smalrubot-s1-mode-studuino')).toHaveAttribute('aria-checked', 'true');
        expect(radio('menu-smalrubot-s1-mode-normal')).toHaveAttribute('aria-checked', 'false');
    });

    test('puts the two ways in a menu named "how to run" (#2868)', () => {
        renderMenu();
        const menu = screen.getByRole('menu', { name: 'How to run' });
        const radios = within(menu).getAllByRole('menuitemradio');
        expect(radios).toHaveLength(2);
        // menuitemradio は menu の中に置く（group だけでは親が足りない）。間の <li> は listitem にしない（role="none"）
        radios.forEach((radio) => {
            let parent = radio.parentElement;
            while (parent !== menu) {
                expect(['none', 'presentation']).toContain(
                    parent.getAttribute('role') || parent.tagName.toLowerCase(),
                );
                parent = parent.parentElement;
            }
        });
        // 上流のメニューの <ul> の子は listitem のまま（role="none" の <li> を直に置かない）
        expect(menu.parentElement.tagName).toBe('LI');
        expect(menu.parentElement).not.toHaveAttribute('role');
        expect(within(screen.getByTestId('menu-smalrubot-s1-port-settings')).queryByRole('menu')).toBeNull();
    });

    test('choosing a way passes whether it is the Studuino mode', () => {
        const { onChooseMode } = renderMenu();
        fireEvent.click(screen.getByTestId('menu-smalrubot-s1-mode-studuino'));
        expect(onChooseMode).toHaveBeenLastCalledWith(true);
        fireEvent.click(screen.getByTestId('menu-smalrubot-s1-mode-normal'));
        expect(onChooseMode).toHaveBeenLastCalledWith(false);
    });

    test('the port settings item follows the mode', () => {
        const { onOpenPortSettings } = renderMenu();
        expect(screen.getByTestId('menu-smalrubot-s1-port-settings')).toHaveTextContent('Check Ports');
        fireEvent.click(screen.getByTestId('menu-smalrubot-s1-port-settings'));
        expect(onOpenPortSettings).toHaveBeenCalled();
    });

    test('does not hold the firmware item (it is in the connection window for teachers)', () => {
        renderMenu({ studuinoMode: true });
        expect(screen.getByTestId('menu-smalrubot-s1-port-settings')).toHaveTextContent('Port Settings');
        expect(screen.queryByTestId('menu-smalrubot-s1-flash-firmware')).toBeNull();
        expect(screen.queryByText(/firmware/i)).toBeNull();
    });
});

describe('StuduinoModeMenuItems without Web Serial (iPad, Safari, Firefox)', () => {
    test('does not offer the Studuino mode in the normal mode (writing needs Web Serial)', () => {
        renderMenu({ webSerialSupported: false });
        expect(screen.getByTestId('menu-smalrubot-s1-mode-normal')).toBeInTheDocument();
        expect(screen.queryByTestId('menu-smalrubot-s1-mode-studuino')).toBeNull();
        expect(screen.getByTestId('menu-smalrubot-s1-port-settings')).toHaveTextContent('Check Ports');
    });

    test('a project in the Studuino mode can go back to the normal mode', () => {
        const { onChooseMode } = renderMenu({ studuinoMode: true, webSerialSupported: false });
        fireEvent.click(screen.getByTestId('menu-smalrubot-s1-mode-normal'));
        expect(onChooseMode).toHaveBeenLastCalledWith(false);
        const radio = within(screen.getByTestId('menu-smalrubot-s1-mode-studuino')).getByRole('menuitemradio');
        expect(radio).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByTestId('menu-smalrubot-s1-port-settings')).toBeInTheDocument();
    });
});

describe('StuduinoModeChip', () => {
    test('shows the current way in the menu bar', () => {
        const { rerender } = render(withIntl(<StuduinoModeChip studuinoMode={false} />));
        expect(screen.getByTestId('menu-smalrubot-s1-mode-chip')).toHaveTextContent('Run while connected');
        rerender(withIntl(<StuduinoModeChip studuinoMode />));
        expect(screen.getByTestId('menu-smalrubot-s1-mode-chip')).toHaveTextContent('Write and run');
    });
});
