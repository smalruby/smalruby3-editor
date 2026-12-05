/* eslint-env jest */
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import {
    getStuduinoSettings,
    STUDUINO_SETTINGS_CHANGED,
} from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';
import { PortSettingsModal } from '../../../src/containers/studuino-port-settings-modal.jsx';
import ja from '../../../src/locales/ja';

jest.mock('../../../src/containers/modal.jsx', () => {
    const FakeModal = ({ children, contentLabel, onRequestClose }) => (
        <div data-testid="fake-modal">
            <span data-testid="fake-modal-title">{contentLabel}</span>
            <button data-testid="fake-modal-x" onClick={onRequestClose} />
            {children}
        </div>
    );
    return FakeModal;
});

const makeVm = (storage) => {
    const runtime = new EventEmitter();
    runtime.extensionStorage = storage ? { smalrubotS1: storage } : {};
    runtime.emitProjectChanged = jest.fn();
    return { runtime };
};

const renderModal = (vm, { onClose = jest.fn(), readOnly = false } = {}) => {
    render(
        <IntlProvider locale="ja" messages={ja}>
            <PortSettingsModal readOnly={readOnly} vm={vm} onClose={onClose} />
        </IntlProvider>,
    );
    return onClose;
};

const port = (name) => screen.getByTestId(`studuino-port-settings-port-${name}`);
const pick = (kind) => screen.getByTestId(`studuino-port-settings-part-${kind}`);
const choose = (name, kind) => {
    fireEvent.click(port(name));
    fireEvent.click(pick(kind));
};

afterEach(cleanup);

describe('StuduinoPortSettingsModal (Studuino mode)', () => {
    test('shows the robot car wiring by default', () => {
        renderModal(makeVm());
        expect(port('m1')).toHaveAttribute('data-part', 'dc_motor');
        expect(port('a6')).toHaveAttribute('data-part', 'light_sensor');
        expect(port('d2')).toHaveAttribute('data-part', '');
        expect(port('a6')).toHaveTextContent('光センサー');
        expect(port('d2')).toHaveTextContent('つながない');
        expect(screen.getByTestId('fake-modal-title')).toHaveTextContent('入出力の設定');
    });

    test('shows only the photo of the board (#2891)', () => {
        renderModal(makeVm());
        const board = screen.getByTestId('studuino-port-settings-board');
        expect(board.tagName).toBe('IMG');
        expect(board).toHaveAttribute('src');
        // イラストを外し、本体の写真 1 枚だけにする
        expect(board.closest('[aria-hidden]').querySelectorAll('img')).toHaveLength(1);
    });

    test('marks the place of the pressed or pointed port on the photo (#2891)', () => {
        const spot = () => screen.queryByTestId('studuino-port-settings-board-spot');
        renderModal(makeVm());
        expect(spot()).toBeNull();
        fireEvent.mouseEnter(port('d9'));
        expect(spot()).toHaveAttribute('data-port', 'D9');
        fireEvent.mouseLeave(port('d9'));
        expect(spot()).toBeNull();
        fireEvent.click(port('a0'));
        expect(spot()).toHaveAttribute('data-port', 'A0');
        // 乗せたポートが、開いたポートより先に出る
        fireEvent.mouseEnter(port('m2'));
        expect(spot()).toHaveAttribute('data-port', 'M2');
        fireEvent.mouseLeave(port('m2'));
        expect(spot()).toHaveAttribute('data-port', 'A0');
    });

    test('opens the tiles of the parts for the pressed port', () => {
        renderModal(makeVm());
        expect(screen.queryByTestId('studuino-port-settings-picker')).toBeNull();
        fireEvent.click(port('a0'));
        expect(port('a0')).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByTestId('studuino-port-settings-picker')).toBeInTheDocument();
        // A0 には LED・ボタンなどを選べる。モーターは選べない
        expect(pick('led')).toBeInTheDocument();
        expect(pick('none')).toBeInTheDocument();
        expect(screen.queryByTestId('studuino-port-settings-part-dc_motor')).toBeNull();
        // 写真のある部品は写真、無い部品は絵
        expect(pick('led').querySelector('img')).not.toBeNull();
        expect(pick('buzzer').querySelector('img')).toBeNull();
        expect(pick('buzzer').querySelector('svg')).not.toBeNull();
        // もう一度押すと閉じる
        fireEvent.click(port('a0'));
        expect(screen.queryByTestId('studuino-port-settings-picker')).toBeNull();
    });

    test('decides the chosen parts into the VM settings', () => {
        const vm = makeVm({ version: 1, mode: 'studuino', ports: { A6: 'light_sensor' } });
        const changed = jest.fn();
        vm.runtime.on(STUDUINO_SETTINGS_CHANGED, changed);
        const onClose = renderModal(vm);

        fireEvent.click(port('d9'));
        fireEvent.click(pick('servo_motor'));
        // 補正値のある部品を選ぶと、タイルは開いたままで、その下に補正値が出る
        expect(screen.getByTestId('studuino-port-settings-picker')).toBeInTheDocument();
        fireEvent.change(screen.getByTestId('studuino-port-settings-calibration-d9'), { target: { value: '-5' } });
        choose('a0', 'push_switch');
        expect(screen.getByTestId('studuino-port-settings-assign')).toHaveTextContent('決定');
        fireEvent.click(screen.getByTestId('studuino-port-settings-assign'));

        const settings = getStuduinoSettings(vm.runtime);
        expect(settings.mode).toBe('studuino');
        expect(settings.ports).toEqual({ D9: 'servo_motor', A0: 'push_switch', A6: 'light_sensor' });
        expect(settings.calibration.servoMotor).toEqual({ D9: -5 });
        expect(changed).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalled();
    });

    test('sets every port to not connected', () => {
        const vm = makeVm();
        renderModal(vm);
        fireEvent.click(screen.getByTestId('studuino-port-settings-clear-all'));
        expect(port('m1')).toHaveAttribute('data-part', '');
        fireEvent.click(screen.getByTestId('studuino-port-settings-assign'));
        expect(getStuduinoSettings(vm.runtime).ports).toEqual({});
    });

    test('does not change the VM until decided', () => {
        const vm = makeVm();
        renderModal(vm);
        choose('a6', 'none');
        expect(port('a6')).toHaveAttribute('data-part', '');
        expect(getStuduinoSettings(vm.runtime).ports.A6).toBe('light_sensor');
    });

    test('closes the tiles after choosing a part without the calibration', () => {
        renderModal(makeVm());
        choose('a0', 'led');
        expect(screen.queryByTestId('studuino-port-settings-picker')).toBeNull();
        expect(port('a0')).toHaveAttribute('data-part', 'led');
    });

    test('closes without asking when nothing changed', () => {
        const onClose = renderModal(makeVm());
        fireEvent.click(screen.getByTestId('studuino-port-settings-cancel'));
        expect(onClose).toHaveBeenCalled();
    });

    test('asks before throwing away the changes (cancel and x)', () => {
        const vm = makeVm();
        const onClose = renderModal(vm);
        choose('a6', 'none');

        fireEvent.click(screen.getByTestId('studuino-port-settings-cancel'));
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.getByTestId('studuino-port-settings-discard-confirm')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('studuino-port-settings-keep'));
        expect(screen.queryByTestId('studuino-port-settings-discard-confirm')).toBeNull();
        expect(port('a6')).toHaveAttribute('data-part', '');

        fireEvent.click(screen.getByTestId('fake-modal-x'));
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('studuino-port-settings-discard'));
        expect(onClose).toHaveBeenCalled();
        expect(getStuduinoSettings(vm.runtime).ports.A6).toBe('light_sensor');
    });

    test('closes without asking when the part is put back (the order of the ports does not matter)', () => {
        const onClose = renderModal(
            makeVm({ version: 1, mode: 'studuino', ports: { A6: 'light_sensor', A7: 'sound_sensor' } }),
        );
        choose('a6', 'none');
        choose('a6', 'light_sensor');
        fireEvent.click(screen.getByTestId('studuino-port-settings-cancel'));
        expect(onClose).toHaveBeenCalled();
    });

    test('pressing a port while asking goes back to editing', () => {
        renderModal(makeVm());
        choose('a6', 'none');
        fireEvent.click(screen.getByTestId('studuino-port-settings-cancel'));
        expect(screen.getByTestId('studuino-port-settings-discard-confirm')).toBeInTheDocument();
        fireEvent.click(port('a0'));
        expect(screen.queryByTestId('studuino-port-settings-discard-confirm')).toBeNull();
        expect(screen.getByTestId('studuino-port-settings-picker')).toBeInTheDocument();
    });

    test('shows the trademark notice', () => {
        renderModal(makeVm());
        expect(screen.getByText(/株式会社アーテックの登録商標/)).toBeInTheDocument();
    });
});

describe('StuduinoPortSettingsModal (normal mode: check only)', () => {
    test('shows the assignment but cannot change it', () => {
        const vm = makeVm();
        const onClose = renderModal(vm, { readOnly: true });
        expect(screen.getByTestId('fake-modal-title')).toHaveTextContent('入出力を確かめる');
        expect(port('m1')).toHaveAttribute('data-part', 'dc_motor');
        expect(port('m1').tagName).not.toBe('BUTTON');
        fireEvent.click(port('m1'));
        expect(screen.queryByTestId('studuino-port-settings-picker')).toBeNull();
        expect(screen.queryByTestId('studuino-port-settings-assign')).toBeNull();
        expect(screen.queryByTestId('studuino-port-settings-clear-all')).toBeNull();
        expect(screen.queryByTestId('studuino-port-settings-cancel')).toBeNull();
        // 通常モードはまだこの設定を使わない（#2816）ので、「この割り当てで動く」とは書かない
        expect(screen.getByTestId('studuino-port-settings-readonly-note')).toHaveTextContent('決まった割り当て');

        fireEvent.click(screen.getByTestId('studuino-port-settings-close'));
        expect(onClose).toHaveBeenCalled();
        expect(getStuduinoSettings(vm.runtime).ports.M1).toBe('dc_motor');
    });

    test('marks the place of the pointed port on the photo', () => {
        renderModal(makeVm(), { readOnly: true });
        fireEvent.mouseEnter(port('a6'));
        expect(screen.getByTestId('studuino-port-settings-board-spot')).toHaveAttribute('data-port', 'A6');
    });

    test('closes with x without asking', () => {
        const onClose = renderModal(makeVm(), { readOnly: true });
        fireEvent.click(screen.getByTestId('fake-modal-x'));
        expect(onClose).toHaveBeenCalled();
    });
});
