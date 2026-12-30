// 答えを書く問題のあいだの、右の列の上の旗と止めるボタン。旗は、日本語タブの ▶ と同じ動きにする。
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { useIntl } from 'react-intl';
import controlsStyles from '../controls/controls.css';
import GreenFlag from '../green-flag/green-flag.jsx';
import StopAll from '../stop-all/stop-all.jsx';
import { answerMessage } from './answer-messages';
import styles from './lesson-answer.css';

const LessonControls = ({ lesson, vm }) => {
    const intl = useIntl();
    const { canRun, onRun, runLocked } = lesson;
    const runTitle = intl.formatMessage(answerMessage(canRun ? 'run' : runLocked));
    const stopTitle = intl.formatMessage({ id: 'gui.controls.stop', defaultMessage: 'Stop' });
    const handleRun = useCallback(() => {
        if (canRun) onRun();
    }, [canRun, onRun]);
    const handleStop = useCallback(() => vm.stopAll(), [vm]);
    return (
        <div className={controlsStyles.controlsContainer}>
            <GreenFlag
                aria-disabled={!canRun}
                aria-label={runTitle}
                className={canRun ? null : styles.lockedFlag}
                data-testid="lesson-answer-flag"
                title={runTitle}
                onClick={handleRun}
            />
            <StopAll aria-label={stopTitle} title={stopTitle} onClick={handleStop} />
        </div>
    );
};

LessonControls.propTypes = {
    lesson: PropTypes.shape({
        canRun: PropTypes.bool.isRequired,
        onRun: PropTypes.func.isRequired,
        runLocked: PropTypes.string.isRequired,
    }).isRequired,
    vm: PropTypes.shape({ stopAll: PropTypes.func.isRequired }).isRequired,
};

export default LessonControls;
