// Studuino モードの練習用の基板（#2355・S16）。入出力の設定で割り当てた部品だけを出す。
// 右の列の高さいっぱいに、ステージとスプライトの一覧の代わりに出す（#3103・components/studuino-right-column/）。
//   - 1 列: センサー（入力）の段の下に、仕事を行う部分（出力）の段（同意したモックアップ）。
//   - センサー: 光・音・赤外線センサー（フォトリフレクタ）・温度はスライダー（0〜1023）、タッチセンサー・ボタンは押しているあいだ
//     「押した」になるボタン。
//   - 仕事を行う部分: LED のオン/オフ、DC モーターの向きと速さ（ライブラリの 0〜255）、サーボの角度（と予約の角度）、
//     ブザーの音の高さ。
//   - 緑の旗で、旗のスクリプトをブラウザで動かして試す（Studuino への書きこみは旗の右のボタン・#3097）。
import PropTypes from 'prop-types';
import React, { useCallback, useId } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { partMessages } from '../studuino-port-settings-modal/studuino-port-settings-modal.jsx';
import styles from './studuino-practice-board.css';
import {
    ANALOG_MAX,
    ANALOG_MIN,
    MotorIcon,
    OutputPartIcon,
    SensorIcon,
    ServoNeedle,
    TouchButton,
} from './studuino-practice-board.jsx';

const messages = defineMessages({
    title: {
        id: 'gui.studuinoModePracticeBoard.title',
        description:
            'Title of the practice board in the right column in the Studuino mode, in place of the stage ' +
            '(keep it short: one line)',
        defaultMessage: 'Board (Studuino mode)',
    },
    lead: {
        id: 'gui.studuinoModePracticeBoard.lead',
        description: 'Line under the title of the practice board of the Studuino mode: how to try the program',
        defaultMessage: 'Press the green flag to try it on this board.',
    },
    footer: {
        id: 'gui.studuinoModePracticeBoard.footer',
        description: 'Line at the bottom of the practice board of the Studuino mode: how to run it on the real board',
        defaultMessage: 'Write it to the Studuino to run it on the real board.',
    },
    empty: {
        id: 'gui.studuinoModePracticeBoard.empty',
        description: 'Shown in the practice board panel of the Studuino mode when no part is assigned to a port',
        defaultMessage: 'Choose parts in the port settings to show them here.',
    },
    sensorsHeading: {
        id: 'gui.studuinoModePracticeBoard.sensorsHeading',
        description: 'Heading of the sensors in the practice board panel of the Studuino mode',
        defaultMessage: 'Sensors',
    },
    outputsHeading: {
        id: 'gui.studuinoModePracticeBoard.outputsHeading',
        description:
            'Heading of the LEDs, motors, servos and buzzers in the practice board panel of the Studuino mode ' +
            '(the textbook calls them "the parts that do work")',
        defaultMessage: 'Parts that do work',
    },
    partWithPort: {
        id: 'gui.studuinoModePracticeBoard.partWithPort',
        description: 'Name of a part and its port in the practice board panel of the Studuino mode',
        defaultMessage: '{part} ({port})',
    },
    press: {
        id: 'gui.studuinoModePracticeBoard.press',
        description: 'Button of a touch sensor or a button part: hold it down to press it',
        defaultMessage: 'Press',
    },
    pressed: {
        id: 'gui.studuinoModePracticeBoard.pressed',
        description: 'State of a touch sensor or a button part: pressed',
        defaultMessage: 'pressed',
    },
    released: {
        id: 'gui.studuinoModePracticeBoard.released',
        description: 'State of a touch sensor or a button part: not pressed',
        defaultMessage: 'not pressed',
    },
    on: {
        id: 'gui.studuinoModePracticeBoard.on',
        description: 'LED state: on',
        defaultMessage: 'on',
    },
    off: {
        id: 'gui.studuinoModePracticeBoard.off',
        description: 'LED state: off',
        defaultMessage: 'off',
    },
    motorNormal: {
        id: 'gui.studuinoModePracticeBoard.motorNormal',
        description: 'DC motor state: turning forward ({speed} = 0-255, the value of the speed block)',
        defaultMessage: 'forward, speed {speed}',
    },
    motorReverse: {
        id: 'gui.studuinoModePracticeBoard.motorReverse',
        description: 'DC motor state: turning backward ({speed} = 0-255, the value of the speed block)',
        defaultMessage: 'backward, speed {speed}',
    },
    motorStop: {
        id: 'gui.studuinoModePracticeBoard.motorStop',
        description: 'DC motor state: stopped (not turned yet, braked or coasting)',
        defaultMessage: 'stopped',
    },
    servoDegree: {
        id: 'gui.studuinoModePracticeBoard.servoDegree',
        description: 'Angle of a servo motor ({degree} = 0-180)',
        defaultMessage: '{degree}°',
    },
    servoReserved: {
        id: 'gui.studuinoModePracticeBoard.servoReserved',
        description: 'Angle of a servo motor and the angle reserved for it ({degree}, {reserved} = 0-180)',
        defaultMessage: '{degree}° (reserved {reserved}°)',
    },
    buzzerOn: {
        id: 'gui.studuinoModePracticeBoard.buzzerOn',
        description: 'Buzzer state: playing ({pitch} = Hz)',
        defaultMessage: 'playing {pitch} Hz',
    },
    buzzerOff: {
        id: 'gui.studuinoModePracticeBoard.buzzerOff',
        description: 'Buzzer state: not playing',
        defaultMessage: 'not playing',
    },
});

export const ANALOG_PARTS = ['light_sensor', 'sound_sensor', 'ir_photoreflector', 'temperature_sensor'];
export const BUTTON_PARTS = ['touch_sensor', 'push_switch'];

const MOTOR_DIRECTIONS = ['normal', 'reverse', 'brake', 'coast', 'stop'];

/**
 * 仕事を行う部分の 1 行の、絵と状態の文言。
 * @param {object} intl - react-intl。
 * @param {object} item - ポートの状態（VM の getStuduinoPracticeState().ports の 1 つ）。
 * @param {object} reservations - 予約した角度（ポート → 角度）。
 * @returns {{icon: React.ReactNode, text: string, textClassName: (string|undefined), state: string}} 表示。
 */
const outputView = (intl, item, reservations) => {
    switch (item.part) {
        case 'led':
            return {
                icon: (
                    <OutputPartIcon
                        kind="led"
                        lit={Boolean(item.on)}
                        testId={`studuino-mode-practice-board-led-${item.port}-icon`}
                    />
                ),
                text: intl.formatMessage(item.on ? messages.on : messages.off),
                state: item.on ? 'on' : 'off',
            };
        case 'dc_motor': {
            const direction = MOTOR_DIRECTIONS.includes(item.direction) ? item.direction : 'stop';
            const message = {
                normal: messages.motorNormal,
                reverse: messages.motorReverse,
                // 止め方（ブレーキ / 惰性）は文に出さない。板の幅で部品名と重なるため（#3091）
                brake: messages.motorStop,
                coast: messages.motorStop,
                stop: messages.motorStop,
            }[direction];
            // ブレーキ・空転・停止は、通常の基板と同じ停止の絵（四角）
            const iconDirection = direction === 'normal' || direction === 'reverse' ? direction : 'stop';
            return {
                icon: (
                    <MotorIcon
                        direction={iconDirection}
                        port={item.port}
                        testId={`studuino-mode-practice-board-motor-${item.port}-icon`}
                    />
                ),
                text: intl.formatMessage(message, { speed: item.speed }),
                // 状態の文字も印と同じ色にして、向きを見分けやすくする
                textClassName: styles[`motor-${iconDirection}`],
                state: direction,
            };
        }
        case 'servo_motor': {
            const reserved = reservations && Object.prototype.hasOwnProperty.call(reservations, item.port);
            return {
                icon: <ServoNeedle degree={Number(item.degree) || 0} />,
                text: reserved
                    ? intl.formatMessage(messages.servoReserved, {
                          degree: item.degree,
                          reserved: reservations[item.port],
                      })
                    : intl.formatMessage(messages.servoDegree, { degree: item.degree }),
                state: String(item.degree),
            };
        }
        case 'buzzer':
            return {
                icon: (
                    <OutputPartIcon
                        kind="buzzer"
                        lit={Boolean(item.on)}
                        testId={`studuino-mode-practice-board-buzzer-${item.port}-icon`}
                    />
                ),
                text: intl.formatMessage(item.on ? messages.buzzerOn : messages.buzzerOff, { pitch: item.pitch }),
                state: item.on ? String(item.pitch) : 'off',
            };
        default:
            return null;
    }
};

/**
 * タッチセンサー・ボタンの「押す」ボタン。押した・はなしたをポートつきで知らせる。
 * 関数をレンダーごとに作り直すと、押しているあいだに TouchButton が「はなした」と見なしてしまうので、
 * ポートごとに useCallback で固定する。
 * @param {object} props - props.
 * @param {string} props.label - ボタンの文字。
 * @param {string} props.labelledBy - 部品の名前の要素の id。
 * @param {Function} props.onInputChange - (ポート, 押したか) で呼ぶ。
 * @param {string} props.port - ポート名。
 * @param {boolean} props.pressed - いま押しているか。
 * @returns {React.ReactElement} ボタン。
 */
const PressButton = ({ label, labelledBy, onInputChange, port, pressed }) => {
    const handleTouch = useCallback((value) => onInputChange(port, value), [onInputChange, port]);
    return (
        <TouchButton
            label={label}
            labelledBy={labelledBy}
            onTouch={handleTouch}
            pressed={pressed}
            testId={`studuino-mode-practice-board-press-${port}`}
        />
    );
};

PressButton.propTypes = {
    label: PropTypes.string.isRequired,
    labelledBy: PropTypes.string.isRequired,
    onInputChange: PropTypes.func.isRequired,
    port: PropTypes.string.isRequired,
    pressed: PropTypes.bool.isRequired,
};

const StuduinoModePracticeBoard = ({ boardState, onInputChange }) => {
    const intl = useIntl();
    const idPrefix = useId();
    const handleSlider = useCallback(
        (e) => onInputChange(e.target.dataset.port, Number(e.target.value)),
        [onInputChange],
    );

    const ports = boardState.ports || [];
    const reservations = boardState.reservations || {};
    const sensors = ports.filter((p) => ANALOG_PARTS.includes(p.part) || BUTTON_PARTS.includes(p.part));
    const outputs = ports.filter((p) => !ANALOG_PARTS.includes(p.part) && !BUTTON_PARTS.includes(p.part));
    const label = (item) =>
        intl.formatMessage(messages.partWithPort, {
            part: intl.formatMessage(partMessages[item.part]),
            port: item.port,
        });
    const title = intl.formatMessage(messages.title);
    return (
        <section
            aria-label={title}
            className={styles.columnPanel}
            data-mode="studuino"
            data-testid="studuino-mode-practice-board"
        >
            <div className={styles.columnHeader}>
                <h2 className={styles.columnTitle}>{title}</h2>
                <p className={styles.columnLead}>{intl.formatMessage(messages.lead)}</p>
            </div>
            <div className={`${styles.body} ${styles.columnBody}`}>
                {ports.length === 0 ? (
                    <p className={styles.note} data-testid="studuino-mode-practice-board-empty">
                        {intl.formatMessage(messages.empty)}
                    </p>
                ) : null}
                {sensors.length > 0 ? (
                    <>
                        <h3 className={styles.heading}>{intl.formatMessage(messages.sensorsHeading)}</h3>
                        <div className={styles.group}>
                            {sensors.map((item) => {
                                const labelId = `${idPrefix}-${item.port}`;
                                if (BUTTON_PARTS.includes(item.part)) {
                                    return (
                                        <div className={styles.touchRow} key={item.port}>
                                            <span className={styles.label} id={labelId}>
                                                <SensorIcon kind={item.part} />
                                                {label(item)}
                                            </span>
                                            <PressButton
                                                label={intl.formatMessage(messages.press)}
                                                labelledBy={labelId}
                                                onInputChange={onInputChange}
                                                port={item.port}
                                                pressed={Boolean(item.pressed)}
                                            />
                                            <span
                                                className={styles.number}
                                                data-testid={`studuino-mode-practice-board-value-${item.port}`}
                                            >
                                                {intl.formatMessage(
                                                    item.pressed ? messages.pressed : messages.released,
                                                )}
                                            </span>
                                        </div>
                                    );
                                }
                                const value = Number(item.value) || 0;
                                return (
                                    <div className={styles.sensor} key={item.port}>
                                        <span className={styles.label} id={labelId}>
                                            <SensorIcon kind={item.part} />
                                            {label(item)}
                                        </span>
                                        <div className={styles.sliderRow}>
                                            <input
                                                aria-labelledby={labelId}
                                                className={styles.slider}
                                                data-port={item.port}
                                                data-testid={`studuino-mode-practice-board-sensor-${item.port}`}
                                                max={ANALOG_MAX}
                                                min={ANALOG_MIN}
                                                onChange={handleSlider}
                                                step={1}
                                                type="range"
                                                value={Math.min(ANALOG_MAX, Math.max(ANALOG_MIN, value))}
                                            />
                                            <span
                                                className={styles.number}
                                                data-testid={`studuino-mode-practice-board-value-${item.port}`}
                                            >
                                                {value}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </>
                ) : null}
                {outputs.length > 0 ? (
                    <>
                        <h3 className={styles.heading}>{intl.formatMessage(messages.outputsHeading)}</h3>
                        <div className={styles.group}>
                            {outputs.map((item) => {
                                const view = outputView(intl, item, reservations);
                                if (!view) return null;
                                return (
                                    <div
                                        className={styles.outputRow}
                                        data-state={view.state}
                                        data-testid={`studuino-mode-practice-board-part-${item.port}`}
                                        key={item.port}
                                    >
                                        <span className={styles.output}>
                                            {view.icon}
                                            {label(item)}
                                        </span>
                                        <span
                                            className={
                                                view.textClassName
                                                    ? `${styles.state} ${view.textClassName}`
                                                    : styles.state
                                            }
                                        >
                                            {view.text}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </>
                ) : null}
            </div>
            <p className={styles.columnFooter} data-testid="studuino-mode-practice-board-footer">
                {intl.formatMessage(messages.footer)}
            </p>
        </section>
    );
};

StuduinoModePracticeBoard.propTypes = {
    // VM の getStuduinoPracticeState() と同じ形（docs/studuino-mode/README.md の「練習用の基板で試す」）
    boardState: PropTypes.shape({
        ports: PropTypes.arrayOf(PropTypes.object),
        reservations: PropTypes.object,
    }).isRequired,
    // センサーのスライダー・ボタン（ポート・値。ボタンは押したか）
    onInputChange: PropTypes.func.isRequired,
};

export default StuduinoModePracticeBoard;
