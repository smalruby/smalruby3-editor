/**
 * 「作品をスマホで見せる」の窓（EPIC #5707）: 出す前の確かめと、QR コード・合言葉。
 * 生徒と、生徒の作品を開いた先生が使う。動きは containers/play-share-modal.jsx。
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useEffect, useRef } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import ConfirmNotice from '../confirm-notice/confirm-notice.jsx';
import PlayShareMesh from './play-share-mesh.jsx';
import styles from './play-share-modal.css';

const messages = defineMessages({
    title: {
        defaultMessage: 'Show your work on a phone',
        description: 'Title of the window that shows a QR code to open the work on a phone',
        id: 'gui.playShare.title',
    },
    stage: {
        defaultMessage: 'The stage now',
        description: 'Alternative text of the image of the stage in the check before showing the QR code',
        id: 'gui.playShare.stage',
    },
    qr: {
        defaultMessage: 'QR code',
        description: 'Alternative text of the QR code that opens the work on a phone',
        id: 'gui.playShare.qr',
    },
});

const noticeMessages = defineMessages({
    stopped: {
        defaultMessage: 'Stopped showing it.',
        description: 'Told after the QR code was stopped',
        id: 'gui.playShare.stopped',
    },
    ended: {
        defaultMessage: 'The QR code shown before cannot be used any more.',
        description: 'Told when the QR code shown before has expired or was ended',
        id: 'gui.playShare.ended',
    },
});

const errorMessages = defineMessages({
    tooLarge: {
        defaultMessage: 'The project is too large (up to 10MB). Remove some costumes or sounds.',
        description: 'Error when the project is too large to show on a phone',
        id: 'gui.playShare.error.tooLarge',
    },
    network: {
        defaultMessage: 'Could not connect. Check the internet connection and press it again.',
        description: 'Error when the server could not be reached to show or stop the QR code',
        id: 'gui.playShare.error.network',
    },
    disabled: {
        defaultMessage: 'This is turned off in the class settings now.',
        description: 'Error when the teacher turned off showing works on a phone for the class',
        id: 'gui.playShare.error.disabled',
    },
    session: {
        defaultMessage: 'Join the class again, and then show it.',
        description: 'Error when the session of the student is gone',
        id: 'gui.playShare.error.session',
    },
    teacherSession: {
        defaultMessage: 'Your login has expired. Log in again from class management, and then try again.',
        description: 'Error when the login of the teacher has expired and could not be renewed',
        id: 'gui.playShare.error.teacherSession',
    },
    replaced: {
        defaultMessage:
            'Could not show the QR code. Check that you have not made a new one on another screen, and press it again.',
        description: 'Error when the QR code was made again or stopped on another screen while it was getting ready',
        id: 'gui.playShare.error.replaced',
    },
    stillOpen: {
        defaultMessage: 'Could not stop showing it. This work can still be opened. Press “Stop showing it” below.',
        description: 'Error above the QR code when it could not be stopped or cancelled and can still be used',
        id: 'gui.playShare.error.stillOpen',
    },
    ended: {
        defaultMessage: 'This assignment has ended, so it cannot be shown.',
        description: 'Error when the assignment has ended',
        id: 'gui.playShare.error.ended',
    },
    failed: {
        defaultMessage: 'It did not work. Wait a moment and press it again.',
        description: 'Error when the QR code could not be shown or stopped for another reason',
        id: 'gui.playShare.error.failed',
    },
});

const pad = (number) => String(number).padStart(2, '0');

const lineBreak = { br: <br /> };

const Confirm = ({ busy, mesh = null, onCancel, onIssue, stageImage }) => {
    const intl = useIntl();
    return (
        <div data-testid="play-share-confirm">
            <div className={styles.columns}>
                {stageImage ? (
                    <img alt={intl.formatMessage(messages.stage)} className={styles.stage} src={stageImage} />
                ) : null}
                <div>
                    <p className={styles.question}>
                        <FormattedMessage
                            defaultMessage="Are there any names, photos of faces,{br}or pictures by other people in it?"
                            description="The check before showing the QR code"
                            id="gui.playShare.question"
                            values={lineBreak}
                        />
                    </p>
                    <p>
                        <FormattedMessage
                            defaultMessage="Anyone who reads the QR code can open this work.{br}It can be opened for 1 hour only."
                            description="What showing the QR code does"
                            id="gui.playShare.explanation"
                            values={lineBreak}
                        />
                    </p>
                </div>
            </div>
            {/* QR コードの期限が来ても、つないだメッシュは続く */}
            {mesh ? <PlayShareMesh {...mesh} /> : null}
            <button
                className={styles.primary}
                data-testid="play-share-issue"
                disabled={busy}
                type="button"
                onClick={onIssue}
            >
                {busy ? (
                    <FormattedMessage
                        defaultMessage="Getting it ready…"
                        description="Shown on the button while the project is being sent"
                        id="gui.playShare.preparing"
                    />
                ) : (
                    <FormattedMessage
                        defaultMessage="No, there are not. Show the QR code"
                        description="Button that sends the project and shows the QR code"
                        id="gui.playShare.issue"
                    />
                )}
            </button>
            <button className={styles.link} data-testid="play-share-cancel" type="button" onClick={onCancel}>
                <FormattedMessage
                    defaultMessage="Stop and fix the work"
                    description="Link that closes the check without showing the QR code"
                    id="gui.playShare.cancel"
                />
            </button>
        </div>
    );
};

// スマホとつなぐ前に、いまのメッシュのグループから抜けることを確かめる。窓のボタンの並びの代わりに出す
const MeshLeave = ({ isHost, onCancel, onConfirm }) => (
    <div className={styles.meshLeave}>
        <ConfirmNotice
            confirmLabel={
                <FormattedMessage
                    defaultMessage="Leave and connect with phones"
                    description="Button that leaves the mesh group and starts waiting for the phones"
                    id="gui.playShare.mesh.proceed"
                />
            }
            testId="play-share-mesh-leave"
            onCancel={onCancel}
            onConfirm={onConfirm}
        >
            <FormattedMessage
                defaultMessage="You will leave the group you are in now."
                description="The check before leaving the mesh group to connect with phones"
                id="gui.playShare.mesh.leave"
            />
            {isHost ? (
                <React.Fragment>
                    <br />
                    <FormattedMessage
                        defaultMessage="The mesh of the others in your group will be disconnected too."
                        description="Added to the check for the student who made the group"
                        id="gui.playShare.mesh.leaveHost"
                    />
                </React.Fragment>
            ) : null}
        </ConfirmNotice>
    </div>
);

MeshLeave.propTypes = {
    /** いまのグループを作った人か */
    isHost: PropTypes.bool.isRequired,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
};

Confirm.propTypes = {
    busy: PropTypes.bool.isRequired,
    mesh: PropTypes.shape(PlayShareMesh.propTypes),
    onCancel: PropTypes.func.isRequired,
    onIssue: PropTypes.func.isRequired,
    stageImage: PropTypes.string,
};

const Showing = ({
    address,
    busy,
    code,
    expiresAt,
    mesh = null,
    meshLeave = null,
    onClose,
    onStop,
    projectName,
    qrImage,
    reopened,
}) => {
    const intl = useIntl();
    return (
        <React.Fragment>
            <div className={classNames(styles.columns, styles.qrColumns)}>
                <img
                    alt={intl.formatMessage(messages.qr)}
                    className={styles.qr}
                    data-testid="play-share-qr"
                    src={qrImage}
                />
                <div>
                    <p className={styles.heading}>
                        <FormattedMessage
                            defaultMessage="Have it read with the camera of a phone"
                            description="Heading beside the QR code"
                            id="gui.playShare.scan"
                        />
                    </p>
                    <p>
                        <FormattedMessage
                            defaultMessage="If it cannot be read, open {address} on the phone and type this code."
                            description="What to do when the QR code cannot be read; the code follows"
                            id="gui.playShare.codeHelp"
                            values={{ address: <b data-testid="play-share-address">{address}</b> }}
                        />
                    </p>
                    <p className={styles.code} data-testid="play-share-code">
                        {code}
                    </p>
                    <p data-testid="play-share-until">
                        <FormattedMessage
                            defaultMessage="It can be used until {time}"
                            description="Until when the QR code and the code can be used"
                            id="gui.playShare.until"
                            values={{ time: `${pad(expiresAt.getHours())}:${pad(expiresAt.getMinutes())}` }}
                        />
                    </p>
                    {mesh ? <PlayShareMesh {...mesh} /> : null}
                    {reopened ? (
                        <p className={styles.reopened} data-testid="play-share-reopened">
                            <FormattedMessage
                                defaultMessage="Showing “{name}” as it was when the QR code was made. To show it after changes, stop it and make a new one."
                                description="Shown when the window is opened again while the QR code can still be used"
                                id="gui.playShare.reopened"
                                values={{ name: projectName }}
                            />
                        </p>
                    ) : null}
                </div>
            </div>
            {meshLeave ? (
                <MeshLeave {...meshLeave} />
            ) : (
                <div className={styles.footer}>
                    <button
                        className={styles.link}
                        data-testid="play-share-stop"
                        disabled={busy}
                        type="button"
                        onClick={onStop}
                    >
                        <FormattedMessage
                            defaultMessage="Stop showing it"
                            description="Link that ends the QR code and the code at once"
                            id="gui.playShare.stop"
                        />
                    </button>
                    <button
                        className={styles.secondary}
                        data-testid="play-share-close"
                        type="button"
                        onClick={onClose}
                    >
                        <FormattedMessage
                            defaultMessage="Close"
                            description="Button that closes the window; the QR code can still be used"
                            id="gui.playShare.close"
                        />
                    </button>
                </div>
            )}
        </React.Fragment>
    );
};

Showing.propTypes = {
    address: PropTypes.string.isRequired,
    busy: PropTypes.bool.isRequired,
    code: PropTypes.string.isRequired,
    expiresAt: PropTypes.instanceOf(Date).isRequired,
    mesh: PropTypes.shape(PlayShareMesh.propTypes),
    meshLeave: PropTypes.shape(MeshLeave.propTypes),
    onClose: PropTypes.func.isRequired,
    onStop: PropTypes.func.isRequired,
    projectName: PropTypes.string.isRequired,
    qrImage: PropTypes.string.isRequired,
    reopened: PropTypes.bool.isRequired,
};

const PlayShareModal = ({
    busy,
    error = null,
    mesh = null,
    meshLeave = null,
    notice = null,
    onCancel,
    onClose,
    onIssue,
    onStop,
    showing = null,
    stageImage,
}) => {
    const intl = useIntl();
    const bodyRef = useRef(null);
    // メッシュの枠の押したボタンは、つながる・切れると消える。フォーカスが窓の外へ出ると、Esc で閉じられない
    useEffect(() => {
        const dialog = bodyRef.current && bodyRef.current.closest('[role="dialog"]');
        if (dialog && document.activeElement === document.body) dialog.focus();
    }, [mesh && mesh.state, mesh && mesh.canConnect]);
    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(messages.title)}
            id="playShareModal"
            onRequestClose={onClose}
        >
            <div className={styles.body} data-testid="play-share-modal" ref={bodyRef}>
                {notice ? (
                    <p className={styles.notice} role="status">
                        {intl.formatMessage(noticeMessages[notice])}
                    </p>
                ) : null}
                {error ? (
                    <p className={styles.error} role="alert">
                        {intl.formatMessage(errorMessages[error])}
                    </p>
                ) : null}
                {showing ? (
                    <Showing
                        {...showing}
                        busy={busy}
                        mesh={mesh}
                        meshLeave={meshLeave}
                        onClose={onClose}
                        onStop={onStop}
                    />
                ) : (
                    <Confirm busy={busy} mesh={mesh} stageImage={stageImage} onCancel={onCancel} onIssue={onIssue} />
                )}
            </div>
        </Modal>
    );
};

PlayShareModal.propTypes = {
    /** 預けている・やめている途中 */
    busy: PropTypes.bool.isRequired,
    error: PropTypes.oneOf(Object.keys(errorMessages)),
    /** ［スマホとメッシュでつなぐ］の枠。無ければ出さない */
    mesh: PropTypes.shape(PlayShareMesh.propTypes),
    /** いまのグループから抜ける確かめ。出しているあいだは、枠と窓のボタンを出さない */
    meshLeave: PropTypes.shape(MeshLeave.propTypes),
    notice: PropTypes.oneOf(Object.keys(noticeMessages)),
    /** ［やめて、作品を直す］。預けている途中なら、それもやめる */
    onCancel: PropTypes.func.isRequired,
    /** 窓を閉じるだけ（預けている途中なら続く） */
    onClose: PropTypes.func.isRequired,
    onIssue: PropTypes.func.isRequired,
    onStop: PropTypes.func.isRequired,
    /** 見せているもの。無ければ、出す前の確かめを出す */
    showing: PropTypes.shape({
        address: PropTypes.string,
        code: PropTypes.string,
        expiresAt: PropTypes.instanceOf(Date),
        projectName: PropTypes.string,
        qrImage: PropTypes.string,
        reopened: PropTypes.bool,
    }),
    stageImage: PropTypes.string,
};

export default PlayShareModal;
