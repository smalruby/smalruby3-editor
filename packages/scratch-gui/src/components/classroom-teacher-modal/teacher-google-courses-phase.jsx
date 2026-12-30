/**
 * Google Classroom import phase: choose the classes, then see the import through (EPIC #5413).
 *
 * When this component mounts, it auto-loads courses if the
 * authorization-checkbox tutorial has been seen, or shows the auth hint
 * overlay otherwise.
 */
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { useDispatch, useSelector } from 'react-redux';
import { isTutorialSeen, markClassroomTutorialSeen } from '../../reducers/classroom-tutorial.js';
import ClassroomButton from '../classroom-modal/classroom-button.jsx';
import classroomStyles from '../classroom-modal/classroom-modal.css';
import GoogleCoursePicker from '../classroom-modal/google-course-picker.jsx';
import { googleImportMessages } from '../classroom-modal/google-import-messages.js';
import GoogleImportProgress from '../classroom-modal/google-import-progress.jsx';
import { breadcrumbMessages } from '../classroom-modal/teacher-breadcrumbs.jsx';
import { TeacherScreen } from '../classroom-modal/teacher-view-layout.jsx';
import { LoadingWhole } from '../loading/loading.jsx';
import styles from './classroom-teacher-modal.css';
import googleAuthHintImage from './google-auth-hint.png';

// No class to choose: there is none, or they could not be read. Says what to press next (EPIC #5413 P10).
const NothingToChoose = ({ empty, hasError, onBack, onCreateOwnClass, onReconnect }) => (
    <React.Fragment>
        {empty ? (
            <p data-testid="classroom-google-no-courses">
                <FormattedMessage
                    defaultMessage="You are not a teacher of any class in Google Classroom. To choose another Google account, or after making a class in Google Classroom, press [Connect again]. You can also create a class yourself."
                    description="On the import screen when the teacher has no Google Classroom class; [Connect again] is the button below"
                    id="gui.classroom.googleImport.noCourses"
                />
            </p>
        ) : null}
        {/* The teacher closed Google's window: not an error, but the screen must not be empty. */}
        {!empty && !hasError ? (
            <p data-testid="classroom-google-not-connected">
                <FormattedMessage
                    defaultMessage="Smalruby is not connected to Google Classroom yet. Press [Connect again]."
                    description="On the import screen after the teacher closed the Google window; [Connect again] is the button below"
                    id="gui.classroom.googleImport.notConnected"
                />
            </p>
        ) : null}
        <div className={classroomStyles.googleImportFooter}>
            <ClassroomButton dataTestId="classroom-google-import-cancel" onClick={onBack}>
                <FormattedMessage {...googleImportMessages.cancel} />
            </ClassroomButton>
            {empty ? (
                <ClassroomButton dataTestId="classroom-google-create-own" onClick={onCreateOwnClass}>
                    <FormattedMessage {...googleImportMessages.createOwn} />
                </ClassroomButton>
            ) : null}
            <ClassroomButton dataTestId="classroom-google-reconnect" variant="primary" onClick={onReconnect}>
                <FormattedMessage
                    defaultMessage="Connect again"
                    description="Button that connects to Google Classroom again and reads the classes"
                    id="gui.classroom.googleImport.reconnect"
                />
            </ClassroomButton>
        </div>
    </React.Fragment>
);

NothingToChoose.propTypes = {
    empty: PropTypes.bool,
    hasError: PropTypes.bool,
    onBack: PropTypes.func.isRequired,
    onCreateOwnClass: PropTypes.func.isRequired,
    onReconnect: PropTypes.func.isRequired,
};

// The title for each status of the import: it asks to choose only before the import.
const TITLES = { idle: 'title', running: 'crumb', busy: 'crumb', stopped: 'stoppedTitle' };

const TeacherGoogleCoursesPhase = ({
    error,
    errorTitle,
    googleCourses,
    googleCoursesStatus,
    googleImport,
    groups,
    idToken,
    onBack,
    onChooseGoogleAccount,
    onCreateOwnClass,
    onGoOnImport,
    onImportCourses,
    onLeaveImport,
    onLoadGoogleCourses,
    onRetryImport,
}) => {
    const dispatch = useDispatch();
    const checkboxesSeen = useSelector((state) => isTutorialSeen(state, 'checkboxes'));
    const [showAuthHint, setShowAuthHint] = useState(false);

    const importing = googleImport.status !== 'idle';
    const canChoose = googleCoursesStatus === 'loaded' && googleCourses.length > 0;

    // The link goes away while the classes are read: without this, the focus is nowhere when they are shown again.
    const chosenAccountRef = useRef(false);
    const handleChooseAccount = useCallback(() => {
        chosenAccountRef.current = true;
        onChooseGoogleAccount();
    }, [onChooseGoogleAccount]);
    const focusAccountLink = useCallback((link) => {
        if (!link || !chosenAccountRef.current) return;
        chosenAccountRef.current = false;
        link.focus();
    }, []);

    // On mount: auto-load courses or show auth hint. Not while an import is going on or
    // stopped: the screen comes back to it (class management was hidden, the login expired).
    // Deps intentionally empty — runs once when the phase component mounts.
    useEffect(() => {
        if (importing) return;
        if (checkboxesSeen) {
            onLoadGoogleCourses();
        } else {
            setShowAuthHint(true);
        }
    }, []);

    const handleAuthHintDismiss = useCallback(() => {
        dispatch(markClassroomTutorialSeen('checkboxes'));
        setShowAuthHint(false);
        onLoadGoogleCourses();
    }, [dispatch, onLoadGoogleCourses]);

    return (
        <div className={styles.mainRelative} data-testid="classroom-phase-teacher-google-courses">
            {showAuthHint && (
                <div className={styles.authHintOverlay}>
                    <div className={styles.authHint}>
                        <div className={styles.mainPhaseTitle}>
                            <FormattedMessage
                                defaultMessage="Before importing from Google Classroom"
                                description="Auth hint title"
                                id="gui.classroom.management.authHintTitle"
                            />
                        </div>
                        <p className={styles.mainPhaseGuide}>
                            <FormattedMessage
                                defaultMessage="When the authorization screen appears, make sure to check all the checkboxes as shown below."
                                description="Auth hint guide"
                                id="gui.classroom.management.authHintGuide"
                            />
                        </p>
                        <figure className={styles.authHintFigure}>
                            <figcaption className={styles.authHintCaption}>
                                <FormattedMessage
                                    defaultMessage="▼ Example"
                                    description="Caption for auth hint example image"
                                    id="gui.classroom.management.authHintCaption"
                                />
                            </figcaption>
                            <img
                                alt="Google authorization checkboxes"
                                className={styles.authHintImage}
                                src={googleAuthHintImage}
                            />
                        </figure>
                        <div className={styles.mainFooter}>
                            <button
                                className={styles.loginButton}
                                data-testid="classroom-auth-hint-ok"
                                onClick={handleAuthHintDismiss}
                            >
                                <FormattedMessage
                                    defaultMessage="OK"
                                    description="Dismiss auth hint"
                                    id="gui.classroom.tutorial.dismiss"
                                />
                            </button>
                        </div>
                    </div>
                </div>
            )}
            <TeacherScreen
                breadcrumbs={[
                    {
                        label: <FormattedMessage {...breadcrumbMessages.top} />,
                        // Leaving a stopped import reads the classes again: one whose answer was lost shows up.
                        onClick: { idle: onBack, busy: onLeaveImport, stopped: onLeaveImport }[googleImport.status],
                        testId: 'classroom-breadcrumb-class-list',
                    },
                    {
                        label: <FormattedMessage {...googleImportMessages.crumb} />,
                    },
                ]}
                className={classroomStyles.googleImportScreen}
                error={importing ? null : error}
                errorTitle={errorTitle}
                title={<FormattedMessage {...googleImportMessages[TITLES[googleImport.status]]} />}
                titleEnd={
                    canChoose && !importing ? (
                        <button
                            className={classroomStyles.linkButton}
                            data-testid="classroom-google-choose-account"
                            ref={focusAccountLink}
                            type="button"
                            onClick={handleChooseAccount}
                        >
                            <FormattedMessage
                                defaultMessage="Choose another Google account"
                                description="Link next to the title of the screen to choose Google Classroom classes; opens the account chooser of Google"
                                id="gui.classroom.googleImport.chooseAccount"
                            />
                        </button>
                    ) : null
                }
            >
                {importing ? (
                    <GoogleImportProgress
                        googleImport={googleImport}
                        onGoOn={onGoOnImport}
                        onLeave={onLeaveImport}
                        onRetry={onRetryImport}
                    />
                ) : googleCoursesStatus === 'loading' ? (
                    <LoadingWhole
                        label={
                            <FormattedMessage
                                defaultMessage="Reading your classes from Google Classroom…"
                                description="While the Google Classroom classes to import are read"
                                id="gui.classroom.googleImport.loading"
                            />
                        }
                        testId="classroom-google-courses-loading"
                    />
                ) : canChoose ? (
                    <GoogleCoursePicker
                        courses={googleCourses}
                        groups={groups}
                        idToken={idToken}
                        onCancel={onBack}
                        onImport={onImportCourses}
                    />
                ) : googleCoursesStatus === 'idle' ? null : (
                    <NothingToChoose
                        empty={googleCoursesStatus === 'loaded'}
                        hasError={!!error}
                        onBack={onBack}
                        onCreateOwnClass={onCreateOwnClass}
                        onReconnect={onLoadGoogleCourses}
                    />
                )}
            </TeacherScreen>
        </div>
    );
};

TeacherGoogleCoursesPhase.propTypes = {
    error: PropTypes.string,
    errorTitle: PropTypes.string,
    googleCourses: PropTypes.arrayOf(PropTypes.object).isRequired,
    googleCoursesStatus: PropTypes.oneOf(['idle', 'loading', 'loaded', 'failed']).isRequired,
    googleImport: PropTypes.shape({ status: PropTypes.oneOf(['idle', 'running', 'busy', 'stopped']) }).isRequired,
    groups: PropTypes.arrayOf(PropTypes.object).isRequired,
    idToken: PropTypes.string,
    onBack: PropTypes.func.isRequired,
    onChooseGoogleAccount: PropTypes.func.isRequired,
    onCreateOwnClass: PropTypes.func.isRequired,
    onGoOnImport: PropTypes.func.isRequired,
    onImportCourses: PropTypes.func.isRequired,
    onLeaveImport: PropTypes.func.isRequired,
    onLoadGoogleCourses: PropTypes.func.isRequired,
    onRetryImport: PropTypes.func.isRequired,
};

export default TeacherGoogleCoursesPhase;
