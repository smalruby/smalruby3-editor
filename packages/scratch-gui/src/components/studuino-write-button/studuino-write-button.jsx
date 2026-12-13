import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import log from '../../lib/log';
import RubyToBlocksConverterHOC from '../../lib/ruby-to-blocks-converter-hoc.jsx';
import useIsNarrowScreen from '../../lib/use-is-narrow-screen.js';
import { isStuduinoMode, openStuduinoWrite } from '../../reducers/studuino-mode';
import styles from './studuino-write-button.css';

const messages = defineMessages({
    label: {
        id: 'gui.studuinoMode.writeButton',
        defaultMessage: 'Write to Studuino',
        description:
            'Button next to the green flag and the stop button in the Studuino mode: writes the program to Studuino',
    },
    title: {
        id: 'gui.studuinoMode.writeButtonTitle',
        defaultMessage:
            'Writes the program to Studuino. The green flag tries the program on the practice board here.',
        description: 'Tooltip of the "Write to Studuino" button next to the green flag in the Studuino mode',
    },
});

/**
 * Start writing to Studuino: turn the changed Ruby code into blocks (as the green flag does), stop the
 * scripts running on the practice board, then open the write modal. The program is not run in the
 * browser while it is written (no glowing blocks).
 * @param {object} params - The params.
 * @param {object} params.intl - The intl object for the Ruby converter.
 * @param {Function} params.onOpen - Opens the write modal.
 * @param {?Function} [params.targetCodeToBlocks] - Turns the changed Ruby code into blocks (from the HOC).
 * @param {?object} [params.vm] - The VM.
 * @returns {Promise<boolean>} Whether the write modal was opened.
 */
const startStuduinoWrite = async ({ intl, onOpen, targetCodeToBlocks = null, vm = null }) => {
    if (targetCodeToBlocks) {
        const converter = await targetCodeToBlocks(intl);
        if (!converter.result) return false;
        await converter.apply();
    }
    if (vm && typeof vm.stopAll === 'function') vm.stopAll();
    onOpen();
    return true;
};

/**
 * The "Write to Studuino" button to the right of the green flag and the stop button in the Studuino mode
 * (#3097). The green flag only tries the program on the practice board, and this button writes it.
 * Not shown on the small screen (MobileGui), which has no Web Serial.
 * @param {object} props - The props.
 * @param {boolean} [props.narrow] - Whether the screen is small (overrides the media query; for tests).
 * @param {boolean} props.studuinoMode - Whether the Studuino mode is on.
 * @param {?Function} [props.targetCodeToBlocks] - Turns the changed Ruby code into blocks (from the HOC).
 * @param {?object} [props.vm] - The VM.
 * @param {Function} props.onOpenWrite - Opens the write modal.
 * @returns {?React.ReactElement} The button, or null.
 */
const StuduinoWriteButton = ({ narrow, studuinoMode, targetCodeToBlocks = null, vm = null, onOpenWrite }) => {
    const intl = useIntl();
    const narrowScreen = useIsNarrowScreen();
    const handleClick = useCallback(
        (e) => {
            if (e && e.currentTarget) e.currentTarget.blur();
            startStuduinoWrite({ intl, onOpen: onOpenWrite, targetCodeToBlocks, vm }).catch((error) => {
                log.error('Failed to start writing to Studuino:', error);
            });
        },
        [intl, onOpenWrite, targetCodeToBlocks, vm],
    );
    const isNarrow = typeof narrow === 'boolean' ? narrow : narrowScreen;
    if (!studuinoMode || isNarrow) return null;
    return (
        <button
            className={styles.button}
            data-testid="studuino-write-button"
            onClick={handleClick}
            title={intl.formatMessage(messages.title)}
            type="button"
        >
            {intl.formatMessage(messages.label)}
        </button>
    );
};

StuduinoWriteButton.propTypes = {
    narrow: PropTypes.bool,
    studuinoMode: PropTypes.bool,
    targetCodeToBlocks: PropTypes.func,
    vm: PropTypes.object,
    onOpenWrite: PropTypes.func.isRequired,
};

const mapStateToProps = (state) => ({
    studuinoMode: isStuduinoMode(state),
});

const mapDispatchToProps = (dispatch) => ({
    onOpenWrite: () => dispatch(openStuduinoWrite()),
});

export { startStuduinoWrite, StuduinoWriteButton };
export default RubyToBlocksConverterHOC(connect(mapStateToProps, mapDispatchToProps)(StuduinoWriteButton));
