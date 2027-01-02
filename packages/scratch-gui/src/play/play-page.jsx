import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import log from '../lib/log.js';
import { releaseButtonFocus } from '../lib/release-button-focus.js';
import styles from './play-page.css';

const Unavailable = () => (
    <>
        <h1 className={styles.heading}>
            <FormattedMessage
                defaultMessage="This cannot be opened now"
                description="Title shown when a shared work cannot be opened on a phone (it expired or was stopped)"
                id="gui.play.unavailable"
            />
        </h1>
        <p className={styles.note}>
            <FormattedMessage
                defaultMessage="Ask the person who made it to show the QR code again."
                description="What to do when a shared work cannot be opened on a phone"
                id="gui.play.askAgain"
            />
        </p>
    </>
);

const CodeForm = ({ busy, failure, onSubmit }) => {
    const [code, setCode] = useState('');
    const handleChange = useCallback((e) => setCode(e.target.value), []);
    const handleSubmit = useCallback(
        (e) => {
            e.preventDefault();
            if (code.trim()) onSubmit(code.trim());
        },
        [code, onSubmit],
    );
    return (
        <form className={styles.codeForm} onSubmit={handleSubmit}>
            <label className={styles.codeLabel} htmlFor="play-code">
                <FormattedMessage
                    defaultMessage="Code"
                    description="Label of the field for the 8-letter code that opens a shared work"
                    id="gui.play.code"
                />
            </label>
            <div className={styles.codeRow}>
                <input
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoCorrect="off"
                    className={styles.codeInput}
                    data-testid="play-code-input"
                    id="play-code"
                    spellCheck={false}
                    value={code}
                    onChange={handleChange}
                />
                <button
                    className={styles.openButton}
                    data-testid="play-code-open"
                    disabled={busy || !code.trim()}
                    type="submit"
                >
                    <FormattedMessage
                        defaultMessage="Open"
                        description="Button that opens a shared work with the typed code"
                        id="gui.play.open"
                    />
                </button>
            </div>
            {failure ? (
                <p className={styles.codeError} role="alert">
                    {failure === 'unavailable' ? (
                        <FormattedMessage
                            defaultMessage="This cannot be opened now. Check the code, or ask for the QR code again."
                            description="Shown under the code field when the code does not open a work"
                            id="gui.play.codeUnavailable"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Could not connect. Check the internet connection."
                            description="Shown when a shared work could not be read because of the network"
                            id="gui.play.network"
                        />
                    )}
                </p>
            ) : (
                <p className={styles.note}>
                    <FormattedMessage
                        defaultMessage="Type the 8 letters you were told."
                        description="Help under the code field that opens a shared work"
                        id="gui.play.codeHelp"
                    />
                </p>
            )}
        </form>
    );
};

CodeForm.propTypes = {
    busy: PropTypes.bool,
    failure: PropTypes.string,
    onSubmit: PropTypes.func.isRequired,
};

const Notices = ({ notices }) => (
    <ul className={styles.notices} data-testid="play-notices">
        {notices.includes('unsupported') && (
            <li>
                <FormattedMessage
                    defaultMessage="Some parts of this do not work on a phone"
                    description="Shown before the start of a shared work that uses a camera, a micro:bit and so on"
                    id="gui.play.partUnsupported"
                />
            </li>
        )}
    </ul>
);

Notices.propTypes = {
    notices: PropTypes.arrayOf(PropTypes.string).isRequired,
};

const failureOf = (error) => {
    if (error && error.reason) return error.reason;
    // 作品のファイルがこわれているなど。出し直してもらうほかない
    log.error('Failed to open the shared work:', error);
    return 'unavailable';
};

const PlayPage = ({ share: firstShare, loadPlayer, open, start, track, onShareChange }) => {
    const [share, setShare] = useState(firstShare);
    // 'code' | 'opening' | 'ready' | 'starting' | 'playing' | 'unavailable' | 'network'
    const [phase, setPhase] = useState(firstShare ? 'opening' : 'code');
    const [codeFailure, setCodeFailure] = useState(null);
    const [projectName, setProjectName] = useState('');
    const [notices, setNotices] = useState([]);
    const playerRef = useRef(null);
    // メッシュのドメイン。端末のどこにも残さない
    const meshDomainRef = useRef(null);

    const countFailure = useCallback(
        (error) => {
            track('not_opened');
            return failureOf(error);
        },
        [track],
    );

    const openShare = useCallback(
        async (next) => {
            // 動かない所を［はじめる］の前に知らせるため、作品も先に受け取る
            const [{ meshDomain, projectName: name, projectUrl }, player] = await Promise.all([
                start(next),
                loadPlayer(),
            ]);
            const { notices: found } = await player.read(projectUrl);
            playerRef.current = player;
            meshDomainRef.current = meshDomain;
            setProjectName(name);
            setNotices(found);
            setShare(next);
            setPhase('ready');
        },
        [loadPlayer, start],
    );

    const openFirstShare = useCallback(() => {
        setPhase('opening');
        openShare(share).catch((error) => setPhase(countFailure(error)));
    }, [countFailure, openShare, share]);

    useEffect(() => {
        if (firstShare) openFirstShare();
        // 開いたときに 1 回だけ
    }, []);

    const handleCode = useCallback(
        async (code) => {
            setCodeFailure(null);
            setPhase('opening');
            try {
                await openShare({ code });
                onShareChange({ code });
            } catch (error) {
                setCodeFailure(countFailure(error));
                setPhase('code');
            }
        },
        [countFailure, onShareChange, openShare],
    );

    const handleStart = useCallback(async () => {
        setPhase('starting');
        try {
            // 受け取ったあとに期限が切れた・やめた作品は、始めない
            await open(share);
            await playerRef.current.load();
            // つながるか、あきらめてから動かす。はじめに送るメッセージを、相手に届けるため
            await playerRef.current.connectMesh(meshDomainRef.current, () =>
                open(share).then(
                    () => false,
                    (error) => error.reason === 'unavailable',
                ),
            );
            setPhase('playing');
            track('opened');
        } catch (error) {
            setPhase(countFailure(error));
        }
    }, [countFailure, open, share, track]);

    const handleRestart = useCallback(() => playerRef.current.greenFlag(), []);

    useEffect(() => {
        if (phase === 'playing') playerRef.current.greenFlag();
    }, [phase]);

    const loading = (
        <p className={styles.note} role="status">
            <FormattedMessage
                defaultMessage="Loading…"
                description="Shown while a shared work is being read on a phone"
                id="gui.play.loading"
            />
        </p>
    );

    const Stage = playerRef.current && playerRef.current.Stage;
    return (
        <div className={styles.page}>
            {phase === 'playing' ? (
                <main className={styles.player} onClick={releaseButtonFocus}>
                    <Stage />
                    <button
                        className={styles.restartButton}
                        data-testid="play-restart"
                        type="button"
                        onClick={handleRestart}
                    >
                        <span aria-hidden="true">{'⚑ '}</span>
                        <FormattedMessage
                            defaultMessage="Restart"
                            description="Button that starts the shared work again from the beginning"
                            id="gui.play.restart"
                        />
                    </button>
                </main>
            ) : (
                <main className={classNames(styles.card, { [styles.withNotices]: notices.length > 0 })}>
                    {(phase === 'code' || (phase === 'opening' && !share)) && (
                        <CodeForm busy={phase === 'opening'} failure={codeFailure} onSubmit={handleCode} />
                    )}
                    {phase === 'opening' && loading}
                    {(phase === 'ready' || phase === 'starting') && (
                        <>
                            <p className={styles.note}>
                                <FormattedMessage
                                    defaultMessage="A student made this"
                                    description="Shown above the name of a shared work on a phone"
                                    id="gui.play.madeByStudent"
                                />
                            </p>
                            <h1 className={styles.heading}>{projectName}</h1>
                            {notices.length > 0 && <Notices notices={notices} />}
                            {phase === 'starting' ? (
                                loading
                            ) : (
                                <button
                                    className={styles.startButton}
                                    data-testid="play-start"
                                    type="button"
                                    onClick={handleStart}
                                >
                                    <FormattedMessage
                                        defaultMessage="Start"
                                        description="Button that starts the shared work on a phone"
                                        id="gui.play.start"
                                    />
                                </button>
                            )}
                        </>
                    )}
                    {phase === 'unavailable' && <Unavailable />}
                    {phase === 'network' && (
                        <>
                            <p className={styles.note} role="alert">
                                <FormattedMessage
                                    defaultMessage="Could not connect. Check the internet connection."
                                    description="Shown when a shared work could not be read because of the network"
                                    id="gui.play.network"
                                />
                            </p>
                            <button
                                className={styles.openButton}
                                data-testid="play-retry"
                                type="button"
                                onClick={openFirstShare}
                            >
                                <FormattedMessage
                                    defaultMessage="Try again"
                                    description="Button that tries to open the shared work again after a network error"
                                    id="gui.play.retry"
                                />
                            </button>
                        </>
                    )}
                </main>
            )}
            <div className={styles.portrait}>
                <p className={styles.heading}>
                    <FormattedMessage
                        defaultMessage="Turn your phone sideways"
                        description="Covers the page of a shared work while the phone is held upright"
                        id="gui.play.turnSideways"
                    />
                </p>
            </div>
        </div>
    );
};

PlayPage.propTypes = {
    loadPlayer: PropTypes.func.isRequired,
    open: PropTypes.func.isRequired,
    share: PropTypes.shape({ id: PropTypes.string, code: PropTypes.string }),
    start: PropTypes.func.isRequired,
    track: PropTypes.func.isRequired,
    onShareChange: PropTypes.func.isRequired,
};

export default PlayPage;
