import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import check from '../menu-bar/check.svg';
import menuStyles from '../menu/menu.css';
import { MenuItem, MenuSection } from '../menu/menu.jsx';
import styles from './studuino-mode-menu.css';

const messages = defineMessages({
    modeGroup: {
        id: 'gui.menuBar.smalrubotS1.modeGroup',
        defaultMessage: 'How to run',
        description: 'Name (read aloud) of the group of the two ways to run Studuino in the ArtecRobo menu',
    },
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
 * One of the two ways to run. It looks and closes the menu like the upstream `MenuItem` (the same classes and
 * `data-close-on-click`), but its `<li>` is `role="none"` so that the `menuitemradio` inside is owned by the menu
 * (a `listitem` between them breaks the ARIA parent). Drawn here so that the upstream `menu.jsx` is not changed.
 * @param {object} props - The props.
 * @param {React.ReactNode} props.children - The `menuitemradio`.
 * @param {string} props.testId - The data-testid of the item.
 * @param {Function} props.onClick - Called when the item is pressed.
 * @returns {React.ReactElement} The item.
 */
const ModeItem = ({ children, testId, onClick }) => (
    <li
        className={classNames(menuStyles.menuItem, menuStyles.hoverable, styles.modeItem)}
        data-close-on-click
        data-testid={testId}
        role="none"
        onClick={onClick}
    >
        {children}
    </li>
);

ModeItem.propTypes = {
    children: PropTypes.node,
    testId: PropTypes.string.isRequired,
    onClick: PropTypes.func.isRequired,
};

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
    const intl = useIntl();
    const handleChooseNormal = useCallback(() => onChooseMode(false), [onChooseMode]);
    const handleChooseStuduino = useCallback(() => onChooseMode(true), [onChooseMode]);
    return (
        <React.Fragment>
            <MenuSection>
                {/* menuitemradio の親は menu にする（<li> の listitem の中に置かない）。上流の menu.jsx の <ul> は
                    role を持たないので、group だけでは親が足りない（axe の aria-required-parent）。外の <li> は
                    上流のメニューの <ul> の listitem のまま残す（role="none" にすると axe の list に当たる） */}
                <li className={styles.modeGroupItem}>
                    <ul aria-label={intl.formatMessage(messages.modeGroup)} className={styles.modeGroup} role="menu">
                        {MODES.filter((mode) => !mode.studuino || webSerialSupported || studuinoMode).map((mode) => {
                            const selected = mode.studuino === studuinoMode;
                            return (
                                <ModeItem
                                    key={mode.testId}
                                    testId={mode.testId}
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
                                </ModeItem>
                            );
                        })}
                    </ul>
                </li>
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
