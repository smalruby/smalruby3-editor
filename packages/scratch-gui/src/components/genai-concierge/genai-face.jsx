// The face of "生成AI に相談" with its 「AI に相談」 label (#1414), the same in the code
// tab and the Ruby tab. Both open (or close) the panel. The face looks like the other AI
// buttons (#2518, docs/design-system/components/ask-ai.md): the 「AI」 mark inside a rainbow ring.
// The row (face + label) is what a lesson hint points at (lib/lessons/hint-targets.js, #3703).
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { FormattedMessage } from 'react-intl';
import styles from './genai-concierge.css';
import messages from './messages.js';

const GenaiFace = ({ title, label, onClick }) => (
    <div className={styles.faceRow} data-testid="genai-face-row">
        <button className={styles.face} data-testid="genai-face" onClick={onClick} title={title} aria-label={title}>
            <span className={styles.faceMark} data-testid="genai-face-mark" aria-hidden="true">
                {'AI'}
            </span>
        </button>
        {label !== 'none' && (
            <button className={styles.faceLabel} data-testid="genai-face-label" onClick={onClick} title={title}>
                <span className={classNames(styles.faceLabelBubble, { [styles.faceLabelShort]: label === 'short' })}>
                    <FormattedMessage {...(label === 'short' ? messages.faceLabelShort : messages.faceLabel)} />
                </span>
            </button>
        )}
    </div>
);

GenaiFace.propTypes = {
    title: PropTypes.string.isRequired,
    // Which label goes beside the face (faceLabel in src/lib/genai-concierge-state.js).
    label: PropTypes.oneOf(['full', 'short', 'none']).isRequired,
    onClick: PropTypes.func.isRequired,
};

export default GenaiFace;
