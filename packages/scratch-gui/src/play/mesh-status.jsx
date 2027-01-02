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
    failed: {
        id: 'gui.play.mesh.failed',
        defaultMessage: 'Could not connect',
        description: 'Shown beside a shared work when the phone could not connect by mesh',
    },
});

/**
 * 訳の折り返しの目印（U+200B）を `<wbr>` にする。目印の文字を、読み上げと、コピーした文に残さない。
 * @param {string} text - 訳。
 * @returns {Array} 文の部分と `<wbr>`。
 */
const withBreaks = (text) =>
    text.split('\u200B').flatMap((part, index) => (index === 0 ? [part] : [<wbr key={`${index}-${part}`} />, part]));

/**
 * ステージの左の、メッシュがつながっているかと［もう一度つなぐ］。
 * @param {object} props - props。
 * @param {boolean} [props.hasArrows] - 左の列に矢印のボタンがあるか。あれば、文をその上、ボタンをその下に置く。
 * @param {boolean} [props.isCovered] - 画面の文字盤を開いているか。ボタンに重なるので、そのあいだは出さない。
 * @param {object} props.mesh - 接続（phone-mesh.js）。
 * @returns {React.ReactElement} 表示。
 */
const MeshStatus = ({ hasArrows = false, isCovered = false, mesh }) => {
    const intl = useIntl();
    const state = useSyncExternalStore(mesh.subscribe, mesh.getState);
    const handleConnect = useCallback(() => mesh.connect(), [mesh]);
    return (
        <div className={classNames(styles.mesh, { [styles.meshAroundKeys]: hasArrows })} data-testid="play-mesh">
            <p
                className={classNames(styles.meshState, { [styles.meshConnected]: state === 'connected' })}
                data-testid="play-mesh-state"
                role="status"
            >
                {withBreaks(intl.formatMessage(messages[state]))}
            </p>
            {state === 'connected' || isCovered ? null : (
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

/** 作った生徒の端末との接続（phone-mesh.js）。 */
const meshShape = PropTypes.shape({
    connect: PropTypes.func,
    getState: PropTypes.func,
    subscribe: PropTypes.func,
});

MeshStatus.propTypes = {
    hasArrows: PropTypes.bool,
    isCovered: PropTypes.bool,
    mesh: meshShape.isRequired,
};

export { meshShape };
export default MeshStatus;
