/**
 * QR コードの窓の中の枠（EPIC #5772）: ［スマホとメッシュでつなぐ］・つながっている台数。
 * 抜ける確かめは、ボタンの並びの代わりに play-share-modal.jsx が出す。動きは containers/use-play-mesh.js。
 */
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import styles from './play-share-modal.css';

const messages = defineMessages({
    timeLimit: {
        defaultMessage: 'Disconnected because the time is up.',
        description: 'Told in the QR code window when the mesh with the phones ended by its time limit',
        id: 'gui.playShare.mesh.timeLimit',
    },
    network: {
        defaultMessage: 'The mesh was disconnected.',
        description: 'Told in the QR code window when the mesh with the phones was lost',
        id: 'gui.playShare.mesh.network',
    },
    failed: {
        defaultMessage: 'Could not connect.',
        description: 'Told in the QR code window when the mesh for the phones could not be started',
        id: 'gui.playShare.mesh.failed',
    },
});

const PlayShareMesh = ({ canConnect, message = null, minutes = null, onConnect, onDisconnect, phones, state }) => {
    const intl = useIntl();
    return (
        <div className={styles.mesh} data-testid="play-share-mesh">
            <div role="status">
                {message ? <p>{intl.formatMessage(messages[message])}</p> : null}
                {state === 'connecting' ? (
                    <p>
                        <FormattedMessage
                            defaultMessage="Getting ready to connect…"
                            description="Shown while the mesh for the phones is being started"
                            id="gui.playShare.mesh.connecting"
                        />
                    </p>
                ) : null}
                {state === 'connected' && phones === 0 ? (
                    <p className={styles.meshWaiting}>
                        <FormattedMessage
                            defaultMessage="Waiting for a phone"
                            description="Shown while the mesh is ready and no phone is connected"
                            id="gui.playShare.mesh.waiting"
                        />
                    </p>
                ) : null}
                {state === 'connected' && phones > 0 ? (
                    <p className={styles.meshConnected}>
                        <FormattedMessage
                            defaultMessage="Connected with {phones, plural, one {# phone} other {# phones}}"
                            description="How many phones are connected by mesh now"
                            id="gui.playShare.mesh.connected"
                            values={{ phones }}
                        />
                    </p>
                ) : null}
            </div>
            {state === 'idle' ? null : (
                <div className={styles.meshRow}>
                    {minutes === null ? null : (
                        <span data-testid="play-share-mesh-minutes">
                            <FormattedMessage
                                defaultMessage="{minutes} min left"
                                description="How long the mesh with the phones goes on"
                                id="gui.playShare.mesh.minutes"
                                values={{ minutes }}
                            />
                        </span>
                    )}
                    <button
                        className={styles.link}
                        data-testid="play-share-mesh-stop"
                        type="button"
                        onClick={onDisconnect}
                    >
                        <FormattedMessage
                            defaultMessage="Stop connecting"
                            description="Link that ends the mesh with the phones"
                            id="gui.playShare.mesh.stop"
                        />
                    </button>
                </div>
            )}
            {canConnect ? (
                <button
                    className={styles.meshButton}
                    data-testid="play-share-mesh-connect"
                    type="button"
                    onClick={onConnect}
                >
                    <FormattedMessage
                        defaultMessage="Connect with phones by mesh"
                        description="Button that starts waiting for the phones that read the QR code"
                        id="gui.playShare.mesh.connect"
                    />
                </button>
            ) : null}
        </div>
    );
};

PlayShareMesh.propTypes = {
    /** 押せるか（つないでいない・QR コードが使える・作品がメッシュのブロックを使っている） */
    canConnect: PropTypes.bool.isRequired,
    message: PropTypes.oneOf(Object.keys(messages)),
    minutes: PropTypes.number,
    onConnect: PropTypes.func.isRequired,
    onDisconnect: PropTypes.func.isRequired,
    phones: PropTypes.number.isRequired,
    state: PropTypes.oneOf(['idle', 'connecting', 'connected']).isRequired,
};

export default PlayShareMesh;
