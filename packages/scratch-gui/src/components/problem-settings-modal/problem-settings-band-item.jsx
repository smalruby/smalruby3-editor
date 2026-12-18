// === Smalruby: This file is Smalruby-specific (the rules of the problem in the toolbar or the green band of the Japanese tab) ===
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, injectIntl } from 'react-intl';
import intlShape from '../../lib/intlShape.js';
import styles from './problem-settings-band-item.css';

const messages = defineMessages({
    label: {
        defaultMessage: 'Rules of the problem: {rules}',
        description: 'The rules of the problem the program is written by, in the toolbar of the Japanese tab',
        id: 'gui.problemSettingsBand.label',
    },
    example: {
        defaultMessage: 'indices from 0',
        description: 'The rules of the problem in the toolbar: the form of the examples',
        id: 'gui.problemSettingsBand.example',
    },
    indexFromOne: {
        defaultMessage: 'indices from 1',
        description: 'The rules of the problem in the toolbar: the indices start at 1',
        id: 'gui.problemSettingsBand.indexFromOne',
    },
    other: {
        defaultMessage: 'other',
        description: 'The rules of the problem in the toolbar: the settings are no pattern',
        id: 'gui.problemSettingsBand.other',
    },
    change: {
        defaultMessage: 'Change',
        description: 'Link in the toolbar of the Japanese tab to open the popup of the rules of the problem',
        id: 'gui.problemSettingsBand.change',
    },
});

const ProblemSettingsBandItem = ({ intl, patternId, onChange }) => (
    <span className={styles.item}>
        <span data-testid="ruby-tab-problem-settings">
            {intl.formatMessage(messages.label, {
                rules: intl.formatMessage(messages[patternId] || messages.other),
            })}
        </span>
        {/* Without onChange (in the green band, Issue #3556), the rules are letters only: they are changed
            from the first item of the ⋯ menu, which keeps the height to press */}
        {onChange && (
            <button className={styles.change} data-testid="ruby-tab-problem-settings-change" onClick={onChange}>
                {intl.formatMessage(messages.change)}
            </button>
        )}
    </span>
);

ProblemSettingsBandItem.propTypes = {
    intl: intlShape.isRequired,
    patternId: PropTypes.string,
    onChange: PropTypes.func,
};

export default injectIntl(ProblemSettingsBandItem);
