/* eslint-env jest */
import KoshienBlocks from '@smalruby/scratch-vm/src/extensions/koshien/index.js';
import translations from '@smalruby/scratch-vm/src/extensions/koshien/translations.json';
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
// eslint-disable-next-line import/first
import KoshienSettingsModal from '../../../src/components/koshien-settings-modal/koshien-settings-modal.jsx';
// eslint-disable-next-line import/first
import { RIVAL_STRATEGIES, loadKoshienMockConfig } from '../../../src/lib/koshien-mock-config.js';
// eslint-disable-next-line import/first
import en from '../../../src/locales/en';
// eslint-disable-next-line import/first
import ja from '../../../src/locales/ja';
// eslint-disable-next-line import/first
import jaHira from '../../../src/locales/ja-Hira';

// Avoid react-modal portal/store complexity: render the modal body inline.
jest.mock('../../../src/containers/modal.jsx', () => {
    const FakeModal = ({ children }) => <div data-testid="koshien-settings-modal">{children}</div>;
    return FakeModal;
});

const renderModal = (props) =>
    render(
        <IntlProvider locale="en">
            <KoshienSettingsModal onRequestClose={jest.fn()} {...props} />
        </IntlProvider>,
    );

describe('KoshienSettingsModal', () => {
    beforeEach(() => window.localStorage.clear());

    test('renders map / side / rival / turn-interval fields and the save button', () => {
        const { getByTestId } = renderModal();
        expect(getByTestId('koshien-settings-map')).toBeInTheDocument();
        expect(getByTestId('koshien-settings-side')).toBeInTheDocument();
        expect(getByTestId('koshien-settings-rival')).toBeInTheDocument();
        expect(getByTestId('koshien-settings-turn-interval')).toBeInTheDocument();
        expect(getByTestId('koshien-settings-save')).toBeInTheDocument();
    });

    test('defaults the turn interval to 3 seconds when nothing is saved', () => {
        const { getByTestId } = renderModal();
        expect(getByTestId('koshien-settings-turn-interval')).toHaveValue(3);
    });

    test('save persists settings, wires the vm runtime getter, and closes', () => {
        const onRequestClose = jest.fn();
        const vm = { runtime: {} };
        const { getByTestId } = renderModal({ onRequestClose, vm });

        fireEvent.change(getByTestId('koshien-settings-map'), { target: { value: 'canal' } });
        fireEvent.change(getByTestId('koshien-settings-side'), { target: { value: '2' } });
        fireEvent.change(getByTestId('koshien-settings-rival'), { target: { value: 'stop' } });
        fireEvent.change(getByTestId('koshien-settings-turn-interval'), { target: { value: '1.5' } });
        fireEvent.click(getByTestId('koshien-settings-save'));

        expect(loadKoshienMockConfig()).toEqual({
            mapId: 'canal',
            side: 2,
            rival: 'stop',
            turnInterval: 1.5,
        });
        expect(typeof vm.runtime.getKoshienMockConfig).toBe('function');
        expect(vm.runtime.getKoshienMockConfig().mapId).toBe('canal');
        expect(onRequestClose).toHaveBeenCalled();
    });

    test('reloads previously saved settings as the initial values', () => {
        window.localStorage.setItem(
            'smalruby:koshienMockConfig',
            JSON.stringify({ mapId: 'maze', side: 2, rival: 'random', turnInterval: 2 }),
        );
        const { getByTestId } = renderModal();
        expect(getByTestId('koshien-settings-map')).toHaveValue('maze');
        expect(getByTestId('koshien-settings-side')).toHaveValue('2');
        expect(getByTestId('koshien-settings-rival')).toHaveValue('random');
        expect(getByTestId('koshien-settings-turn-interval')).toHaveValue(2);
    });

    // Switching player1 / player2 swaps the starting positions, so the heading has to say so (#5095).
    test.each([
        ['ja', ja, '自分のプレイヤー（スタート位置）'],
        ['ja-Hira', jaHira, 'じぶんのプレイヤー（スタートいち）'],
        ['en', en, 'Your player (starting position)'],
        ['the default message', {}, 'Your player (starting position)'],
    ])('the heading of the player field tells the starting position (%s)', (_name, messages, heading) => {
        const { getByTestId } = render(
            <IntlProvider locale="en" messages={messages} onError={() => {}}>
                <KoshienSettingsModal onRequestClose={jest.fn()} />
            </IntlProvider>,
        );
        const label = getByTestId('koshien-settings-side').closest('label');
        expect(label.querySelector('span').textContent).toBe(heading);
        expect([...getByTestId('koshien-settings-side').options].map((option) => option.textContent)).toEqual([
            'player1',
            'player2',
        ]);
    });

    // The log is written by the VM (koshien.journal.rival* in extensions/koshien/translations.json) and the names on the
    // screen come from ja.js, so nothing but this test notices when only one of them is changed.
    test.each(RIVAL_STRATEGIES)(
        'the game log names the rival AI "%s" as the Japanese settings screen shows it',
        (rival) => {
            const formatMessage = (message, values) =>
                (translations.ja[message.id] || message.default).replace(/\{(\w+)\}/g, (all, key) =>
                    values && key in values ? String(values[key]) : all,
                );
            formatMessage.setup = () => ({ locale: 'ja', translations: { ja: {} } });
            const vm = { runtime: { on: jest.fn(), emit: jest.fn(), formatMessage } };
            const { getByTestId } = render(
                <IntlProvider locale="ja" messages={ja}>
                    <KoshienSettingsModal vm={vm} onRequestClose={jest.fn()} />
                </IntlProvider>,
            );
            const select = getByTestId('koshien-settings-rival');
            fireEvent.change(select, { target: { value: rival } });
            const shownName = select.selectedOptions[0].textContent;
            fireEvent.click(getByTestId('koshien-settings-save'));

            new KoshienBlocks(vm.runtime).connectGame({ NAME: 'player1' });

            const { strategy, journal } = vm.runtime.koshienMockState;
            expect(strategy).toBe(rival);
            expect(shownName).toBe(ja[`gui.koshienSettingsModal.rival${rival[0].toUpperCase()}${rival.slice(1)}`]);
            expect(journal[0].text.split('相手のAI: ')[1]).toBe(shownName);
        },
    );
});
