// === Smalruby: This file is Smalruby-specific (stepping the Japanese program one line at a time) ===
//
// While the Japanese program stepped one line at a time waits (docs/dncl/design.md, "1 行ずつ進める"),
// the line under the editor tells the line that ran and the number of the step, with 「1 行進める」
// and 「最後まで」. There is no way back (no slider): a step is a run of the line.
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { lineLabel } from '../../lib/dncl/dncl-trace-table';
import styles from './dncl-trace-table.css';

const messages = defineMessages({
    status: {
        id: 'gui.dnclStepBar.status',
        defaultMessage: 'Ran {line} now (step {count})',
        description:
            'Text under the editor of the Japanese tab while the program stepped one line at a time waits: the line that ran and the number of the step',
    },
    step: {
        id: 'gui.dnclStepBar.step',
        defaultMessage: 'Step one line',
        description: 'Button under the editor of the Japanese tab that runs the next line and stops',
    },
    toEnd: {
        id: 'gui.dnclStepBar.toEnd',
        defaultMessage: 'To the end',
        description: 'Button under the editor of the Japanese tab that runs the rest of the program without stopping',
    },
});

const DnclStepBar = ({ step, onStep, onRunToEnd }) => {
    const intl = useIntl();
    if (!step) return null;
    return (
        <div className={styles.stepBar} data-testid="dncl-step-bar">
            <span className={styles.stepStatus} data-testid="dncl-step-bar-status" role="status">
                {intl.formatMessage(messages.status, { line: lineLabel(step.line), count: step.count })}
            </span>
            <button
                type="button"
                className={`${styles.button} ${styles.buttonSecondary}`}
                data-testid="dncl-step-bar-step"
                onClick={onStep}
            >
                {`⤵ ${intl.formatMessage(messages.step)}`}
            </button>
            <button
                type="button"
                className={`${styles.button} ${styles.buttonSecondary}`}
                data-testid="dncl-step-bar-to-end"
                onClick={onRunToEnd}
            >
                {intl.formatMessage(messages.toEnd)}
            </button>
        </div>
    );
};

DnclStepBar.propTypes = {
    step: PropTypes.shape({
        line: PropTypes.number.isRequired,
        count: PropTypes.number.isRequired,
    }),
    onStep: PropTypes.func.isRequired,
    onRunToEnd: PropTypes.func.isRequired,
};

export default DnclStepBar;
