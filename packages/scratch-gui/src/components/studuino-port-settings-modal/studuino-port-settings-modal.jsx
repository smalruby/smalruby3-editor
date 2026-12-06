// 入出力の設定のモーダル（#2215・S2・S14・#2867）。ポートは基板で決まっているので、ポートを押すと、
// そのポートにつなげる部品が線の絵のタイルで並ぶ（#3083）。左に出力（D2〜D12 = サーボモーター・
// M1/M2 = DC モーター）、まん中に本体の絵、右に入力・出力（A0〜A7）。補正値（サーボの角度のずれ・
// DC モーターの速さの割合）は、開いたポートのタイルの下に出す。通常モードはまだこの設定を使わないので、
// 「確かめる」だけの画面にする（readOnly。選ぶ欄もボタンも出さない）。画面は独自に描く（本家の画面は写さない）。
// 本体は線の絵にし（#3083・board-picture.jsx）、押した・乗せたポートの差しこむ場所を光らせる。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import {
    calibrationFor,
    getCalibration,
    INPUT_PORTS,
    OUTPUT_PORTS,
    partsForPort,
} from '../../lib/studuino-port-settings';
import Box from '../box/box.jsx';
import BoardPicture from './board-picture.jsx';
import PartPicture from './part-picture.jsx';
import styles from './studuino-port-settings-modal.css';

const messages = defineMessages({
    title: {
        defaultMessage: 'Port Settings',
        description: 'Title of the Studuino port settings modal',
        id: 'gui.studuinoPortSettings.title',
    },
    checkTitle: {
        defaultMessage: 'Check Ports',
        description: 'Title of the Studuino port settings modal in the normal mode (check only)',
        id: 'gui.studuinoPortSettings.checkTitle',
    },
    pickerTitle: {
        defaultMessage: 'Choose the part connected to {port}',
        description: 'Heading of the part tiles of a Studuino port',
        id: 'gui.studuinoPortSettings.pickerTitle',
    },
    none: {
        defaultMessage: 'Not connected',
        description: 'Option meaning nothing is connected to the port',
        id: 'gui.studuinoPortSettings.none',
    },
    servoCalibration: {
        defaultMessage: 'Offset (°)',
        description: 'Label of the servo motor angle offset input (-15 to 15 degrees)',
        id: 'gui.studuinoPortSettings.servoCalibration',
    },
    dcMotorCalibration: {
        defaultMessage: 'Max speed (%)',
        description: 'Label of the DC motor max speed rate input (0 to 100 percent)',
        id: 'gui.studuinoPortSettings.dcMotorCalibration',
    },
});

const partMessages = defineMessages({
    servo_motor: {
        defaultMessage: 'Servo motor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.servoMotor',
    },
    dc_motor: {
        defaultMessage: 'DC motor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.dcMotor',
    },
    led: { defaultMessage: 'LED', description: 'Studuino part name', id: 'gui.studuinoPortSettings.part.led' },
    buzzer: {
        defaultMessage: 'Buzzer',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.buzzer',
    },
    light_sensor: {
        defaultMessage: 'Light sensor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.lightSensor',
    },
    sound_sensor: {
        defaultMessage: 'Sound sensor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.soundSensor',
    },
    ir_photoreflector: {
        defaultMessage: 'Infrared sensor (photoreflector)',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.irPhotoreflector',
    },
    temperature_sensor: {
        defaultMessage: 'Temperature sensor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.temperatureSensor',
    },
    touch_sensor: {
        defaultMessage: 'Touch sensor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.touchSensor',
    },
    push_switch: {
        defaultMessage: 'Button',
        description: 'Studuino part name (the cross buttons on the board)',
        id: 'gui.studuinoPortSettings.part.pushSwitch',
    },
});

const portTestId = (port) => port.toLowerCase();

/**
 * Whether the focus of the element came from the keyboard (`:focus-visible`). A press with the mouse or a finger
 * also moves the focus to the button, but that focus should not light the board: on the iPad the board stayed lit
 * after closing the port with a second press (#2891). Browsers without `:focus-visible` keep the old behavior.
 * @param {Element} element - The focused element.
 * @returns {boolean} Whether to light the board for the focus.
 */
const isKeyboardFocus = (element) => {
    try {
        return element.matches(':focus-visible');
    } catch (e) {
        return true;
    }
};

const PortSlot = ({ expanded, kind, port, readOnly, onPoint, onToggle }) => {
    const intl = useIntl();
    const handleClick = useCallback(() => onToggle(port), [onToggle, port]);
    const handleFocus = useCallback(
        (e) => {
            if (isKeyboardFocus(e.currentTarget)) onPoint(port);
        },
        [onPoint, port],
    );
    // A finger has no hover: on the iPad the tap also sends a pointer that stays "over" the port until another tap
    const handlePointerEnter = useCallback(
        (e) => {
            if (e.pointerType !== 'touch') onPoint(port);
        },
        [onPoint, port],
    );
    const handleLeave = useCallback(() => onPoint(null), [onPoint]);
    // マウスが離れても、キーボードのフォーカスがポートにあれば、そのポートを示しつづける（光が消えると、フォーカスの場所が分からなくなる）
    const handlePointerLeave = useCallback(() => {
        const active = typeof document === 'undefined' ? null : document.activeElement;
        const focusedPort = active && active.dataset && active.dataset.port;
        onPoint(focusedPort && isKeyboardFocus(active) ? focusedPort : null);
    }, [onPoint]);
    // 確かめるだけの画面（readOnly）にはポートを開く操作が無いので、指で押したポートを示す（iPad には乗せる操作が無い）
    const handleTap = useCallback(() => onPoint(port), [onPoint, port]);
    const name = intl.formatMessage(kind ? partMessages[kind] : messages.none);
    const content = (
        <>
            <span className={styles.slotPort}>{port}</span>
            <PartPicture kind={kind} size="small" />
            <span className={styles.slotName}>{name}</span>
        </>
    );
    const common = {
        className: classNames(styles.slot, {
            [styles.slotEmpty]: !kind,
            [styles.slotReadOnly]: readOnly,
            [styles.slotExpanded]: expanded,
        }),
        'data-part': kind,
        'data-port': port,
        'data-testid': `studuino-port-settings-port-${portTestId(port)}`,
        onBlur: handleLeave,
        onFocus: handleFocus,
        onPointerEnter: handlePointerEnter,
        onPointerLeave: handlePointerLeave,
    };
    if (readOnly) {
        return (
            <div {...common} onClick={handleTap}>
                {content}
            </div>
        );
    }
    return (
        <button aria-expanded={expanded} type="button" onClick={handleClick} {...common}>
            {content}
        </button>
    );
};

PortSlot.propTypes = {
    expanded: PropTypes.bool,
    kind: PropTypes.string.isRequired,
    onPoint: PropTypes.func.isRequired,
    onToggle: PropTypes.func.isRequired,
    port: PropTypes.string.isRequired,
    readOnly: PropTypes.bool,
};

const PartTile = ({ kind, port, selected, onChoose }) => {
    const intl = useIntl();
    const handleClick = useCallback(() => onChoose(port, kind), [onChoose, port, kind]);
    return (
        <button
            aria-pressed={selected}
            className={classNames(styles.tile, { [styles.tileSelected]: selected })}
            data-testid={`studuino-port-settings-part-${kind || 'none'}`}
            type="button"
            onClick={handleClick}
        >
            <PartPicture kind={kind} />
            <span className={styles.tileName}>{intl.formatMessage(kind ? partMessages[kind] : messages.none)}</span>
        </button>
    );
};

PartTile.propTypes = {
    kind: PropTypes.string.isRequired,
    onChoose: PropTypes.func.isRequired,
    port: PropTypes.string.isRequired,
    selected: PropTypes.bool,
};

const PartPicker = ({ port, settings, onChangeCalibration, onChoose }) => {
    const intl = useIntl();
    const ref = useRef(null);
    const kind = settings.ports[port] || '';
    const calibration = calibrationFor(port, settings.ports[port]);
    const handleChangeCalibration = useCallback(
        (e) => onChangeCalibration(port, e.target.value),
        [onChangeCalibration, port],
    );
    // 授業 PC（1300×600）では本文がスクロールするので、開いたタイルを見える所へ寄せる
    useEffect(() => {
        if (ref.current && ref.current.scrollIntoView) ref.current.scrollIntoView({ block: 'nearest' });
    }, [port]);
    return (
        <div className={styles.picker} data-testid="studuino-port-settings-picker" ref={ref}>
            <div className={styles.pickerTitle}>{intl.formatMessage(messages.pickerTitle, { port })}</div>
            <div className={styles.tiles}>
                {['', ...partsForPort(port)].map((part) => (
                    <PartTile
                        key={part || 'none'}
                        kind={part}
                        port={port}
                        selected={kind === part}
                        onChoose={onChoose}
                    />
                ))}
            </div>
            {calibration ? (
                <label className={styles.calibration}>
                    <span className={styles.calibrationLabel}>
                        {intl.formatMessage(
                            calibration.key === 'dcMotor' ? messages.dcMotorCalibration : messages.servoCalibration,
                        )}
                    </span>
                    <input
                        className={styles.calibrationInput}
                        data-testid={`studuino-port-settings-calibration-${portTestId(port)}`}
                        max={calibration.range.max}
                        min={calibration.range.min}
                        step={1}
                        type="number"
                        value={getCalibration(settings, port)}
                        onChange={handleChangeCalibration}
                    />
                </label>
            ) : null}
        </div>
    );
};

PartPicker.propTypes = {
    onChangeCalibration: PropTypes.func.isRequired,
    onChoose: PropTypes.func.isRequired,
    port: PropTypes.string.isRequired,
    settings: PropTypes.shape({
        calibration: PropTypes.object.isRequired,
        ports: PropTypes.object.isRequired,
    }).isRequired,
};

// 変えたまま閉じるときの確認（docs/design-system/components/confirm.md の紫の地の形）
const DiscardConfirm = ({ onDiscard, onKeepEditing }) => {
    // 押した［やめる］が消えるので、フォーカスを消さない方の［もどる］へ移す（モード切替のダイアログと同じ・#2869）
    const keepRef = useRef(null);
    useEffect(() => {
        if (keepRef.current) keepRef.current.focus();
    }, []);
    return (
        <div
            className={styles.discardConfirm}
            data-testid="studuino-port-settings-discard-confirm"
            role="alertdialog"
        >
            <span className={styles.discardLabel}>
                <FormattedMessage
                    defaultMessage="Throw away the changes?"
                    description="Confirmation shown when closing the Studuino port settings with changes"
                    id="gui.studuinoPortSettings.discardConfirm"
                />
            </span>
            <button
                className={styles.discardCancelButton}
                data-testid="studuino-port-settings-keep"
                ref={keepRef}
                type="button"
                onClick={onKeepEditing}
            >
                <FormattedMessage
                    defaultMessage="Keep editing"
                    description="Button to go back to the Studuino port settings without closing"
                    id="gui.studuinoPortSettings.keepEditing"
                />
            </button>
            <button
                className={styles.discardConfirmButton}
                data-testid="studuino-port-settings-discard"
                type="button"
                onClick={onDiscard}
            >
                <FormattedMessage
                    defaultMessage="Throw away and close"
                    description="Button to close the Studuino port settings throwing away the changes"
                    id="gui.studuinoPortSettings.discard"
                />
            </button>
        </div>
    );
};

DiscardConfirm.propTypes = {
    onDiscard: PropTypes.func,
    onKeepEditing: PropTypes.func,
};

const ButtonRow = ({
    confirmingDiscard,
    readOnly,
    onAssign,
    onCancel,
    onClearAll,
    onClose,
    onDiscard,
    onKeepEditing,
}) => {
    // ［もどる］で確認を閉じたら、押した［やめる］へフォーカスを戻す（［もどる］が消えてフォーカスが行き場を失わないように）
    const cancelRef = useRef(null);
    const wasConfirming = useRef(confirmingDiscard);
    useEffect(() => {
        if (wasConfirming.current && !confirmingDiscard && cancelRef.current) cancelRef.current.focus();
        wasConfirming.current = confirmingDiscard;
    }, [confirmingDiscard]);
    if (readOnly) {
        return (
            <div className={styles.buttonRow}>
                <button
                    className={styles.primaryButton}
                    data-testid="studuino-port-settings-close"
                    type="button"
                    onClick={onClose}
                >
                    <FormattedMessage
                        defaultMessage="Close"
                        description="Button to close the Studuino port settings in the normal mode (check only)"
                        id="gui.studuinoPortSettings.close"
                    />
                </button>
            </div>
        );
    }
    if (confirmingDiscard) return <DiscardConfirm onDiscard={onDiscard} onKeepEditing={onKeepEditing} />;
    return (
        <div className={styles.buttonRow}>
            <button
                className={styles.linkButton}
                data-testid="studuino-port-settings-clear-all"
                type="button"
                onClick={onClearAll}
            >
                <FormattedMessage
                    defaultMessage="Set all to “Not connected”"
                    description="Link to set every port of the Studuino to not connected"
                    id="gui.studuinoPortSettings.clearAll"
                />
            </button>
            <button
                className={styles.secondaryButton}
                data-testid="studuino-port-settings-cancel"
                ref={cancelRef}
                type="button"
                onClick={onCancel}
            >
                <FormattedMessage
                    defaultMessage="Cancel"
                    description="Button to close the Studuino port settings without saving"
                    id="gui.studuinoPortSettings.cancel"
                />
            </button>
            <button
                className={styles.primaryButton}
                data-testid="studuino-port-settings-assign"
                type="button"
                onClick={onAssign}
            >
                <FormattedMessage
                    defaultMessage="OK"
                    description="Button to save the Studuino port settings"
                    id="gui.studuinoPortSettings.assign"
                />
            </button>
        </div>
    );
};

ButtonRow.propTypes = {
    confirmingDiscard: PropTypes.bool,
    onAssign: PropTypes.func,
    onCancel: PropTypes.func,
    onClearAll: PropTypes.func,
    onClose: PropTypes.func.isRequired,
    onDiscard: PropTypes.func,
    onKeepEditing: PropTypes.func,
    readOnly: PropTypes.bool,
};

const StuduinoPortSettingsModal = ({
    confirmingDiscard,
    openPort,
    readOnly,
    settings,
    onAssign,
    onCancel,
    onChangeCalibration,
    onChoosePart,
    onClearAll,
    onClose,
    onDiscard,
    onKeepEditing,
    onTogglePort,
}) => {
    const intl = useIntl();
    // 乗せている（フォーカスしている）ポートを、開いているポートより先に本体の絵で示す
    const [pointedPort, setPointedPort] = useState(null);
    const shownPort = pointedPort || (readOnly ? null : openPort);
    const slots = (ports) =>
        ports.map((port) => (
            <PortSlot
                expanded={!readOnly && openPort === port}
                key={port}
                kind={settings.ports[port] || ''}
                port={port}
                readOnly={readOnly}
                onPoint={setPointedPort}
                onToggle={onTogglePort}
            />
        ));
    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(readOnly ? messages.checkTitle : messages.title)}
            id="studuinoPortSettingsModal"
            onRequestClose={readOnly ? onClose : onCancel}
        >
            <Box className={styles.body} data-testid="studuino-port-settings-modal">
                {readOnly ? (
                    <p className={styles.readOnlyNote} data-testid="studuino-port-settings-readonly-note">
                        <FormattedMessage
                            defaultMessage="When you run it connected to the PC, the robot uses the fixed ArtecRobo assignment. You cannot change the parts here. To change them, switch to the Studuino mode."
                            description="Note of the Studuino port settings in the normal mode (check only)"
                            id="gui.studuinoPortSettings.readOnlyNote"
                        />
                    </p>
                ) : (
                    <p className={styles.description}>
                        <FormattedMessage
                            defaultMessage="Press a port and choose the part connected to it. Only the parts you choose appear in the blocks."
                            description="Description of the Studuino port settings modal"
                            id="gui.studuinoPortSettings.description"
                        />
                    </p>
                )}
                <div className={styles.columns}>
                    <div className={styles.column}>{slots(OUTPUT_PORTS)}</div>
                    <BoardPicture
                        buttonLit={Boolean(shownPort) && settings.ports[shownPort] === 'push_switch'}
                        port={shownPort}
                    />
                    <div className={styles.column}>{slots(INPUT_PORTS)}</div>
                </div>
                {!readOnly && openPort ? (
                    <PartPicker
                        port={openPort}
                        settings={settings}
                        onChangeCalibration={onChangeCalibration}
                        onChoose={onChoosePart}
                    />
                ) : null}
                <ButtonRow
                    confirmingDiscard={confirmingDiscard}
                    readOnly={readOnly}
                    onAssign={onAssign}
                    onCancel={onCancel}
                    onClearAll={onClearAll}
                    onClose={onClose}
                    onDiscard={onDiscard}
                    onKeepEditing={onKeepEditing}
                />
                <p className={styles.trademark}>
                    <FormattedMessage
                        defaultMessage="Studuino® is a registered trademark of Artec Co., Ltd."
                        description="Trademark notice for Studuino"
                        id="gui.studuinoPortSettings.trademark"
                    />
                </p>
            </Box>
        </Modal>
    );
};

StuduinoPortSettingsModal.propTypes = {
    confirmingDiscard: PropTypes.bool,
    onAssign: PropTypes.func,
    onCancel: PropTypes.func,
    onChangeCalibration: PropTypes.func,
    onChoosePart: PropTypes.func,
    onClearAll: PropTypes.func,
    onClose: PropTypes.func.isRequired,
    onDiscard: PropTypes.func,
    onKeepEditing: PropTypes.func,
    onTogglePort: PropTypes.func,
    openPort: PropTypes.string,
    readOnly: PropTypes.bool,
    settings: PropTypes.shape({
        calibration: PropTypes.object.isRequired,
        ports: PropTypes.object.isRequired,
    }).isRequired,
};

// 部品の名前（Studuino モードの練習用の基板のパネルも使う）
export { partMessages };
export default StuduinoPortSettingsModal;
