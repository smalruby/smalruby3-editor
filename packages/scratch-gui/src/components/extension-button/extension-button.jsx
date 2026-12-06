import React, {useCallback, useContext} from 'react';
import classNames from 'classnames';
import {defineMessages, injectIntl} from 'react-intl';
import intlShape from '../../lib/intlShape.js';
import PropTypes from 'prop-types';

import Box from '../box/box.jsx';
import addExtensionIcon from '../gui/icon--extensions.svg';
import styles from './extension-button.css';
import {ModalFocusContext} from '../../contexts/modal-focus-context.jsx';

const messages = defineMessages({
    addExtension: {
        id: 'gui.gui.addExtension',
        description: 'Button to add an extension in the target pane',
        defaultMessage: 'Add Extension'
    },
    // === Smalruby: Start of DNCL extension confirm ===
    dnclExtensionConfirm: {
        id: 'gui.extensionButton.dnclExtensionConfirm',
        description: 'Confirm dialog when extension button is clicked in DNCL mode',
        defaultMessage: 'While you write in the Japanese tab, extensions and some blocks are not available.\nUse all blocks and extensions?\n(They are restricted again when you go back to the Japanese tab.)'
    }
    // === Smalruby: End of DNCL extension confirm ===
});

const ExtensionButton = props => {
    const {
        intl,
        // === Smalruby: Start of DNCL extension confirm ===
        dnclMode,
        // === Smalruby: End of DNCL extension confirm ===
        onExtensionButtonClick,
        // === Smalruby: Start of DNCL extension confirm ===
        onRequestExitDnclMode,
        // === Smalruby: End of DNCL extension confirm ===
        // === Smalruby: Start of studuino mode extension button ===
        studuinoMode
        // === Smalruby: End of studuino mode extension button ===
    } = props;
    const {captureFocus} = useContext(ModalFocusContext);

    const handleExtensionButtonClick = useCallback(() => {
        // === Smalruby: Start of DNCL extension confirm ===
        if (dnclMode) {
            // eslint-disable-next-line no-alert
            const confirmed = window.confirm(intl.formatMessage(messages.dnclExtensionConfirm));
            if (!confirmed) return;
            onRequestExitDnclMode?.();
            onExtensionButtonClick?.();
            return;
        }
        // === Smalruby: End of DNCL extension confirm ===
        captureFocus();
        onExtensionButtonClick?.();
    // === Smalruby: Start of DNCL extension confirm ===
    // Upstream: }, [captureFocus, onExtensionButtonClick]);
    }, [captureFocus, onExtensionButtonClick, onRequestExitDnclMode, dnclMode, intl]);
    // === Smalruby: End of DNCL extension confirm ===

    // === Smalruby: Start of studuino mode extension button ===
    // In the Studuino mode other extensions cannot be used, so do not let them be added (D13)
    if (studuinoMode) return null;
    // === Smalruby: End of studuino mode extension button ===

    return (
        <Box className={styles.extensionButtonContainer}>
            <button
                // === Smalruby: Start of DNCL extension confirm ===
                // Upstream: className={classNames(styles.extensionButton)}
                className={classNames(
                    styles.extensionButton,
                    {[styles.extensionButtonDisabled]: dnclMode}
                )}
                // === Smalruby: End of DNCL extension confirm ===
                title={intl.formatMessage(messages.addExtension)}
                onClick={handleExtensionButtonClick}
                aria-label={intl.formatMessage(messages.addExtension)}
                // === Smalruby: Start of extension button test id ===
                data-testid="extension-button"
                // === Smalruby: End of extension button test id ===
            >
                <img
                    className={styles.extensionButtonIcon}
                    draggable={false}
                    src={addExtensionIcon}
                />
            </button>
        </Box>
    );
};

ExtensionButton.propTypes = {
    // === Smalruby: Start of DNCL extension confirm ===
    dnclMode: PropTypes.bool,
    // === Smalruby: End of DNCL extension confirm ===
    intl: intlShape.isRequired,
    onExtensionButtonClick: PropTypes.func,
    // === Smalruby: Start of DNCL extension confirm ===
    onRequestExitDnclMode: PropTypes.func,
    // === Smalruby: End of DNCL extension confirm ===
    // === Smalruby: Start of studuino mode extension button ===
    studuinoMode: PropTypes.bool
    // === Smalruby: End of studuino mode extension button ===
};

const ExtensionButtonIntl = injectIntl(ExtensionButton);

export default ExtensionButtonIntl;
