import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage } from 'react-intl';
import check from '../menu-bar/check.svg';
import { MenuItem, MenuSection } from '../menu/menu.jsx';
import styles from './studuino-mode-menu.css';

const messages = defineMessages({
    normal: {
        id: 'gui.menuBar.smalrubotS1.modeNormal',
        defaultMessage: 'Run while connected',
        description: 'Menu item (and menu bar chip) for the normal mode: run Studuino from the computer',
    },
    normalDescription: {
        id: 'gui.menuBar.smalrubotS1.modeNormalDescription',
        defaultMessage: 'Keep Studuino connected to the computer with USB and run it with blocks',
        description: 'One-line description of the normal mode in the ArtecRobo menu',
    },
    studuino: {
        id: 'gui.menuBar.smalrubotS1.modeStuduino',
        defaultMessage: 'Write and run',
        description: 'Menu item (and menu bar chip) for the Studuino mode: write the program to Studuino',
    },
    studuinoDescription: {
        id: 'gui.menuBar.smalrubotS1.modeStuduinoDescription',
        defaultMessage: 'Write the program to Studuino. It runs even after you unplug the USB cable',
        description: 'One-line description of the Studuino mode in the ArtecRobo menu',
    },
});

const MODES = [
    {
        studuino: false,
        testId: 'menu-smalrubot-s1-mode-normal',
        label: messages.normal,
        desc: messages.normalDescription,
    },
    {
        studuino: true,
        testId: 'menu-smalrubot-s1-mode-studuino',
        label: messages.studuino,
        desc: messages.studuinoDescription,
    },
];

/**
 * The items of the ArtecRobo menu: the two ways to run (with a check on the current one and a
 * one-line description) and the port settings. The firmware is not here: it is a teacher's job, so it
 * stays in the connection window ("for teachers") and the connection error window (#2868).
 * @param {object} props - The props.
 * @param {boolean} props.studuinoMode - Whether the Studuino mode (write and run) is on.
 * @param {boolean} [props.webSerialSupported] - Whether the browser has Web Serial. Writing needs it, so
 *     without it (iPad, Safari, Firefox) the Studuino mode is not offered in the normal mode. A project
 *     already in the Studuino mode still shows both, so it can go back to the normal mode.
 * @param {Function} props.onChooseMode - Called with true for the Studuino mode, false for the normal mode.
 * @param {Function} props.onOpenPortSettings - Opens the port settings.
 * @returns {React.ReactElement} The menu items.
 */
const StuduinoModeMenuItems = ({ studuinoMode, webSerialSupported = true, onChooseMode, onOpenPortSettings }) => {
    const handleChooseNormal = useCallback(() => onChooseMode(false), [onChooseMode]);
    const handleChooseStuduino = useCallback(() => onChooseMode(true), [onChooseMode]);
    return (
        <React.Fragment>
            <MenuSection>
                {MODES.filter((mode) => !mode.studuino || webSerialSupported || studuinoMode).map((mode) => {
                    const selected = mode.studuino === studuinoMode;
                    return (
                        <MenuItem
                            className={styles.modeItem}
                            data-testid={mode.testId}
                            key={mode.testId}
                            onClick={mode.studuino ? handleChooseStuduino : handleChooseNormal}
                        >
                            <span aria-checked={selected} className={styles.mode} role="menuitemradio">
                                <img
                                    alt=""
                                    className={classNames(styles.check, { [styles.selected]: selected })}
                                    src={check}
                                />
                                <span className={styles.text}>
                                    <span>
                                        <FormattedMessage {...mode.label} />
                                    </span>
                                    <span className={styles.description}>
                                        <FormattedMessage {...mode.desc} />
                                    </span>
                                </span>
                            </span>
                        </MenuItem>
                    );
                })}
            </MenuSection>
            <MenuSection>
                <MenuItem data-testid="menu-smalrubot-s1-port-settings" onClick={onOpenPortSettings}>
                    {studuinoMode ? (
                        <FormattedMessage
                            defaultMessage="Port Settings"
                            description="Menu item to open the Studuino port settings"
                            id="gui.menuBar.smalrubotS1.portSettings"
                        />
                    ) : (
                        // the normal mode does not use the port settings yet: check only (#2867)
                        <FormattedMessage
                            defaultMessage="Check Ports"
                            description="Menu item to check the Studuino port settings in the normal mode"
                            id="gui.menuBar.smalrubotS1.checkPorts"
                        />
                    )}
                </MenuItem>
            </MenuSection>
        </React.Fragment>
    );
};

StuduinoModeMenuItems.propTypes = {
    studuinoMode: PropTypes.bool.isRequired,
    webSerialSupported: PropTypes.bool,
    onChooseMode: PropTypes.func.isRequired,
    onOpenPortSettings: PropTypes.func.isRequired,
};

/**
 * The chip next to "ArtecRobo" in the menu bar: the current way to run, so it can be seen without
 * opening the menu (#2868).
 * @param {object} props - The props.
 * @param {boolean} props.studuinoMode - Whether the Studuino mode is on.
 * @returns {React.ReactElement} The chip.
 */
const StuduinoModeChip = ({ studuinoMode }) => (
    <span className={styles.chip} data-testid="menu-smalrubot-s1-mode-chip">
        <FormattedMessage {...(studuinoMode ? messages.studuino : messages.normal)} />
    </span>
);

StuduinoModeChip.propTypes = {
    studuinoMode: PropTypes.bool.isRequired,
};

export { StuduinoModeChip, StuduinoModeMenuItems };
