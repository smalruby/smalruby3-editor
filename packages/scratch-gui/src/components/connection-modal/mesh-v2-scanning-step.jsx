// === Smalruby: This file is Smalruby-specific (meshV2 scanning step with name search) ===
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { describeSeatGroup, needsSeatJoinConfirm } from '../../lib/mesh-v2-seat-label.js';
import { joinList } from '../../lib/text-separator.js';
import Box from '../box/box.jsx';
import ConfirmNotice from '../confirm-notice/confirm-notice.jsx';
import styles from './connection-modal.css';
import Dots from './dots.jsx';
import refreshIcon from './icons/refresh.svg';
import radarIcon from './icons/searching.png';
import warningIcon from './icons/warning.svg';
import PeripheralTile from './peripheral-tile.jsx';

const MESH_V2_NAME_LABEL = 'メッシュに参加する';

const messages = defineMessages({
    seatsGroup: {
        defaultMessage: 'Group for seats {seats} ({label})',
        description: 'Mesh group created for some seat numbers in a classroom',
        id: 'gui.connection.meshV2Scanning.seatsGroup',
    },
    hostSeatGroup: {
        defaultMessage: 'Group hosted by seat {host} ({label})',
        description: 'Mesh group hosted by a student (seat number) in a classroom',
        id: 'gui.connection.meshV2Scanning.hostSeatGroup',
    },
    teacherGroup: {
        defaultMessage: "Teacher's group ({label})",
        description: 'Mesh group hosted by the teacher of the classroom',
        id: 'gui.connection.meshV2Scanning.teacherGroup',
    },
    notChosenConfirm: {
        defaultMessage:
            'This group is for seats {seats}. You (seat {mySeat}) are not one of them. Check with your teacher before you connect.',
        description: 'Notice in the modal before a student joins a mesh group made for other seat numbers',
        id: 'gui.connection.meshV2Scanning.notChosenConfirm',
    },
    notChosenConnect: {
        defaultMessage: 'Connect',
        description: 'Button of the notice to join a mesh group made for other seat numbers anyway',
        id: 'gui.connection.meshV2Scanning.notChosenConnect',
    },
});

/**
 * Name of a group in the list. Seat numbers are shown only inside a classroom;
 * other groups keep the plain 【label】 name.
 * @param {object} intl - react-intl object.
 * @param {object} peripheral - meshV2 peripheral (`seatInfo` / `meshIdLabel` from the VM).
 * @param {?object} mySeat - own seat, or null outside a classroom.
 * @returns {string} the name to show.
 */
const groupDisplayName = (intl, peripheral, mySeat) => {
    const seatGroup = mySeat ? describeSeatGroup(peripheral.seatInfo) : null;
    if (!seatGroup) return peripheral.name;
    const label = peripheral.meshIdLabel;
    if (seatGroup.kind === 'seats')
        return intl.formatMessage(messages.seatsGroup, { seats: joinList(intl, seatGroup.seats), label });
    if (seatGroup.kind === 'teacher') return intl.formatMessage(messages.teacherGroup, { label });
    return intl.formatMessage(messages.hostSeatGroup, { host: seatGroup.host, label });
};

const HIRAGANA_BUTTONS_ROW1 = ['い', 'し', 'か', 'た', 'う', 'ん', 'て', 'と'];
const HIRAGANA_BUTTONS_ROW2 = ['の', 'つ', 'は', 'こ', 'に', 'な', 'く', 'き'];

const HiraganaButton = ({ char, disabled, onInput }) => {
    const handleClick = React.useCallback(() => onInput(char), [char, onInput]);
    return (
        <button className={styles.hiraganaButton} disabled={disabled} onClick={handleClick}>
            {char}
        </button>
    );
};

HiraganaButton.propTypes = {
    char: PropTypes.string.isRequired,
    disabled: PropTypes.bool.isRequired,
    onInput: PropTypes.func.isRequired,
};

const HiraganaNameSearch = (props) => (
    <div className={styles.nameSearchSection}>
        <div className={styles.hiraganaButtonGrid}>
            {[HIRAGANA_BUTTONS_ROW1, HIRAGANA_BUTTONS_ROW2].map((row, rowIdx) => (
                <div className={styles.hiraganaButtonRow} key={rowIdx}>
                    {row.map((char) => (
                        <HiraganaButton
                            char={char}
                            disabled={props.hiraganaInput.length >= 6}
                            key={char}
                            onInput={props.onHiraganaInput}
                        />
                    ))}
                </div>
            ))}
        </div>
        {props.hiraganaInput.length > 0 && (
            <div className={styles.hiraganaInputDisplay}>
                <span className={styles.hiraganaInputText}>{props.hiraganaInput}</span>
                <button className={styles.hiraganaClearButton} onClick={props.onHiraganaClear}>
                    {'✕'}
                </button>
            </div>
        )}
    </div>
);

HiraganaNameSearch.propTypes = {
    hiraganaInput: PropTypes.string.isRequired,
    onHiraganaClear: PropTypes.func.isRequired,
    onHiraganaInput: PropTypes.func.isRequired,
};

const MeshV2ScanningStep = (props) => {
    const intl = useIntl();
    const { mySeat, onConnecting, peripheralList } = props;
    // The group for other seats the student picked: asked in the modal before joining.
    const [askedId, setAskedId] = React.useState(null);
    const findNotChosen = React.useCallback(
        (peripheralId) =>
            peripheralList.find((p) => p.peripheralId === peripheralId && needsSeatJoinConfirm(p.seatInfo, mySeat)),
        [mySeat, peripheralList],
    );
    const asked = askedId === null ? null : findNotChosen(askedId);
    const handleConnecting = React.useCallback(
        (peripheralId) => {
            if (findNotChosen(peripheralId)) {
                setAskedId(peripheralId);
                return;
            }
            setAskedId(null);
            if (onConnecting) onConnecting(peripheralId);
        },
        [findNotChosen, onConnecting],
    );
    const handleAskedCancel = React.useCallback(() => setAskedId(null), []);
    const handleAskedConfirm = React.useCallback(() => {
        setAskedId(null);
        if (onConnecting) onConnecting(askedId);
    }, [askedId, onConnecting]);
    // The list changes while asking (the host left, "Refresh"): the question ends with its group.
    React.useEffect(() => {
        if (askedId !== null && !asked) setAskedId(null);
    }, [asked, askedId]);
    return (
        <Box className={styles.body}>
            <Box className={styles.activityArea}>
                {props.scanning ? (
                    props.peripheralList.length === 0 ? (
                        <div className={styles.activityAreaInfo}>
                            <div className={styles.centeredRow}>
                                <img className={classNames(styles.radarSmall, styles.radarSpin)} src={radarIcon} />
                                <FormattedMessage
                                    defaultMessage="Looking for hosts"
                                    description="Text shown while scanning for mesh hosts"
                                    id="gui.connection.meshV2Scanning.lookingForHosts"
                                />
                            </div>
                        </div>
                    ) : (
                        <div className={styles.peripheralTilePane}>
                            {props.peripheralList.map((peripheral) => (
                                <PeripheralTile
                                    connectionSmallIconURL={props.connectionSmallIconURL}
                                    key={peripheral.peripheralId}
                                    name={groupDisplayName(intl, peripheral, mySeat)}
                                    nameLabel={MESH_V2_NAME_LABEL}
                                    peripheralId={peripheral.peripheralId}
                                    rssi={peripheral.rssi}
                                    onConnecting={handleConnecting}
                                />
                            ))}
                        </div>
                    )
                ) : (
                    <Box className={styles.centeredRow}>
                        <img className={styles.helpStepImage} src={warningIcon} />
                        <FormattedMessage
                            className={styles.helpStepText}
                            defaultMessage="No hosts found"
                            description="Text shown when no mesh hosts could be found"
                            id="gui.connection.meshV2Scanning.noHostsFound"
                        />
                    </Box>
                )}
            </Box>
            {asked ? (
                // In the place of the search and the buttons: one pair of buttons at a time, and the modal
                // does not grow over the class PC (600px high).
                <div className={styles.notChosenSection}>
                    <ConfirmNotice
                        confirmLabel={intl.formatMessage(messages.notChosenConnect)}
                        key={askedId}
                        testId="meshV2-not-chosen"
                        onCancel={handleAskedCancel}
                        onConfirm={handleAskedConfirm}
                    >
                        {intl.formatMessage(messages.notChosenConfirm, {
                            seats: joinList(intl, describeSeatGroup(asked.seatInfo).seats),
                            mySeat: mySeat.seat,
                        })}
                    </ConfirmNotice>
                </div>
            ) : (
                <>
                    <HiraganaNameSearch
                        hiraganaInput={props.hiraganaInput}
                        onHiraganaClear={props.onHiraganaClear}
                        onHiraganaInput={props.onHiraganaInput}
                    />
                    <Box className={styles.bottomArea}>
                        <Dots className={styles.bottomAreaItem} counter={0} total={3} />
                        <Box className={classNames(styles.bottomAreaItem, styles.buttonRow)}>
                            {props.onBack && (
                                <button className={styles.connectionButton} onClick={props.onBack}>
                                    <FormattedMessage
                                        defaultMessage="Back"
                                        description="Button to go back to initial step"
                                        id="gui.connection.scanning.backButton"
                                    />
                                </button>
                            )}
                            <button className={styles.connectionButton} onClick={props.onRefresh}>
                                <FormattedMessage
                                    defaultMessage="Refresh"
                                    description="Button in prompt for starting a search"
                                    id="gui.connection.search"
                                />
                                <img className={styles.buttonIconRight} src={refreshIcon} />
                            </button>
                        </Box>
                    </Box>
                </>
            )}
        </Box>
    );
};

MeshV2ScanningStep.propTypes = {
    connectionSmallIconURL: PropTypes.string,
    hiraganaInput: PropTypes.string.isRequired,
    mySeat: PropTypes.shape({
        seat: PropTypes.number,
        teacher: PropTypes.bool,
    }),
    onBack: PropTypes.func,
    onConnecting: PropTypes.func,
    onHiraganaClear: PropTypes.func.isRequired,
    onHiraganaInput: PropTypes.func.isRequired,
    onRefresh: PropTypes.func,
    peripheralList: PropTypes.arrayOf(
        PropTypes.shape({
            name: PropTypes.string,
            meshIdLabel: PropTypes.string,
            seatInfo: PropTypes.shape({
                seats: PropTypes.arrayOf(PropTypes.number),
                host: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
            }),
            rssi: PropTypes.number,
            peripheralId: PropTypes.string,
        }),
    ),
    scanning: PropTypes.bool.isRequired,
};

MeshV2ScanningStep.defaultProps = {
    peripheralList: [],
    scanning: true,
    hiraganaInput: '',
};

export default MeshV2ScanningStep;
