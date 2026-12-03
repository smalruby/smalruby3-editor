import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { isStuduinoMode } from '../../reducers/studuino-mode';
import styles from './studuino-flag-chip.css';

const messages = defineMessages({
    label: {
        id: 'gui.studuinoMode.flagChip',
        defaultMessage: 'The flag writes to Studuino',
        description:
            'Chip next to the green flag in the Studuino mode: the green flag writes the program to Studuino',
    },
    title: {
        id: 'gui.studuinoMode.flagChipTitle',
        defaultMessage:
            'In "Write and run", the green flag writes the program to Studuino. To try it here, press [Try the flag script] on the practice board.',
        description: 'Tooltip of the chip next to the green flag in the Studuino mode',
    },
});

/**
 * The chip next to the green flag in the Studuino mode (#2868 P4). The course teaches "the flag runs
 * the program", but in the Studuino mode the flag opens the write window, so the chip says so.
 * The flag itself keeps writing (the program under the flag is what runs on Studuino).
 * @param {object} props - The props.
 * @param {boolean} props.studuinoMode - Whether the Studuino mode is on.
 * @returns {?React.ReactElement} The chip, or null in the normal mode.
 */
const StuduinoFlagChip = ({ studuinoMode }) => {
    const intl = useIntl();
    if (!studuinoMode) return null;
    const label = intl.formatMessage(messages.label);
    return (
        <span className={styles.chip} data-testid="studuino-flag-chip" title={intl.formatMessage(messages.title)}>
            {label}
        </span>
    );
};

StuduinoFlagChip.propTypes = {
    studuinoMode: PropTypes.bool,
};

const mapStateToProps = (state) => ({
    studuinoMode: isStuduinoMode(state),
});

export { StuduinoFlagChip };
export default connect(mapStateToProps)(StuduinoFlagChip);
