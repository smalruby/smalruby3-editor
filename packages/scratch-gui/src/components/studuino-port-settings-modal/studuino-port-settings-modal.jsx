// 入出力の設定のモーダル（#2215・S2・S14・#2867）。ポートは基板で決まっているので、ポートを押すと、
// そのポートにつなげる部品が写真のタイルで並ぶ（写真の無い部品は絵）。左に出力（D2〜D12 = サーボモーター・
// M1/M2 = DC モーター）、まん中に本体の写真、右に入力・出力（A0〜A7）。補正値（サーボの角度のずれ・
// DC モーターの速さの割合）は、開いたポートのタイルの下に出す。通常モードはまだこの設定を使わないので、
// 「確かめる」だけの画面にする（readOnly。選ぶ欄もボタンも出さない）。画面は独自に描く（本家の画面は写さない）。
// 本体は写真 1 枚だけにし（#2891）、押した・乗せたポートの位置を写真の上の枠で示す。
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
import PartPicture from './part-picture.jsx';
import boardPhoto from './parts/board.jpg';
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

// 写真（parts/board.jpg・640×480）の中の基板だけを切り抜いて見せる範囲と、写真に刷られた各ポートの位置
// （写真の画素。[左, 上, 右, 下]）。位置は写真の文字とコネクターに合わせた目安。
const BOARD_CROP = [175, 25, 465, 265];
const BOARD_PHOTO_SIZE = [640, 480];
const PORT_SPOTS = {
    D9: [203, 68, 272, 77],
    D10: [203, 77, 272, 86],
    D11: [203, 86, 272, 95],
    D12: [203, 95, 272, 104],
    D2: [203, 111, 268, 120],
    D4: [203, 120, 268, 129],
    D7: [203, 129, 268, 138],
    D8: [203, 138, 268, 147],
    M1: [400, 105, 452, 140],
    M2: [400, 145, 452, 182],
    A0: [398, 183, 410, 250],
    A1: [410, 183, 421, 250],
    A2: [421, 183, 432, 250],
    A3: [432, 183, 445, 250],
    A4: [228, 172, 240, 240],
    A5: [240, 172, 249, 240],
    A6: [249, 172, 258, 240],
    A7: [258, 172, 272, 240],
};

const percent = (value) => `${(value * 100).toFixed(3)}%`;
const cropWidth = BOARD_CROP[2] - BOARD_CROP[0];
const cropHeight = BOARD_CROP[3] - BOARD_CROP[1];
// 枠の高さは padding-top で幅に合わせる（aspect-ratio は Chrome 88・Safari 15 より前で効かず、写真が消える）
const boardFrameStyle = { paddingTop: percent(cropHeight / cropWidth) };
const boardPhotoStyle = {
    left: percent(-BOARD_CROP[0] / cropWidth),
    top: percent(-BOARD_CROP[1] / cropHeight),
    width: percent(BOARD_PHOTO_SIZE[0] / cropWidth),
};
const spotStyle = ([left, top, right, bottom]) => ({
    left: percent((left - BOARD_CROP[0]) / cropWidth),
    top: percent((top - BOARD_CROP[1]) / cropHeight),
    width: percent((right - left) / cropWidth),
    height: percent((bottom - top) / cropHeight),
});

const BoardPhoto = ({ port }) => {
    const spot = port && PORT_SPOTS[port];
    return (
        <div aria-hidden="true" className={styles.board}>
            <div className={styles.boardFrame} style={boardFrameStyle}>
                <img
                    alt=""
                    className={styles.boardPhoto}
                    data-testid="studuino-port-settings-board"
                    draggable={false}
                    src={boardPhoto}
                    style={boardPhotoStyle}
                />
                {spot ? (
                    <span
                        className={styles.boardSpot}
                        data-port={port}
                        data-testid="studuino-port-settings-board-spot"
                        style={spotStyle(spot)}
                    />
                ) : null}
            </div>
        </div>
    );
};

BoardPhoto.propTypes = {
    port: PropTypes.string,
};

const PortSlot = ({ expanded, kind, port, readOnly, onPoint, onToggle }) => {
    const intl = useIntl();
    const handleClick = useCallback(() => onToggle(port), [onToggle, port]);
    const handlePoint = useCallback(() => onPoint(port), [onPoint, port]);
    const handleLeave = useCallback(() => onPoint(null), [onPoint]);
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
        'data-testid': `studuino-port-settings-port-${portTestId(port)}`,
        onBlur: handleLeave,
        onFocus: handlePoint,
        onMouseEnter: handlePoint,
        onMouseLeave: handleLeave,
    };
    if (readOnly) return <div {...common}>{content}</div>;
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
    if (confirmingDiscard) {
        // 変えたまま閉じるときの確認（docs/design-system/components/confirm.md の紫の地の形）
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
    }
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
    // 乗せている（フォーカスしている）ポートを、開いているポートより先に写真の上で示す
    const [pointedPort, setPointedPort] = useState(null);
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
                    <BoardPhoto port={pointedPort || (readOnly ? null : openPort)} />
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
