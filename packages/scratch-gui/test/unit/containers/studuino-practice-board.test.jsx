/* eslint-env jest */
// Studuino の練習用の基板のパネル（components/studuino-practice-board）とコンテナ
// （containers/studuino-practice-board.jsx）。VM は EventEmitter のにせもの。
import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import {
    OPEN_STORAGE_KEY,
    STATE_EVENT,
    StuduinoPracticeBoardContainer,
    TOUCH_PRESSED_VALUE,
    TOUCH_RELEASED_VALUE,
} from '../../../src/containers/studuino-practice-board.jsx';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

const makeState = (overrides = {}) => ({
    mode: 'practice',
    leds: { A0: false, A1: false },
    motors: { M1: { direction: 'stop', speed: 50 }, M2: { direction: 'stop', speed: 50 } },
    servo: { D10: { degree: 90, calibration: 0 } },
    sensors: { A2: 1, A4: 0, A5: 0, A6: 0, A7: 0 },
    ...overrides,
});

// 拡張機能のにせもの: setPracticeSensorValue で値を変えて、本物と同じようにイベントを送る
const makeVm = (state = makeState()) => {
    const runtime = new EventEmitter();
    let current = state;
    const ext = {
        getPracticeBoardState: () => current,
        setPracticeSensorValue: jest.fn((port, value) => {
            current = { ...current, sensors: { ...current.sensors, [port]: value } };
            runtime.studuinoPracticeBoardState = current;
            runtime.emit(STATE_EVENT, current);
            return true;
        }),
    };
    runtime.peripheralExtensions = { smalrubotS1: ext };
    runtime.studuinoPracticeBoardState = current;
    const emit = (next) => {
        current = next;
        runtime.emit(STATE_EVENT, next);
    };
    return { vm: { runtime }, ext, emit };
};

const renderContainer = (props, messages = en, locale = 'en') =>
    render(
        <IntlProvider locale={locale} messages={messages}>
            <StuduinoPracticeBoardContainer {...props} />
        </IntlProvider>,
    );

describe('StuduinoPracticeBoard container', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });
    afterEach(() => {
        cleanup();
    });

    test('is not shown until the Studuino extension is loaded', () => {
        const runtime = new EventEmitter();
        runtime.peripheralExtensions = {};
        renderContainer({ vm: { runtime } });
        expect(screen.queryByTestId('studuino-practice-board')).toBeNull();
        // 拡張機能を読みこむと状態が送られる
        runtime.peripheralExtensions.smalrubotS1 = { getPracticeBoardState: () => makeState() };
        act(() => {
            runtime.emit(STATE_EVENT, makeState());
        });
        expect(screen.getByTestId('studuino-practice-board')).toBeInTheDocument();
        expect(screen.getByTestId('studuino-practice-board-mode')).toHaveTextContent('Practice board');
    });

    test('is not shown on the costumes / sounds tabs', () => {
        const { vm } = makeVm();
        renderContainer({ vm, editorVisible: false });
        expect(screen.queryByTestId('studuino-practice-board')).toBeNull();
    });

    test('a slider changes the sensor value of the practice board', () => {
        const { vm, ext } = makeVm();
        renderContainer({ vm });
        fireEvent.change(screen.getByTestId('studuino-practice-board-sensor-A6'), { target: { value: '700' } });
        expect(ext.setPracticeSensorValue).toHaveBeenCalledWith('A6', 700);
        expect(screen.getByTestId('studuino-practice-board-sensor-value-A6')).toHaveTextContent('700');
        expect(screen.getByTestId('studuino-practice-board-sensor-A6')).toHaveValue('700');
    });

    test('the touch button gives the pressed value only while it is held', () => {
        const { vm, ext } = makeVm();
        renderContainer({ vm });
        const button = screen.getByTestId('studuino-practice-board-touch-A2');
        fireEvent.pointerDown(button);
        expect(ext.setPracticeSensorValue).toHaveBeenLastCalledWith('A2', TOUCH_PRESSED_VALUE);
        expect(button).toHaveAttribute('aria-pressed', 'true');
        fireEvent.pointerUp(button);
        expect(ext.setPracticeSensorValue).toHaveBeenLastCalledWith('A2', TOUCH_RELEASED_VALUE);
        expect(button).toHaveAttribute('aria-pressed', 'false');
        // キーボードでも押せる
        fireEvent.keyDown(button, { key: ' ' });
        expect(ext.setPracticeSensorValue).toHaveBeenLastCalledWith('A2', TOUCH_PRESSED_VALUE);
        fireEvent.keyUp(button, { key: ' ' });
        expect(ext.setPracticeSensorValue).toHaveBeenLastCalledWith('A2', TOUCH_RELEASED_VALUE);
    });

    // #2816: the panel shows the ports of the port settings (the VM puts them in the state as layout)
    test('shows the parts on the ports of the port settings', () => {
        const { vm, ext } = makeVm(
            makeState({
                leds: { A3: true, A5: false },
                motors: { M1: { direction: 'normal', speed: 40 } },
                servo: { D9: { degree: 30, calibration: 0 } },
                sensors: { A1: 0, A2: 1, A4: 0 },
                layout: {
                    leds: { left: 'A3', right: 'A5' },
                    motors: { left: 'M1', right: null },
                    servo: 'D9',
                    sensors: { touch: 'A2', irLeft: 'A4', irRight: null, light: 'A1', sound: null },
                },
            }),
        );
        renderContainer({ vm });
        expect(screen.getByText('light sensor (A1)')).toBeInTheDocument();
        expect(screen.getByText('infrared sensor (photoreflector) (A4)')).toBeInTheDocument();
        expect(screen.queryByTestId('studuino-practice-board-sensor-A6')).toBeNull();
        expect(screen.queryByTestId('studuino-practice-board-sensor-A7')).toBeNull();
        expect(screen.getByTestId('studuino-practice-board-led-A3')).toHaveAttribute('data-on', 'true');
        expect(screen.getByTestId('studuino-practice-board-led-A5')).toHaveAttribute('data-on', 'false');
        expect(screen.queryByTestId('studuino-practice-board-led-A0')).toBeNull();
        expect(screen.getByTestId('studuino-practice-board-motor-M1')).toBeInTheDocument();
        expect(screen.queryByTestId('studuino-practice-board-motor-M2')).toBeNull();
        expect(screen.getByTestId('studuino-practice-board-servo-D9')).toHaveTextContent('30°');
        fireEvent.change(screen.getByTestId('studuino-practice-board-sensor-A1'), { target: { value: '700' } });
        expect(ext.setPracticeSensorValue).toHaveBeenCalledWith('A1', 700);
    });

    test('a touch sensor on another port and no touch sensor', () => {
        const layout = {
            leds: { left: 'A0', right: 'A1' },
            motors: { left: 'M1', right: 'M2' },
            servo: null,
            sensors: { touch: 'A3', irLeft: null, irRight: null, light: null, sound: null },
        };
        const { vm, ext } = makeVm(makeState({ servo: {}, sensors: { A3: 1 }, layout }));
        renderContainer({ vm });
        const button = screen.getByTestId('studuino-practice-board-touch-A3');
        fireEvent.pointerDown(button);
        expect(ext.setPracticeSensorValue).toHaveBeenLastCalledWith('A3', TOUCH_PRESSED_VALUE);
        expect(screen.getByText('touch sensor (A3)')).toBeInTheDocument();
        expect(screen.queryByTestId('studuino-practice-board-servo-D10')).toBeNull();
        cleanup();
        const none = makeVm(
            makeState({ sensors: {}, layout: { ...layout, sensors: { ...layout.sensors, touch: null } } }),
        );
        renderContainer({ vm: none.vm });
        expect(screen.queryByTestId('studuino-practice-board-touch-A2')).toBeNull();
        expect(screen.queryByTestId('studuino-practice-board-touch-A3')).toBeNull();
    });

    test('the touch sensor starts released when the extension was just loaded (0 = pressed)', () => {
        const { vm, ext } = makeVm(makeState({ sensors: { A2: 0, A4: 0, A5: 0, A6: 0, A7: 0 } }));
        renderContainer({ vm });
        expect(ext.setPracticeSensorValue).toHaveBeenCalledTimes(1);
        expect(ext.setPracticeSensorValue).toHaveBeenCalledWith('A2', TOUCH_RELEASED_VALUE);
    });

    test('the touch sensor starts released again when the port settings move it to another port', () => {
        const { vm, ext, emit } = makeVm();
        renderContainer({ vm });
        expect(ext.setPracticeSensorValue).not.toHaveBeenCalled();
        const layout = {
            leds: { left: 'A0', right: 'A1' },
            motors: { left: 'M1', right: 'M2' },
            servo: 'D10',
            sensors: { touch: 'A3', irLeft: 'A4', irRight: 'A5', light: 'A6', sound: 'A7' },
        };
        // VM は新しいポートのセンサーを 0（= 押した）から始める
        act(() => emit(makeState({ sensors: { A3: 0, A4: 0, A5: 0, A6: 0, A7: 0 }, layout })));
        expect(ext.setPracticeSensorValue).toHaveBeenCalledTimes(1);
        expect(ext.setPracticeSensorValue).toHaveBeenCalledWith('A3', TOUCH_RELEASED_VALUE);
    });

    test('shows the LEDs, motors and servo from the state and follows its changes', () => {
        const { vm, emit } = makeVm();
        renderContainer({ vm });
        expect(screen.getByTestId('studuino-practice-board-led-A0')).toHaveAttribute('data-on', 'false');
        expect(screen.getByTestId('studuino-practice-board-motor-M1')).toHaveAttribute('data-direction', 'stop');
        expect(screen.getByTestId('studuino-practice-board-motor-M1')).toHaveTextContent('stopped');
        expect(screen.getByTestId('studuino-practice-board-servo-degree')).toHaveTextContent('90°');

        act(() => {
            emit(
                makeState({
                    leds: { A0: true, A1: false },
                    motors: { M1: { direction: 'reverse', speed: 30 }, M2: { direction: 'normal', speed: 80 } },
                    servo: { D10: { degree: 45, calibration: 0 } },
                }),
            );
        });
        expect(screen.getByTestId('studuino-practice-board-led-A0')).toHaveAttribute('data-on', 'true');
        expect(screen.getByTestId('studuino-practice-board-led-A0')).toHaveTextContent('on');
        // LED の印は入出力の設定と同じ線の絵で、点いているあいだは色が付く（#3083）
        const ledIcon = screen.getByTestId('studuino-practice-board-led-A0').querySelector('svg[data-part="led"]');
        expect(ledIcon).toHaveAttribute('data-lit', 'true');
        expect(screen.getByTestId('studuino-practice-board-motor-M1')).toHaveAttribute('data-direction', 'reverse');
        expect(screen.getByTestId('studuino-practice-board-motor-M1')).toHaveTextContent('reverse 30%');
        expect(screen.getByTestId('studuino-practice-board-motor-M2')).toHaveTextContent('forward 80%');
        expect(screen.getByTestId('studuino-practice-board-servo-degree')).toHaveTextContent('45°');
    });

    // 印は文字ではなく大きめの絵（SVG）で、停止・正転・逆転で形がちがう（#2673）
    test('draws a large icon for each DC motor direction', () => {
        const { vm, emit } = makeVm();
        renderContainer({ vm });
        const iconOf = (port) => screen.getByTestId(`studuino-practice-board-motor-${port}-icon`);
        expect(iconOf('M1').tagName.toLowerCase()).toBe('svg');
        expect(Number(iconOf('M1').getAttribute('width'))).toBeGreaterThanOrEqual(20);
        expect(iconOf('M1')).toHaveAttribute('data-icon', 'stop');

        act(() => {
            emit(
                makeState({
                    motors: { M1: { direction: 'normal', speed: 50 }, M2: { direction: 'reverse', speed: 50 } },
                }),
            );
        });
        expect(iconOf('M1')).toHaveAttribute('data-icon', 'normal');
        expect(iconOf('M2')).toHaveAttribute('data-icon', 'reverse');
        expect(iconOf('M1').innerHTML).not.toBe(iconOf('M2').innerHTML);
    });

    test('while a real board is connected, says so and has no controls', () => {
        const { vm, emit } = makeVm();
        renderContainer({ vm });
        act(() => {
            emit(makeState({ mode: 'device' }));
        });
        expect(screen.getByTestId('studuino-practice-board')).toHaveAttribute('data-mode', 'device');
        expect(screen.getByTestId('studuino-practice-board-mode')).toHaveTextContent('Real board (Studuino)');
        expect(screen.getByTestId('studuino-practice-board-device-note')).toBeInTheDocument();
        expect(screen.queryByTestId('studuino-practice-board-sensor-A6')).toBeNull();
        expect(screen.queryByTestId('studuino-practice-board-touch-A2')).toBeNull();
    });

    test('folds and opens, and remembers it on the device', () => {
        const { vm } = makeVm();
        const first = renderContainer({ vm });
        fireEvent.click(screen.getByTestId('studuino-practice-board-close'));
        expect(screen.queryByTestId('studuino-practice-board')).toBeNull();
        expect(screen.getByTestId('studuino-practice-board-open')).toHaveFocus();
        expect(window.localStorage.getItem(OPEN_STORAGE_KEY)).toBe('false');
        first.unmount();

        // 次に開いたときもたたんだまま
        renderContainer({ vm });
        expect(screen.queryByTestId('studuino-practice-board')).toBeNull();
        fireEvent.click(screen.getByTestId('studuino-practice-board-open'));
        expect(screen.getByTestId('studuino-practice-board')).toBeInTheDocument();
        expect(window.localStorage.getItem(OPEN_STORAGE_KEY)).toBe('true');
    });

    test('uses the sensor names of the extension menu in Japanese', () => {
        const { vm } = makeVm();
        renderContainer({ vm }, ja, 'ja');
        expect(screen.getByTestId('studuino-practice-board-mode')).toHaveTextContent('練習用の基板');
        expect(screen.getByText('光センサー (A6)')).toBeInTheDocument();
        // センサーの名前の前に、入出力の設定と同じ部品の絵（#3083）
        const panel = screen.getByTestId('studuino-practice-board');
        ['light_sensor', 'ir_photoreflector', 'sound_sensor', 'touch_sensor'].forEach((kind) => {
            expect(panel.querySelector(`svg[data-part="${kind}"]`)).not.toBeNull();
        });
        expect(screen.getByText('赤外線センサー（フォトリフレクタ）(A4)')).toBeInTheDocument();
        expect(screen.getByText('タッチセンサー (A2)')).toBeInTheDocument();
        cleanup();
        renderContainer({ vm }, jaHira, 'ja-Hira');
        expect(screen.getByText('ひかりセンサー (A6)')).toBeInTheDocument();
    });

    test('every panel message is in en, ja and ja-Hira', () => {
        const keys = Object.keys(en).filter((key) => key.startsWith('gui.studuinoPracticeBoard.'));
        expect(keys.length).toBeGreaterThan(10);
        keys.forEach((key) => {
            expect(ja[key]).toEqual(expect.any(String));
            expect(jaHira[key]).toEqual(expect.any(String));
        });
    });
});

// Studuino モードの練習用の基板（#2355）
describe('StuduinoPracticeBoard container in the Studuino mode', () => {
    afterEach(() => {
        cleanup();
    });

    test('shows no floating panel: the board is in the right column (#3103)', () => {
        const { vm } = makeVm();
        renderContainer({ vm, studuinoMode: true });
        expect(screen.queryByTestId('studuino-practice-board')).toBeNull();
        expect(screen.queryByTestId('studuino-practice-board-open')).toBeNull();
        expect(screen.queryByTestId('studuino-mode-practice-board')).toBeNull();
    });

    test('the normal mode keeps the fixed S1 layout', () => {
        const { vm } = makeVm();
        renderContainer({ vm, studuinoMode: false });
        expect(screen.getByTestId('studuino-practice-board')).toBeInTheDocument();
    });
});
