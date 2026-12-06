// Studuino の練習用の基板のパネル（#2192・E7 = A）。コードエリアの右上（ステージの列のすぐ左）に重ねる、たためるパネル。
//   - センサー: 光・赤外線（フォトリフレクタ）A4/A5・音はスライダーと数字、タッチは押しているあいだ「押した」値になるボタン。
//   - 仕事を行う部分: LED のオン/オフ、DC モーターの正転/逆転/停止と速さ、サーボのいまの角度（数字と簡単な針）。
//   - 実機につながっているあいだ（mode === 'device'）は「実機（Studuino）」の見出しと説明だけを出し、操作できないようにする。
// 見た目は重要ではない（#2158 Q5）。値がわかることを優先して小さくまとめる。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useId, useRef } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { PartIcon } from '../studuino-port-settings-modal/part-picture.jsx';
import styles from './studuino-practice-board.css';

// アナログのセンサーの範囲（Studuino の analogRead と同じ 0〜1023）
export const ANALOG_MIN = 0;
export const ANALOG_MAX = 1023;

const messages = defineMessages({
    practiceTitle: {
        id: 'gui.studuinoPracticeBoard.practiceTitle',
        description: 'Title of the Studuino practice board panel while no real board is connected',
        defaultMessage: 'Practice board',
    },
    practiceNote: {
        id: 'gui.studuinoPracticeBoard.practiceNote',
        description: 'Short line in the Studuino practice board panel: the blocks now talk to the practice board',
        defaultMessage: 'No board is connected, so the blocks use this practice board.',
    },
    deviceTitle: {
        id: 'gui.studuinoPracticeBoard.deviceTitle',
        description: 'Title of the Studuino practice board panel while a real Studuino board is connected',
        defaultMessage: 'Real board (Studuino)',
    },
    deviceNote: {
        id: 'gui.studuinoPracticeBoard.deviceNote',
        description: 'Shown in the Studuino practice board panel while a real board is connected',
        defaultMessage: 'The blocks use the real board. Disconnect it to use the practice board again.',
    },
    close: {
        id: 'gui.studuinoPracticeBoard.close',
        description: 'Accessible name of the button that folds the Studuino practice board panel',
        defaultMessage: 'Fold the practice board',
    },
    open: {
        id: 'gui.studuinoPracticeBoard.open',
        description: 'Button that opens the folded Studuino practice board panel',
        defaultMessage: 'Practice board',
    },
    openDevice: {
        id: 'gui.studuinoPracticeBoard.openDevice',
        description: 'Button that opens the folded Studuino panel while a real board is connected',
        defaultMessage: 'Studuino: real board',
    },
    sensorsHeading: {
        id: 'gui.studuinoPracticeBoard.sensorsHeading',
        description: 'Heading of the sensors in the Studuino practice board panel',
        defaultMessage: 'Sensors',
    },
    outputsHeading: {
        id: 'gui.studuinoPracticeBoard.outputsHeading',
        description:
            'Heading of the LEDs, motors and servo in the Studuino practice board panel ' +
            '(the textbook calls them "the parts that do work")',
        defaultMessage: 'Parts that do work',
    },
    touchPress: {
        id: 'gui.studuinoPracticeBoard.touchPress',
        description:
            'Button of the touch sensor in the Studuino practice board panel: hold it down to press the sensor',
        defaultMessage: 'Press',
    },
    touchPressed: {
        id: 'gui.studuinoPracticeBoard.touchPressed',
        description: 'Touch sensor state in the Studuino practice board panel: pressed',
        defaultMessage: 'pressed',
    },
    touchReleased: {
        id: 'gui.studuinoPracticeBoard.touchReleased',
        description: 'Touch sensor state in the Studuino practice board panel: not pressed',
        defaultMessage: 'not pressed',
    },
    led: {
        id: 'gui.studuinoPracticeBoard.led',
        description: 'Label of an LED in the Studuino practice board panel ({port} = the port such as A0)',
        defaultMessage: 'LED ({port})',
    },
    ledOn: {
        id: 'gui.studuinoPracticeBoard.ledOn',
        description: 'LED state in the Studuino practice board panel: on',
        defaultMessage: 'on',
    },
    ledOff: {
        id: 'gui.studuinoPracticeBoard.ledOff',
        description: 'LED state in the Studuino practice board panel: off',
        defaultMessage: 'off',
    },
    motor: {
        id: 'gui.studuinoPracticeBoard.motor',
        description: 'Label of a DC motor in the Studuino practice board panel ({port} = M1 or M2)',
        defaultMessage: 'DC motor ({port})',
    },
    motorNormal: {
        id: 'gui.studuinoPracticeBoard.motorNormal',
        description: 'DC motor state in the Studuino practice board panel: turning forward ({speed} = %)',
        defaultMessage: 'forward {speed}%',
    },
    motorReverse: {
        id: 'gui.studuinoPracticeBoard.motorReverse',
        description: 'DC motor state in the Studuino practice board panel: turning in reverse ({speed} = %)',
        defaultMessage: 'reverse {speed}%',
    },
    motorStop: {
        id: 'gui.studuinoPracticeBoard.motorStop',
        description: 'DC motor state in the Studuino practice board panel: stopped',
        defaultMessage: 'stopped',
    },
    servo: {
        id: 'gui.studuinoPracticeBoard.servo',
        description: 'Label of the servo motor in the Studuino practice board panel ({port} = the port such as D10)',
        defaultMessage: 'Servo motor ({port})',
    },
    servoDegree: {
        id: 'gui.studuinoPracticeBoard.servoDegree',
        description: 'Angle of the servo motor in the Studuino practice board panel ({degree} = 0-180)',
        defaultMessage: '{degree}°',
    },
});

// センサーの名前は拡張機能の選択肢と同じ文言（#2189 の表示に合わせる）。拡張機能の翻訳キー（smalrubotS1.*）は
// GUI の文言には入らないので、パネル用のキーを持つ。ポートは入出力の設定で決まる（#2816）ので {port} で差しこむ
const sensorMessages = defineMessages({
    light: {
        id: 'gui.studuinoPracticeBoard.sensorLight',
        description:
            'Name of the light sensor in the Studuino practice board panel ({port} = the port such as A6. ' +
            'Same as the sensor menu of the extension)',
        defaultMessage: 'light sensor ({port})',
    },
    infrared: {
        id: 'gui.studuinoPracticeBoard.sensorInfrared',
        description:
            'Name of an infrared sensor in the Studuino practice board panel ({port} = the port such as A4. ' +
            'Same as the sensor menu of the extension)',
        defaultMessage: 'infrared sensor (photoreflector) ({port})',
    },
    sound: {
        id: 'gui.studuinoPracticeBoard.sensorSound',
        description:
            'Name of the sound sensor in the Studuino practice board panel ({port} = the port such as A7. ' +
            'Same as the sensor menu of the extension)',
        defaultMessage: 'sound sensor ({port})',
    },
    touch: {
        id: 'gui.studuinoPracticeBoard.sensorTouch',
        description:
            'Name of the touch sensor in the Studuino practice board panel ({port} = the port such as A2. ' +
            'Same as the sensor menu of the extension)',
        defaultMessage: 'touch sensor ({port})',
    },
});

// 入出力の設定が無い古い状態のための既定（教科書のロボットカーの配線。VM の normal-layout.js と同じ）
export const DEFAULT_LAYOUT = Object.freeze({
    leds: { left: 'A0', right: 'A1' },
    motors: { left: 'M1', right: 'M2' },
    servo: 'D10',
    sensors: { touch: 'A2', irLeft: 'A4', irRight: 'A5', light: 'A6', sound: 'A7' },
});

// センサーの部品（名前の前に、入出力の設定と同じ線の絵を出す・#3083）。ポートは入出力の設定で決まる（#2816）ので、
// センサーの名前（sensorMessages のキー）から引く
const SENSOR_PARTS = Object.freeze({
    light: 'light_sensor',
    infrared: 'ir_photoreflector',
    sound: 'sound_sensor',
    touch: 'touch_sensor',
});

// 部品の絵の大きさ（px）。センサーの名前の行は文字の高さに合わせて小さく、LED・ブザーの印は DC モーターの印に近づける
const SENSOR_ICON_WIDTH = 16;
const SENSOR_ICON_HEIGHT = 14;
const OUTPUT_ICON_WIDTH = 20;
const OUTPUT_ICON_HEIGHT = 18;

/**
 * センサーの名前の前の、部品の小さな線の絵（入出力の設定と同じ絵）。
 * @param {object} props - props.
 * @param {string} props.kind - 部品のキー。
 * @returns {React.ReactElement} 絵。
 */
const SensorIcon = ({ kind }) => (
    <PartIcon className={styles.sensorIcon} height={SENSOR_ICON_HEIGHT} kind={kind} width={SENSOR_ICON_WIDTH} />
);

SensorIcon.propTypes = {
    kind: PropTypes.string.isRequired,
};

/**
 * LED・ブザーの印（入出力の設定と同じ線の絵）。点いている・鳴っているあいだは色を付ける。
 * @param {object} props - props.
 * @param {string} props.kind - 'led' / 'buzzer'。
 * @param {boolean} props.lit - 点いている・鳴っているか。
 * @param {string} [props.testId] - data-testid。
 * @returns {React.ReactElement} 絵。
 */
const OutputPartIcon = ({ kind, lit, testId }) => (
    <PartIcon
        className={classNames(styles.outputIcon, { [styles[`${kind}-icon-on`]]: lit })}
        height={OUTPUT_ICON_HEIGHT}
        kind={kind}
        lit={lit}
        testId={testId}
        width={OUTPUT_ICON_WIDTH}
    />
);

OutputPartIcon.propTypes = {
    kind: PropTypes.oneOf(['led', 'buzzer']).isRequired,
    lit: PropTypes.bool.isRequired,
    testId: PropTypes.string,
};

// スライダーで変えるセンサー（拡張機能の選択肢と同じ順）。割り当てたものだけ出す
const ANALOG_SENSOR_ROLES = [
    ['light', 'light'],
    ['irLeft', 'infrared'],
    ['irRight', 'infrared'],
    ['sound', 'sound'],
];

const MOTOR_DIRECTIONS = ['normal', 'reverse', 'stop'];

// DC モーターの印の大きさ（px）。文字の大きさの記号では小さすぎて見分けにくかった（#2673）。
// 絵の上下の余白は viewBox で切って、行の高さを増やしすぎない（1300×600 でパネルがカメラのボタンにかからないように）
const MOTOR_ICON_WIDTH = 22;
const MOTOR_ICON_HEIGHT = 18;

/**
 * DC モーターの向きの印。正転 = 右回りの矢印、逆転 = 左回りの矢印、停止 = 四角。
 * 色はクラス（motor-normal など）の currentColor で付ける。
 * @param {object} props - props.
 * @param {string} props.direction - 'normal' / 'reverse' / 'stop'。
 * @param {string} props.port - M1 または M2。
 * @param {string} [props.testId] - data-testid（Studuino モードのパネルが自分の名前で付ける）。
 * @returns {React.ReactElement} 印の絵。
 */
const MotorIcon = ({ direction, port, testId }) => {
    const arrow = (
        <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2.5">
            <path d="M11 4 A7 7 0 1 1 4 11" />
            <polygon fill="currentColor" points="4 6.5 0.75 12 7.25 12" strokeLinejoin="round" strokeWidth="1" />
        </g>
    );
    return (
        <svg
            aria-hidden="true"
            className={classNames(styles.motorIcon, styles[`motor-${direction}`])}
            data-icon={direction}
            data-testid={testId || `studuino-practice-board-motor-${port}-icon`}
            height={MOTOR_ICON_HEIGHT}
            viewBox="0 2 22 18"
            width={MOTOR_ICON_WIDTH}
        >
            {direction === 'stop' && <rect fill="currentColor" height="12" rx="2" width="12" x="5" y="5" />}
            {direction === 'normal' && arrow}
            {/* 逆転は正転の矢印を左右に裏返す */}
            {direction === 'reverse' && <g transform="matrix(-1 0 0 1 22 0)">{arrow}</g>}
        </svg>
    );
};

MotorIcon.propTypes = {
    direction: PropTypes.oneOf(MOTOR_DIRECTIONS).isRequired,
    port: PropTypes.string.isRequired,
    testId: PropTypes.string,
};

/**
 * サーボの角度の簡単な針（半円の上を 0°=右・180°=左に動く）。
 * @param {object} props - props.
 * @param {number} props.degree - 角度（0〜180）。
 * @returns {React.ReactElement} 針の絵。
 */
const ServoNeedle = ({ degree }) => {
    const rad = (Math.PI * Math.min(180, Math.max(0, degree))) / 180;
    const x = 12 + 10 * Math.cos(rad);
    const y = 12 - 10 * Math.sin(rad);
    return (
        <svg aria-hidden="true" className={styles.needle} height="14" viewBox="0 0 24 14" width="24">
            <path className={styles.needleArc} d="M2 12 A10 10 0 0 1 22 12" fill="none" />
            <line className={styles.needleLine} x1="12" x2={x.toFixed(2)} y1="12" y2={y.toFixed(2)} />
        </svg>
    );
};

ServoNeedle.propTypes = {
    degree: PropTypes.number.isRequired,
};

/**
 * タッチセンサーのボタン。押しているあいだ（ポインター・スペース/Enter）だけ「押した」値にする。
 * @param {object} props - props.
 * @param {boolean} props.pressed - いま押した値か。
 * @param {Function} props.onTouch - 押した（true）・はなした（false）ときに呼ぶ。
 * @param {string} props.label - ボタンの文字。
 * @param {string} props.labelledBy - センサーの名前の要素の id。
 * @param {string} [props.testId] - data-testid。
 * @returns {React.ReactElement} ボタン。
 */
const TouchButton = ({ label, labelledBy, onTouch, pressed, testId }) => {
    const downRef = useRef(false);
    const press = useCallback(() => {
        if (downRef.current) return;
        downRef.current = true;
        onTouch(true);
    }, [onTouch]);
    const release = useCallback(() => {
        if (!downRef.current) return;
        downRef.current = false;
        onTouch(false);
    }, [onTouch]);
    const handleKeyDown = useCallback(
        (e) => {
            if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                press();
            }
        },
        [press],
    );
    const handleKeyUp = useCallback(
        (e) => {
            if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                release();
            }
        },
        [release],
    );
    // パネルを閉じたときなどに押したまま消えたら、はなした値にもどす
    useEffect(() => release, [release]);
    return (
        <button
            aria-describedby={labelledBy}
            aria-pressed={pressed}
            className={classNames(styles.touch, { [styles.touchDown]: pressed })}
            data-testid={testId}
            onBlur={release}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            onPointerCancel={release}
            onPointerDown={press}
            onPointerLeave={release}
            onPointerUp={release}
            type="button"
        >
            {label}
        </button>
    );
};

TouchButton.propTypes = {
    label: PropTypes.string.isRequired,
    labelledBy: PropTypes.string.isRequired,
    onTouch: PropTypes.func.isRequired,
    pressed: PropTypes.bool.isRequired,
    testId: PropTypes.string,
};

const StuduinoPracticeBoard = ({
    boardState,
    onClose,
    onOpen,
    onSensorChange,
    onTouch,
    open,
    position = null,
    touchPressedValue,
}) => {
    const intl = useIntl();
    const idPrefix = useId();
    const device = boardState.mode === 'device';
    const openButtonRef = useRef(null);
    const panelRef = useRef(null);
    const wasOpenRef = useRef(open);
    // 開く・たたむでボタンが消えてフォーカスが body に落ちないように、もう片方のボタンへ移す（最初の描画では動かさない）
    useEffect(() => {
        if (wasOpenRef.current === open) return;
        wasOpenRef.current = open;
        const target = open ? panelRef.current && panelRef.current.querySelector('button') : openButtonRef.current;
        if (target) target.focus();
    }, [open]);

    if (!open) {
        return (
            <button
                className={styles.open}
                data-mode={boardState.mode}
                data-testid="studuino-practice-board-open"
                onClick={onOpen}
                ref={openButtonRef}
                style={position || {}}
                type="button"
            >
                {intl.formatMessage(device ? messages.openDevice : messages.open)}
            </button>
        );
    }

    const title = intl.formatMessage(device ? messages.deviceTitle : messages.practiceTitle);
    const sensors = boardState.sensors || {};
    const leds = boardState.leds || {};
    const motors = boardState.motors || {};
    const layout = boardState.layout || DEFAULT_LAYOUT;
    const servoPort = layout.servo;
    const servo = (servoPort && boardState.servo && boardState.servo[servoPort]) || { degree: 0 };
    const touchPort = layout.sensors.touch;
    const touchPressed = Boolean(touchPort) && sensors[touchPort] === touchPressedValue;
    const touchLabelId = `${idPrefix}-${touchPort}`;
    const analogSensors = ANALOG_SENSOR_ROLES.map(([role, name]) => ({ port: layout.sensors[role], name })).filter(
        ({ port }) => Boolean(port),
    );
    const ledPorts = [layout.leds.left, layout.leds.right].filter(Boolean);
    const motorPorts = [layout.motors.left, layout.motors.right].filter(Boolean);
    return (
        <section
            aria-label={title}
            className={classNames(styles.panel, { [styles.device]: device })}
            data-mode={boardState.mode}
            data-testid="studuino-practice-board"
            ref={panelRef}
            style={position || {}}
        >
            <div className={styles.header}>
                <span
                    className={styles.title}
                    data-testid="studuino-practice-board-mode"
                    title={device ? null : intl.formatMessage(messages.practiceNote)}
                >
                    {title}
                </span>
                <button
                    aria-label={intl.formatMessage(messages.close)}
                    className={styles.close}
                    data-testid="studuino-practice-board-close"
                    onClick={onClose}
                    title={intl.formatMessage(messages.close)}
                    type="button"
                >
                    {'−'}
                </button>
            </div>
            {device ? (
                <div className={styles.body}>
                    <p className={styles.note} data-testid="studuino-practice-board-device-note">
                        {intl.formatMessage(messages.deviceNote)}
                    </p>
                </div>
            ) : (
                <div className={styles.body}>
                    <h3 className={styles.heading}>{intl.formatMessage(messages.sensorsHeading)}</h3>
                    <div className={styles.group}>
                        {analogSensors.map(({ port, name }) => {
                            const labelId = `${idPrefix}-${port}`;
                            const value = Number(sensors[port]) || 0;
                            return (
                                <div className={styles.sensor} key={port}>
                                    <span className={styles.label} id={labelId}>
                                        <SensorIcon kind={SENSOR_PARTS[name]} />
                                        {intl.formatMessage(sensorMessages[name], { port })}
                                    </span>
                                    <div className={styles.sliderRow}>
                                        <input
                                            aria-labelledby={labelId}
                                            className={styles.slider}
                                            data-testid={`studuino-practice-board-sensor-${port}`}
                                            max={ANALOG_MAX}
                                            min={ANALOG_MIN}
                                            // eslint-disable-next-line react/jsx-no-bind
                                            onChange={(e) => onSensorChange(port, Number(e.target.value))}
                                            step={1}
                                            type="range"
                                            value={Math.min(ANALOG_MAX, Math.max(ANALOG_MIN, value))}
                                        />
                                        <span
                                            className={styles.number}
                                            data-testid={`studuino-practice-board-sensor-value-${port}`}
                                        >
                                            {value}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                        {touchPort && (
                            <div className={styles.touchRow}>
                                <span className={styles.label} id={touchLabelId}>
                                    <SensorIcon kind={SENSOR_PARTS.touch} />
                                    {intl.formatMessage(sensorMessages.touch, { port: touchPort })}
                                </span>
                                <TouchButton
                                    label={intl.formatMessage(messages.touchPress)}
                                    labelledBy={touchLabelId}
                                    onTouch={onTouch}
                                    pressed={touchPressed}
                                    testId={`studuino-practice-board-touch-${touchPort}`}
                                />
                                <span
                                    className={styles.number}
                                    data-testid={`studuino-practice-board-sensor-value-${touchPort}`}
                                    title={intl.formatMessage(
                                        touchPressed ? messages.touchPressed : messages.touchReleased,
                                    )}
                                >
                                    {Number(sensors[touchPort]) || 0}
                                </span>
                            </div>
                        )}
                    </div>
                    <h3 className={styles.heading}>{intl.formatMessage(messages.outputsHeading)}</h3>
                    <div className={styles.group}>
                        <div className={styles.outputRow}>
                            {ledPorts.map((port) => {
                                const on = Boolean(leds[port]);
                                return (
                                    <span
                                        className={styles.output}
                                        data-on={String(on)}
                                        data-testid={`studuino-practice-board-led-${port}`}
                                        key={port}
                                    >
                                        <OutputPartIcon kind="led" lit={on} />
                                        {intl.formatMessage(messages.led, { port })}
                                        <span className={styles.state}>
                                            {intl.formatMessage(on ? messages.ledOn : messages.ledOff)}
                                        </span>
                                    </span>
                                );
                            })}
                        </div>
                        {motorPorts.map((port) => {
                            const motor = motors[port] || { direction: 'stop', speed: 0 };
                            const direction = MOTOR_DIRECTIONS.includes(motor.direction) ? motor.direction : 'stop';
                            const stateMessage = {
                                normal: messages.motorNormal,
                                reverse: messages.motorReverse,
                                stop: messages.motorStop,
                            }[direction];
                            return (
                                <div
                                    className={styles.outputRow}
                                    data-direction={direction}
                                    data-testid={`studuino-practice-board-motor-${port}`}
                                    key={port}
                                >
                                    <span className={styles.output}>
                                        <MotorIcon direction={direction} port={port} />
                                        {intl.formatMessage(messages.motor, { port })}
                                    </span>
                                    {/* 状態の文字も印と同じ色にして、向きを見分けやすくする */}
                                    <span className={classNames(styles.state, styles[`motor-${direction}`])}>
                                        {intl.formatMessage(stateMessage, { speed: motor.speed })}
                                    </span>
                                </div>
                            );
                        })}
                        {servoPort && (
                            <div
                                className={styles.outputRow}
                                data-testid={`studuino-practice-board-servo-${servoPort}`}
                            >
                                <span className={styles.output}>
                                    <ServoNeedle degree={Number(servo.degree) || 0} />
                                    {intl.formatMessage(messages.servo, { port: servoPort })}
                                </span>
                                <span className={styles.state} data-testid="studuino-practice-board-servo-degree">
                                    {intl.formatMessage(messages.servoDegree, { degree: servo.degree })}
                                </span>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
};

StuduinoPracticeBoard.propTypes = {
    // 練習用の基板の状態（VM の getPracticeBoardState() と同じ形。docs/extension-smalrubot-s1/README.md）
    boardState: PropTypes.shape({
        mode: PropTypes.oneOf(['practice', 'device']).isRequired,
        leds: PropTypes.object,
        motors: PropTypes.object,
        servo: PropTypes.object,
        sensors: PropTypes.object,
        // 役割ごとのポート（入出力の設定から VM が決める。無ければロボットカーの配線）
        layout: PropTypes.shape({
            leds: PropTypes.object,
            motors: PropTypes.object,
            servo: PropTypes.string,
            sensors: PropTypes.object,
        }),
    }).isRequired,
    onClose: PropTypes.func.isRequired,
    onOpen: PropTypes.func.isRequired,
    // スライダーを動かしたとき（ポート・値）
    onSensorChange: PropTypes.func.isRequired,
    // タッチセンサーのボタンを押した（true）・はなした（false）とき
    onTouch: PropTypes.func.isRequired,
    open: PropTypes.bool.isRequired,
    // 置く場所（fixed の top / right。コンテナがステージの列から測る）
    position: PropTypes.shape({ top: PropTypes.number, right: PropTypes.number }),
    // タッチセンサーの「押した」の値（コンテナが決める）
    touchPressedValue: PropTypes.number.isRequired,
};

// Studuino モードの練習用の基板のパネル（studuino-mode-practice-board.jsx）も使う
export { MotorIcon, OutputPartIcon, SensorIcon, ServoNeedle, TouchButton };
export default StuduinoPracticeBoard;
