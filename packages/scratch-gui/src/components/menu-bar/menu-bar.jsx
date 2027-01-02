import classNames from 'classnames';
import {connect} from 'react-redux';
import {compose} from 'redux';
import {defineMessages, FormattedMessage, injectIntl} from 'react-intl';
import intlShape from '../../lib/intlShape.js';
import PropTypes from 'prop-types';
import bindAll from 'lodash.bindall';
import bowser from 'bowser';
import React from 'react';

import VM from '@smalruby/scratch-vm';

import Box from '../box/box.jsx';
import Button from '../button/button.jsx';
import CommunityButton from './community-button.jsx';
import ShareButton from './share-button.jsx';
import {ComingSoonTooltip} from '../coming-soon/coming-soon.jsx';
import Divider from '../divider/divider.jsx';
import SaveStatus from './save-status.jsx';
// === Smalruby: Start of google drive save status ===
import Spinner from '../spinner/spinner.jsx';
// === Smalruby: End of google drive save status ===
import ProjectWatcher from '../../containers/project-watcher.jsx';
import MenuBarMenu from './menu-bar-menu.jsx';
import {MenuItem, MenuSection} from '../menu/menu.jsx';
import ProjectTitleInput from './project-title-input.jsx';
import AuthorInfo from './author-info.jsx';
import AccountNav from '../../components/menu-bar/account-nav.jsx';
import LoginDropdown from './login-dropdown.jsx';
import SB3Downloader from '../../containers/sb3-downloader.jsx';
// === Smalruby: Start of koshien menu ===
import RubyDownloader from '../../containers/ruby-downloader.jsx';
// === Smalruby: End of koshien menu ===
import DeletionRestorer from '../../containers/deletion-restorer.jsx';
import TurboMode from '../../containers/turbo-mode.jsx';
import MenuBarHOC from '../../containers/menu-bar-hoc.jsx';
// === Smalruby: Start of google drive ===
import GoogleDriveLoaderHOC from '../../containers/google-drive-loader-hoc.jsx';
import GoogleDriveSaverHOC from '../../containers/google-drive-saver-hoc.jsx';
// === Smalruby: Start of save shortcut ===
import ProjectSaveShortcut from '../../containers/project-save-shortcut.jsx';
// === Smalruby: End of save shortcut ===
// === Smalruby: Start of computer file save status ===
import ComputerFileSaveStatus from '../../containers/computer-file-save-status.jsx';
// === Smalruby: End of computer file save status ===
import GoogleDriveSaveDialog from '../google-drive-save-dialog/google-drive-save-dialog.jsx';
// === Smalruby: End of google drive ===
import SettingsMenu from './settings-menu.jsx';
// === Smalruby: Start of welcome tooltip ===
import WelcomeTooltip, {
    isComputerFileSaveStatusShown,
    isSaveStatusShown
} from '../welcome-tooltip/welcome-tooltip.jsx';
import {getSaveTarget} from '../../reducers/save-target';
// === Smalruby: End of welcome tooltip ===
// === Smalruby: Start of lessons button ===
import lessonsIcon from '../../lib/assets/icon--tutorials.svg';
// === Smalruby: End of lessons button ===

import {
    openDebugModal,
    // === Smalruby: Start of menu bar modal actions ===
    openKoshienTestModal,
    openKoshienSettingsModal,
    openUrlLoaderModal,
    openConnectionModal,
    // === Smalruby: End of menu bar modal actions ===
    // === Smalruby: Start of welcome tooltip ===
    openWelcomeModal,
    // === Smalruby: End of welcome tooltip ===
} from '../../reducers/modals';
// === Smalruby: Start of mesh v2 menu ===
import {
    setDomain as setMeshV2Domain,
    // === Smalruby: Start of mesh status popup ===
    openMeshV2StatusPopup
    // === Smalruby: End of mesh status popup ===
} from '../../reducers/mesh-v2';
// === Smalruby: End of mesh v2 menu ===
// === Smalruby: Start of menu bar modal actions ===
import {setConnectionModalExtensionId} from '../../reducers/connection-modal';
import {openBlockDisplayModal} from '../../reducers/block-display';
// === Smalruby: End of menu bar modal actions ===
import {setPlayer} from '../../reducers/mode';
import {
    isTimeTravel220022BC,
    isTimeTravel1920,
    isTimeTravel1990,
    isTimeTravel2020,
    isTimeTravelNow,
    setTimeTravel
} from '../../reducers/time-travel';
import {
    autoUpdateProject,
    getIsUpdating,
    getIsShowingProject,
    manualUpdateProject,
    requestNewProject,
    remixProject,
    saveProjectAsCopy
} from '../../reducers/project-state';
// === Smalruby: Start of google drive and koshien state ===
import {clearGoogleDriveFile} from '../../reducers/google-drive-file';
import {
    incrementExtensionLoad,
    setAiSaveStatus,
    clearAiSaveStatus
} from '../../reducers/koshien-file';
import {isKoshienGameAvailable, showKoshienGame} from '../../reducers/koshien-mock-panel';
// === Smalruby: End of google drive and koshien state ===
import {
    openAboutMenu,
    closeAboutMenu,
    aboutMenuOpen,
    openAccountMenu,
    closeAccountMenu,
    accountMenuOpen,
    closeFileMenu,
    // === Smalruby: Start of menu toggle ===
    toggleFileMenu,
    // === Smalruby: End of menu toggle ===
    fileMenuOpen,
    closeEditMenu,
    // === Smalruby: Start of menu toggle ===
    toggleEditMenu,
    // === Smalruby: End of menu toggle ===
    editMenuOpen,
    openLoginMenu,
    closeLoginMenu,
    loginMenuOpen,
    openModeMenu,
    closeModeMenu,
    modeMenuOpen,
    // === Smalruby: Start of extension menus ===
    openKoshienMenu,
    closeKoshienMenu,
    koshienMenuOpen,
    openMeshV2Menu,
    closeMeshV2Menu,
    meshV2MenuOpen,
    openSmalrubotS1Menu,
    closeSmalrubotS1Menu,
    smalrubotS1MenuOpen,
    // === Smalruby: End of extension menus ===
    settingsMenuOpen,
    // === Smalruby: Start of menu toggle ===
    closeSettingsMenu,
    toggleSettingsMenu
    // === Smalruby: End of menu toggle ===
} from '../../reducers/menus';

// === Smalruby: Start of ruby tab ===
import {updateRubyCodeTarget, updateRubyCodeErrors} from '../../reducers/ruby-code';
import {activateTab, RUBY_TAB_INDEX} from '../../reducers/editor-tab';
import {showAlertWithTimeout} from '../../reducers/alerts';
// === Smalruby: End of ruby tab ===

// === Smalruby: Start of studuino mode menu ===
import {StuduinoModeChip, StuduinoModeMenuItems} from '../studuino-mode-menu/studuino-mode-menu.jsx';
import {switchModeIfAllowed} from '../../lib/studuino-mode-check';
import {enterStuduinoGuard, STUDUINO_LESSON_GUARD_KINDS} from '../../lib/studuino-lesson-guard';
import {isWebSerialSupported} from '../../lib/smalrubot-firmware-flasher';
import {
    getStuduinoModeSettings,
    isStuduinoMode,
    openStuduinoLessonGuard,
    openStuduinoPortSettings,
    openStuduinoSwitchDialog
} from '../../reducers/studuino-mode';
// === Smalruby: End of studuino mode menu ===
// === Smalruby: Start of classroom button ===
import {openClassroomModal, openPlayShareModal, selectPlaySource} from '../../reducers/classroom';
import {isClassroomConfigured} from '../../lib/classroom-api';
import {isClassHours} from '../../lib/class-hours.js'; // === Smalruby: textbook layout ===
import ClassroomMenuStatus from '../classroom-modal/classroom-menu-status.jsx';
import ClassroomMenuSubmitButton from '../classroom-modal/classroom-menu-submit-button.jsx';
import ClassroomTeacherMenu from '../../containers/classroom-teacher-menu.jsx';
import ClassroomTeacherIntl from '../../containers/classroom-teacher-intl.jsx';
// === Smalruby: End of classroom button ===
import collectMetadata from '../../lib/collect-metadata';
import {PLATFORM} from '../../lib/platform';

import styles from './menu-bar.css';

// === Smalruby: Start of help menu ===
// The Tutorials / Debug buttons (and their icons) moved into the "?" menu,
// so upstream's `helpIcon` / `debugIcon` imports are not needed here.
// === Smalruby: End of help menu ===
import mystuffIcon from './icon--mystuff.png';
// === Smalruby: Start of smalruby profile icon ===
import profileIcon from './profile-hatti.png';
// === Smalruby: End of smalruby profile icon ===
import remixIcon from './icon--remix.svg';
import dropdownCaret from './dropdown-caret.svg';
import aboutIcon from './icon--about.svg';
import fileIcon from './icon--file.svg';
import editIcon from './icon--edit.svg';
// === Smalruby: Start of extension menus ===
import koshienIcon from './icon--koshien.svg';
import meshConnectedIcon from './icon--mesh-connected.png';
import meshDisconnectedIcon from './icon--mesh-disconnected.png';
// === Smalruby: End of extension menus ===

// === Smalruby: Start of replace Scratch logos with Smalruby logo ===
// Upstream imports scratchLogo, scratchLogoAndroid, ninetiesLogo, catLogo,
// prehistoricLogo, oldtimeyLogo and defines getScratchLogo() here.
// Smalruby uses a single logo instead.
import smalrubyLogo from './hatti.svg';
import hattiGreeting from './hatti-greeting.png';
import {createVersionChecker} from '../../lib/version-checker';
import {askConfirm} from '../../lib/confirm-dialog';
import {getBuildId, getCommitId} from '../../lib/build-info';
import {UpdateNotification} from '../update-notification/update-notification.jsx';
import {
    isStudentInClass,
    nextUpdateNotification,
    updateNotificationOnFound
} from '../../lib/update-notification';
// === Smalruby: End of replace Scratch logos with Smalruby logo ===
// === Smalruby: Start of help menu ===
import {arrangeHelpMenu, shortVersion} from '../../lib/help-menu';
// === Smalruby: End of help menu ===
// === Smalruby: Start of menu item analytics ===
import {MenuItemAnalyticsContext, helpMenuItemId, trackMenuItem} from '../../lib/menu-item-analytics';
// === Smalruby: End of menu item analytics ===

import sharedMessages from '../../lib/shared-messages';

import {AccountMenuOptionsPropTypes} from '../../lib/account-menu-options';

const ariaMessages = defineMessages({
    tutorials: {
        // === Smalruby: Start of help menu ===
        id: 'gui.menuBar.tutorials',
        // === Smalruby: End of help menu ===
        defaultMessage: 'Tutorials',
        description: 'accessibility text for the tutorials button'
    },
    // === Smalruby: Start of lessons button ===
    lessons: {
        id: 'gui.menuBar.lessons',
        defaultMessage: 'Lessons',
        description: 'accessibility text for the lessons button'
    },
    // === Smalruby: End of lessons button ===
    debug: {
        id: 'gui.menuBar.debug',
        defaultMessage: 'Debug',
        description: 'accessibility text for the debug button'
    // === Smalruby: Start of koshien menu ===
    },
    // === Smalruby: Start of help menu ===
    version: {
        id: 'gui.menuBar.version',
        defaultMessage: 'Version: {version}',
        description: 'Item at the bottom of the "?" menu that shows the version (the short commit id) of this build'
    },
    versionDevelopment: {
        id: 'gui.menuBar.versionDevelopment',
        defaultMessage: 'development build',
        description: 'Shown as the version in the "?" menu when the build has no commit id (a local build)'
    },
    // === Smalruby: End of help menu ===
    koshien: {
        id: 'gui.menuBar.koshien',
        defaultMessage: 'Smalruby Koshien',
        description: 'accessibility text for the koshien button'
    // === Smalruby: End of koshien menu ===
    }
});

// === Smalruby: Start of version update notification messages ===
const updateMessages = defineMessages({
    updateTooltip: {
        id: 'gui.menuBar.updateTooltip',
        defaultMessage: 'Try the new Smalruby!',
        description: 'tooltip text shown when a new version is available'
    },
    title: {
        id: 'gui.menuBar.updateConfirm.title',
        defaultMessage: 'New version',
        description: 'Title of the dialog shown before reloading the page for a new version'
    },
    body: {
        id: 'gui.menuBar.updateConfirm.body',
        defaultMessage: 'A new version of Smalruby is available. Reloading the page discards the changes you ' +
            'have not saved.',
        description: 'Body of the dialog shown before reloading the page for a new version'
    },
    confirm: {
        id: 'gui.menuBar.updateConfirm.confirm',
        defaultMessage: 'Reload',
        description: 'Button that reloads the page to use the new version'
    },
    cancel: {
        id: 'gui.menuBar.updateConfirm.later',
        defaultMessage: 'Later',
        description: 'Button that keeps the page as it is; the new version is told again later'
    }
});
// === Smalruby: End of version update notification messages ===


const MenuBarItemTooltip = ({
    children,
    className,
    enable,
    id,
    place = 'bottom'
}) => {
    if (enable) {
        return (
            <React.Fragment>
                {children}
            </React.Fragment>
        );
    }
    return (
        <ComingSoonTooltip
            className={classNames(styles.comingSoon, className)}
            place={place}
            tooltipClassName={styles.comingSoonTooltip}
            tooltipId={id}
        >
            {children}
        </ComingSoonTooltip>
    );
};


MenuBarItemTooltip.propTypes = {
    children: PropTypes.node,
    className: PropTypes.string,
    enable: PropTypes.bool,
    id: PropTypes.string,
    place: PropTypes.oneOf(['top', 'bottom', 'left', 'right'])
};

const MenuItemTooltip = ({id, isRtl, children, className}) => (
    <ComingSoonTooltip
        className={classNames(styles.comingSoon, className)}
        isRtl={isRtl}
        place={isRtl ? 'left' : 'right'}
        tooltipClassName={styles.comingSoonTooltip}
        tooltipId={id}
    >
        {children}
    </ComingSoonTooltip>
);

MenuItemTooltip.propTypes = {
    children: PropTypes.node,
    className: PropTypes.string,
    id: PropTypes.string,
    isRtl: PropTypes.bool
};

const AboutButton = props => (
    <Button
        className={classNames(styles.menuBarItem, styles.hoverable)}
        iconClassName={styles.aboutIcon}
        iconSrc={aboutIcon}
        onClick={props.onClick}
    />
);

AboutButton.propTypes = {
    onClick: PropTypes.func.isRequired
};

class MenuBar extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleClickNew',
            'handleClickRemix',
            'handleClickSave',
            'handleClickSaveAsCopy',
            // === Smalruby: Start of generate ruby from code ===
            'handleClickGenerateRubyFromCode',
            // === Smalruby: End of generate ruby from code ===
            'handleClickSeeCommunity',
            'handleClickShare',
            'handleSetMode',
            'handleKeyPress',
            'handleRestoreOption',
            'getSaveToComputerHandler',
            // === Smalruby: Start of koshien menu ===
            'getSaveAIHandler',
            'getSaveAIAsHandler',
            'handleAISaveFinished',
            'handleAISaveAsFinished',
            'handleAISaveError',
            'handleConversionError',
            // === Smalruby: End of koshien menu ===
            'restoreOptionMessage',
            // === Smalruby: Start of smalruby menu handlers ===
            'handleClickLoadFromUrl',
            'handleSaveDirectlyToGoogleDrive',
            'handleExtensionAdded',
            'handleClickKoshienEntryForm',
            'handleClickKoshienSettings',
            'handleClickKoshienPracticeGame',
            'handleMeshV2MenuClick',
            'handleChooseStuduinoMode', // === Smalruby: studuino mode menu ===
            'handleOpenStuduinoPortSettings', // === Smalruby: studuino mode menu ===
            'handleClickWelcomeTooltip', // === Smalruby: welcome tooltip ===
            'handleUpdateAvailable',
            'handleUpdateNotificationClick',
            'handleClickVersion', // === Smalruby: help menu ===
            'handleClickLessons', // === Smalruby: menu item analytics ===
            'handleClickClassroom' // === Smalruby: menu item analytics ===
            // === Smalruby: End of smalruby menu handlers ===
        ]);
        // === Smalruby: Start of version update notification ===
        this.state = {
            updateAvailable: false
        };
        this.updatePending = false;
        this.versionChecker = createVersionChecker({
            currentCommitId: getCommitId(),
            currentBuildId: getBuildId(),
            onUpdateAvailable: this.handleUpdateAvailable
        });
        // === Smalruby: End of version update notification ===
    }
    componentDidMount () {
        document.addEventListener('keydown', this.handleKeyPress);

        // === Smalruby: Start of extension load tracking ===
        // Listen for extension load events
        if (this.props.vm.runtime) {
            this.props.vm.runtime.on('EXTENSION_ADDED', this.handleExtensionAdded);
            this.props.vm.runtime.on('PERIPHERAL_CONNECTED', this.handleExtensionAdded);
            this.props.vm.runtime.on('PERIPHERAL_DISCONNECTED', this.handleExtensionAdded);
            this.props.vm.runtime.on('PERIPHERAL_REQUEST_ERROR', this.handleExtensionAdded);
        }

        this.syncMeshV2Domain();
        // === Smalruby: End of extension load tracking ===

        // === Smalruby: Start of version update notification ===
        this.versionChecker.start();
        // === Smalruby: End of version update notification ===
    }
    // === Smalruby: Start of extension load tracking ===
    componentDidUpdate (prevProps) {
        if (this.props.extensionLoadCounter !== prevProps.extensionLoadCounter) {
            this.syncMeshV2Domain();
        }
        // === Smalruby: Start of version update notification ===
        // Hide the notification while a student is in a class or a teacher is logged in,
        // and show a held one once neither holds it and the project is clean (e.g. after save)
        this.applyUpdateNotification(nextUpdateNotification(this.updateNotificationState()));
        // === Smalruby: End of version update notification ===
    }
    // === Smalruby: End of extension load tracking ===
    componentWillUnmount () {
        document.removeEventListener('keydown', this.handleKeyPress);

        // === Smalruby: Start of version update notification ===
        this.versionChecker.stop();
        // === Smalruby: End of version update notification ===

        // === Smalruby: Start of extension load tracking ===
        // Remove extension listener
        if (this.props.vm.runtime) {
            this.props.vm.runtime.off('EXTENSION_ADDED', this.handleExtensionAdded);
            this.props.vm.runtime.off('PERIPHERAL_CONNECTED', this.handleExtensionAdded);
            this.props.vm.runtime.off('PERIPHERAL_DISCONNECTED', this.handleExtensionAdded);
            this.props.vm.runtime.off('PERIPHERAL_REQUEST_ERROR', this.handleExtensionAdded);
        }
        // === Smalruby: End of extension load tracking ===
    }
    // === Smalruby: Start of version update notification ===
    updateNotificationState () {
        return {
            shown: this.state.updateAvailable,
            pending: this.updatePending,
            projectChanged: !!this.props.projectChanged,
            studentInClass: isStudentInClass(this.props),
            teacherLoggedIn: !!this.props.classroomTeacherLoggedIn,
            classHours: isClassHours()
        };
    }
    applyUpdateNotification ({shown, pending}) {
        this.updatePending = pending;
        if (shown !== this.state.updateAvailable) {
            this.setState({updateAvailable: shown});
        }
    }
    handleUpdateAvailable () {
        // Defer the notification until the project is saved, while a student is in
        // a class (a reload in a lesson would lose the class screen and inputs), and
        // while a teacher is logged in (nothing pops up on the teacher's screen in a lesson)
        this.applyUpdateNotification(updateNotificationOnFound(this.updateNotificationState()));
    }
    handleClickVersion () {
        // Looking at the version is a good moment to tell about a newer one (shown on the logo).
        this.versionChecker.check();
    }
    async handleUpdateNotificationClick () {
        const {title, body, confirm, cancel} = updateMessages;
        if (await askConfirm({title, body, confirm, cancel})) {
            // Disable beforeunload to prevent a second confirmation dialog
            window.onbeforeunload = null;
            window.location.reload();
        } else {
            this.setState({updateAvailable: false});
            // Re-check after 1 hour
            setTimeout(() => {
                this.versionChecker.check();
            }, 60 * 60 * 1000);
        }
    }
    // === Smalruby: End of version update notification ===
    handleClickNew () {
        // if the project is dirty, and user owns the project, we will autosave.
        // but if they are not logged in and can't save, user should consider
        // downloading or logging in first.
        // Note that if user is logged in and editing someone else's project,
        // they'll lose their work.
        const readyToReplaceProject = this.props.confirmReadyToReplaceProject(
            this.props.intl.formatMessage(sharedMessages.replaceProjectWarning)
        );
        // === Smalruby: Start of menu auto close ===
        // Upstream calls this.props.onRequestCloseFile() here. Smalruby menus close on item click.
        // === Smalruby: End of menu auto close ===
        if (readyToReplaceProject) {
            this.props.onClickNew(this.props.canSave && this.props.canCreateNew);
        }
        // === Smalruby: Start of menu auto close ===
        // Upstream calls this.props.onRequestCloseFile() here. Smalruby menus close on item click.
        // === Smalruby: End of menu auto close ===
    }
    handleClickRemix () {
        this.props.onClickRemix();
        // === Smalruby: Start of menu auto close ===
        // Upstream calls this.props.onRequestCloseFile() here. Smalruby menus close on item click.
        // === Smalruby: End of menu auto close ===
    }
    handleClickSave () {
        this.props.onClickSave();
        // === Smalruby: Start of menu auto close ===
        // Upstream calls this.props.onRequestCloseFile() here. Smalruby menus close on item click.
        // === Smalruby: End of menu auto close ===
    }
    handleClickSaveAsCopy () {
        this.props.onClickSaveAsCopy();
        // === Smalruby: Start of menu auto close ===
        // Upstream calls this.props.onRequestCloseFile() here. Smalruby menus close on item click.
        // === Smalruby: End of menu auto close ===
    }
    handleClickSeeCommunity (waitForUpdate) {
        if (this.props.shouldSaveBeforeTransition()) {
            this.props.autoUpdateProject(); // save before transitioning to project page
            waitForUpdate({
                isSaving: true
            }); // queue the transition to project page
        } else {
            waitForUpdate(); // immediately transition to project page
        }
    }
    handleClickShare (waitForUpdate) {
        if (!this.props.isShared) {
            if (this.props.canShare) { // save before transitioning to project page
                this.props.onShare();
            }
            if (this.props.canSave) { // save before transitioning to project page
                this.props.autoUpdateProject();
                waitForUpdate({
                    isSaving: true,
                    isSharing: true
                }); // queue the transition to project page
            }
        }
    }
    handleSetMode (mode) {
        return () => {
            // Turn on/off filters for modes.
            if (mode === '1920') {
                document.documentElement.style.filter = 'brightness(.9)contrast(.8)sepia(1.0)';
                document.documentElement.style.height = '100%';
            } else if (mode === '1990') {
                document.documentElement.style.filter = 'hue-rotate(40deg)';
                document.documentElement.style.height = '100%';
            } else {
                document.documentElement.style.filter = '';
                document.documentElement.style.height = '';
            }

            // === Smalruby: Start of remove time-travel logo switching ===
            // Upstream switches logo_img.src per mode here.
            // Smalruby always uses the same logo, so this is removed.
            // === Smalruby: End of remove time-travel logo switching ===

            this.props.onSetTimeTravelMode(mode);
        };
    }
    handleRestoreOption (restoreFun) {
        return () => {
            restoreFun();
            // === Smalruby: Start of menu auto close ===
            // Upstream calls this.props.onRequestCloseEdit() here. Smalruby menus close on item click.
            // === Smalruby: End of menu auto close ===
        };
    }
    // === Smalruby: Start of save shortcut ===
    // Ctrl+S / Cmd+S is handled by ProjectSaveShortcut (saves to the connected file, Google Drive,
    // or like "Save to your computer"). It calls onClickSave when the upstream server save is available.
    // Upstream:
    //     const modifier = bowser.mac ? event.metaKey : event.ctrlKey;
    //     if (modifier && event.key === 's') {
    //         this.props.onClickSave();
    //         event.preventDefault();
    //     }
    handleKeyPress () {}
    // === Smalruby: End of save shortcut ===
    getSaveToComputerHandler (downloadProjectCallback) {
        return () => {
        // === Smalruby: Start of menu auto close ===
        // Upstream calls this.props.onRequestCloseFile() here. Smalruby menus close on item click.
        // === Smalruby: End of menu auto close ===
            downloadProjectCallback();
            if (this.props.onProjectTelemetryEvent) {
                const metadata = collectMetadata(this.props.vm, this.props.projectTitle, this.props.locale);
                this.props.onProjectTelemetryEvent('projectDidSave', metadata);
            }
        };
    }
    // === Smalruby: Start of koshien menu ===
    getSaveAIHandler (downloadProjectCallback) {
        return () => {
            // Set AI save status to 'saving'
            this.props.onSetAiSaveStatus('saving');
            // Call download callback
            downloadProjectCallback();
        };
    }
    handleAISaveFinished () {
        // Set AI save status to 'saved'
        this.props.onSetAiSaveStatus('saved');
        // Clear status after 3 seconds
        setTimeout(() => {
            this.props.onClearAiSaveStatus();
        }, 3000);
    }
    handleClickKoshienEntryForm () {
        window.open('https://smalruby-koshien.netlab.jp/entry-form.html', '_blank', 'noopener,noreferrer');
    }
    handleClickKoshienSettings () {
        this.props.onRequestCloseKoshien();
        this.props.onOpenKoshienSettingsModal();
    }
    handleClickKoshienPracticeGame () {
        this.props.onRequestCloseKoshien();
        this.props.onShowKoshienGame();
    }
    // === Smalruby: End of koshien menu ===
    // === Smalruby: Start of welcome tooltip ===
    handleClickWelcomeTooltip () {
        this.props.onShowWelcomeModal();
    }
    // === Smalruby: End of welcome tooltip ===
    // === Smalruby: Start of menu item analytics ===
    // The lessons and class buttons open their screen at once (no menu), so they count here.
    handleClickLessons () {
        trackMenuItem('lessons_open', {teacherLoggedIn: this.props.classroomTeacherLoggedIn});
        this.props.onOpenLessonsLibrary();
    }
    handleClickClassroom () {
        trackMenuItem('classroom_open', {teacherLoggedIn: this.props.classroomTeacherLoggedIn});
        this.props.onOpenClassroomModal();
    }
    // === Smalruby: End of menu item analytics ===
    // === Smalruby: Start of smalruby menu handlers ===
    getSaveAIAsHandler (downloadProjectCallback) {
        return () => {
            // Set AI save status to 'saving'
            this.props.onSetAiSaveStatus('saving');
            // Call download callback
            downloadProjectCallback();
        };
    }
    handleAISaveAsFinished () {
        // Set AI save status to 'saved'
        this.props.onSetAiSaveStatus('saved');
        // Clear status after 3 seconds
        setTimeout(() => {
            this.props.onClearAiSaveStatus();
        }, 3000);
    }
    handleAISaveError () {
        // Clear AI save status
        this.props.onClearAiSaveStatus();
    }
    handleConversionError (errors) {
        this.props.onActivateRubyTab();
        this.props.onShowConvertRubyToBlocksErrorAlert();
        this.props.onUpdateRubyCodeErrors(errors);
    }
    handleClickLoadFromUrl () {
        if (this.props.onStartSelectingUrlLoad) {
            this.props.onStartSelectingUrlLoad();
        }
    }
    handleSaveDirectlyToGoogleDrive () {
        this.props.onSaveDirectlyToGoogleDrive(true);
    }
    handleClickGenerateRubyFromCode () {
        this.props.updateRubyCodeTargetState(this.props.vm.editingTarget);
    }
    handleExtensionAdded () {
        // Dispatch Redux action to trigger re-render
        if (this.props.onExtensionLoaded) {
            this.props.onExtensionLoaded();
        }
    }
    handleMeshV2MenuClick () {
        // Open connection modal
        this.props.onOpenConnectionModal('meshV2');
    }
    // === Smalruby: End of smalruby menu handlers ===
    // === Smalruby: Start of studuino mode menu ===
    handleChooseStuduinoMode (entering) {
        this.props.onRequestCloseSmalrubotS1();
        // Choosing the current way only closes the menu
        if (entering === Boolean(this.props.studuinoMode)) return;
        // A course for the normal mode only keeps the mode while it is open (#3094). The dialog tells why
        // and offers to end the lesson first.
        if (entering && this.props.studuinoLessonCourseId) {
            this.props.onOpenStuduinoLessonGuard({
                kind: STUDUINO_LESSON_GUARD_KINDS.ENTER,
                courseId: this.props.studuinoLessonCourseId
            });
            return;
        }
        // The settings live in the VM (extensionStorage); the redux copy follows its change event.
        // Blocks that can not be used in the new mode keep the mode (M6). The dialog offers to show them
        // or to delete all and switch (S11).
        const check = switchModeIfAllowed(this.props.vm, this.props.studuinoSettings, entering);
        if (!check.allowed) {
            this.props.onOpenStuduinoSwitchDialog(entering, check.blocks);
            return;
        }
        // Open the port settings once right after entering the mode (S4)
        if (entering) this.props.onOpenStuduinoPortSettings();
    }
    handleOpenStuduinoPortSettings () {
        this.props.onRequestCloseSmalrubotS1();
        this.props.onOpenStuduinoPortSettings();
    }
    // === Smalruby: End of studuino mode menu ===
    // === Smalruby: Start of mesh v2 menu ===
    syncMeshV2Domain () {
        const extension = this.props.vm && this.props.vm.runtime &&
            this.props.vm.runtime.peripheralExtensions &&
            this.props.vm.runtime.peripheralExtensions.meshV2;
        if (extension && extension.domain !== this.props.meshV2Domain) {
            if (this.props.onSetMeshV2Domain) {
                this.props.onSetMeshV2Domain(extension.domain);
            }
        }
    }
    getMeshV2Status () {
        const vm = this.props.vm;

        if (!vm) return {loaded: false};

        // In Smalruby 3 / Scratch 3, extensionManager is directly on the vm instance
        const extensionManager = vm.extensionManager;
        if (!extensionManager) {
            return {loaded: false};
        }

        const isLoaded = extensionManager.isExtensionLoaded('meshV2');

        if (!isLoaded) {
            return {loaded: false};
        }

        // peripheralExtensions is on vm.runtime
        const runtime = vm.runtime;
        if (!runtime || !runtime.peripheralExtensions) {
            return {loaded: true, connected: false};
        }

        const extension = runtime.peripheralExtensions.meshV2;

        if (!extension) {
            return {loaded: true, connected: false};
        }

        const connected = extension.connectionState === 'connected';
        const message = extension.menuMessage();

        return {
            loaded: true,
            connected: connected,
            message: message,
            icon: connected ? meshConnectedIcon : meshDisconnectedIcon
        };
    }
    // === Smalruby: End of mesh v2 menu ===
    restoreOptionMessage (deletedItem) {
        switch (deletedItem) {
        case 'Sprite':
            return (<FormattedMessage
                defaultMessage="Restore Sprite"
                description="Menu bar item for restoring the last deleted sprite."
                id="gui.menuBar.restoreSprite"
            />);
        case 'Sound':
            return (<FormattedMessage
                defaultMessage="Restore Sound"
                description="Menu bar item for restoring the last deleted sound."
                id="gui.menuBar.restoreSound"
            />);
        case 'Costume':
            return (<FormattedMessage
                defaultMessage="Restore Costume"
                description="Menu bar item for restoring the last deleted costume."
                id="gui.menuBar.restoreCostume"
            />);
        default: {
            return (<FormattedMessage
                defaultMessage="Restore"
                description="Menu bar item for restoring the last deleted item in its disabled state."  
                id="gui.menuBar.restore"
            />);
        }
        }
    }
    buildAboutMenu (onClickAbout) {
        if (!onClickAbout) {
            // hide the button
            return null;
        }
        if (typeof onClickAbout === 'function') {
            // make a button which calls a function
            return <AboutButton onClick={onClickAbout} />;
        }
        // assume it's an array of objects
        // each item must have a 'title' FormattedMessage and a 'handleClick' function
        // generate a menu with items for each object in the array
        return (
            <div
                className={classNames(styles.menuBarItem, styles.hoverable, {
                    [styles.active]: this.props.aboutMenuOpen
                })}
                // === Smalruby: Start of welcome tooltip ===
                style={{position: 'relative'}}
                // === Smalruby: End of welcome tooltip ===
                // === Smalruby: Start of help menu ===
                data-testid="menu-bar-about"
                // === Smalruby: End of help menu ===
                onClick={this.props.onRequestOpenAbout}
            >
                {/* === Smalruby: Start of welcome tooltip === */}
                {/* The balloon sits just left of "?", where the teacher menu is
                    while a teacher is logged in (#1299). It stays hidden in lesson
                    mode, where it would cover the lesson task bar (#1498), and while
                    a student is in a class, where it would cover 「提出する」 (#1795).
                    It also hides while "Save directly" or "Saving..." is shown on the
                    right of the menu bar, which it would cover (#3659). */}
                {/* It also hides during class hours (CLASS_HOURS), so it does not
                    cover what the textbook shows in class (textbook layout). */}
                {this.props.classroomTeacherLoggedIn ||
                this.props.lessonModeActive ||
                isClassHours() ||
                (this.props.classroomClassName && this.props.classroomSeatNumber) ? null : (
                    <WelcomeTooltip
                        saveStatusShown={isSaveStatusShown(this.props)}
                        onClick={this.handleClickWelcomeTooltip}
                    />
                )}
                {/* === Smalruby: End of welcome tooltip === */}
                <img
                    className={styles.aboutIcon}
                    src={aboutIcon}
                />
                <MenuBarMenu
                    className={classNames(styles.menuBarMenu)}
                    open={this.props.aboutMenuOpen}
                    place={this.props.isRtl ? 'right' : 'left'}
                    onRequestClose={this.props.onRequestCloseAbout}
                >
                    {/* === Smalruby: Start of help menu === */}
                    {/* Tutorials / Debug live here instead of as menu-bar buttons so
                        they stay out of sight until someone looks for help. The order
                        and the dividers come from HELP_MENU_SECTIONS (lib/help-menu.js). */}
                    {arrangeHelpMenu(this.buildHelpMenuItems(onClickAbout)).map(section => (
                        <MenuSection key={section[0].id || section[0].title}>
                            {section.map(itemProps => (
                                <MenuItem
                                    analyticsId={helpMenuItemId(itemProps.id)}
                                    data-testid={itemProps.testId}
                                    isRtl={this.props.isRtl}
                                    key={itemProps.id || itemProps.title}
                                    onClick={this.wrapAboutMenuCallback(itemProps.onClick)}
                                >
                                    {itemProps.title}
                                </MenuItem>
                            ))}
                        </MenuSection>
                    ))}
                    {/* === Smalruby: End of help menu === */}
                </MenuBarMenu>
            </div>
        );
    }
    // === Smalruby: Start of help menu ===
    buildHelpMenuItems (onClickAbout) {
        const version = shortVersion(getCommitId());
        return [
            {
                id: 'tutorials',
                testId: 'menu-bar-help-tutorials',
                title: <FormattedMessage {...ariaMessages.tutorials} />,
                onClick: this.props.onOpenTipsLibrary
            },
            {
                id: 'debug',
                testId: 'menu-bar-help-debug',
                title: <FormattedMessage {...ariaMessages.debug} />,
                onClick: this.props.onOpenDebugModal
            },
            {
                id: 'version',
                testId: 'menu-bar-help-version',
                title: this.props.intl.formatMessage(ariaMessages.version, {
                    version: version || this.props.intl.formatMessage(ariaMessages.versionDevelopment)
                }),
                onClick: this.handleClickVersion
            },
            ...onClickAbout
        ];
    }
    // === Smalruby: End of help menu ===
    wrapAboutMenuCallback (callback) {
        return () => {
            callback();
            // === Smalruby: Start of menu auto close ===
            // Upstream calls this.props.onRequestCloseAbout() here. Smalruby menus close on item click.
            // === Smalruby: End of menu auto close ===
        };
    }
    render () {
        const saveNowMessage = (
            <FormattedMessage
                defaultMessage="Save now"
                description="Menu bar item for saving now"
                id="gui.menuBar.saveNow"
            />
        );
        const createCopyMessage = (
            <FormattedMessage
                defaultMessage="Save as a copy"
                description="Menu bar item for saving as a copy"
                id="gui.menuBar.saveAsCopy"
            />
        );
        const remixMessage = (
            <FormattedMessage
                defaultMessage="Remix"
                description="Menu bar item for remixing"
                id="gui.menuBar.remix"
            />
        );
        const newProjectMessage = (
            <FormattedMessage
                defaultMessage="New"
                description="Menu bar item for creating a new project"
                id="gui.menuBar.new"
            />
        );
        // === Smalruby: Start of generate ruby from code ===
        const generateRubyFromCodeMessage = (
            <FormattedMessage
                defaultMessage="Generate Ruby from Code"
                description="Menu bar item for generating ruby from code"
                id="gui.smalruby3.menuBar.generateRubyFromCode"
            />
        );
        // === Smalruby: End of generate ruby from code ===
        const remixButton = (
            <Button
                className={classNames(
                    styles.menuBarButton,
                    styles.remixButton
                )}
                iconClassName={styles.remixButtonIcon}
                iconSrc={remixIcon}
                onClick={this.handleClickRemix}
            >
                {remixMessage}
            </Button>
        );
        // Show the About button only if we have a handler for it (like in the desktop app)
        const aboutButton = this.buildAboutMenu(this.props.onClickAbout);

        const menuOpts = this.props.accountMenuOptions;

        return (
            <Box
                className={classNames(
                    this.props.className,
                    styles.menuBar
                )}
                aria-label={this.props.ariaLabel}
                role={this.props.ariaRole}
                element="header"
            >
                {/* === Smalruby: Start of menu item analytics === */}
                {/* The menu items (MenuItem) do not count while a teacher is logged in. */}
                <MenuItemAnalyticsContext.Provider value={Boolean(this.props.classroomTeacherLoggedIn)}>
                {/* === Smalruby: End of menu item analytics === */}
                {/* === Smalruby: Start of save shortcut === */}
                <SB3Downloader>{(_, downloadProject) => (
                    <ProjectSaveShortcut
                        canSave={this.props.canSave}
                        isMac={Boolean(bowser.mac)}
                        onClickSave={this.props.onClickSave}
                        onSaveDirectlyToGoogleDrive={this.props.onSaveDirectlyToGoogleDrive}
                        onSaveToComputer={downloadProject}
                    />
                )}</SB3Downloader>
                {/* === Smalruby: End of save shortcut === */}
                <div className={styles.mainMenu}>
                    <div className={styles.fileGroup}>
                        {/* === Smalruby: Start of version update notification UI === */}
                        <div className={classNames(styles.menuBarItem)}>
                            <img
                                id="logo_img"
                                alt="Smalruby"
                                className={classNames(styles.scratchLogo, {
                                    [styles.clickable]: typeof this.props.onClickLogo !== 'undefined' ||
                                        this.state.updateAvailable
                                })}
                                draggable={false}
                                src={this.state.updateAvailable ? hattiGreeting : this.props.logo}
                                onClick={this.state.updateAvailable ?
                                    this.handleUpdateNotificationClick :
                                    this.props.onClickLogo}
                            />
                        </div>
                        {/* Shown after the tabs (UpdateNotificationSlot in gui.jsx), not over the menus */}
                        {this.state.updateAvailable && (
                            <UpdateNotification onClick={this.handleUpdateNotificationClick}>
                                <FormattedMessage {...updateMessages.updateTooltip} />
                            </UpdateNotification>
                        )}
                        {/* === Smalruby: End of version update notification UI === */}
                        {(this.props.canChangeColorMode || this.props.canChangeLanguage || this.props.canChangeTheme) &&
                        (<SettingsMenu
                            canChangeLanguage={this.props.canChangeLanguage}
                            canChangeColorMode={this.props.canChangeColorMode}
                            canChangeTheme={this.props.canChangeTheme}
                            hasActiveMembership={this.props.hasActiveMembership}
                            isRtl={this.props.isRtl}
                            onRequestClose={this.props.onRequestCloseSettings}
                            onRequestOpen={this.props.onClickSettings}
                            // === Smalruby: Start of block display modal ===
                            onOpenBlockDisplayModal={this.props.onOpenBlockDisplayModal}
                            // === Smalruby: End of block display modal ===
                            settingsMenuOpen={this.props.settingsMenuOpen}
                        />)}
                        {(this.props.canManageFiles) && (
                            <div
                                className={classNames(styles.menuBarItem, styles.hoverable, {
                                    [styles.active]: this.props.fileMenuOpen
                                })}
                                onClick={this.props.onClickFile}
                            >
                                <img src={fileIcon} />
                                <span className={styles.collapsibleLabel}>
                                    <FormattedMessage
                                        defaultMessage="File"
                                        description="Text for file dropdown menu"
                                        id="gui.menuBar.file"
                                    />
                                </span>
                                <img src={dropdownCaret} />
                                <MenuBarMenu
                                    className={classNames(styles.menuBarMenu)}
                                    open={this.props.fileMenuOpen}
                                    place={this.props.isRtl ? 'left' : 'right'}
                                    onRequestClose={this.props.onRequestCloseFile}
                                >
                                    <MenuSection>
                                        <MenuItem
                                            // === Smalruby: Start of menu item analytics ===
                                            analyticsId="file_new"
                                            // === Smalruby: End of menu item analytics ===
                                            isRtl={this.props.isRtl}
                                            onClick={this.handleClickNew}
                                        >
                                            {newProjectMessage}
                                        </MenuItem>
                                    </MenuSection>
                                    {(this.props.canSave || this.props.canCreateCopy || this.props.canRemix) && (
                                        <MenuSection>
                                            {this.props.canSave && (
                                                <MenuItem
                                                    // === Smalruby: Start of menu item analytics ===
                                                    analyticsId="file_save_now"
                                                    // === Smalruby: End of menu item analytics ===
                                                    onClick={this.handleClickSave}
                                                >
                                                    {saveNowMessage}
                                                </MenuItem>
                                            )}
                                            {this.props.canCreateCopy && (
                                                <MenuItem
                                                    // === Smalruby: Start of menu item analytics ===
                                                    analyticsId="file_save_as_copy"
                                                    // === Smalruby: End of menu item analytics ===
                                                    onClick={this.handleClickSaveAsCopy}
                                                >
                                                    {createCopyMessage}
                                                </MenuItem>
                                            )}
                                            {this.props.canRemix && (
                                                <MenuItem
                                                    // === Smalruby: Start of menu item analytics ===
                                                    analyticsId="file_remix"
                                                    // === Smalruby: End of menu item analytics ===
                                                    onClick={this.handleClickRemix}
                                                >
                                                    {remixMessage}
                                                </MenuItem>
                                            )}
                                        </MenuSection>
                                    )}
                                    <MenuSection>
                                        <MenuItem
                                            // === Smalruby: Start of menu item analytics ===
                                            analyticsId="file_load_from_computer"
                                            // === Smalruby: End of menu item analytics ===
                                            onClick={this.props.onStartSelectingFileUpload}
                                        >
                                            {this.props.intl.formatMessage(sharedMessages.loadFromComputerTitle)}
                                        </MenuItem>
                                        <SB3Downloader>{(className, downloadProjectCallback) => (
                                            <MenuItem
                                                // === Smalruby: Start of menu item analytics ===
                                                analyticsId="file_save_to_computer"
                                                // === Smalruby: End of menu item analytics ===
                                                className={className}
                                                onClick={this.getSaveToComputerHandler(downloadProjectCallback)}
                                            >
                                                <FormattedMessage
                                                    defaultMessage="Save to your computer"
                                                    description="Menu bar item for downloading a project to your computer"  
                                                    id="gui.menuBar.downloadToComputer"
                                                />
                                            </MenuItem>
                                        )}</SB3Downloader>
                                    </MenuSection>
                                    {/* === Smalruby: Start of google drive and scratch url loading === */}
                                    <MenuSection>
                                        <MenuItem
                                            analyticsId="file_load_from_scratch"
                                            onClick={this.handleClickLoadFromUrl}
                                        >
                                            <FormattedMessage
                                                defaultMessage="Load from Scratch"
                                                description="Menu bar item for loading from Scratch"
                                                id="gui.menuBar.loadFromUrl"
                                            />
                                        </MenuItem>
                                    </MenuSection>
                                    <MenuSection>
                                        <MenuItem
                                            analyticsId="file_load_from_google_drive"
                                            onClick={this.props.onStartSelectingGoogleDrive}
                                        >
                                            <FormattedMessage
                                                defaultMessage="Load from Google Drive"
                                                description="Menu bar item for loading from Google Drive"
                                                id="gui.menuBar.loadFromGoogleDrive"
                                            />
                                        </MenuItem>
                                        <MenuItem
                                            analyticsId="file_save_directly_to_google_drive"
                                            className={classNames({[styles.disabled]: !this.props.isGoogleDriveFile})}
                                            onClick={this.props.onSaveDirectlyToGoogleDrive}
                                        >
                                            <FormattedMessage
                                                defaultMessage="Save directly to Google Drive"
                                                description="Menu bar item for direct save to current Google Drive file"
                                                id="gui.menuBar.saveDirectlyToGoogleDrive"
                                            />
                                        </MenuItem>
                                        <MenuItem
                                            analyticsId="file_save_copy_to_google_drive"
                                            onClick={this.props.onStartSavingToGoogleDrive}
                                        >
                                            <FormattedMessage
                                                defaultMessage="Save a copy to Google Drive..."
                                                description="Menu bar item for saving a copy to Google Drive"
                                                id="gui.menuBar.saveToGoogleDrive"
                                            />
                                        </MenuItem>
                                    </MenuSection>
                                    {/* === Smalruby: End of google drive and scratch url loading === */}
                                    {/* === Smalruby: Start of play share menu === */}
                                    {this.props.playShareAvailable && (
                                        <MenuSection>
                                            <MenuItem
                                                analyticsId="file_show_on_phone"
                                                data-testid="file-menu-play-share"
                                                onClick={this.props.onOpenPlayShare}
                                            >
                                                <FormattedMessage
                                                    defaultMessage="Show your work on a phone…"
                                                    description="Menu bar item that shows a QR code to open the work"
                                                    id="gui.menuBar.playShare"
                                                />
                                            </MenuItem>
                                        </MenuSection>
                                    )}
                                    {/* === Smalruby: End of play share menu === */}
                                </MenuBarMenu>
                            </div>
                        )}
                        <div
                            className={classNames(styles.menuBarItem, styles.hoverable, {
                                [styles.active]: this.props.editMenuOpen
                            })}
                            onClick={this.props.onClickEdit}
                        >
                            <img src={editIcon} />
                            <span className={styles.collapsibleLabel}>
                                <FormattedMessage
                                    defaultMessage="Edit"
                                    description="Text for edit dropdown menu"
                                    id="gui.menuBar.edit"
                                />
                            </span>
                            <img src={dropdownCaret} />
                            <MenuBarMenu
                                className={classNames(styles.menuBarMenu)}
                                open={this.props.editMenuOpen}
                                place={this.props.isRtl ? 'left' : 'right'}
                                onRequestClose={this.props.onRequestCloseEdit}
                            >
                                <DeletionRestorer>{(handleRestore, {restorable, deletedItem}) => (
                                    <MenuItem
                                        // === Smalruby: Start of menu item analytics ===
                                        analyticsId="edit_restore"
                                        // === Smalruby: End of menu item analytics ===
                                        className={classNames({[styles.disabled]: !restorable})}
                                        onClick={this.handleRestoreOption(handleRestore)}
                                    >
                                        {this.restoreOptionMessage(deletedItem)}
                                    </MenuItem>
                                )}</DeletionRestorer>
                                <MenuSection>
                                    <TurboMode>{(toggleTurboMode, {turboMode}) => (
                                        <MenuItem
                                            // === Smalruby: Start of menu item analytics ===
                                            analyticsId="edit_turbo_mode"
                                            // === Smalruby: End of menu item analytics ===
                                            // === Smalruby: Start of menu auto close ===
                                            closeOnClick={false}
                                            // === Smalruby: End of menu auto close ===
                                            onClick={toggleTurboMode}
                                        >
                                            {turboMode ? (
                                                <FormattedMessage
                                                    defaultMessage="Turn off Turbo Mode"
                                                    description="Menu bar item for turning off turbo mode"
                                                    id="gui.menuBar.turboModeOff"
                                                />
                                            ) : (
                                                <FormattedMessage
                                                    defaultMessage="Turn on Turbo Mode"
                                                    description="Menu bar item for turning on turbo mode"
                                                    id="gui.menuBar.turboModeOn"
                                                />
                                            )}
                                        </MenuItem>
                                    )}</TurboMode>
                                </MenuSection>
                                {/* === Smalruby: Start of generate ruby from code === */}
                                <MenuSection>
                                    <MenuItem
                                        analyticsId="edit_generate_ruby_from_code"
                                        isRtl={this.props.isRtl}
                                        onClick={this.handleClickGenerateRubyFromCode}
                                    >
                                        {generateRubyFromCodeMessage}
                                    </MenuItem>
                                </MenuSection>
                                {/* === Smalruby: End of generate ruby from code === */}
                            </MenuBarMenu>

                        </div>
                        {this.props.isTotallyNormal && (
                            <div
                                className={classNames(styles.menuBarItem, styles.hoverable, {
                                    [styles.active]: this.props.modeMenuOpen
                                })}
                                onClick={this.props.onClickMode}
                            >
                                <div className={classNames(styles.editMenu)}>
                                    <FormattedMessage
                                        defaultMessage="Mode"
                                        description="Mode menu item in the menu bar"
                                        id="gui.menuBar.modeMenu"
                                    />
                                </div>
                                <MenuBarMenu
                                    className={classNames(styles.menuBarMenu)}
                                    open={this.props.modeMenuOpen}
                                    place={this.props.isRtl ? 'left' : 'right'}
                                    onRequestClose={this.props.onRequestCloseMode}
                                >
                                    <MenuSection>
                                        <MenuItem onClick={this.handleSetMode('NOW')}>
                                            <span className={classNames({[styles.inactive]: !this.props.modeNow})}>
                                                {'✓'}
                                            </span>
                                            {' '}
                                            <FormattedMessage
                                                defaultMessage="Normal mode"
                                                description="April fools: resets editor to not have any pranks"
                                                id="gui.menuBar.normalMode"
                                            />
                                        </MenuItem>
                                        <MenuItem onClick={this.handleSetMode('2020')}>
                                            <span className={classNames({[styles.inactive]: !this.props.mode2020})}>
                                                {'✓'}
                                            </span>
                                            {' '}
                                            <FormattedMessage
                                                defaultMessage="Caturday mode"
                                                description="April fools: Cat blocks mode"
                                                id="gui.menuBar.caturdayMode"
                                            />
                                        </MenuItem>
                                    </MenuSection>
                                </MenuBarMenu>
                            </div>
                        )}
                    </div>
                    {this.props.canEditTitle ? (
                        <div className={classNames(styles.menuBarItem, styles.growable)}>
                            <MenuBarItemTooltip
                                enable
                                id="title-field"
                            >
                                <ProjectTitleInput
                                    className={classNames(styles.titleFieldGrowable)}
                                />
                            </MenuBarItemTooltip>
                        </div>
                    ) : ((this.props.authorUsername && this.props.authorUsername !== this.props.username) ? (
                        <AuthorInfo
                            className={styles.authorInfo}
                            imageUrl={this.props.authorThumbnailUrl}
                            projectTitle={this.props.projectTitle}
                            userId={this.props.authorId}
                            username={this.props.authorUsername}
                            avatarBadge={this.props.authorAvatarBadge}
                        />
                    ) : null)}
                    <div className={classNames(styles.menuBarItem)}>
                        {this.props.canShare ? (
                            (this.props.isShowingProject || this.props.isUpdating) && (
                                <ProjectWatcher
                                    onDoneUpdating={this.props.onSeeCommunity}
                                    isShared={this.props.isShared}
                                >
                                    {
                                        waitForUpdate => (
                                            <ShareButton
                                                className={styles.menuBarButton}
                                                isShared={this.props.isShared}
                                                /* eslint-disable react/jsx-no-bind */
                                                onClick={() => {
                                                    this.handleClickShare(waitForUpdate);
                                                }}
                                                /* eslint-enable react/jsx-no-bind */
                                            />
                                        )
                                    }
                                </ProjectWatcher>
                            )
                        ) : (
                            this.props.showComingSoon ? (
                                <MenuBarItemTooltip id="share-button">
                                    <ShareButton className={styles.menuBarButton} />
                                </MenuBarItemTooltip>
                            ) : []
                        )}
                        {this.props.canRemix ? remixButton : []}
                    </div>
                    <div className={classNames(styles.menuBarItem, styles.communityButtonWrapper)}>
                        {this.props.enableCommunity ? (
                            (this.props.isShowingProject || this.props.isUpdating) && (
                                <ProjectWatcher onDoneUpdating={this.props.onSeeCommunity}>
                                    {
                                        waitForUpdate => (
                                            <CommunityButton
                                                className={styles.menuBarButton}
                                                /* eslint-disable react/jsx-no-bind */
                                                onClick={() => {
                                                    this.handleClickSeeCommunity(waitForUpdate);
                                                }}
                                                /* eslint-enable react/jsx-no-bind */
                                            />
                                        )
                                    }
                                </ProjectWatcher>
                            )
                        ) : (this.props.showComingSoon ? (
                            <MenuBarItemTooltip id="community-button">
                                <CommunityButton className={styles.menuBarButton} />
                            </MenuBarItemTooltip>
                        ) : [])}
                    </div>
                    {/* === Smalruby: Start of help menu === */}
                    {/* upstream renders the Tutorials and Debug buttons here (between two
                        dividers). Smalruby moves both into the "?" menu (buildAboutMenu),
                        so this group and its leading divider are intentionally omitted. */}
                    {/* === Smalruby: End of help menu === */}
                    {/* === Smalruby: Start of lessons button === */}
                    {/* The Lessons button takes the place of upstream's Tutorials button. */}
                    <Divider className={classNames(styles.divider)} />
                    <div className={styles.fileGroup}>
                        <div style={{position: 'relative'}}>
                            <div
                                aria-label={this.props.intl.formatMessage(ariaMessages.lessons)}
                                className={classNames(styles.menuBarItem, styles.noOffset, styles.hoverable)}
                                data-testid="menu-bar-lessons"
                                onClick={this.handleClickLessons}
                            >
                                <img
                                    className={styles.helpIcon}
                                    src={lessonsIcon}
                                />
                                <span className={styles.learnLabel}>
                                    <FormattedMessage {...ariaMessages.lessons} />
                                </span>
                            </div>
                        </div>
                    </div>
                    {/* === Smalruby: End of lessons button === */}
                    {/* === Smalruby: Start of mesh v2 menu === */}
                    <Divider className={classNames(styles.divider)} />
                    <div className={styles.fileGroup}>
                        {(() => {
                            const meshV2Status = this.getMeshV2Status();
                            if (!meshV2Status.loaded) return null;

                            return (
                                <div
                                    className={classNames(styles.menuBarItem, styles.noOffset, styles.hoverable, {
                                        [styles.active]: this.props.meshV2MenuOpen
                                    })}
                                    onClick={this.props.onClickMeshV2}
                                >
                                    <img
                                        className={styles.meshIcon}
                                        src={meshV2Status.icon}
                                    />
                                    <span className={styles.collapsibleLabel}>
                                        <FormattedMessage
                                            defaultMessage="Mesh"
                                            description="Label for Mesh V2 menu"
                                            id="gui.menuBar.meshV2"
                                        />
                                    </span>
                                    <img src={dropdownCaret} />
                                    <MenuBarMenu
                                        className={classNames(styles.menuBarMenu)}
                                        open={this.props.meshV2MenuOpen}
                                        place={this.props.isRtl ? 'left' : 'right'}
                                        onRequestClose={this.props.onRequestCloseMeshV2}
                                    >
                                        <MenuSection>
                                            <MenuItem onClick={this.handleMeshV2MenuClick}>
                                                {typeof meshV2Status.message === 'object' ? (
                                                    <div className={styles.meshV2StatusMultiline}>
                                                        <div className={styles.meshV2StatusLine}>
                                                            <FormattedMessage
                                                                id="mesh.domainLabel"
                                                                defaultMessage="Domain: {domain}"
                                                                description="Label for mesh domain in menu"
                                                                values={{
                                                                    domain: <span className={styles.meshV2Domain}>
                                                                        {meshV2Status.message.domain}
                                                                    </span>
                                                                }}
                                                            />
                                                        </div>
                                                        <div className={styles.meshV2StatusLine}>
                                                            <FormattedMessage
                                                                id="mesh.groupLabel"
                                                                defaultMessage="Group: {group}"
                                                                description="Label for mesh group in menu"
                                                                values={{group: meshV2Status.message.group}}
                                                            />
                                                        </div>
                                                        {meshV2Status.message.expiresAt && (
                                                            <div className={styles.meshV2StatusLine}>
                                                                <FormattedMessage
                                                                    id="mesh.expiresLabel"
                                                                    defaultMessage="Expires: {time}"
                                                                    description="Label for mesh expiration time in menu"
                                                                    values={{time: meshV2Status.message.expiresAt}}
                                                                />
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    meshV2Status.message
                                                )}
                                            </MenuItem>
                    {/* === Smalruby: End of mesh v2 menu === */}
                                            {/* === Smalruby: Start of mesh status popup === */}
                                            <MenuItem
                                                data-testid="menu-bar-mesh-status"
                                                onClick={this.props.onOpenMeshV2StatusPopup}
                                            >
                                                <FormattedMessage
                                                    defaultMessage="Show status and history"
                                                    description="Mesh menu item that opens the mesh status window"
                                                    id="gui.menuBar.meshV2Status"
                                                />
                                            </MenuItem>
                                            {/* === Smalruby: End of mesh status popup === */}
                                        {/* === Smalruby: Start of mesh v2 menu === */}
                                        </MenuSection>
                                    </MenuBarMenu>
                                </div>
                            );
                        })()}
                                        {/* === Smalruby: End of mesh v2 menu === */}
                        {/* === Smalruby: Start of smalrubot firmware menu === */}
                        {(() => {
                            const vm = this.props.vm;
                            if (!vm || !vm.extensionManager ||
                                !vm.extensionManager.isExtensionLoaded('smalrubotS1')) {
                                return null;
                            }
                            // === Smalruby: Start of studuino mode menu ===
                            // The menu holds the ways to run, so it is shown without Web Serial too.
                            // Without Web Serial, only the item to enter the Studuino mode is left out
                            // === Smalruby: End of studuino mode menu ===
                            return (
                                <div
                                    className={classNames(
                                        styles.menuBarItem, styles.noOffset, styles.hoverable, {
                                            [styles.active]: this.props.smalrubotS1MenuOpen
                                        })}
                                    data-testid="menu-smalrubot-s1"
                                    onClick={this.props.onClickSmalrubotS1}
                                >
                                    <span className={styles.collapsibleLabel}>
                                        <FormattedMessage
                                            defaultMessage="ArtecRobo"
                                            description="Label for SmalrubotS1 menu in menu bar"
                                            id="gui.menuBar.smalrubotS1"
                                        />
                                    </span>
                                    {/* === Smalruby: Start of studuino mode menu === */}
                                    <StuduinoModeChip studuinoMode={this.props.studuinoMode} />
                                    {/* === Smalruby: End of studuino mode menu === */}
                                    <img src={dropdownCaret} />
                                    <MenuBarMenu
                                        className={classNames(styles.menuBarMenu)}
                                        open={this.props.smalrubotS1MenuOpen}
                                        place={this.props.isRtl ? 'left' : 'right'}
                                        onRequestClose={this.props.onRequestCloseSmalrubotS1}
                                    >
                                        {/* === Smalruby: Start of studuino mode menu === */}
                                        {/* The two ways to run. The firmware is written from the connection
                                            window ("for teachers") and the connection error window (#2868) */}
                                        <StuduinoModeMenuItems
                                            studuinoMode={this.props.studuinoMode}
                                            webSerialSupported={isWebSerialSupported()}
                                            onChooseMode={this.handleChooseStuduinoMode}
                                            onOpenPortSettings={this.handleOpenStuduinoPortSettings}
                                        />
                                        {/* === Smalruby: End of studuino mode menu === */}
                                    </MenuBarMenu>
                                </div>
                            );
                        })()}
                        {/* === Smalruby: End of smalrubot firmware menu === */}
                        {/* === Smalruby: Start of classroom button === */}
                        {/* Shown once the device has used a class (textbook layout). The
                            first time, a student joins from the URL or 「クラスに参加...」 in
                            the settings menu. */}
                        {isClassroomConfigured() &&
                            (this.props.classroomUsed ||
                                this.props.classroomTeacherLoggedIn ||
                                (this.props.classroomClassName && this.props.classroomSeatNumber)) && (
                            <React.Fragment>
                                <div
                                    className={classNames(styles.menuBarItem, styles.noOffset, styles.hoverable)}
                                    data-testid="classroom-menu-button"
                                    onClick={this.handleClickClassroom}
                                >
                                    <span data-testid="classroom-menu-label">
                                        {this.props.classroomClassName && this.props.classroomSeatNumber ? (
                                            <FormattedMessage
                                                defaultMessage="Class: Seat {seatNumber}"
                                                description="Menu bar label shown while the student is in a class. The number after the colon is the student's seat number."
                                                id="gui.menuBar.classroomJoined"
                                                values={{
                                                    seatNumber: (
                                                        <span data-testid="classroom-menu-seat-number">
                                                            {String(this.props.classroomSeatNumber).padStart(2, '0')}
                                                        </span>
                                                    ),
                                                }}
                                            />
                                        ) : (
                                            <FormattedMessage
                                                defaultMessage="Classroom"
                                                description="Menu bar button for classroom feature"
                                                id="gui.menuBar.classroom"
                                            />
                                        )}
                                    </span>
                                    {this.props.classroomClassName && this.props.classroomSeatNumber ? (
                                        <span
                                            data-testid="classroom-menu-submission-status"
                                            style={{display: 'inline-flex'}}
                                        >
                                            <ClassroomMenuStatus />
                                        </span>
                                    ) : null}
                                </div>
                                {/* The always-visible submit entry while joined (#1795). */}
                                <ClassroomMenuSubmitButton />
                            </React.Fragment>
                        )}
                        {/* === Smalruby: End of classroom button === */}
                        {/* === Smalruby: Start of koshien menu === */}
                        {this.props.vm.extensionManager &&
                            this.props.vm.extensionManager.isExtensionLoaded('koshien') && (
                            <div
                                className={classNames(styles.menuBarItem, styles.noOffset, styles.hoverable, {
                                    [styles.active]: this.props.koshienMenuOpen
                                })}
                                onClick={this.props.onClickKoshien}
                            >
                                <img
                                    className={styles.helpIcon}
                                    height="20"
                                    src={koshienIcon}
                                    width="20"
                                />
                                <span className={styles.collapsibleLabel}>
                                    <FormattedMessage
                                        defaultMessage="Smalruby Koshien"
                                        description="Koshien menu item in the menu bar"
                                        id="gui.menuBar.koshienMenu"
                                    />
                                </span>
                                <MenuBarMenu
                                    className={classNames(styles.menuBarMenu)}
                                    open={this.props.koshienMenuOpen}
                                    place={this.props.isRtl ? 'left' : 'right'}
                                    onRequestClose={this.props.onRequestCloseKoshien}
                                >
                                    <MenuSection>
                                        <RubyDownloader
                                            onConversionError={this.handleConversionError}
                                            onSaveError={this.handleAISaveError}
                                            onSaveFinished={this.handleAISaveFinished}
                                        >
                                            {(className, downloadProjectCallback) => (
                                                <MenuItem
                                                    className={className}
                                                    onClick={this.getSaveAIHandler(downloadProjectCallback)}
                                                >
                                                    <FormattedMessage
                                                        defaultMessage="Save AI"
                                                        description="Menu bar item for saving AI"
                                                        id="gui.menuBar.saveAI"
                                                    />
                                                </MenuItem>
                                            )}
                                        </RubyDownloader>
                                        <RubyDownloader
                                            forceFilePicker
                                            onConversionError={this.handleConversionError}
                                            onSaveError={this.handleAISaveError}
                                            onSaveFinished={this.handleAISaveAsFinished}
                                        >
                                            {(className, downloadProjectCallback) => (
                                                <MenuItem
                                                    className={className}
                                                    onClick={this.getSaveAIAsHandler(downloadProjectCallback)}
                                                >
                                                    <FormattedMessage
                                                        defaultMessage="Save AI as..."
                                                        description="Menu bar item for saving AI as a new file"
                                                        id="gui.menuBar.saveAIAs"
                                                    />
                                                </MenuItem>
                                            )}
                                        </RubyDownloader>
                                    </MenuSection>
                                    <MenuSection>
                                        {/* "Test AI" passes the current AI to the game server via a
                                            base64 URL parameter, so it does not save. It just opens the
                                            modal directly. */}
                                        <MenuItem
                                            onClick={this.props.onOpenKoshienTestModal}
                                        >
                                            <FormattedMessage
                                                defaultMessage="Test AI"
                                                description="Menu bar item for testing AI"
                                                id="gui.menuBar.testAI"
                                            />
                                        </MenuItem>
                                    </MenuSection>
                                    <MenuSection>
                                        {/* Only where the right column can show the game (not in the Studuino
                                            mode; the Japanese tab too, #4208): the item hides the console, as
                                            the button next to `>_` does (#3640) */}
                                        {this.props.koshienGameAvailable ? (
                                            <MenuItem
                                                onClick={this.handleClickKoshienPracticeGame}
                                            >
                                                <span data-testid="menu-bar-koshien-practice-game">
                                                    <FormattedMessage
                                                        defaultMessage="Show the practice game"
                                                        description="Menu bar item to show the Smalruby Koshien practice game in the right column"
                                                        id="gui.menuBar.koshienMockPanel"
                                                    />
                                                </span>
                                            </MenuItem>
                                        ) : null}
                                        <MenuItem
                                            onClick={this.handleClickKoshienSettings}
                                        >
                                            <FormattedMessage
                                                defaultMessage="Practice settings"
                                                description="Menu bar item for Smalruby Koshien practice settings"
                                                id="gui.menuBar.koshienSettings"
                                            />
                                        </MenuItem>
                                        <MenuItem
                                            onClick={this.handleClickKoshienEntryForm}
                                        >
                                            <FormattedMessage
                                                defaultMessage="Entry Form"
                                                description="Menu bar item for Smalruby Koshien entry form"
                                                id="gui.menuBar.koshienEntryForm"
                                            />
                                        </MenuItem>
                                    </MenuSection>
                                </MenuBarMenu>
                            </div>
                        )}
                    </div>
                        {/* === Smalruby: End of koshien menu === */}
                </div>

                {/* show the proper UI in the account menu, given whether the user is
                logged in, and whether a session is available to log in with */}
                <div className={styles.accountInfoGroup}>
                    <div className={styles.menuBarItem}>
                        {this.props.canSave && (
                            <SaveStatus />
                        )}
                    </div>
                    {/* === Smalruby: Start of google drive save status === */}
                    {this.props.googleDriveSaveStatus === 'saving' && (
                        <div className={styles.saveStatus}>
                            <Spinner
                                className={styles.saveStatusSpinner}
                                level="info"
                                small
                            />
                            <FormattedMessage
                                defaultMessage="Saving project..."
                                id="gui.menuBar.savingToGoogleDrive"
                            />
                        </div>
                    )}
                    {this.props.googleDriveSaveStatus === 'saved' && (
                        <div className={styles.saveStatus}>
                            <FormattedMessage
                                defaultMessage="Project saved."
                                id="gui.menuBar.savedToGoogleDrive"
                            />
                        </div>
                    )}
                    {/* === Smalruby: End of google drive save status === */}
                    {/* === Smalruby: Start of improved auth_error UX === */}
                    {this.props.googleDriveFile &&
                        this.props.googleDriveFile.isGoogleDriveFile &&
                        this.props.projectChanged &&
                        this.props.googleDriveSaveDirectStatus !== 'saving' &&
                        this.props.googleDriveSaveDirectStatus !== 'saved' && (
                        <div className={styles.saveStatus}>
                            <Button
                                className={classNames(
                                    styles.saveDirectlyButton,
                                    {[styles.saveDirectlyButtonAuthError]:
                                        this.props.googleDriveSaveDirectStatus === 'auth_error'}
                                )}
                                title={this.props.googleDriveSaveDirectStatus === 'auth_error' ?
                                    this.props.intl.formatMessage({
                                        id: 'gui.menuBar.authExpired',
                                        defaultMessage: 'Authentication expired. Click to re-authenticate and save.'
                                    }) :
                                    null
                                }
                                onClick={this.handleSaveDirectlyToGoogleDrive}
                            >
                                {this.props.googleDriveSaveDirectStatus === 'auth_error' ? (
                                    <FormattedMessage
                                        defaultMessage="Re-authenticate & Save"
                                        id="gui.menuBar.reAuthAndSaveButton"
                                    />
                                ) : (
                                    <FormattedMessage
                                        defaultMessage="Save directly"
                                        id="gui.menuBar.saveDirectlyButton"
                                    />
                                )}
                            </Button>
                        </div>
                    )}
                    {/* === Smalruby: End of improved auth_error UX === */}
                    {/* === Smalruby: Start of google drive save status === */}
                    {this.props.googleDriveSaveDirectStatus === 'saving' && (
                        <div className={styles.saveStatus}>
                            <Spinner
                                className={styles.saveStatusSpinner}
                                level="info"
                                small
                            />
                            <FormattedMessage
                                defaultMessage="Saving project..."
                                id="gui.menuBar.savingToGoogleDrive"
                            />
                        </div>
                    )}
                    {this.props.googleDriveSaveDirectStatus === 'saved' && (
                        <div className={styles.saveStatus}>
                            <FormattedMessage
                                defaultMessage="Project saved."
                                id="gui.menuBar.savedToGoogleDrive"
                            />
                        </div>
                    )}
                    {/* === Smalruby: End of google drive save status === */}
                    {/* === Smalruby: Start of computer file save status === */}
                    {/* "Save directly" for the opened or saved computer file, like Google Drive (#3512) */}
                    <SB3Downloader>{(_, downloadProject) => (
                        <ComputerFileSaveStatus onSaveNow={downloadProject} />
                    )}</SB3Downloader>
                    {/* === Smalruby: End of computer file save status === */}
                    {/* === Smalruby: Start of koshien menu === */}
                    {this.props.aiSaveStatus === 'saving' && (
                        <div className={styles.saveStatus}>
                            <Spinner
                                className={styles.saveStatusSpinner}
                                level="info"
                                small
                            />
                            <FormattedMessage
                                defaultMessage="Saving AI..."
                                id="gui.menuBar.aiSaving"
                            />
                        </div>
                    )}
                    {this.props.aiSaveStatus === 'saved' && (
                        <div className={styles.saveStatus}>
                            <FormattedMessage
                                defaultMessage="AI saved."
                                id="gui.menuBar.aiSaved"
                            />
                        </div>
                    )}
                    {/* === Smalruby: End of koshien menu === */}

                    {menuOpts.canHaveSession ? (
                        this.props.username ? (
                            // ************ user is logged in ************
                            <React.Fragment>
                                {menuOpts.myStuffUrl ? (
                                    <a href={menuOpts.myStuffUrl}>
                                        <div
                                            className={classNames(
                                                styles.menuBarItem,
                                                styles.hoverable,
                                                styles.mystuffButton
                                            )}
                                        >
                                            <img
                                                className={styles.mystuffIcon}
                                                src={mystuffIcon}
                                            />
                                        </div>
                                    </a>
                                ) : null}

                                <AccountNav
                                    className={classNames(
                                        styles.menuBarItem,
                                        styles.hoverable,
                                        {[styles.active]: this.props.accountMenuOpen}
                                    )}

                                    isOpen={this.props.accountMenuOpen}
                                    isRtl={this.props.isRtl}

                                    menuBarMenuClassName={classNames(styles.menuBarMenu)}

                                    onClick={this.props.onClickAccount}
                                    onClose={this.props.onRequestCloseAccount}
                                    onLogOut={menuOpts.canLogout ? this.props.onLogOut : null}

                                    username={this.props.username}
                                    avatarBadge={this.props.avatarBadge}

                                    avatarUrl={menuOpts.avatarUrl}
                                    myStuffUrl={menuOpts.myStuffUrl}
                                    profileUrl={menuOpts.profileUrl}
                                    myClassesUrl={menuOpts.myClassesUrl}
                                    myClassUrl={menuOpts.myClassUrl}
                                    accountSettingsUrl={menuOpts.accountSettingsUrl}
                                />
                            </React.Fragment>
                        ) : (
                            // ********* user not logged in, but a session exists
                            // ********* so they can choose to log in
                            <React.Fragment>
                                {menuOpts.canRegister ? (
                                    <div
                                        className={classNames(
                                            styles.menuBarItem,
                                            styles.hoverable
                                        )}
                                        key="join"
                                        onClick={this.props.onOpenRegistration}
                                    >
                                        <FormattedMessage
                                            defaultMessage="Join Scratch"
                                            description="Link for creating a Scratch account"
                                            id="gui.menuBar.joinScratch"
                                        />
                                    </div>
                                ) : null}

                                {menuOpts.canLogin ? (
                                    <div
                                        className={classNames(
                                            styles.menuBarItem,
                                            styles.hoverable
                                        )}
                                        key="login"
                                        onMouseUp={this.props.onClickLogin}
                                        onClick={this.props.onClickLogin}
                                    >
                                        <FormattedMessage
                                            defaultMessage="Sign in"
                                            description="Link for signing in to your Scratch account"
                                            id="gui.menuBar.signIn"
                                        />
                                        <LoginDropdown
                                            className={classNames(styles.menuBarMenu)}
                                            isOpen={this.props.loginMenuOpen}
                                            isRtl={this.props.isRtl}
                                            renderLogin={this.props.renderLogin}
                                            onClose={this.props.onRequestCloseLogin}
                                        />
                                    </div>
                                ) : null}
                            </React.Fragment>
                        )
                    ) : (
                        // ******** no login session is available, so don't show login stuff
                        <React.Fragment>
                            {this.props.showComingSoon ? (
                                <React.Fragment>
                                    <MenuBarItemTooltip id="mystuff">
                                        <div
                                            className={classNames(
                                                styles.menuBarItem,
                                                styles.hoverable,
                                                styles.mystuffButton
                                            )}
                                        >
                                            <img
                                                className={styles.mystuffIcon}
                                                src={mystuffIcon}
                                            />
                                        </div>
                                    </MenuBarItemTooltip>
                                    <MenuBarItemTooltip
                                        id="account-nav"
                                        place={this.props.isRtl ? 'right' : 'left'}
                                    >
                                        <div
                                            className={classNames(
                                                styles.menuBarItem,
                                                styles.hoverable,
                                                styles.accountNavMenu
                                            )}
                                        >
                                            <img
                                                className={styles.profileIcon}
                                                src={profileIcon}
                                            />
                                            <span>
                                                {/* === Smalruby: Start of smalruby profile icon === */}
                                                {'smalruby-hatti'}
                                                {/* === Smalruby: End of smalruby profile icon === */}
                                            </span>
                                            <img
                                                className={styles.dropdownCaretIcon}
                                                src={dropdownCaret}
                                            />
                                        </div>
                                    </MenuBarItemTooltip>
                                </React.Fragment>
                            ) : []}
                        </React.Fragment>
                    )}
                </div>

                {/* === Smalruby: Start of classroom teacher menu === */}
                {/* Kept apart from the student "クラス" menu, at the right end just
                    left of "?" (#1299). */}
                {isClassroomConfigured() && (
                    <ClassroomTeacherIntl>
                        <ClassroomTeacherMenu
                            activeClassName={styles.active}
                            className={classNames(styles.menuBarItem, styles.hoverable, styles.teacherMenu)}
                            menuClassName={classNames(styles.menuBarMenu)}
                            place={this.props.isRtl ? 'right' : 'left'}
                        />
                    </ClassroomTeacherIntl>
                )}
                {/* === Smalruby: End of classroom teacher menu === */}
                {aboutButton}

                {/* === Smalruby: Start of google drive === */}
                {/* Google Drive Save Dialog */}
                <GoogleDriveSaveDialog
                    defaultFilename={this.props.projectFilename}
                    isVisible={this.props.googleDriveSaveDialogVisible}
                    locale={this.props.locale}
                    onCancel={this.props.onCancelGoogleDriveSave}
                    onSave={this.props.onSaveToGoogleDrive}
                />
                {/* === Smalruby: End of google drive === */}
                {/* === Smalruby: Start of menu item analytics === */}
                </MenuItemAnalyticsContext.Provider>
                {/* === Smalruby: End of menu item analytics === */}
            </Box>
        );
    }
}

MenuBar.propTypes = {
    aboutMenuOpen: PropTypes.bool,
    accountMenuOpen: PropTypes.bool,
    ariaLabel: PropTypes.string,
    ariaRole: PropTypes.string,
    authorId: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]),
    authorThumbnailUrl: PropTypes.string,
    authorUsername: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]),
    authorAvatarBadge: PropTypes.number,
    autoUpdateProject: PropTypes.func,
    canChangeLanguage: PropTypes.bool,
    canChangeColorMode: PropTypes.bool,
    canChangeTheme: PropTypes.bool,
    canCreateCopy: PropTypes.bool,
    canCreateNew: PropTypes.bool,
    canEditTitle: PropTypes.bool,
    canManageFiles: PropTypes.bool,
    canRemix: PropTypes.bool,
    canSave: PropTypes.bool,
    canShare: PropTypes.bool,
    className: PropTypes.string,
    confirmReadyToReplaceProject: PropTypes.func,
    currentLocale: PropTypes.string.isRequired,
    editMenuOpen: PropTypes.bool,
    enableCommunity: PropTypes.bool,
    // === Smalruby: Start of extension load tracking ===
    extensionLoadCounter: PropTypes.number,
    // === Smalruby: End of extension load tracking ===
    fileMenuOpen: PropTypes.bool,
    // === Smalruby: Start of smalruby menu props ===
    googleDriveFile: PropTypes.shape({
        fileId: PropTypes.string,
        fileName: PropTypes.string,
        folderId: PropTypes.string,
        isGoogleDriveFile: PropTypes.bool
    }),
    classroomAssignmentName: PropTypes.string, // === Smalruby: classroom button ===
    classroomClassName: PropTypes.string, // === Smalruby: classroom button ===
    classroomSeatNumber: PropTypes.number, // === Smalruby: classroom button ===
    classroomTeacherLoggedIn: PropTypes.bool, // === Smalruby: classroom teacher menu ===
    classroomUsed: PropTypes.bool, // === Smalruby: textbook layout ===
    googleDriveSaveDialogVisible: PropTypes.bool,
    googleDriveSaveDirectStatus: PropTypes.string,
    googleDriveSaveStatus: PropTypes.string,
    aiSaveStatus: PropTypes.string,
    computerFileSaveStatusShown: PropTypes.bool, // welcome tooltip (#3659)
    // === Smalruby: End of smalruby menu props ===
    intl: intlShape,
    // === Smalruby: Start of google drive ===
    isGoogleDriveFile: PropTypes.bool,
    // === Smalruby: End of google drive ===
    isRtl: PropTypes.bool,
    isShared: PropTypes.bool,
    isShowingProject: PropTypes.bool,
    isTotallyNormal: PropTypes.bool,
    isUpdating: PropTypes.bool,
    // === Smalruby: Start of koshien menu ===
    koshienMenuOpen: PropTypes.bool,
    // === Smalruby: End of koshien menu ===
    hasActiveMembership: PropTypes.bool,
    locale: PropTypes.string.isRequired,
    loginMenuOpen: PropTypes.bool,
    logo: PropTypes.string,
    // === Smalruby: Start of extension menus ===
    meshV2Domain: PropTypes.string,
    meshV2MenuOpen: PropTypes.bool,
    smalrubotS1MenuOpen: PropTypes.bool, // === Smalruby: smalrubot firmware menu ===
    // === Smalruby: Start of studuino mode menu ===
    studuinoMode: PropTypes.bool,
    studuinoLessonCourseId: PropTypes.string,
    studuinoSettings: PropTypes.object,
    onOpenStuduinoLessonGuard: PropTypes.func,
    onOpenStuduinoPortSettings: PropTypes.func,
    onOpenStuduinoSwitchDialog: PropTypes.func,
    // === Smalruby: End of studuino mode menu ===
    // === Smalruby: End of extension menus ===
    mode1920: PropTypes.bool,
    mode1990: PropTypes.bool,
    mode2020: PropTypes.bool,
    mode220022BC: PropTypes.bool,
    modeMenuOpen: PropTypes.bool,
    modeNow: PropTypes.bool,
    onClickAbout: PropTypes.oneOfType([
        PropTypes.func, // button mode: call this callback when the About button is clicked
        PropTypes.arrayOf( // menu mode: list of items in the About menu
            PropTypes.shape({
                // === Smalruby: Start of about menu ===
                title: PropTypes.node, // text for the menu item
                // === Smalruby: End of about menu ===
                onClick: PropTypes.func // call this callback when the menu item is clicked
            })
        )
    ]),
    onClickAccount: PropTypes.func,
    onClickEdit: PropTypes.func,
    onClickFile: PropTypes.func,
    // === Smalruby: Start of koshien menu ===
    onClickKoshien: PropTypes.func,
    // === Smalruby: End of koshien menu ===
    onClickLogin: PropTypes.func,
    onClickLogo: PropTypes.func,
    // === Smalruby: Start of smalruby menu props ===
    onOpenTipsLibrary: PropTypes.func,
    // === Smalruby: Start of lessons button ===
    onOpenLessonsLibrary: PropTypes.func,
    lessonModeActive: PropTypes.bool,
    // === Smalruby: End of lessons button ===
    onActivateRubyTab: PropTypes.func,
    onShowWelcomeModal: PropTypes.func, // === Smalruby: welcome tooltip ===
    onClickMeshV2: PropTypes.func,
    // === Smalruby: Start of mesh status popup ===
    onOpenMeshV2StatusPopup: PropTypes.func,
    // === Smalruby: End of mesh status popup ===
    onClickSmalrubotS1: PropTypes.func, // === Smalruby: smalrubot firmware menu ===
    // === Smalruby: End of smalruby menu props ===
    onClickMode: PropTypes.func,
    onClickNew: PropTypes.func,
    onClickRemix: PropTypes.func,
    onClickSave: PropTypes.func,
    onClickSaveAsCopy: PropTypes.func,
    onClickSettings: PropTypes.func,
    // === Smalruby: Start of extension load tracking ===
    onExtensionLoaded: PropTypes.func,
    // === Smalruby: End of extension load tracking ===
    onLogOut: PropTypes.func,
    onOpenRegistration: PropTypes.func,
    // === Smalruby: Start of menu bar modal actions ===
    onOpenBlockDisplayModal: PropTypes.func,
    onOpenConnectionModal: PropTypes.func,
    // === Smalruby: End of menu bar modal actions ===
    onOpenDebugModal: PropTypes.func,
    // === Smalruby: Start of koshien menu ===
    onOpenKoshienTestModal: PropTypes.func,
    onOpenKoshienSettingsModal: PropTypes.func,
    onShowKoshienGame: PropTypes.func,
    koshienGameAvailable: PropTypes.bool,
    // === Smalruby: End of koshien menu ===
    onProjectTelemetryEvent: PropTypes.func,
    onRequestCloseAbout: PropTypes.func,
    onRequestCloseAccount: PropTypes.func,
    onRequestCloseEdit: PropTypes.func,
    onRequestCloseFile: PropTypes.func,
    // === Smalruby: Start of koshien menu ===
    onRequestCloseKoshien: PropTypes.func,
    // === Smalruby: End of koshien menu ===
    onRequestCloseLogin: PropTypes.func,
    // === Smalruby: Start of extension menus ===
    onRequestCloseMeshV2: PropTypes.func,
    onRequestCloseSmalrubotS1: PropTypes.func, // === Smalruby: smalrubot firmware menu ===
    onOpenClassroomModal: PropTypes.func, // === Smalruby: classroom button ===
    onOpenPlayShare: PropTypes.func, // === Smalruby: play share menu ===
    playShareAvailable: PropTypes.bool, // === Smalruby: play share menu ===
    // === Smalruby: End of extension menus ===
    onRequestCloseMode: PropTypes.func,
    onRequestCloseSettings: PropTypes.func,
    onRequestOpenAbout: PropTypes.func,
    // === Smalruby: Start of google drive ===
    onCancelGoogleDriveSave: PropTypes.func,
    onSaveToGoogleDrive: PropTypes.func,
    // === Smalruby: End of google drive ===
    onSeeCommunity: PropTypes.func,
    onSetTimeTravelMode: PropTypes.func,
    onShare: PropTypes.func,
    onStartSelectingFileUpload: PropTypes.func,
    // === Smalruby: Start of smalruby menu props ===
    onStartSelectingGoogleDrive: PropTypes.func,
    onStartSavingToGoogleDrive: PropTypes.func,
    onSaveDirectlyToGoogleDrive: PropTypes.func,
    onSetAiSaveStatus: PropTypes.func,
    onSetMeshV2Domain: PropTypes.func,
    onShowConvertRubyToBlocksErrorAlert: PropTypes.func,
    onClearAiSaveStatus: PropTypes.func,
    onStartSelectingUrlLoad: PropTypes.func,
    // === Smalruby: End of smalruby menu props ===
    onToggleLoginOpen: PropTypes.func,
    platform: PropTypes.oneOf(Object.keys(PLATFORM)),
    // === Smalruby: Start of smalruby menu props ===
    projectFilename: PropTypes.string,
    projectChanged: PropTypes.bool,
    // === Smalruby: End of smalruby menu props ===
    projectTitle: PropTypes.string,
    renderLogin: PropTypes.func,
    // === Smalruby: Start of smalruby menu props ===
    sessionExists: PropTypes.bool,
    // === Smalruby: End of smalruby menu props ===
    settingsMenuOpen: PropTypes.bool,
    shouldSaveBeforeTransition: PropTypes.func,
    showComingSoon: PropTypes.bool,
    // === Smalruby: Start of ruby tab ===
    onUpdateRubyCodeErrors: PropTypes.func,
    updateRubyCodeTargetState: PropTypes.func,
    // === Smalruby: End of ruby tab ===
    username: PropTypes.string,
    avatarBadge: PropTypes.number,
    userOwnsProject: PropTypes.bool,

    accountMenuOptions: AccountMenuOptionsPropTypes,

    vm: PropTypes.instanceOf(VM).isRequired
};

MenuBar.defaultProps = {
    // === Smalruby: Start of replace Scratch logos with Smalruby logo ===
    logo: smalrubyLogo,
    // === Smalruby: End of replace Scratch logos with Smalruby logo ===
    onShare: () => {}
};

const mapStateToProps = (state, ownProps) => {
    const loadingState = state.scratchGui.projectState.loadingState;
    const user = state.session && state.session.session && state.session.session.user;
    const permissions = state.session && state.session.permissions;
    const sessionExists = state.session && typeof state.session.session !== 'undefined';

    return {
        aboutMenuOpen: aboutMenuOpen(state),
        accountMenuOpen: accountMenuOpen(state),
        currentLocale: state.locales.locale,
        fileMenuOpen: fileMenuOpen(state),
        editMenuOpen: editMenuOpen(state),
        // === Smalruby: Start of smalruby menu state ===
        koshienMenuOpen: koshienMenuOpen(state),
        koshienGameAvailable: isKoshienGameAvailable(state),
        meshV2Domain: state.scratchGui.meshV2 ? state.scratchGui.meshV2.domain : null,
        meshV2MenuOpen: meshV2MenuOpen(state),
        smalrubotS1MenuOpen: smalrubotS1MenuOpen(state), // === Smalruby: smalrubot firmware menu ===
        // === Smalruby: Start of studuino mode menu ===
        studuinoMode: isStuduinoMode(state),
        studuinoSettings: getStuduinoModeSettings(state),
        // A string, not the guard object, so the menu bar does not render again on every change
        studuinoLessonCourseId: (enterStuduinoGuard(state.scratchGui.lessonMode) || {}).courseId || null,
        // === Smalruby: End of studuino mode menu ===
        // === Smalruby: Start of classroom button ===
        classroomAssignmentName: state.scratchGui.classroom ? state.scratchGui.classroom.assignmentName : null,
        classroomClassName: state.scratchGui.classroom ? state.scratchGui.classroom.className : null,
        classroomSeatNumber: state.scratchGui.classroom ? state.scratchGui.classroom.seatNumber : null,
        classroomTeacherLoggedIn: state.scratchGui.classroom ? !!state.scratchGui.classroom.teacherLoggedIn : false,
        classroomUsed: state.scratchGui.textbookLayout ? !!state.scratchGui.textbookLayout.classroomUsed : false,
        // === Smalruby: End of classroom button ===
        playShareAvailable: Boolean(selectPlaySource(state)), // === Smalruby: play share menu ===
        extensionLoadCounter: state.scratchGui.koshienFile.extensionLoadCounter,
        aiSaveStatus: state.scratchGui.koshienFile.aiSaveStatus,
        googleDriveFile: state.scratchGui.googleDriveFile,
        isGoogleDriveFile: state.scratchGui.googleDriveFile.isGoogleDriveFile,
        // A boolean, not the save target, so the menu bar does not render again on every change (#3659)
        computerFileSaveStatusShown: isComputerFileSaveStatusShown(getSaveTarget(state)),
        // === Smalruby: End of smalruby menu state ===
        isRtl: state.locales.isRtl,
        isUpdating: getIsUpdating(loadingState),
        isShowingProject: getIsShowingProject(loadingState),
        locale: state.locales.locale,
        loginMenuOpen: loginMenuOpen(state),
        modeMenuOpen: modeMenuOpen(state),
        // === Smalruby: Start of smalruby menu state ===
        projectChanged: state.scratchGui.projectChanged,
        // === Smalruby: End of smalruby menu state ===
        projectTitle: state.scratchGui.projectTitle,
        // === Smalruby: Start of smalruby menu state ===
        sessionExists: sessionExists ?? false,
        // === Smalruby: End of smalruby menu state ===
        settingsMenuOpen: settingsMenuOpen(state),
        username: ownProps.username ?? (user ? user.username : null),
        avatarBadge: user ? user.membership_avatar_badge : null,
        userIsEducator: permissions && permissions.educator,
        vm: state.scratchGui.vm,
        mode220022BC: isTimeTravel220022BC(state),
        mode1920: isTimeTravel1920(state),
        mode1990: isTimeTravel1990(state),
        mode2020: isTimeTravel2020(state),
        modeNow: isTimeTravelNow(state),

        platform: state.scratchGui.platform.platform,

        userOwnsProject: ownProps.userOwnsProject ?? (
            ownProps.authorUsername && user && (ownProps.authorUsername === user.username)
        ),

        accountMenuOptions: ownProps.accountMenuOptions ?? {
            canHaveSession: sessionExists ?? false,

            canRegister: true,
            canLogin: true,
            canLogout: true,

            avatarUrl: user?.thumbnailUrl,
            myStuffUrl: '/mystuff/',
            profileUrl: user && `/users/${user.username}`,
            myClassesUrl: permissions?.educator ? '/educators/classes/' : null,
            myClassUrl: user && permissions?.student ? `/classes/${user.classroomId}/` : null,
            accountSettingsUrl: '/accounts/settings/'
        }
    };
};

const mapDispatchToProps = (dispatch, ownProps) => ({
    autoUpdateProject: () => dispatch(autoUpdateProject()),
    // === Smalruby: Start of help menu ===
    // onOpenTipsLibrary comes from MenuBarHOC (see containers/menu-bar-hoc.jsx).
    // === Smalruby: End of help menu ===
    onOpenDebugModal: () => dispatch(openDebugModal()),
    // === Smalruby: Start of menu bar modal actions ===
    onOpenConnectionModal: id => {
        dispatch(setConnectionModalExtensionId(id));
        dispatch(openConnectionModal());
    },
    onOpenBlockDisplayModal: () => dispatch(openBlockDisplayModal()),
    onOpenKoshienTestModal: () => dispatch(openKoshienTestModal()),
    onOpenKoshienSettingsModal: () => dispatch(openKoshienSettingsModal()),
    // === Smalruby: End of menu bar modal actions ===
    onClickAccount: () => dispatch(openAccountMenu()),
    onRequestCloseAccount: () => dispatch(closeAccountMenu()),
    // === Smalruby: Start of menu toggle ===
    onClickFile: () => dispatch(toggleFileMenu()),
    // === Smalruby: End of menu toggle ===
    onRequestCloseFile: () => dispatch(closeFileMenu()),
    // === Smalruby: Start of menu toggle ===
    onClickEdit: () => dispatch(toggleEditMenu()),
    // === Smalruby: End of menu toggle ===
    onRequestCloseEdit: () => dispatch(closeEditMenu()),
    // === Smalruby: Start of extension menus ===
    onClickKoshien: () => dispatch(openKoshienMenu()),
    onRequestCloseKoshien: () => dispatch(closeKoshienMenu()),
    onClickMeshV2: () => dispatch(openMeshV2Menu()),
    onRequestCloseMeshV2: () => dispatch(closeMeshV2Menu()),
    // === Smalruby: Start of mesh status popup ===
    onOpenMeshV2StatusPopup: () => {
        dispatch(closeMeshV2Menu());
        dispatch(openMeshV2StatusPopup());
    },
    // === Smalruby: End of mesh status popup ===
    // === Smalruby: Start of smalrubot firmware menu ===
    onClickSmalrubotS1: () => dispatch(openSmalrubotS1Menu()),
    onRequestCloseSmalrubotS1: () => dispatch(closeSmalrubotS1Menu()),
    // === Smalruby: End of smalrubot firmware menu ===
    // === Smalruby: Start of studuino mode menu ===
    onOpenStuduinoLessonGuard: guard => dispatch(openStuduinoLessonGuard(guard)),
    onOpenStuduinoPortSettings: () => dispatch(openStuduinoPortSettings()),
    onOpenStuduinoSwitchDialog: (toStuduino, blocks) => dispatch(openStuduinoSwitchDialog(toStuduino, blocks)),
    // === Smalruby: End of studuino mode menu ===
    // === Smalruby: Start of classroom button ===
    onOpenClassroomModal: () => dispatch(openClassroomModal()),
    onOpenPlayShare: () => dispatch(openPlayShareModal()), // === Smalruby: play share menu ===
    // === Smalruby: End of classroom button ===
    // === Smalruby: Start of welcome tooltip ===
    onShowWelcomeModal: () => dispatch(openWelcomeModal()),
    // === Smalruby: End of welcome tooltip ===
    // === Smalruby: End of extension menus ===
    onClickLogin: ownProps.onClickLogin ?? (() => dispatch(openLoginMenu())),
    onRequestCloseLogin: () => dispatch(closeLoginMenu()),
    onClickMode: () => dispatch(openModeMenu()),
    onRequestCloseMode: () => dispatch(closeModeMenu()),
    onRequestOpenAbout: () => dispatch(openAboutMenu()),
    onRequestCloseAbout: () => dispatch(closeAboutMenu()),
    // === Smalruby: Start of menu toggle ===
    onClickSettings: () => dispatch(toggleSettingsMenu()),
    // === Smalruby: End of menu toggle ===
    onRequestCloseSettings: () => dispatch(closeSettingsMenu()),
    // === Smalruby: Start of google drive ===
    onClickNew: needSave => {
        dispatch(requestNewProject(needSave));
        dispatch(clearGoogleDriveFile());
    },
    // === Smalruby: End of google drive ===
    onClickRemix: () => dispatch(remixProject()),
    onClickSave: () => dispatch(manualUpdateProject()),
    onClickSaveAsCopy: () => dispatch(saveProjectAsCopy()),
    // === Smalruby: Start of smalruby menu dispatch ===
    onExtensionLoaded: () => dispatch(incrementExtensionLoad()),
    onShowKoshienGame: () => dispatch(showKoshienGame()),
    onSetMeshV2Domain: domain => dispatch(setMeshV2Domain(domain)),
    onSetAiSaveStatus: status => dispatch(setAiSaveStatus(status)),
    onClearAiSaveStatus: () => dispatch(clearAiSaveStatus()),
    // === Smalruby: End of smalruby menu dispatch ===
    onSeeCommunity: ownProps.onSeeCommunity ?? (() => dispatch(setPlayer(true))),
    onSetTimeTravelMode: mode => dispatch(setTimeTravel(mode)),
    // === Smalruby: Start of smalruby menu dispatch ===
    updateRubyCodeTargetState: target => dispatch(updateRubyCodeTarget(target)),
    onStartSelectingUrlLoad: () => dispatch(openUrlLoaderModal()),
    onActivateRubyTab: () => dispatch(activateTab(RUBY_TAB_INDEX)),
    onShowConvertRubyToBlocksErrorAlert: () => showAlertWithTimeout(dispatch, 'convertRubyToBlocksError'),
    onUpdateRubyCodeErrors: errors => dispatch(updateRubyCodeErrors(errors))
    // === Smalruby: End of smalruby menu dispatch ===
});

export default compose(
    injectIntl,
    MenuBarHOC,
    // === Smalruby: Start of google drive ===
    GoogleDriveLoaderHOC,
    GoogleDriveSaverHOC,
    // === Smalruby: End of google drive ===
    connect(
        mapStateToProps,
        mapDispatchToProps
    )
)(MenuBar);
