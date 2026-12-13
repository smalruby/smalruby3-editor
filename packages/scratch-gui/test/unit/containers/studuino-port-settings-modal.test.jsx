/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import {
    getStuduinoSettings,
    STUDUINO_SETTINGS_CHANGED,
} from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';
import PartPicture from '../../../src/components/studuino-port-settings-modal/part-picture.jsx';
import { PortSettingsModal } from '../../../src/containers/studuino-port-settings-modal.jsx';
import { PART_ORDER } from '../../../src/lib/studuino-port-settings';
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

// jsdom には PointerEvent が無い。pointerType（mouse / touch）を持たせる最小のものを置く
class FakePointerEvent extends MouseEvent {
    constructor(type, init = {}) {
        super(type, init);
        this.pointerType = init.pointerType || '';
    }
}
const hover = (element) => fireEvent.pointerEnter(element, { pointerType: 'mouse' });
const unhover = (element) => fireEvent.pointerLeave(element, { pointerType: 'mouse' });

// フォーカスがキーボードのもの（:focus-visible）かどうかを決めてからフォーカスする
const focusWith = (element, { keyboard }) => {
    const matches = Element.prototype.matches;
    const spy = jest.spyOn(Element.prototype, 'matches').mockImplementation(function (selector) {
        return selector === ':focus-visible' ? keyboard : matches.call(this, selector);
    });
    act(() => element.focus());
    spy.mockRestore();
};

beforeAll(() => {
    window.PointerEvent = FakePointerEvent;
});
afterAll(() => {
    delete window.PointerEvent;
});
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

    test('draws the board as a line drawing, not a photo (#3083)', () => {
        renderModal(makeVm());
        const board = screen.getByTestId('studuino-port-settings-board');
        expect(board.tagName.toLowerCase()).toBe('svg');
        // 写真は使わない（本体も部品も）
        expect(screen.getByTestId('studuino-port-settings-modal').querySelectorAll('img')).toHaveLength(0);
    });

    test('marks the place of the pressed or pointed port on the board (#2891・#3083)', () => {
        const spot = () => screen.queryByTestId('studuino-port-settings-board-spot');
        renderModal(makeVm());
        expect(spot()).toBeNull();
        hover(port('d9'));
        expect(spot()).toHaveAttribute('data-port', 'D9');
        unhover(port('d9'));
        expect(spot()).toBeNull();
        fireEvent.click(port('a0'));
        expect(spot()).toHaveAttribute('data-port', 'A0');
        // 乗せたポートが、開いたポートより先に出る
        hover(port('m2'));
        expect(spot()).toHaveAttribute('data-port', 'M2');
        unhover(port('m2'));
        expect(spot()).toHaveAttribute('data-port', 'A0');
        expect(screen.getByTestId('studuino-port-settings-board')).toContainElement(spot());
    });

    test('does not keep the place lit after closing the port with a touch (#2891)', () => {
        const spot = () => screen.queryByTestId('studuino-port-settings-board-spot');
        renderModal(makeVm());
        // iPad: 指で押すと、ポインターが乗り（touch）、フォーカスが移る（キーボードのものではない）
        fireEvent.pointerEnter(port('a0'), { pointerType: 'touch' });
        focusWith(port('a0'), { keyboard: false });
        fireEvent.click(port('a0'));
        expect(spot()).toHaveAttribute('data-port', 'A0');
        fireEvent.click(port('a0'));
        expect(port('a0')).toHaveAttribute('aria-expanded', 'false');
        expect(spot()).toBeNull();
    });

    test('lights the place of the port that has the keyboard focus (#2891)', () => {
        const spot = () => screen.queryByTestId('studuino-port-settings-board-spot');
        renderModal(makeVm());
        focusWith(port('d9'), { keyboard: true });
        expect(spot()).toHaveAttribute('data-port', 'D9');
        // Enter で開いて閉じても、フォーカスがあるあいだは光る
        fireEvent.click(port('d9'));
        fireEvent.click(port('d9'));
        expect(spot()).toHaveAttribute('data-port', 'D9');
        act(() => port('d9').blur());
        expect(spot()).toBeNull();
    });

    test('keeps the keyboard-focused port lit after the mouse leaves another port (#3112)', () => {
        const spot = () => screen.queryByTestId('studuino-port-settings-board-spot');
        renderModal(makeVm());
        focusWith(port('d9'), { keyboard: true });
        hover(port('m2'));
        expect(spot()).toHaveAttribute('data-port', 'M2');
        const matches = Element.prototype.matches;
        const spy = jest.spyOn(Element.prototype, 'matches').mockImplementation(function (selector) {
            return selector === ':focus-visible' ? true : matches.call(this, selector);
        });
        unhover(port('m2'));
        spy.mockRestore();
        expect(spot()).toHaveAttribute('data-port', 'D9');
    });

    test('has a place on the board for every port (#3083)', () => {
        renderModal(makeVm());
        ['d2', 'd4', 'd7', 'd8', 'd9', 'd10', 'd11', 'd12', 'm1', 'm2']
            .concat(['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'])
            .forEach((name) => {
                hover(port(name));
                expect(screen.getByTestId('studuino-port-settings-board-spot')).toHaveAttribute(
                    'data-port',
                    name.toUpperCase(),
                );
                unhover(port(name));
            });
    });

    test('also lights the cross button of the board when a button is on A0-A3 (#3083)', () => {
        const buttonSpot = () => screen.queryByTestId('studuino-port-settings-board-button-spot');
        renderModal(makeVm());
        choose('a1', 'push_switch');
        hover(port('a1'));
        expect(buttonSpot()).toHaveAttribute('data-port', 'A1');
        unhover(port('a1'));
        choose('a1', 'led');
        hover(port('a1'));
        expect(buttonSpot()).toBeNull();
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
        // どの部品も線の絵（#3083）
        expect(pick('led').querySelector('img')).toBeNull();
        expect(pick('led').querySelector('svg[data-part="led"]')).not.toBeNull();
        expect(pick('buzzer').querySelector('svg[data-part="buzzer"]')).not.toBeNull();
        expect(port('a6').querySelector('svg[data-part="light_sensor"]')).not.toBeNull();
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

    test('moves the focus to "Keep editing" when asking (#2869)', () => {
        renderModal(makeVm());
        choose('a6', 'none');
        fireEvent.click(screen.getByTestId('studuino-port-settings-cancel'));
        expect(screen.getByTestId('studuino-port-settings-keep')).toHaveFocus();
        // ［もどる］で確認を閉じたら、押した［やめる］へフォーカスを戻す
        fireEvent.click(screen.getByTestId('studuino-port-settings-keep'));
        expect(screen.getByTestId('studuino-port-settings-cancel')).toHaveFocus();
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

describe('PartPicture (#3083)', () => {
    test('draws every one of the 10 parts as its own line drawing', () => {
        // 選べる部品の並び（lib の PART_ORDER）を正にして、絵の無い部品（予備の丸）が無いことを確かめる
        expect(PART_ORDER).toHaveLength(10);
        const { container } = render(
            <div>
                {PART_ORDER.map((kind) => (
                    <PartPicture key={kind} kind={kind} />
                ))}
            </div>,
        );
        expect(container.querySelectorAll('img')).toHaveLength(0);
        const drawings = Array.from(container.querySelectorAll('svg'));
        expect(drawings.map((svg) => svg.dataset.part)).toEqual([...PART_ORDER]);
        expect(new Set(drawings.map((svg) => svg.innerHTML)).size).toBe(10);
    });

    test('tells the DC motor and the servo motor apart', () => {
        const { container } = render(
            <div>
                <PartPicture kind="dc_motor" />
                <PartPicture kind="servo_motor" />
            </div>,
        );
        const [dc, servo] = Array.from(container.querySelectorAll('svg'));
        expect(dc.innerHTML).not.toBe(servo.innerHTML);
    });

    test('shows an empty box for "not connected"', () => {
        const { container } = render(<PartPicture kind="" />);
        expect(container.querySelector('svg')).toBeNull();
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
        // 通常モードはいつも決まった割り当て（ロボットカーの配線）で動く
        expect(screen.getByTestId('studuino-port-settings-readonly-note')).toHaveTextContent('決まった割り当て');

        fireEvent.click(screen.getByTestId('studuino-port-settings-close'));
        expect(onClose).toHaveBeenCalled();
        expect(getStuduinoSettings(vm.runtime).ports.M1).toBe('dc_motor');
    });

    test('shows the fixed ports, not the ports set in the Studuino mode (#3033 R2)', () => {
        // 作品には Studuino モードで決めた割り当てが残っている
        const vm = makeVm({ version: 1, mode: 'normal', ports: { A3: 'led', D9: 'servo_motor' } });
        renderModal(vm, { readOnly: true });
        expect(port('a0')).toHaveAttribute('data-part', 'led');
        expect(port('d10')).toHaveAttribute('data-part', 'servo_motor');
        expect(port('a3')).toHaveAttribute('data-part', '');
        expect(port('d9')).toHaveAttribute('data-part', '');
        // 作品の割り当ては変えない（Studuino モードに戻すと、また見える）
        expect(getStuduinoSettings(vm.runtime).ports).toEqual({ A3: 'led', D9: 'servo_motor' });
    });

    test('marks the place of the pointed port on the board', () => {
        renderModal(makeVm(), { readOnly: true });
        hover(port('a6'));
        expect(screen.getByTestId('studuino-port-settings-board-spot')).toHaveAttribute('data-port', 'A6');
    });

    test('marks the place of the port pressed with a finger (iPad has no hover)', () => {
        const spot = () => screen.queryByTestId('studuino-port-settings-board-spot');
        renderModal(makeVm(), { readOnly: true });
        // 指: ポインターが乗って（touch）離れてから click が来る
        fireEvent.pointerEnter(port('a6'), { pointerType: 'touch' });
        fireEvent.pointerLeave(port('a6'), { pointerType: 'touch' });
        expect(spot()).toBeNull();
        fireEvent.click(port('a6'));
        expect(spot()).toHaveAttribute('data-port', 'A6');
        fireEvent.click(port('d9'));
        expect(spot()).toHaveAttribute('data-port', 'D9');
    });

    test('closes with x without asking', () => {
        const onClose = renderModal(makeVm(), { readOnly: true });
        fireEvent.click(screen.getByTestId('fake-modal-x'));
        expect(onClose).toHaveBeenCalled();
    });
});
