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
    }
});

const ExtensionButton = props => {
    const {
        intl,
        onExtensionButtonClick,
        // === Smalruby: Start of studuino mode extension button ===
        studuinoMode
        // === Smalruby: End of studuino mode extension button ===
    } = props;
    const {captureFocus} = useContext(ModalFocusContext);

    const handleExtensionButtonClick = useCallback(() => {
        captureFocus();
        onExtensionButtonClick?.();
    }, [captureFocus, onExtensionButtonClick]);

    // === Smalruby: Start of studuino mode extension button ===
    // In the Studuino mode other extensions cannot be used, so do not let them be added (D13)
    if (studuinoMode) return null;
    // === Smalruby: End of studuino mode extension button ===

    return (
        <Box className={styles.extensionButtonContainer}>
            <button
                className={classNames(styles.extensionButton)}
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
    intl: intlShape.isRequired,
    onExtensionButtonClick: PropTypes.func,
    // === Smalruby: Start of studuino mode extension button ===
    studuinoMode: PropTypes.bool
    // === Smalruby: End of studuino mode extension button ===
};

const ExtensionButtonIntl = injectIntl(ExtensionButton);

export default ExtensionButtonIntl;
