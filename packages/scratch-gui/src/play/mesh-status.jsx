import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useSyncExternalStore } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import styles from './controls.css';

const messages = defineMessages({
    connecting: {
        id: 'gui.play.mesh.connecting',
        defaultMessage: 'Connecting…',
        description: 'Shown beside a shared work while the phone connects by mesh to the computer of its maker',
    },
    connected: {
        id: 'gui.play.mesh.connected',
        defaultMessage: 'Connected',
        description: 'Shown beside a shared work while the phone is connected by mesh to the computer of its maker',
    },
    lost: {
        id: 'gui.play.mesh.lost',
        defaultMessage: 'Disconnected',
        description: 'Shown beside a shared work after the mesh with the computer of its maker was lost',
    },
    notYet: {
        id: 'gui.play.mesh.notYet',
        defaultMessage: 'Ask the maker to press “Connect with phones by mesh”',
        description: 'Shown beside a shared work when its maker has not started the mesh yet',
    },
    newCode: {
        id: 'gui.play.mesh.newCode',
        defaultMessage: 'Scan the new QR code from the maker',
        description: 'Shown beside a shared work when its QR code cannot be used any more, so the mesh is not found',
    },
    failed: {
        id: 'gui.play.mesh.failed',
        defaultMessage: 'Could not connect',
        description: 'Shown beside a shared work when the phone could not connect by mesh',
    },
});

/**
 * ステージの左の、メッシュがつながっているかと［もう一度つなぐ］。
 * @param {object} props - props。
 * @param {boolean} [props.hasKeysBelow] - 左の列にキーのボタンがあるか。あれば、ボタンをその下に置く。
 * @param {object} props.mesh - 接続（phone-mesh.js）。
 * @returns {React.ReactElement} 表示。
 */
const MeshStatus = ({ hasKeysBelow = false, mesh }) => {
    const intl = useIntl();
    const state = useSyncExternalStore(mesh.subscribe, mesh.getState);
    const handleConnect = useCallback(() => mesh.connect(), [mesh]);
    return (
        <div className={classNames(styles.mesh, { [styles.meshAroundKeys]: hasKeysBelow })} data-testid="play-mesh">
            <p
                className={classNames(styles.meshState, { [styles.meshConnected]: state === 'connected' })}
                data-testid="play-mesh-state"
                role="status"
            >
                {intl.formatMessage(messages[state])}
            </p>
            {state === 'connected' ? null : (
                <button
                    className={styles.meshConnect}
                    data-testid="play-mesh-connect"
                    disabled={state === 'connecting'}
                    type="button"
                    onClick={handleConnect}
                >
                    <FormattedMessage
                        defaultMessage="Connect again"
                        description="Button beside a shared work that connects the phone by mesh again"
                        id="gui.play.mesh.connect"
                    />
                </button>
            )}
        </div>
    );
};

MeshStatus.propTypes = {
    hasKeysBelow: PropTypes.bool,
    mesh: PropTypes.shape({
        connect: PropTypes.func,
        getState: PropTypes.func,
        subscribe: PropTypes.func,
    }).isRequired,
};

export default MeshStatus;
