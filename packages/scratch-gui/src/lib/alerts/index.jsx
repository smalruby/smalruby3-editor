import React from 'react';
import {FormattedMessage} from 'react-intl';
import keyMirror from 'keymirror';

import successImage from '../assets/icon--success.svg';
import failImage from '../assets/icon--error.svg';
// === Smalruby: Start of computer file alerts ===
import ComputerFileAlertText from '../../components/computer-file-alert-text/computer-file-alert-text.jsx';
// === Smalruby: End of computer file alerts ===
// === Smalruby: Start of lesson tab lock alert ===
import LessonTabLockedMessage from '../../components/lesson-answer/tab-locked-message.jsx';
import LessonAnswerNotice from '../../components/lesson-answer/answer-notice.jsx';
// === Smalruby: End of lesson tab lock alert ===
// === Smalruby: Start of Google Drive alerts ===
import {GOOGLE_AUTH_ALERT, GOOGLE_CONNECTIONS_URL, googleAuthErrorMessages} from '../google-auth-error';
import {GOOGLE_DRIVE_ALERT, GOOGLE_DRIVE_ALERT_IDS, googleDriveAlertMessages} from '../google-drive-alerts';
// === Smalruby: End of Google Drive alerts ===
// === Smalruby: Start of ruby alerts ===
import {messages as rubyVersionMessages} from '../settings/ruby-version/index.js';
// === Smalruby: End of ruby alerts ===
// === Smalruby: Start of mesh v1 migration alert ===
import sharedMessages from '../shared-messages';
// === Smalruby: End of mesh v1 migration alert ===
// === Smalruby: Start of play mesh alerts ===
import {playMeshMessages} from '../play-mesh-alerts.js';
// === Smalruby: End of play mesh alerts ===

const AlertTypes = keyMirror({
    STANDARD: null,
    EXTENSION: null,
    INLINE: null
});

const AlertLevels = {
    SUCCESS: 'success',
    INFO_BLUE: 'info-blue',
    INFO: 'info',
    WARN: 'warn'
};

// === Smalruby: Start of computer file alerts ===
const COMPUTER_FILE_ALERT_LIST = [
    'computerFileAutoSaveConflict',
    'computerFileAutoSaveMissing',
    'computerFileAutoSaveFailed',
    'computerFileWriteBlocked',
    'computerFileSaveFailed',
    'computerFileOpenRetry'
];

// Warning with a close button and no timeout; a new notice replaces the earlier one
// (the text names the mobile drawer items on the small screen: #4387)
const computerFileAlert = (alertId, name, testId) => ({
    alertId,
    clearList: COMPUTER_FILE_ALERT_LIST,
    closeButton: true,
    content: (
        <ComputerFileAlertText
            name={name}
            testId={testId}
        />
    ),
    level: AlertLevels.WARN
});
// === Smalruby: End of computer file alerts ===

// === Smalruby: Start of Google Drive alerts ===
// Google ドライブの失敗の知らせ（#3120。lib/google-drive-alerts.js）。読む前に消えないよう、時間では消さない。
// 新しい知らせは前のものと置きかえる。あとで保存・読み込みができたら、HOC が閉じる
const googleDriveAlert = (alertId, message, values) => ({
    alertId,
    clearList: GOOGLE_DRIVE_ALERT_IDS,
    closeButton: true,
    content: (
        <span data-testid={`google-drive-alert-${alertId}`}>
            <FormattedMessage
                {...message}
                values={values}
            />
        </span>
    ),
    level: AlertLevels.WARN
});

const googleConnectionsLink = (
    <a
        href={GOOGLE_CONNECTIONS_URL}
        rel="noopener noreferrer"
        target="_blank"
    >
        {GOOGLE_CONNECTIONS_URL}
    </a>
);
// === Smalruby: End of Google Drive alerts ===

// === Smalruby: Start of play mesh alerts ===
const playMeshAlert = (alertId, options) => ({
    alertId,
    clearList: Object.keys(playMeshMessages),
    closeButton: true,
    content: (
        <span data-testid={`play-mesh-alert-${alertId}`}>
            <FormattedMessage {...playMeshMessages[alertId]} />
        </span>
    ),
    ...options
});
// === Smalruby: End of play mesh alerts ===

const alerts = [
    // === Smalruby: Start of ruby alerts ===
    {
        alertId: 'convertRubyToBlocksError',
        clearList: ['convertRubyToBlocksError'],
        closeButton: true,
        content: (
            <FormattedMessage
                defaultMessage="Could not convert Ruby to Code. Please fix Ruby!"
                description="Message indicating that project could not be converted Ruby to Blocks"
                id="gui.smalruby3.alerts.convertRubyToBlocksError"
            />
        ),
        level: AlertLevels.WARN,
        maxDisplaySecs: 5
    },
    {
        alertId: 'convertJapaneseError',
        clearList: ['convertJapaneseError'],
        closeButton: true,
        content: (
            <FormattedMessage
                defaultMessage="The Japanese program has lines that cannot be read. Please fix the marked lines!"
                description="Message shown when the Japanese tab or the sprite is left while the Japanese program has errors"
                id="gui.smalruby3.alerts.convertJapaneseError"
            />
        ),
        level: AlertLevels.WARN,
        maxDisplaySecs: 5
    },
    {
        alertId: 'rubyVersionChangeFailed',
        clearList: ['rubyVersionChangeFailed'],
        closeButton: true,
        content: (
            <FormattedMessage
                defaultMessage="Cannot change Ruby version: Please fix Ruby code errors first."
                description="Message indicating that Ruby version change failed due to Ruby code errors"
                id="gui.smalruby3.alerts.rubyVersionChangeFailed"
            />
        ),
        level: AlertLevels.WARN,
        maxDisplaySecs: 5
    },
    // === Smalruby: End of ruby alerts ===
    {
        alertId: 'createSuccess',
        alertType: AlertTypes.STANDARD,
        clearList: ['createSuccess', 'creating', 'createCopySuccess', 'creatingCopy',
            'createRemixSuccess', 'creatingRemix', 'saveSuccess', 'saving'],
        content: (
            <FormattedMessage
                defaultMessage="New project created."
                description="Message indicating that project was successfully created"
                id="gui.alerts.createsuccess"
            />
        ),
        iconURL: successImage,
        level: AlertLevels.SUCCESS,
        maxDisplaySecs: 5
    },
    {
        alertId: 'createCopySuccess',
        alertType: AlertTypes.STANDARD,
        clearList: ['createSuccess', 'creating', 'createCopySuccess', 'creatingCopy',
            'createRemixSuccess', 'creatingRemix', 'saveSuccess', 'saving'],
        content: (
            <FormattedMessage
                defaultMessage="Project saved as a copy."
                description="Message indicating that project was successfully created"
                id="gui.alerts.createcopysuccess"
            />
        ),
        iconURL: successImage,
        level: AlertLevels.SUCCESS,
        maxDisplaySecs: 5
    },
    {
        alertId: 'createRemixSuccess',
        alertType: AlertTypes.STANDARD,
        clearList: ['createSuccess', 'creating', 'createCopySuccess', 'creatingCopy',
            'createRemixSuccess', 'creatingRemix', 'saveSuccess', 'saving'],
        content: (
            <FormattedMessage
                defaultMessage="Project saved as a remix."
                description="Message indicating that project was successfully created"
                id="gui.alerts.createremixsuccess"
            />
        ),
        iconURL: successImage,
        level: AlertLevels.SUCCESS,
        maxDisplaySecs: 5
    },
    {
        alertId: 'creating',
        alertType: AlertTypes.STANDARD,
        clearList: ['createSuccess', 'creating', 'createCopySuccess', 'creatingCopy',
            'createRemixSuccess', 'creatingRemix', 'saveSuccess', 'saving'],
        content: (
            <FormattedMessage
                defaultMessage="Creating new…"
                description="Message indicating that project is in process of creating"
                id="gui.alerts.creating"
            />
        ),
        iconSpinner: true,
        level: AlertLevels.SUCCESS
    },
    {
        alertId: 'creatingCopy',
        alertType: AlertTypes.STANDARD,
        clearList: ['createSuccess', 'creating', 'createCopySuccess', 'creatingCopy',
            'createRemixSuccess', 'creatingRemix', 'saveSuccess', 'saving'],
        content: (
            <FormattedMessage
                defaultMessage="Copying project…"
                description="Message indicating that project is in process of copying"
                id="gui.alerts.creatingCopy"
            />
        ),
        iconSpinner: true,
        level: AlertLevels.SUCCESS
    },
    {
        alertId: 'creatingRemix',
        alertType: AlertTypes.STANDARD,
        clearList: ['createSuccess', 'creating', 'createCopySuccess', 'creatingCopy',
            'createRemixSuccess', 'creatingRemix', 'saveSuccess', 'saving'],
        content: (
            <FormattedMessage
                defaultMessage="Remixing project…"
                description="Message indicating that project is in process of remixing"
                id="gui.alerts.creatingRemix"
            />
        ),
        iconSpinner: true,
        level: AlertLevels.SUCCESS
    },
    {
        alertId: 'creatingError',
        clearList: ['createSuccess', 'creating', 'createCopySuccess', 'creatingCopy',
            'createRemixSuccess', 'creatingRemix', 'saveSuccess', 'saving'],
        closeButton: true,
        content: (
            <FormattedMessage
                defaultMessage="Could not create the project. Please try again!"
                description="Message indicating that project could not be created"
                id="gui.alerts.creatingError"
            />
        ),
        level: AlertLevels.WARN
    },
    {
        alertId: 'savingError',
        clearList: ['createSuccess', 'creating', 'createCopySuccess', 'creatingCopy',
            'createRemixSuccess', 'creatingRemix', 'saveSuccess', 'saving'],
        showDownload: true,
        showSaveNow: true,
        closeButton: false,
        content: (
            <FormattedMessage
                defaultMessage="Project could not save."
                description="Message indicating that project could not be saved"
                id="gui.alerts.savingError"
            />
        ),
        level: AlertLevels.WARN
    },
    {
        alertId: 'saveSuccess',
        alertType: AlertTypes.INLINE,
        clearList: ['saveSuccess', 'saving', 'savingError'],
        content: (
            <FormattedMessage
                defaultMessage="Project saved."
                description="Message indicating that project was successfully saved"
                id="gui.alerts.savesuccess"
            />
        ),
        iconURL: successImage,
        level: AlertLevels.SUCCESS,
        maxDisplaySecs: 3
    },
    {
        alertId: 'saving',
        alertType: AlertTypes.INLINE,
        clearList: ['saveSuccess', 'saving', 'savingError'],
        content: (
            <FormattedMessage
                defaultMessage="Saving project…"
                description="Message indicating that project is in process of saving"
                id="gui.alerts.saving"
            />
        ),
        iconSpinner: true,
        level: AlertLevels.INFO
    },
    {
        alertId: 'cloudInfo',
        alertType: AlertTypes.STANDARD,
        clearList: ['cloudInfo'],
        content: (
            <FormattedMessage
                defaultMessage="Please note, cloud variables only support numbers, not letters or symbols. <a>{learnMoreLink}</a>"  
                description="Info about cloud variable limitations"
                id="gui.alerts.cloudInfo"
                values={{
                    learnMoreLink: (
                        <FormattedMessage
                            defaultMessage="Learn more."
                            description="Link text to cloud var faq"
                            id="gui.alerts.cloudInfoLearnMore"
                        />
                    ),
                    a: learnMoreLink => (
                        <a
                            href="https://scratch.mit.edu/info/faq/#clouddata"
                            rel="noopener noreferrer"
                            target="_blank"
                        >
                            {learnMoreLink}
                        </a>
                    )
                }}
            />
        ),
        closeButton: true,
        level: AlertLevels.SUCCESS,
        maxDisplaySecs: 15
    },
    {
        alertId: 'importingAsset',
        alertType: AlertTypes.STANDARD,
        clearList: [],
        content: (
            <FormattedMessage
                defaultMessage="Importing…"
                description="Message indicating that project is in process of importing"
                id="gui.alerts.importing"
            />
        ),
        iconSpinner: true,
        level: AlertLevels.SUCCESS
    },
    {
        alertId: 'loadingExtensionData',
        alertType: AlertTypes.STANDARD,
        clearList: ['loadingExtensionData'],
        content: (
            <FormattedMessage
                defaultMessage="Loading extension..."
                description="Message indicating that extension is in process of loading"
                id="gui.alerts.loadingExtensionData"
            />
        ),
        iconSpinner: true,
        level: AlertLevels.SUCCESS
    },
    // === Smalruby: Start of ruby alerts ===
    {
        alertId: 'cannotExecuteLine',
        clearList: ['cannotExecuteLine'],
        closeButton: true,
        content: (
            <FormattedMessage
                defaultMessage="This line cannot be executed."
                description="Alert shown when user tries to execute a non-executable line"
                id="gui.alerts.cannotExecuteLine"
            />
        ),
        level: AlertLevels.WARN,
        maxDisplaySecs: 5
    },
    // === Smalruby: End of ruby alerts ===
    {
        alertId: 'settingThumbnail',
        alertType: AlertTypes.STANDARD,
        clearList: ['settingThumbnail', 'thumbnailSuccess', 'thumbnailError'],
        content: (
            <FormattedMessage
                defaultMessage="Setting thumbnail…"
                description="Message indicating that the thumbnail is in the process of being set"
                id="gui.alerts.settingThumbnail"
            />
        ),
        iconSpinner: true,
        level: AlertLevels.INFO_BLUE
    },
    {
        alertId: 'thumbnailSuccess',
        alertType: AlertTypes.STANDARD,
        clearList: ['settingThumbnail', 'thumbnailSuccess', 'thumbnailError'],
        content: (
            <FormattedMessage
                defaultMessage="Thumbnail set successfully."
                description="Message indicating that the thumbnail was successfully set"
                id="gui.alerts.thumbnailSuccess"
            />
        ),
        iconURL: successImage,
        level: AlertLevels.SUCCESS,
        maxDisplaySecs: 5
    },
    {
        alertId: 'thumbnailError',
        alertType: AlertTypes.STANDARD,
        clearList: ['settingThumbnail', 'thumbnailError', 'thumbnailSuccess'],
        content: (
            <FormattedMessage
                defaultMessage="Couldn’t set thumbnail. Please try again later."
                description="Message indicating that setting the thumbnail failed"
                id="gui.alerts.thumbnailError"
            />
        ),
        iconURL: failImage,
        level: AlertLevels.WARN,
        maxDisplaySecs: 5
    },
    // === Smalruby: Start of classroom session expired alert ===
    {
        alertId: 'classroomSessionExpired',
        clearList: ['classroomSessionExpired', 'classroomTeacherSessionExpired'],
        closeButton: true,
        content: (
            <FormattedMessage
                defaultMessage="Session expired."
                description="Alert when classroom session expires"
                id="gui.classroom.sessionExpiredBanner"
            />
        ),
        level: AlertLevels.WARN,
        showRejoin: 'student'
    },
    {
        alertId: 'classroomLeftInAnotherTab',
        clearList: ['classroomLeftInAnotherTab', 'classroomSessionExpired'],
        closeButton: true,
        content: (
            <FormattedMessage
                defaultMessage="You left the class. You can save your project to your computer."
                description="Alert in a tab with unsent work when the student left the class in another tab"
                id="gui.classroom.leftInAnotherTab"
            />
        ),
        level: AlertLevels.WARN
    },
    {
        alertId: 'classroomTeacherSessionExpired',
        clearList: ['classroomSessionExpired', 'classroomTeacherSessionExpired'],
        closeButton: true,
        content: (
            <FormattedMessage
                defaultMessage="Your login has expired."
                description="Alert when the teacher's classroom login expires"
                id="gui.classroom.teacherSessionExpiredBanner"
            />
        ),
        level: AlertLevels.WARN,
        showRejoin: 'teacher'
    },
    // === Smalruby: End of classroom session expired alert ===
    // === Smalruby: Start of Smalrubot S1 renamed alert ===
    {
        alertId: 'smalrubotS1Renamed',
        clearList: ['smalrubotS1Renamed'],
        closeButton: true,
        content: (
            <span data-testid="smalrubot-s1-renamed-alert">
                <FormattedMessage
                    defaultMessage={'Smalrubot S1 is now called "ArtecRobo". ' +
                        'It works the same. From now on, please choose "ArtecRobo".'}
                    description="Alert shown after choosing the old Smalrubot S1 card in the extension library"
                    id="gui.smalruby3.alerts.smalrubotS1Renamed"
                />
            </span>
        ),
        level: AlertLevels.INFO_BLUE
    },
    // === Smalruby: End of Smalrubot S1 renamed alert ===
    // === Smalruby: Start of computer file alerts ===
    // パソコンのファイルの保存の知らせ（#3665。lib/computer-file-prompts.js）。止めた・失敗したものなので注意。
    // 読む前に消えないよう、時間では消さずに閉じるボタンで閉じる。新しい知らせは前のものと置きかえる
    computerFileAlert('computerFileAutoSaveConflict', 'autoSaveConflict', 'auto-save-conflict'),
    computerFileAlert('computerFileAutoSaveMissing', 'autoSaveMissing', 'auto-save-missing'),
    computerFileAlert('computerFileAutoSaveFailed', 'autoSaveFailed', 'auto-save-failed'),
    computerFileAlert('computerFileWriteBlocked', 'writeBlocked', 'write-blocked'),
    computerFileAlert('computerFileSaveFailed', 'saveFailed', 'save-failed'),
    computerFileAlert('computerFileOpenRetry', 'openRetry', 'open-retry'),
    // === Smalruby: End of computer file alerts ===
    // === Smalruby: Start of google drive save alerts ===
    // Google ドライブへの保存の知らせ（#3766）。スマホの画面にはメニューバーの「保存中…」が無いので、
    // ドロワー（components/mobile-drawer）が保存の状態を見て出す。文はメニューバーと同じ
    {
        alertId: 'googleDriveSaving',
        alertType: AlertTypes.STANDARD,
        clearList: ['googleDriveSaving', 'googleDriveSaved'],
        content: (
            <span data-testid="google-drive-saving-alert">
                <FormattedMessage
                    defaultMessage="Saving project..."
                    id="gui.menuBar.savingToGoogleDrive"
                />
            </span>
        ),
        iconSpinner: true,
        level: AlertLevels.SUCCESS
    },
    {
        alertId: 'googleDriveSaved',
        alertType: AlertTypes.STANDARD,
        clearList: ['googleDriveSaving', 'googleDriveSaved'],
        content: (
            <span data-testid="google-drive-saved-alert">
                <FormattedMessage
                    defaultMessage="Project saved."
                    id="gui.menuBar.savedToGoogleDrive"
                />
            </span>
        ),
        iconURL: successImage,
        level: AlertLevels.SUCCESS,
        maxDisplaySecs: 5
    },
    // === Smalruby: End of google drive save alerts ===
    // === Smalruby: Start of studuino mode japanese alert ===
    {
        // The Studuino mode does not use the Japanese mode (#3084, containers/studuino-japanese-guard.jsx)
        alertId: 'studuinoJapaneseUnavailable',
        clearList: ['studuinoJapaneseUnavailable'],
        closeButton: true,
        content: (
            <span data-testid="studuino-japanese-alert">
                <FormattedMessage
                    defaultMessage={'You cannot use the Japanese mode with "Write and run". ' +
                        'The Japanese mode was turned off: go on in the Code tab.'}
                    description="Alert shown when the Studuino mode (write and run) meets the Japanese mode"
                    id="gui.smalruby3.alerts.studuinoJapaneseUnavailable"
                />
            </span>
        ),
        level: AlertLevels.INFO_BLUE,
        maxDisplaySecs: 10
    },
    // === Smalruby: End of studuino mode japanese alert ===
    // === Smalruby: Start of Japanese tab lock alert ===
    {
        // 日本語で書けない命令を使ったあと、しばらく日本語のタブを押せない（lib/japanese-tab-lock.js）
        alertId: 'japaneseTabLocked',
        clearList: ['japaneseTabLocked'],
        closeButton: true,
        content: (
            <span data-testid="japanese-tab-locked-alert">
                <FormattedMessage
                    defaultMessage="You cannot use the Japanese tab now"
                    description="Notice when the Japanese tab cannot be pressed after a command the Japanese cannot write"
                    id="gui.japaneseTabLock.locked"
                />
            </span>
        ),
        level: AlertLevels.INFO_BLUE,
        maxDisplaySecs: 10,
        showSwitchToJapanese: true
    },
    // === Smalruby: End of Japanese tab lock alert ===
    // === Smalruby: Start of lesson tab lock alert ===
    {
        // 答えを書く問題のあいだに使えないタブを押した（lib/lessons/answer-problems/lesson-tab-lock.js）
        alertId: 'lessonTabLocked',
        clearList: ['lessonTabLocked'],
        closeButton: true,
        content: <LessonTabLockedMessage />,
        level: AlertLevels.INFO_BLUE,
        maxDisplaySecs: 10
    },
    {
        // 選んでいない空欄を残してレッスンをおえた（containers/ruby-tab.jsx）
        alertId: 'lessonBlanksFilled',
        clearList: ['lessonBlanksFilled'],
        closeButton: true,
        content: <LessonAnswerNotice message="blanksFilled" />,
        level: AlertLevels.INFO_BLUE,
        maxDisplaySecs: 10
    },
    {
        // 答えを書く問題をスマホで始めようとした（containers/lesson-mode.jsx）
        alertId: 'lessonNeedsLargerScreen',
        clearList: ['lessonNeedsLargerScreen'],
        closeButton: true,
        content: <LessonAnswerNotice message="largerScreen" />,
        level: AlertLevels.INFO_BLUE,
        maxDisplaySecs: 10
    },
    {
        // 答えを書く問題の途中で、画面が小さくなった（containers/lesson-mode.jsx）
        alertId: 'lessonScreenShrunk',
        clearList: ['lessonScreenShrunk'],
        closeButton: true,
        content: <LessonAnswerNotice message="screenShrunk" />,
        level: AlertLevels.INFO_BLUE,
        maxDisplaySecs: 10
    },
    // === Smalruby: End of lesson tab lock alert ===
    // === Smalruby: Start of Google Drive alerts ===
    ...Object.values(GOOGLE_DRIVE_ALERT).map(alertId => googleDriveAlert(alertId, googleDriveAlertMessages[alertId])),
    ...Object.entries(GOOGLE_AUTH_ALERT).map(([kind, alertId]) =>
        googleDriveAlert(alertId, googleAuthErrorMessages[kind], {url: googleConnectionsLink})),
    // === Smalruby: End of Google Drive alerts ===
    // === Smalruby: Start of ruby alerts ===
    {
        alertId: 'cannotSwitchToV1',
        clearList: ['cannotSwitchToV1'],
        closeButton: true,
        content: (
            <span data-testid="cannot-switch-to-v1-alert">
                <FormattedMessage {...rubyVersionMessages.cannotSwitchToV1} />
            </span>
        ),
        level: AlertLevels.WARN,
        maxDisplaySecs: 10
    },
    // === Smalruby: End of ruby alerts ===
    // === Smalruby: Start of mesh v1 migration alert ===
    {
        // lib/project-loader-utils.js shows it, and closes it when another project is loaded
        alertId: 'meshV1AutoMigrated',
        clearList: ['meshV1AutoMigrated'],
        closeButton: true,
        content: (
            <span data-testid="mesh-v1-migrated-alert">
                <FormattedMessage {...sharedMessages.meshV1AutoMigrated} />
            </span>
        ),
        level: AlertLevels.INFO_BLUE
    },
    // === Smalruby: End of mesh v1 migration alert ===
    // === Smalruby: Start of play mesh alerts ===
    // スマホとのメッシュの知らせ（containers/use-play-mesh.js が、QR コードの窓を閉じているときだけ出す）
    playMeshAlert('playMeshJoined', {level: AlertLevels.SUCCESS, iconURL: successImage, maxDisplaySecs: 10}),
    playMeshAlert('playMeshTimeLimit', {level: AlertLevels.INFO_BLUE}),
    playMeshAlert('playMeshLost', {level: AlertLevels.WARN}),
    playMeshAlert('playMeshFailed', {level: AlertLevels.WARN})
    // === Smalruby: End of play mesh alerts ===
];

export {
    alerts as default,
    AlertLevels,
    AlertTypes
};
