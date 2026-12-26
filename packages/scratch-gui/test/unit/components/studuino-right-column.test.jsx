/* eslint-env jest */
// Studuino モードの右の列（components/studuino-right-column/・#3103）と、そこに出す練習用の基板
// （components/studuino-practice-board/studuino-mode-practice-board.jsx）。VM は EventEmitter のにせもの。
import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import EventEmitter from 'events';
import React, { useState } from 'react';
import { IntlProvider } from 'react-intl';
import { StuduinoRightColumn } from '../../../src/components/studuino-right-column/studuino-right-column.jsx';
import { releaseButtonFocus } from '../../../src/lib/release-button-focus.js';
import { STUDUINO_MODE_STATE_EVENT } from '../../../src/lib/studuino-practice-state';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

const renderColumn = (props, messages = en, locale = 'en') =>
    render(
        <IntlProvider locale={locale} messages={messages}>
            <StuduinoRightColumn boardInColumn stageSize="middle" targetName="Cat" {...props}>
                <div data-testid="sprites">sprites</div>
            </StuduinoRightColumn>
        </IntlProvider>,
    );

const makeStuduinoState = (overrides = {}) => ({
    ports: [
        { port: 'D9', part: 'servo_motor', degree: 90 },
        { port: 'M1', part: 'dc_motor', direction: 'stop', speed: 0 },
        { port: 'A0', part: 'led', on: false },
        { port: 'A1', part: 'buzzer', on: false, pitch: 0 },
        { port: 'A2', part: 'touch_sensor', pressed: false },
        { port: 'A6', part: 'light_sensor', value: 0 },
    ],
    reservations: {},
    ...overrides,
});

const makeStuduinoVm = (state = makeStuduinoState()) => {
    const runtime = new EventEmitter();
    const ext = {};
    runtime.peripheralExtensions = { smalrubotS1: ext };
    const vm = { runtime };
    let current = state;
    ext.getStuduinoPracticeState = () => current;
    ext.setStuduinoPracticeInput = jest.fn((port, value) => {
        current = {
            ...current,
            ports: current.ports.map((p) => {
                if (p.port !== port) return p;
                return p.part === 'touch_sensor' ? { ...p, pressed: value } : { ...p, value };
            }),
        };
        vm.runtime.emit(STUDUINO_MODE_STATE_EVENT, current);
        return true;
    });
    vm.start = jest.fn();
    vm.greenFlag = jest.fn();
    const emitStuduino = (next) => {
        current = next;
        vm.runtime.emit(STUDUINO_MODE_STATE_EVENT, next);
    };
    return { vm, ext, emitStuduino };
};

describe('StuduinoRightColumn: the practice board of the Studuino mode', () => {
    afterEach(() => {
        cleanup();
    });

    test('shows the assigned parts instead of the fixed S1 layout', () => {
        const { vm } = makeStuduinoVm();
        renderColumn({ vm });
        expect(screen.getByTestId('studuino-mode-practice-board')).toBeInTheDocument();
        expect(screen.getByText('Light sensor (A6)')).toBeInTheDocument();
        expect(screen.getByTestId('studuino-mode-practice-board-part-D9')).toHaveTextContent('90°');
        expect(screen.getByTestId('studuino-mode-practice-board-part-A0')).toHaveAttribute('data-state', 'off');
    });

    test('follows the state: LED, DC motor, servo with a reservation, buzzer', () => {
        const { vm, emitStuduino } = makeStuduinoVm();
        renderColumn({ vm });
        act(() => {
            emitStuduino(
                makeStuduinoState({
                    ports: [
                        { port: 'D9', part: 'servo_motor', degree: 30 },
                        { port: 'M1', part: 'dc_motor', direction: 'normal', speed: 80 },
                        { port: 'A0', part: 'led', on: true },
                        { port: 'A1', part: 'buzzer', on: true, pitch: 440 },
                    ],
                    reservations: { D9: 120 },
                }),
            );
        });
        expect(screen.getByTestId('studuino-mode-practice-board-part-A0')).toHaveAttribute('data-state', 'on');
        expect(screen.getByTestId('studuino-mode-practice-board-part-M1')).toHaveTextContent('forward, speed 80%');
        expect(screen.getByTestId('studuino-mode-practice-board-part-D9')).toHaveTextContent('30° (reserved 120°)');
        expect(screen.getByTestId('studuino-mode-practice-board-part-A1')).toHaveTextContent('playing 440 Hz');
    });

    test('shows the same DC motor picture as the normal board and a buzzer icon', () => {
        const { vm, emitStuduino } = makeStuduinoVm();
        renderColumn({ vm });
        act(() => {
            emitStuduino(
                makeStuduinoState({
                    ports: [
                        { port: 'M1', part: 'dc_motor', direction: 'reverse', speed: 100 },
                        { port: 'M2', part: 'dc_motor', direction: 'brake', speed: 0 },
                        { port: 'A1', part: 'buzzer', on: false, pitch: 0 },
                    ],
                }),
            );
        });
        expect(screen.getByTestId('studuino-mode-practice-board-motor-M1-icon')).toHaveAttribute(
            'data-icon',
            'reverse',
        );
        // ブレーキ・空転は停止の絵
        expect(screen.getByTestId('studuino-mode-practice-board-motor-M2-icon')).toHaveAttribute('data-icon', 'stop');
        // 止め方は文に出さない（板の幅で部品名と重ならないよう「止まっている」だけ・#3091）
        expect(screen.getByTestId('studuino-mode-practice-board-part-M2')).toHaveTextContent(/stopped$/);
        // ブザーは入出力の設定と同じ線の絵（#3083）
        const buzzerIcon = screen.getByTestId('studuino-mode-practice-board-buzzer-A1-icon');
        expect(buzzerIcon.tagName.toLowerCase()).toBe('svg');
        expect(buzzerIcon).toHaveAttribute('data-part', 'buzzer');
        // 惰性（空転）で止まったときも同じ「止まっている」だけ
        act(() => {
            emitStuduino(
                makeStuduinoState({
                    ports: [{ port: 'M2', part: 'dc_motor', direction: 'coast', speed: 0 }],
                }),
            );
        });
        expect(screen.getByTestId('studuino-mode-practice-board-motor-M2-icon')).toHaveAttribute('data-icon', 'stop');
        expect(screen.getByTestId('studuino-mode-practice-board-part-M2')).toHaveTextContent(/stopped$/);
    });

    test('shows the same line drawings of the parts as the port settings (#3083)', () => {
        const { vm } = makeStuduinoVm();
        renderColumn({ vm });
        const panel = screen.getByTestId('studuino-mode-practice-board');
        // センサーの名前の前と、LED・ブザーの印は、入出力の設定と同じ絵
        ['light_sensor', 'touch_sensor', 'led', 'buzzer'].forEach((kind) => {
            expect(panel.querySelector(`svg[data-part="${kind}"]`)).not.toBeNull();
        });
        expect(screen.getByTestId('studuino-mode-practice-board-led-A0-icon')).toHaveAttribute('data-lit', 'false');
    });

    test('a slider and a press button change the inputs', () => {
        const { vm, ext } = makeStuduinoVm();
        renderColumn({ vm });
        fireEvent.change(screen.getByTestId('studuino-mode-practice-board-sensor-A6'), { target: { value: '700' } });
        expect(ext.setStuduinoPracticeInput).toHaveBeenCalledWith('A6', 700);
        expect(screen.getByTestId('studuino-mode-practice-board-value-A6')).toHaveTextContent('700');
        const press = screen.getByTestId('studuino-mode-practice-board-press-A2');
        fireEvent.pointerDown(press);
        expect(ext.setStuduinoPracticeInput).toHaveBeenLastCalledWith('A2', true);
        fireEvent.pointerUp(press);
        expect(ext.setStuduinoPracticeInput).toHaveBeenLastCalledWith('A2', false);
    });

    // 押した・押していないの文を出すと、文の幅が変わってパネルの行が動く（#3102）。
    // 押しているかはボタンの見た目と aria-pressed で伝え、行の中身は押す前と押したあとで変えない
    test('pressing a touch sensor or a button changes only the button, not the text of the row (#3102)', () => {
        const { vm } = makeStuduinoVm();
        renderColumn({ vm });
        const press = screen.getByTestId('studuino-mode-practice-board-press-A2');
        const row = press.parentElement;
        expect(screen.queryByTestId('studuino-mode-practice-board-value-A2')).toBeNull();
        expect(press).toHaveAttribute('aria-pressed', 'false');
        const before = row.textContent;
        fireEvent.pointerDown(press);
        expect(press).toHaveAttribute('aria-pressed', 'true');
        expect(row.textContent).toBe(before);
        expect(row).not.toHaveTextContent(/pressed/);
        fireEvent.pointerUp(press);
        expect(press).toHaveAttribute('aria-pressed', 'false');
        expect(row.textContent).toBe(before);
    });

    test('has no [Try the flag script]: the green flag tries the program on the practice board (#3097)', () => {
        const { vm } = makeStuduinoVm();
        renderColumn({ vm });
        expect(screen.getByTestId('studuino-mode-practice-board')).toBeInTheDocument();
        expect(screen.queryByTestId('studuino-mode-practice-board-try')).toBeNull();
        expect(screen.getByTestId('studuino-mode-practice-board')).not.toHaveTextContent('Try the flag script');
    });

    test('says how to assign parts when no port is assigned', () => {
        const { vm } = makeStuduinoVm(makeStuduinoState({ ports: [] }));
        renderColumn({ vm }, ja, 'ja');
        expect(screen.getByTestId('studuino-mode-practice-board-empty')).toHaveTextContent(
            '入出力の設定で部品を選ぶと、ここに出ます。',
        );
    });

    test('every Studuino mode panel message is in en, ja and ja-Hira', () => {
        const keys = Object.keys(en).filter((key) => key.startsWith('gui.studuinoModePracticeBoard.'));
        expect(keys.length).toBeGreaterThan(15);
        keys.forEach((key) => {
            expect(ja[key]).toEqual(expect.any(String));
            expect(jaHira[key]).toEqual(expect.any(String));
        });
    });

    test('says what the board is, how to try it and how to run it on the real board', () => {
        const { vm } = makeStuduinoVm();
        renderColumn({ vm }, ja, 'ja');
        const panel = screen.getByTestId('studuino-mode-practice-board');
        expect(panel).toHaveTextContent('練習用の基板');
        expect(panel).toHaveTextContent('旗を押すと、この基板で試せます');
        expect(screen.getByTestId('studuino-mode-practice-board-footer')).toHaveTextContent(
            'Studuino に書きこむと、本物の基板で動きます。',
        );
        // たたむボタンは無い（ステージにもどる道は下の札）
        expect(screen.queryByTestId('studuino-mode-practice-board-close')).toBeNull();
    });

    test('is at least as wide as the stage, as the console is (#3103)', () => {
        const { vm } = makeStuduinoVm();
        renderColumn({ vm, stageSize: 'middle' });
        expect(screen.getByTestId('studuino-right-column-board').style.minWidth).toBe('calc(360px + 0.125rem)');
    });

    test('hides the sprites behind a strip with the name of the edited sprite', () => {
        const { vm } = makeStuduinoVm();
        const onShowStage = jest.fn();
        renderColumn({ vm, onShowStage }, ja, 'ja');
        expect(screen.getByTestId('studuino-right-column-targets')).not.toBeVisible();
        const strip = screen.getByTestId('studuino-right-column-strip');
        expect(strip).toHaveTextContent('Cat・ステージは隠れています。');
        fireEvent.click(screen.getByTestId('studuino-right-column-show-targets'));
        expect(onShowStage).toHaveBeenCalled();
    });

    // 長い名前は「…」で切るので、マウスを置くと名前の全体が出る（甲子園の札と同じ・#4061）
    test('the name in the strip has the whole name as its title', () => {
        const longName = 'とても長い名前のスプライト'.repeat(4);
        const { vm } = makeStuduinoVm();
        renderColumn({ vm, targetName: longName }, ja, 'ja');
        const name = screen.getByTestId('studuino-right-column-strip').querySelector('b');
        expect(name).toHaveTextContent(longName);
        expect(name).toHaveAttribute('title', longName);
    });

    test('says the stage is hidden while the stage is edited', () => {
        const { vm } = makeStuduinoVm();
        renderColumn({ vm, isStage: true });
        expect(screen.getByTestId('studuino-right-column-strip')).toHaveTextContent('The stage is hidden.');
    });

    test('shows the sprites with a strip back to the board while they are shown', () => {
        const { vm } = makeStuduinoVm();
        const onShowBoard = jest.fn();
        renderColumn({ vm, boardInColumn: false, backStripVisible: true, onShowBoard }, ja, 'ja');
        expect(screen.queryByTestId('studuino-mode-practice-board')).toBeNull();
        expect(screen.getByTestId('sprites')).toBeVisible();
        expect(screen.getByTestId('studuino-right-column-strip')).toHaveTextContent(
            'ステージとスプライトを出しています。',
        );
        fireEvent.click(screen.getByTestId('studuino-right-column-show-board'));
        expect(onShowBoard).toHaveBeenCalled();
    });

    // sprite-selector.css stops the info and the list of the sprites above the strip with this mark (#5018)
    test('marks the sprites only while the strip back to the board is under them', () => {
        const { vm } = makeStuduinoVm();
        const marked = (props) => {
            const { unmount } = renderColumn({ vm, ...props });
            const mark = screen.getByTestId('studuino-right-column-targets').getAttribute('data-back-strip');
            unmount();
            return mark;
        };
        expect(marked({ boardInColumn: false, backStripVisible: true })).toBe('true');
        expect(marked({ boardInColumn: true, backStripVisible: false })).toBeNull();
        expect(marked({ boardInColumn: false, backStripVisible: false })).toBeNull();
    });

    // the link pressed goes away with its strip (docs/adr/0012-let-space-switch-checkboxes.ja.md, #4984)
    describe('the focus after a link of the strip is pressed', () => {
        const Column = () => {
            const [boardInColumn, setBoardInColumn] = useState(true);
            return (
                <IntlProvider locale="en" messages={en}>
                    <aside onClick={releaseButtonFocus}>
                        <StuduinoRightColumn
                            backStripVisible={!boardInColumn}
                            boardInColumn={boardInColumn}
                            stageSize="middle"
                            vm={makeStuduinoVm().vm}
                            onShowBoard={() => setBoardInColumn(true)}
                            onShowStage={() => setBoardInColumn(false)}
                        />
                    </aside>
                </IntlProvider>
            );
        };
        // `detail` is the count of the clicks: 0 when the click comes from a key
        const press = (testId, detail) => {
            const link = screen.getByTestId(testId);
            link.focus();
            fireEvent.click(link, { detail });
        };

        test('goes to the link of the other strip when it is pressed by the keyboard', () => {
            render(<Column />);
            press('studuino-right-column-show-targets', 0);
            expect(screen.getByTestId('studuino-right-column-show-board')).toHaveFocus();
            press('studuino-right-column-show-board', 0);
            expect(screen.getByTestId('studuino-right-column-show-targets')).toHaveFocus();
        });

        test('goes to no link when it is pressed by the mouse, so that Space goes to the project', () => {
            render(<Column />);
            press('studuino-right-column-show-targets', 1);
            expect(document.body).toHaveFocus();
            press('studuino-right-column-show-board', 1);
            expect(document.body).toHaveFocus();
        });
    });

    test('keeps the column as it is out of the Studuino mode', () => {
        const { vm } = makeStuduinoVm();
        renderColumn({ vm, boardInColumn: false });
        expect(screen.queryByTestId('studuino-mode-practice-board')).toBeNull();
        expect(screen.queryByTestId('studuino-right-column-strip')).toBeNull();
        expect(screen.getByTestId('sprites')).toBeVisible();
    });

    test('says how to assign parts before the extension sends its state', () => {
        renderColumn({ vm: { runtime: Object.assign(new EventEmitter(), { peripheralExtensions: {} }) } });
        expect(screen.getByTestId('studuino-mode-practice-board-empty')).toBeInTheDocument();
    });

    test('every message of the right column is in en, ja and ja-Hira', () => {
        const keys = Object.keys(en).filter((key) => key.startsWith('gui.studuinoRightColumn.'));
        expect(keys.length).toBe(5);
        keys.forEach((key) => {
            expect(ja[key]).toEqual(expect.any(String));
            expect(jaHira[key]).toEqual(expect.any(String));
        });
    });
});
