import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { meshBoostContextOf } from '../../lib/mesh-boost-screen.js';
import { getMesh, useMeshBoostStatus } from '../../lib/use-mesh-boost-status.js';
import { useStripLinkFocus } from '../../lib/use-strip-link-focus.js';
import rocketAsleepIcon from './icon--rocket-asleep.svg';
import rocketIcon from './icon--rocket.svg';
import styles from './mesh-boost-indicator.css';

const messages = defineMessages({
    boosting: {
        id: 'gui.meshBoost.boosting',
        defaultMessage: 'Mesh boost is on. About {minutes} min left',
        description: 'Name of the rocket on the full screen stage while the mesh is boosted (not a button)',
    },
    minutes: {
        id: 'gui.meshBoost.minutes',
        defaultMessage: '{minutes} <unit>min</unit>',
        description: 'Minutes left next to the rocket while the mesh is boosted. The unit is in small letters',
    },
    resting: {
        id: 'gui.meshBoost.resting',
        defaultMessage: 'Mesh boost is resting. Press to make it fast for 3 more minutes',
        description: 'Name of the sleeping rocket on the full screen stage: pressing it boosts the mesh again',
    },
});

const renderUnit = (chunks) => <small className={styles.unit}>{chunks}</small>;

/**
 * The rocket of the mesh boost mode, next to the green flag and stop of the full screen stage (#5222).
 * While boosting it only shows about how long is left; it cannot be pressed. While resting it is a
 * button that boosts the group again. Nothing before the first boost.
 * @param {object} props - props.
 * @param {boolean} props.canShow - in an assignment, with the stage in full screen.
 * @param {?object} props.vm - the VM.
 * @returns {?React.ReactElement} the rocket, or null.
 */
const MeshBoostIndicator = ({ canShow, vm }) => {
    const intl = useIntl();
    const { state, minutes } = useMeshBoostStatus(vm);
    // the button turns into a picture when it is pressed
    const { linkRef, notePress } = useStripLinkFocus('stage-header-unfullscreen');
    const handleClick = useCallback(
        (e) => {
            notePress(e);
            getMesh(vm)?.resumeBoost();
        },
        [notePress, vm],
    );
    if (!canShow) return null;
    if (state === 'boosting') {
        const title = intl.formatMessage(messages.boosting, { minutes });
        return (
            <span
                aria-label={title}
                className={classNames(styles.rocket, styles.boosting)}
                data-testid="mesh-boost-boosting"
                role="img"
                title={title}
            >
                <img alt="" className={styles.icon} draggable={false} src={rocketIcon} />
                <span aria-hidden="true">
                    <FormattedMessage {...messages.minutes} values={{ minutes, unit: renderUnit }} />
                </span>
            </span>
        );
    }
    if (state === 'resting') {
        const title = intl.formatMessage(messages.resting);
        return (
            <button
                aria-label={title}
                className={classNames(styles.rocket, styles.resting)}
                data-testid="mesh-boost-resting"
                onClick={handleClick}
                ref={linkRef}
                title={title}
                type="button"
            >
                <img alt="" className={styles.icon} draggable={false} src={rocketAsleepIcon} />
                <span aria-hidden="true" className={styles.zzz}>
                    {'z'}
                    <small className={styles.unit}>{'z'}</small>
                </span>
            </button>
        );
    }
    return null;
};

MeshBoostIndicator.propTypes = {
    canShow: PropTypes.bool.isRequired,
    vm: PropTypes.object,
};

const mapStateToProps = (state) => {
    const { inAssignment, fullScreen } = meshBoostContextOf(state);
    return { canShow: inAssignment && fullScreen };
};

export { MeshBoostIndicator };
export default connect(mapStateToProps, {})(MeshBoostIndicator);
