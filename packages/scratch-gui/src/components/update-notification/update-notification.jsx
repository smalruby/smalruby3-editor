// === Smalruby: This file is Smalruby-specific (version update notification) ===
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import styles from './update-notification.css';

const UPDATE_NOTIFICATION_SLOT_ID = 'update-notification-slot';

/**
 * The place of the notice of a new version: the free space after the last tab
 * (gui.jsx). It is empty while there is no notice.
 * @returns {React.ReactElement} The empty slot.
 */
const UpdateNotificationSlot = () => (
    <div className={styles.slot} data-testid="update-notification-slot" id={UPDATE_NOTIFICATION_SLOT_ID} />
);

/**
 * The notice of a new version. The menu bar knows when to show it, and it is
 * shown in the slot after the tabs, so it does not cover the menus. Without the
 * slot nothing is shown (the logo still tells about the new version).
 * Where it is above the tabs (iPad portrait), it is hidden while a menu of the
 * menu bar is open, because it would cover the first item of the menu.
 * @param {object} props - Component props.
 * @param {React.ReactNode} props.children - The text.
 * @param {Function} props.onClick - Called when the notice is pressed.
 * @returns {?React.ReactElement} The portal into the slot.
 */
const UpdateNotification = ({ children, onClick }) => {
    const menuOpen = useSelector((state) => Object.values(state.scratchGui.menus).some(Boolean));
    const slot = document.getElementById(UPDATE_NOTIFICATION_SLOT_ID);
    if (!slot) return null;
    return createPortal(
        <button
            className={classNames(styles.label, { [styles.menuOpen]: menuOpen })}
            data-testid="update-notification"
            type="button"
            onClick={onClick}
        >
            {children}
        </button>,
        slot,
    );
};

UpdateNotification.propTypes = {
    children: PropTypes.node.isRequired,
    onClick: PropTypes.func.isRequired,
};

export { UpdateNotification, UpdateNotificationSlot };
