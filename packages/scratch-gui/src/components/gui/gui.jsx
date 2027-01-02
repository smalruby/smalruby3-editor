import classNames from 'classnames';
import omit from 'lodash.omit';
import PropTypes from 'prop-types';
import React, {useEffect, useCallback} from 'react';
import {defineMessages, FormattedMessage, useIntl} from 'react-intl';
import {connect} from 'react-redux';
import MediaQuery from 'react-responsive';
import {Tab, Tabs, TabList, TabPanel} from 'react-tabs';
import tabStyles from 'react-tabs/style/react-tabs.css';
import VM from '@smalruby/scratch-vm';
import Renderer from '@smalruby/scratch-render';

import Blocks from '../../containers/blocks.jsx';
import CostumeTab from '../../containers/costume-tab.jsx';
import TargetPane from '../../containers/target-pane.jsx';
import SoundTab from '../../containers/sound-tab.jsx';
import StageWrapper from '../../containers/stage-wrapper.jsx';
import Loader from '../loader/loader.jsx';
import Box from '../box/box.jsx';
import MenuBar from '../menu-bar/menu-bar.jsx';
import CostumeLibrary from '../../containers/costume-library.jsx';
import BackdropLibrary from '../../containers/backdrop-library.jsx';
import Watermark from '../../containers/watermark.jsx';

import Backpack from '../../containers/backpack.jsx';
import ExtensionsButton from '../extension-button/extension-button.jsx';
// === Smalruby: Start of DNCL mode notice ===
import DnclModeNotice from '../dncl-mode-notice/dncl-mode-notice.jsx';
// === Smalruby: End of DNCL mode notice ===
// === Smalruby: Start of genai concierge ===
import GenaiConcierge from '../../containers/genai-concierge.jsx';
// === Smalruby: End of genai concierge ===
import WebGlModal from '../../containers/webgl-modal.jsx';
import TipsLibrary from '../../containers/tips-library.jsx';
import Cards from '../../containers/cards.jsx';
// === Smalruby: Start of lesson mode ===
import LessonMode from '../../containers/lesson-mode.jsx';
import LessonAnswer from '../../containers/lesson-answer.jsx';
import {useIsLessonProgramShown} from '../../lib/lessons/answer-problems/lesson-program.js';
import LessonAnalytics from '../../containers/lesson-analytics.jsx';
import LessonProgressSync from '../../containers/lesson-progress-sync.jsx';
import LessonUrlOpener from '../../containers/lesson-url-opener.jsx';
// === Smalruby: End of lesson mode ===
// === Smalruby: Start of lessons library ===
import LessonsLibrary from '../../containers/lessons-library.jsx';
// === Smalruby: End of lessons library ===
import Alerts from '../../containers/alerts.jsx';
import DragLayer from '../../containers/drag-layer.jsx';
import ConnectionModal from '../../containers/connection-modal.jsx';
import TelemetryModal from '../telemetry-modal/telemetry-modal.jsx';
// === Smalruby: Start of block display modal ===
import BlockDisplayModal from '../../containers/block-display-modal.jsx';
// === Smalruby: End of block display modal ===
// === Smalruby: Start of smalrubot firmware modal ===
import SmalrubotFirmwareModal from '../../containers/smalrubot-firmware-modal.jsx';
// === Smalruby: End of smalrubot firmware modal ===
// === Smalruby: Start of classroom modal ===
import ClassroomModal from '../../containers/classroom-modal.jsx';
import ClassroomKickRequestWatcher from '../../containers/classroom-kick-request-watcher.jsx';
import ClassroomLeaveWatcher from '../../containers/classroom-leave-watcher.jsx';
import ClassroomWelcomeBackAutoOpen from '../../containers/classroom-welcome-back-auto-open.jsx';
import ClassroomTeacherKickAlerts from '../../containers/classroom-teacher-kick-alerts.jsx';
import ClassroomTeacherPanel from '../../containers/classroom-teacher-panel.jsx';
import PlayShareModal from '../../containers/play-share-modal.jsx';
import ClassroomPeerPanel from '../../containers/classroom-peer-panel.jsx';
import ClassroomSubmitReminder from '../../containers/classroom-submit-reminder.jsx';
import ClassroomTeacherModalHost from '../../containers/classroom-teacher-modal-host.jsx';
import ClassroomTeacherWorkBar from '../../containers/classroom-teacher-work-bar.jsx';
import ClassroomTeacherIntl from '../../containers/classroom-teacher-intl.jsx';
// === Smalruby: End of classroom modal ===
// === Smalruby: Start of bug report modal ===
import BugReportModal from '../../containers/bug-report-modal.jsx';
import {isBugReportConfigured} from '../../lib/bug-report-api.js';
// === Smalruby: End of bug report modal ===
// === Smalruby: Start of meshV2 classroom binding ===
import MeshV2ClassroomBinding from '../../lib/mesh-v2-classroom-binding.jsx';
import ClassroomMeshConnectPrompt from '../../containers/classroom-mesh-connect-prompt.jsx';
import MeshBoostContext from '../../containers/mesh-boost-context.jsx';
// === Smalruby: End of meshV2 classroom binding ===

// === Smalruby: Start of mesh status popup ===
import MeshStatusPopup from '../../containers/mesh-status-popup.jsx';
// === Smalruby: End of mesh status popup ===
// === Smalruby: Start of lesson goal watcher ===
import LessonGoalWatcher from '../../containers/lesson-goal-watcher.jsx';
// === Smalruby: End of lesson goal watcher ===
// === Smalruby: Start of backpack contents watcher ===
import BackpackContentsWatcher from '../../containers/backpack-contents-watcher.jsx';
// === Smalruby: End of backpack contents watcher ===
// === Smalruby: Start of reset all dialog ===
import ResetAllDialog from '../../containers/reset-all-dialog.jsx';
// === Smalruby: End of reset all dialog ===
// === Smalruby: Start of studuino practice board ===
import StuduinoPracticeBoard from '../../containers/studuino-practice-board.jsx';
// === Smalruby: End of studuino practice board ===
// === Smalruby: Start of save target ===
import SaveTargetSync from '../../containers/save-target-sync.jsx';
import ComputerFileAutoSave from '../../containers/computer-file-auto-save.jsx';
import ComputerFilePrompts from '../../containers/computer-file-prompts.jsx';
// === Smalruby: End of save target ===
// === Smalruby: Start of confirm dialog ===
import ConfirmDialogHost from '../../containers/confirm-dialog-host.jsx';
// === Smalruby: End of confirm dialog ===
// === Smalruby: Start of google admin policy notice ===
import GoogleAdminPolicyNotice from '../../containers/google-admin-policy-notice.jsx';
// === Smalruby: End of google admin policy notice ===
// === Smalruby: Start of japanese mode project mark ===
import DnclProjectModeSync from '../../containers/dncl-project-mode-sync.jsx';
// === Smalruby: End of japanese mode project mark ===
// === Smalruby: Start of studuino mode ===
import StuduinoModeSync from '../../containers/studuino-mode-sync.jsx';
import StuduinoPortSettingsModal from '../../containers/studuino-port-settings-modal.jsx';
import StuduinoModeSwitchDialog from '../../containers/studuino-mode-switch-dialog.jsx';
import StuduinoUnusableBlocks from '../../containers/studuino-unusable-blocks.jsx';
import StuduinoWriteModal from '../../containers/studuino-write-modal.jsx';
import StuduinoJapaneseGuard from '../../containers/studuino-japanese-guard.jsx';
import StuduinoLessonGuard from '../../containers/studuino-lesson-guard.jsx';
// === Smalruby: End of studuino mode ===
// === Smalruby: Start of block activity diagram ===
import BlockActivityDiagram from '../../containers/block-activity-diagram.jsx';
// === Smalruby: End of block activity diagram ===
// === Smalruby: Start of welcome modal ===
import WelcomeModalHOC from '../../containers/welcome-modal-hoc.jsx';
// === Smalruby: End of welcome modal ===
// === Smalruby: Start of url loader ===
import URLLoaderModal from '../url-loader-modal/url-loader-modal.jsx';
// === Smalruby: End of url loader ===
// === Smalruby: Start of koshien ===
import KoshienTestModal from '../koshien-test-modal/koshien-test-modal.jsx';
import KoshienSettingsModal from '../koshien-settings-modal/koshien-settings-modal.jsx';
import KoshienMockPanel from '../../containers/koshien-mock-panel.jsx';
// === Smalruby: End of koshien ===
// === Smalruby: Start of version update notification slot ===
import {UpdateNotificationSlot} from '../update-notification/update-notification.jsx';
// === Smalruby: End of version update notification slot ===
// === Smalruby: Start of ruby tab ===
import RubyTab from '../../containers/ruby-tab.jsx';
// === Smalruby: End of ruby tab ===

// === Smalruby: Start of iPad portrait narrow desktop stage size ===
import layout, {STAGE_DISPLAY_SIZES, STAGE_SIZE_MODES} from '../../lib/layout-constants';
// === Smalruby: End of iPad portrait narrow desktop stage size ===
import {resolveStageSize} from '../../lib/screen-utils';
import {colorModeMap} from '../../lib/settings/color-mode/index.js';
import {DEFAULT_THEME, themeMap} from '../../lib/settings/theme/index.js';
import {AccountMenuOptionsPropTypes} from '../../lib/account-menu-options';

import styles from './gui.css';
import codeIcon from './icon--code.svg';
import costumesIcon from './icon--costumes.svg';
import soundsIcon from './icon--sounds.svg';
// === Smalruby: Start of ruby tab ===
import rubyIcon from './icon--ruby.svg';
import japaneseIcon from './icon--japanese.svg';
import languageTabStyles from './language-tabs.css';
import {JAPANESE_TAB_INDEX, RUBY_TAB_INDEX} from '../../reducers/editor-tab';
// === Smalruby: End of ruby tab ===
import DebugModal from '../debug-modal/debug-modal.jsx';
import {setPlatform} from '../../reducers/platform.js';
import {setTheme} from '../../reducers/settings.js';
import {PLATFORM} from '../../lib/platform.js';
import {ModalFocusProvider} from '../../contexts/modal-focus-context.jsx';

// === Smalruby: Start of Japanese right column ===
import JapaneseRightColumn from '../japanese-right-column/japanese-right-column.jsx';
// === Smalruby: End of Japanese right column ===
// === Smalruby: Start of studuino practice board in the right column ===
import StuduinoRightColumn from '../studuino-right-column/studuino-right-column.jsx';
// === Smalruby: End of studuino practice board in the right column ===
// === Smalruby: Start of koshien practice game in the right column ===
import KoshienRightColumn from '../koshien-right-column/koshien-right-column.jsx';
// === Smalruby: End of koshien practice game in the right column ===
// === Smalruby: Start of release button focus ===
import {releaseButtonFocus} from '../../lib/release-button-focus.js';
// === Smalruby: End of release button focus ===
// === Smalruby: Start of feedback link confirm ===
import {openFeedbackFormAfterConfirm} from '../../lib/feedback-confirm.js';
// === Smalruby: End of feedback link confirm ===

// === Smalruby: Start of Japanese tab ===
const japaneseTabMessages = defineMessages({
    title: {
        id: 'gui.smalruby3.gui.japaneseTabTitle',
        description: 'Tooltip of the Japanese tab',
        defaultMessage: 'Write the program in Japanese (the notation of the common test)'
    },
    lockedInLesson: {
        id: 'gui.smalruby3.gui.japaneseTabLockedInLesson',
        description: 'Tooltip of the Japanese tab when the lesson does not allow Japanese',
        defaultMessage: 'You cannot use the Japanese tab in this lesson'
    },
    lockedInStuduinoMode: {
        id: 'gui.smalruby3.gui.japaneseTabLockedInStuduinoMode',
        description: 'Tooltip of the Japanese tab in the Studuino mode (write and run), which does not use Japanese',
        defaultMessage: 'You cannot use the Japanese tab with "Write and run"'
    }
});
// === Smalruby: End of Japanese tab ===

// === Smalruby: Start of about menu ===
const aboutMenuMessages = defineMessages({
    aboutSmalruby: {
        id: 'gui.menuBar.aboutSmalruby',
        defaultMessage: 'About Smalruby',
        description: 'Menu item that opens the Smalruby introduction page (/about.html)'
    },
    showWelcomeAgain: {
        id: 'gui.menuBar.showWelcomeAgain',
        defaultMessage: 'Show welcome again',
        description: 'Menu item that re-opens the first-visit welcome modal'
    },
    reportBug: {
        id: 'gui.menuBar.reportBug',
        defaultMessage: 'Report a bug',
        description: 'Menu item in the "?" menu that opens the bug report window'
    },
    // === Smalruby: Start of textbook layout ===
    privacyPolicy: {
        id: 'gui.smalruby3.gui.privacyPolicy',
        defaultMessage: 'Privacy Policy',
        description: 'Link to privacy policy'
    },
    feedback: {
        id: 'gui.smalruby3.gui.feedback',
        defaultMessage: 'Send feedback',
        description: 'Link to send feedback'
    }
    // === Smalruby: End of textbook layout ===
});
// === Smalruby: End of about menu ===

const ariaMessages = defineMessages({
    menuBar: {
        id: 'gui.aria.menuBar',
        defaultMessage: 'Menu topbar',
        description: 'ARIA label for the top menu bar'
    },
    editor: {
        id: 'gui.aria.editor',
        defaultMessage: 'Editor',
        description: 'ARIA label for the main editor area'
    },
    tabList: {
        id: 'gui.aria.tabList',
        defaultMessage: 'Tab list',
        description: 'ARIA label for the editor tab list'
    },
    codePanel: {
        id: 'gui.aria.codePanel',
        defaultMessage: 'Code editor panel',
        description: 'ARIA label for the code editor panel'
    },
    costumesPanel: {
        id: 'gui.aria.costumesPanel',
        defaultMessage: 'Costumes editor panel',
        description: 'ARIA label for the costumes editor panel'
    },
    backdropsPanel: {
        id: 'gui.aria.backdropsPanel',
        defaultMessage: 'Backdrops editor panel',
        description: 'ARIA label for the backdrops editor panel'
    },
    soundsPanel: {
        id: 'gui.aria.soundsPanel',
        defaultMessage: 'Sounds editor panel',
        description: 'ARIA label for the sounds editor panel'
    },
    backpack: {
        id: 'gui.aria.backpack',
        defaultMessage: 'Backpack',
        description: 'ARIA label for the backpack'
    },
    stageAndTarget: {
        id: 'gui.aria.stageAndTarget',
        defaultMessage: 'Stage and target',
        description: 'ARIA label for stage and target area'
    },
    stage: {
        id: 'gui.aria.stage',
        defaultMessage: 'Stage',
        description: 'ARIA label for the stage'
    },
    targetPane: {
        id: 'gui.aria.targetPane',
        defaultMessage: 'Target pane',
        description: 'ARIA label for the target pane'
    }
});

// Cache this value to only retrieve it once the first time.
// Assume that it doesn't change for a session.
let isRendererSupported = null;

const GUIComponent = props => {
    const intl = useIntl();
    // === Smalruby: Start of lesson mode ===
    const answersInRightColumn = useIsLessonProgramShown();
    // === Smalruby: End of lesson mode ===
    const {
        accountMenuOptions,
        accountNavOpen,
        activeTabIndex,
        alertsVisible,
        authorId,
        authorThumbnailUrl,
        authorUsername,
        authorAvatarBadge,
        basePath,
        backdropLibraryVisible,
        backpackConfigured,
        backpackHost,
        backpackVisible,
        handyFeatures, // === Smalruby: textbook layout ===
        // === Smalruby: Start of block display modal ===
        blockDisplayModalVisible,
        // === Smalruby: End of block display modal ===
        // === Smalruby: Start of smalrubot firmware modal ===
        smalrubotFirmwareModalVisible,
        // === Smalruby: End of smalrubot firmware modal ===
        // === Smalruby: Start of classroom modal ===
        classroomModalVisible,
        teacherModalVisible,
        teacherWorkBarVisible,
        // === Smalruby: End of classroom modal ===
        blocksId,
        blocksTabVisible,
        dnclMode, // === Smalruby: DNCL block filtering ===
        // === Smalruby: Start of lesson mode ===
        lessonTaskBarVisible,
        // === Smalruby: End of lesson mode ===
        // === Smalruby: Start of studuino mode extension button ===
        studuinoMode,
        // === Smalruby: End of studuino mode extension button ===
        cardsVisible,
        canChangeLanguage,
        canChangeColorMode,
        canChangeTheme,
        canCreateNew,
        canEditTitle,
        canManageFiles,
        canRemix,
        canSave,
        canCreateCopy,
        canShare,
        canUseCloud,
        children,
        connectionModalVisible,
        costumeLibraryVisible,
        costumesTabVisible,
        debugModalVisible,
        onDebugModalClose,
        onTutorialSelect,
        enableCommunity,
        hasActiveMembership,
        isCreating,
        isFetchingUserData,
        isFullScreen,
        isPlayerOnly,
        isRtl,
        isShared,
        isTelemetryEnabled,
        isTotallyNormal,
        // === Smalruby: Start of koshien ===
        koshienTestModalVisible,
        koshienSettingsModalVisible,
        // === Smalruby: End of koshien ===
        loading,
        logo,
        manuallySaveThumbnails,
        onSetManualThumbnail,
        onSetManualThumbnailButtonClick,
        menuBarHidden,
        renderLogin,
        onClickAbout,
        // === Smalruby: Start of welcome modal ===
        onShowWelcomeModal,
        // === Smalruby: End of welcome modal ===
        onClickAccountNav,
        onCloseAccountNav,
        onLogOut,
        onClickLogin,
        onOpenRegistration,
        onToggleLoginOpen,
        onActivateCostumesTab,
        // === Smalruby: Start of ruby tab ===
        onActivateRubyTab,
        // === Smalruby: End of ruby tab ===
        onActivateSoundsTab,
        onActivateTab,
        onClickLogo,
        onExtensionButtonClick,
        onNewSpriteClick,
        onNewLibraryCostumeClick,
        onNewLibraryBackdropClick,
        onProjectTelemetryEvent,
        onRequestCloseBackdropLibrary,
        onRequestCloseCostumeLibrary,
        onRequestCloseDebugModal,
        // === Smalruby: Start of koshien ===
        onRequestCloseKoshienTestModal,
        onRequestCloseKoshienSettingsModal,
        // === Smalruby: End of koshien ===
        onRequestCloseTelemetryModal,
        // === Smalruby: Start of tips library close ===
        onRequestCloseTipsLibrary,
        // === Smalruby: End of tips library close ===
        // === Smalruby: Start of url loader ===
        onRequestCloseUrlLoaderModal,
        // === Smalruby: End of url loader ===
        onSeeCommunity,
        onShare,
        onShowPrivacyPolicy,
        onStartSelectingFileUpload,
        // === Smalruby: Start of url loader ===
        onStartSelectingUrlLoad,
        // === Smalruby: End of url loader ===
        onTelemetryModalCancel,
        onTelemetryModalOptIn,
        onTelemetryModalOptOut,
        onUpdateProjectThumbnail,
        // === Smalruby: Start of url loader ===
        onUrlLoaderSubmit,
        urlLoaderLoading, // === Smalruby: url loader loading state (#972) ===
        // === Smalruby: End of url loader ===
        // === Smalruby: Start of Redux action props prevention ===
        // When adding new Redux actions in mapDispatchToProps that start with "on",
        // add them here to prevent React warnings about unknown event handler props
        // being spread onto DOM elements via {...componentProps}
        onUpdateDynamicAssets,
        onSetPlatform,
        onSetTheme,
        onOpenClassroomModal,
        onOpenBugReportModal, // === Smalruby: bug report modal ===
        onRequestExitDnclMode,
        // === Smalruby: End of Redux action props prevention ===
        // === Smalruby: Start of ruby tab ===
        rubyTabVisible,
        japaneseTabActive,
        japaneseTabAvailable,
        japaneseTabLocked,
        // === Smalruby: End of ruby tab ===
        showComingSoon,
        showNewFeatureCallouts,
        soundsTabVisible,
        stageSizeMode,
        targetIsStage,
        telemetryModalVisible,
        colorMode,
        theme,
        tipsLibraryVisible,
        // === Smalruby: Start of url loader ===
        urlLoaderModalVisible,
        // === Smalruby: End of url loader ===
        useExternalPeripheralList,
        username,
        userOwnsProject,
        hideTutorialProjects,
        vm,
        ...componentProps
    } = omit(props, 'dispatch', 'setPlatform');
    if (children) {
        return <Box {...componentProps}>{children}</Box>;
    }

    useEffect(() => {
        if (props.platform) {
            // TODO: This uses the imported `setPlatform` directly,
            // but it should probably use the dispatched version from props.
            setPlatform(props.platform);
        }
    }, [props.platform]);

    useEffect(() => {
        if (
            !isFetchingUserData &&
            !themeMap[theme]?.isAvailable?.({hasActiveMembership})
        ) {
            // If the preferred theme is not available, fall back to default.
            // TODO: It would be cleaner to do this on redux init.
            props.setTheme(DEFAULT_THEME);
        }
    }, [theme, hasActiveMembership, props.setTheme]);

    const tabClassNames = {
        tabs: styles.tabs,
        tab: classNames(tabStyles.reactTabsTab, styles.tab),
        tabList: classNames(tabStyles.reactTabsTabList, styles.tabList),
        tabPanel: classNames(tabStyles.reactTabsTabPanel, styles.tabPanel),
        tabPanelSelected: classNames(tabStyles.reactTabsTabPanelSelected, styles.isSelected),
        tabSelected: classNames(tabStyles.reactTabsTabSelected, styles.isSelected)
    };

    const onCloseDebugModal = useCallback(() => {
        if (onDebugModalClose) {
            onDebugModalClose();
        }
        onRequestCloseDebugModal();
    }, [onDebugModalClose, onRequestCloseDebugModal]);

    // === Smalruby: Start of bug report modal ===
    const handleBugReportClick = useCallback(e => {
        e.preventDefault();
        if (onOpenBugReportModal) {
            onOpenBugReportModal();
        }
    }, [onOpenBugReportModal]);
    // === Smalruby: End of bug report modal ===

    if (isRendererSupported === null) {
        isRendererSupported = Renderer.isSupported();
    }

    return (<MediaQuery minWidth={layout.fullSizeMinWidth}>{isFullSize => (
        // === Smalruby: Start of iPad portrait narrow desktop stage size ===
        // 744〜1023px (iPad mini portrait / iPad portrait など) の narrow desktop
        // では、480px / 408px / 360px の stage を維持すると viewport に収まらない
        // ため、stage を 240x180 (small) に強制する。
        <MediaQuery maxWidth={1023} minWidth={744}>{isNarrowDesktop => {
            const baseStageSize = resolveStageSize(stageSizeMode, isFullSize);
            const stageSize = isNarrowDesktop ? STAGE_DISPLAY_SIZES.small : baseStageSize;
            // === Smalruby: End of iPad portrait narrow desktop stage size ===
            const boxStyles = classNames(styles.bodyWrapper, {
                [styles.bodyWrapperWithoutMenuBar]: menuBarHidden,
                // === Smalruby: Start of lesson mode ===
                [styles.bodyWrapperWithLessonTaskBar]: lessonTaskBarVisible,
                // === Smalruby: End of lesson mode ===
                // === Smalruby: Start of classroom teacher work bar ===
                [styles.bodyWrapperWithTeacherWorkBar]: teacherWorkBarVisible
                // === Smalruby: End of classroom teacher work bar ===
            });

        return isPlayerOnly ? (
            <StageWrapper
                isFullScreen={isFullScreen}
                isRendererSupported={isRendererSupported}
                isRtl={isRtl}
                loading={loading}
                stageSize={STAGE_SIZE_MODES.large}
                vm={vm}
            >
                {alertsVisible ? (
                    <Alerts className={styles.alertsContainer} />
                ) : null}
                {/* === Smalruby: Start of url loader === */}
                {urlLoaderModalVisible ? (
                    <URLLoaderModal
                        loading={urlLoaderLoading} // === Smalruby: url loader loading state (#972) ===
                        onRequestClose={onRequestCloseUrlLoaderModal}
                        onLoadUrl={onUrlLoaderSubmit}
                    />
                ) : null}
                {/* === Smalruby: End of url loader === */}
                {/* === Smalruby: Start of koshien === */}
                {koshienTestModalVisible ? (
                    <KoshienTestModal
                        onRequestClose={onRequestCloseKoshienTestModal}
                    />
                ) : null}
                {koshienSettingsModalVisible ? (
                    <KoshienSettingsModal
                        vm={vm}
                        onRequestClose={onRequestCloseKoshienSettingsModal}
                    />
                ) : null}
                {/* === Smalruby: End of koshien === */}
                {/* === Smalruby: Start of mesh status popup === */}
                <MeshStatusPopup />
                {/* === Smalruby: End of mesh status popup === */}
            </StageWrapper>
        ) : (
            <ModalFocusProvider>
                <Box
                    className={styles.pageWrapper}
                    dir={isRtl ? 'rtl' : 'ltr'}
                    {...componentProps}
                >
                    {telemetryModalVisible ? (
                        <TelemetryModal
                            isRtl={isRtl}
                            isTelemetryEnabled={isTelemetryEnabled}
                            onCancel={onTelemetryModalCancel}
                            onOptIn={onTelemetryModalOptIn}
                            onOptOut={onTelemetryModalOptOut}
                            onRequestClose={onRequestCloseTelemetryModal}
                            onShowPrivacyPolicy={onShowPrivacyPolicy}
                        />
                    ) : null}
                    {/* === Smalruby: Start of url loader === */}
                    {urlLoaderModalVisible ? (
                        <URLLoaderModal
                            loading={urlLoaderLoading} // === Smalruby: url loader loading state (#972) ===
                            onRequestClose={onRequestCloseUrlLoaderModal}
                            onLoadUrl={onUrlLoaderSubmit}
                        />
                    ) : null}
                    {/* === Smalruby: End of url loader === */}
                    {/* === Smalruby: Start of koshien === */}
                    {koshienTestModalVisible ? (
                        <KoshienTestModal
                            onRequestClose={onRequestCloseKoshienTestModal}
                        />
                    ) : null}
                    {koshienSettingsModalVisible ? (
                        <KoshienSettingsModal
                            vm={vm}
                            onRequestClose={onRequestCloseKoshienSettingsModal}
                        />
                    ) : null}
                    <KoshienMockPanel vm={vm} />
                    {/* === Smalruby: End of koshien === */}
                    {loading ? (
                        <Loader />
                    ) : null}
                    {isCreating ? (
                        <Loader messageId="gui.loader.creating" />
                    ) : null}
                    {isRendererSupported ? null : (
                        <WebGlModal isRtl={isRtl} />
                    )}
                    {tipsLibraryVisible ? (
                        <TipsLibrary
                            hideTutorialProjects={hideTutorialProjects}
                            onTutorialSelect={onTutorialSelect}
                            // === Smalruby: Start of tips library close ===
                            onRequestClose={onRequestCloseTipsLibrary}
                            // === Smalruby: End of tips library close ===
                        />
                    ) : null}
                    {cardsVisible ? (
                        <Cards />
                    ) : null}
                    {alertsVisible ? (
                        <Alerts className={styles.alertsContainer} />
                    ) : null}
                    {connectionModalVisible ? (
                        <ConnectionModal
                            useExternalPeripheralList={useExternalPeripheralList}
                            vm={vm}
                        />
                    ) : null}
                    {costumeLibraryVisible ? (
                        <CostumeLibrary
                            vm={vm}
                            onRequestClose={onRequestCloseCostumeLibrary}
                        />
                    ) : null}
                    {<DebugModal
                        isOpen={debugModalVisible}
                        onClose={onCloseDebugModal}
                    />}
                    {backdropLibraryVisible ? (
                        <BackdropLibrary
                            vm={vm}
                            onRequestClose={onRequestCloseBackdropLibrary}
                        />
                    ) : null}
                    {/* === Smalruby: Start of block display modal === */}
                    {blockDisplayModalVisible ? (
                        <BlockDisplayModal />
                    ) : null}
                    {/* === Smalruby: End of block display modal === */}
                    {/* === Smalruby: Start of smalrubot firmware modal === */}
                    {smalrubotFirmwareModalVisible ? (
                        <SmalrubotFirmwareModal />
                    ) : null}
                    {/* === Smalruby: Start of classroom modal === */}
                    {classroomModalVisible ? <ClassroomModal /> : (
                        <>
                            <ClassroomKickRequestWatcher />
                            <ClassroomWelcomeBackAutoOpen />
                        </>
                    )}
                    {/* 先生の画面は ja-Hira でも漢字で出す（ClassroomTeacherIntl）。生徒の画面は包まない */}
                    <ClassroomTeacherIntl>
                        <ClassroomTeacherKickAlerts />
                        <ClassroomTeacherPanel />
                    </ClassroomTeacherIntl>
                    <ClassroomPeerPanel />
                    {/* 「ファイル」メニューの「作品をスマホで見せる…」の窓（開いているときだけ描く） */}
                    <PlayShareModal />
                    <ClassroomSubmitReminder />
                    <ClassroomLeaveWatcher />
                    {/* 開いたあとは隠して残す（作品を開いて戻ったとき、元の画面と採点の下書きを残す） */}
                    <ClassroomTeacherIntl>
                        <ClassroomTeacherModalHost />
                    </ClassroomTeacherIntl>
                    {/* === Smalruby: End of classroom modal === */}
                    {/* === Smalruby: Start of bug report modal === */}
                    {isBugReportConfigured() ? <BugReportModal /> : null}
                    {/* === Smalruby: End of bug report modal === */}
                    {/* === Smalruby: Start of meshV2 classroom binding === */}
                    <MeshV2ClassroomBinding />
                    <ClassroomMeshConnectPrompt />
                    <MeshBoostContext />
                    {/* === Smalruby: End of meshV2 classroom binding === */}
                    {/* === Smalruby: Start of mesh status popup === */}
                    <MeshStatusPopup />
                    {/* === Smalruby: End of mesh status popup === */}
                    {/* === Smalruby: Start of lesson goal watcher === */}
                    <LessonGoalWatcher />
                    {/* === Smalruby: End of lesson goal watcher === */}
                    {/* === Smalruby: Start of backpack contents watcher === */}
                    <BackpackContentsWatcher />
                    {/* === Smalruby: End of backpack contents watcher === */}
                    {/* === Smalruby: Start of reset all dialog === */}
                    {/* 「すべての設定と記録をリセット」の確かめの画面（開いているときだけ描く） */}
                    <ResetAllDialog />
                    {/* === Smalruby: End of reset all dialog === */}
                    {/* === Smalruby: Start of block activity diagram === */}
                    <BlockActivityDiagram />
                    {/* === Smalruby: End of block activity diagram === */}
                    {/* === Smalruby: Start of studuino practice board === */}
                    {/* Studuino の練習用の基板のパネル（拡張機能を読みこんだときだけ。document.body への portal） */}
                    <StuduinoPracticeBoard />
                    {/* === Smalruby: End of studuino practice board === */}
                    {/* === Smalruby: Start of save target === */}
                    {/* 保存先（パソコンのファイル・Google ドライブ）を作品の差しかわりで外す（何も描かない） */}
                    <SaveTargetSync />
                    {/* つながったパソコンのファイルへ自動保存する（#3512。何も描かない） */}
                    <ComputerFileAutoSave />
                    {/* パソコンのファイルの保存の知らせ（アラート）と上書きの問い（確認のダイアログ・#3665） */}
                    <ComputerFilePrompts />
                    {/* === Smalruby: End of save target === */}
                    {/* === Smalruby: Start of confirm dialog === */}
                    {/* 画面全体にかかわることの確認（window.confirm の代わり。lib/confirm-dialog.js の askConfirm で出す） */}
                    <ConfirmDialogHost />
                    {/* === Smalruby: End of confirm dialog === */}
                    {/* === Smalruby: Start of google admin policy notice === */}
                    {/* Google のログインが学校の管理者に止められたときの、先生への案内（開いているときだけ描く） */}
                    <GoogleAdminPolicyNotice />
                    {/* === Smalruby: End of google admin policy notice === */}
                    {/* === Smalruby: Start of japanese mode project mark === */}
                    {/* 日本語モードで作った作品の印を書き、印のある作品を開いたら日本語のタブへ移す（#4397。何も描かない） */}
                    <DnclProjectModeSync />
                    {/* === Smalruby: End of japanese mode project mark === */}
                    {/* === Smalruby: Start of studuino mode === */}
                    {/* VM の Studuino の設定（extensionStorage）を redux へ写す（何も描かない） */}
                    <StuduinoModeSync />
                    {/* 日本語モードと重なったら知らせて日本語モードをやめる（#3084。何も描かない） */}
                    <StuduinoJapaneseGuard />
                    {/* 入出力の設定のモーダル（開いているときだけ描く） */}
                    <StuduinoPortSettingsModal />
                    {/* 使えないブロックの印と件数（#2214）・切り替えられないときのダイアログ */}
                    <StuduinoUnusableBlocks />
                    <StuduinoModeSwitchDialog />
                    {/* 計測と制御のコース（通常モード専用）と重なりそうなときの確かめ（#3094。開いているときだけ描く） */}
                    <StuduinoLessonGuard />
                    {/* 書きこみのモーダル（#2219。Studuino モードの旗の右の「Studuino に書きこむ」で開く・#3097） */}
                    <StuduinoWriteModal />
                    {/* === Smalruby: End of studuino mode === */}
                    {/* === Smalruby: End of smalrubot firmware modal === */}
                    {/* === Smalruby: Start of welcome modal === */}
                    <WelcomeModalHOC />
                    {/* === Smalruby: End of welcome modal === */}
                    {/* === Smalruby: Start of lessons library === */}
                    <LessonsLibrary />
                    {/* === Smalruby: End of lessons library === */}
                    {!menuBarHidden && <MenuBar
                        ariaRole="banner"
                        ariaLabel={intl.formatMessage(ariaMessages.menuBar)}
                        accountNavOpen={accountNavOpen}
                        authorId={authorId}
                        authorThumbnailUrl={authorThumbnailUrl}
                        authorUsername={authorUsername}
                        authorAvatarBadge={authorAvatarBadge}
                        canChangeLanguage={canChangeLanguage}
                        canChangeColorMode={canChangeColorMode}
                        canChangeTheme={canChangeTheme}
                        canCreateCopy={canCreateCopy}
                        canCreateNew={canCreateNew}
                        canEditTitle={canEditTitle}
                        canManageFiles={canManageFiles}
                        canRemix={canRemix}
                        canSave={canSave}
                        canShare={canShare}
                        className={styles.menuBarPosition}
                        enableCommunity={enableCommunity}
                        hasActiveMembership={hasActiveMembership}
                        isShared={isShared}
                        isTotallyNormal={isTotallyNormal}
                        logo={logo}
                        renderLogin={renderLogin}
                        showComingSoon={showComingSoon}
                        // === Smalruby: Start of about menu ===
                        // title は文字列にする — menu-bar.jsx が title を React の key に使うため。
                        // id / testId は「?」メニューの並び（lib/help-menu.js の HELP_MENU_SECTIONS）と data-testid。
                        onClickAbout={onClickAbout || [
                            {
                                id: 'about',
                                testId: 'menu-bar-help-about',
                                title: intl.formatMessage(aboutMenuMessages.aboutSmalruby),
                                onClick: () => {
                                    window.open('about.html', '_blank', 'noopener,noreferrer');
                                }
                            },
                            {
                                id: 'welcome',
                                testId: 'menu-bar-help-welcome',
                                title: intl.formatMessage(aboutMenuMessages.showWelcomeAgain),
                                onClick: onShowWelcomeModal
                            },
                            ...(isBugReportConfigured() && onOpenBugReportModal ? [{
                                id: 'bugReport',
                                testId: 'menu-bar-help-bug-report',
                                title: intl.formatMessage(aboutMenuMessages.reportBug),
                                onClick: onOpenBugReportModal
                            }] : []),
                            // === Smalruby: Start of textbook layout ===
                            // The links that were above the code area live here, so the
                            // screen matches the textbook (docs/design-system/textbook-layout.md).
                            {
                                id: 'feedback',
                                testId: 'menu-bar-help-feedback',
                                title: intl.formatMessage(aboutMenuMessages.feedback),
                                onClick: openFeedbackFormAfterConfirm
                            },
                            {
                                id: 'privacy',
                                testId: 'menu-bar-help-privacy',
                                title: intl.formatMessage(aboutMenuMessages.privacyPolicy),
                                onClick: () => {
                                    window.open('/privacy-policy.html', '_blank', 'noopener,noreferrer');
                                }
                            }
                            // === Smalruby: End of textbook layout ===
                        ]}
                        // === Smalruby: End of about menu ===
                        onClickAccountNav={onClickAccountNav}
                        onClickLogo={onClickLogo}
                        onCloseAccountNav={onCloseAccountNav}
                        onLogOut={onLogOut}
                        onClickLogin={onClickLogin}
                        onOpenRegistration={onOpenRegistration}
                        onProjectTelemetryEvent={onProjectTelemetryEvent}
                        onSeeCommunity={onSeeCommunity}
                        onShare={onShare}
                        onStartSelectingFileUpload={onStartSelectingFileUpload}
                        // === Smalruby: Start of url loader ===
                        onStartSelectingUrlLoad={onStartSelectingUrlLoad}
                        // === Smalruby: End of url loader ===
                        onToggleLoginOpen={onToggleLoginOpen}
                        userOwnsProject={userOwnsProject}
                        username={username}
                        accountMenuOptions={accountMenuOptions}
                    />}
                    {/* === Smalruby: Start of lesson mode === */}
                    {/* 課題バーは画面の幅いっぱい（エディタの列とステージの列の両方の上）に出す */}
                    <LessonMode />
                    {/* レッスンの使われ方の GA 計測（描画しない） */}
                    <LessonAnalytics />
                    {/* クラスの課題へ進み具合を送る・本人の確認 */}
                    <LessonProgressSync />
                    {/* ?lesson=<コース>/<レッスン>/<チャレンジ> で開く（描画しない） */}
                    <LessonUrlOpener />
                    {/* === Smalruby: End of lesson mode === */}
                    {/* === Smalruby: Start of classroom teacher work bar === */}
                    {/* 先生がクラス管理から作品を開いている間の「戻る帯」（画面の幅いっぱい） */}
                    <ClassroomTeacherIntl>
                        <ClassroomTeacherWorkBar />
                    </ClassroomTeacherIntl>
                    {/* === Smalruby: End of classroom teacher work bar === */}
                    <Box className={classNames(boxStyles, styles.flexWrapper)}>
                        <Box
                            role="main"
                            aria-label={intl.formatMessage(ariaMessages.editor)}
                            // === Smalruby: Start of lesson mode ===
                            className={classNames(styles.editorWrapper, {
                                [styles.editorBesideAnswers]: answersInRightColumn
                            })}
                            // === Smalruby: End of lesson mode ===
                            element="main"
                        >
                            <Tabs
                                forceRenderTabPanel
                                className={tabClassNames.tabs}
                                selectedIndex={activeTabIndex}
                                selectedTabClassName={tabClassNames.tabSelected}
                                selectedTabPanelClassName={tabClassNames.tabPanelSelected}
                                onSelect={onActivateTab}

                                // TODO: focusTabOnClick should be true for accessibility, but currently conflicts
                                // with nudge operations in the paint editor. We'll likely need to manage focus
                                // differently within the paint editor before we can turn this back on.
                                // Repro steps:
                                // 1. Click the Costumes tab
                                // 2. Select something in the paint editor (say, the cat's face)
                                // 3. Press the left or right arrow key
                                // Desired behavior: the face should nudge left or right
                                // Actual behavior: the Code or Sounds tab is now focused
                                focusTabOnClick={false}
                            >
                                <Box
                                    // === Smalruby: Start of tab list container style ===
                                    className={styles.tabListContainer}
                                    // === Smalruby: End of tab list container style ===
                                    role="region"
                                    aria-label={intl.formatMessage(ariaMessages.tabList)}
                                >
                                    <TabList
                                        className={tabClassNames.tabList}
                                        role="tablist"
                                    >
                                        <Tab
                                            className={tabClassNames.tab}
                                            tabIndex="0"
                                            role="tab"
                                        >
                                            <img
                                                draggable={false}
                                                src={codeIcon}
                                            />
                                            <FormattedMessage
                                                defaultMessage="Code"
                                                description="Button to get to the code panel"
                                                id="gui.gui.codeTab"
                                            />
                                        </Tab>
                                        <Tab
                                            className={tabClassNames.tab}
                                            onClick={onActivateCostumesTab}
                                            role="tab"
                                            tabIndex="0"
                                        >
                                            <img
                                                draggable={false}
                                                src={costumesIcon}
                                            />
                                            {targetIsStage ? (
                                                <FormattedMessage
                                                    defaultMessage="Backdrops"
                                                    description="Button to get to the backdrops panel"
                                                    id="gui.gui.backdropsTab"
                                                />
                                            ) : (
                                                <FormattedMessage
                                                    defaultMessage="Costumes"
                                                    description="Button to get to the costumes panel"
                                                    id="gui.gui.costumesTab"
                                                />
                                            )}
                                        </Tab>
                                        <Tab
                                            className={tabClassNames.tab}
                                            onClick={onActivateSoundsTab}
                                            role="tab"
                                            tabIndex="0"
                                        >
                                            <img
                                                draggable={false}
                                                src={soundsIcon}
                                            />
                                            <FormattedMessage
                                                defaultMessage="Sounds"
                                                description="Button to get to the sounds panel"
                                                id="gui.gui.soundsTab"
                                            />
                                        </Tab>
                                        {/* === Smalruby: Start of ruby tab === */}
                                        <Tab
                                            className={classNames(tabClassNames.tab, {
                                                [languageTabStyles.rubyTabSelected]:
                                                    activeTabIndex === RUBY_TAB_INDEX
                                            })}
                                            data-testid="gui-tab-ruby"
                                            onClick={onActivateRubyTab}
                                            role="tab"
                                            tabIndex="0"
                                        >
                                            <img
                                                draggable={false}
                                                src={rubyIcon}
                                            />
                                            <FormattedMessage
                                                defaultMessage="Ruby"
                                                description="Button to get to the Ruby panel"
                                                id="gui.smalruby3.gui.rubyTab"
                                            />
                                        </Tab>
                                        {/* The Japanese tab writes the program in Japanese, in the same
                                            editor as the Ruby tab (docs/dncl/design.md 1 章). Japanese
                                            locales only; a lesson that does not allow it locks it */}
                                        <Tab
                                            className={classNames(tabClassNames.tab, languageTabStyles.japaneseTab, {
                                                [languageTabStyles.japaneseTabSelected]: japaneseTabActive,
                                                [languageTabStyles.japaneseTabHidden]: !japaneseTabAvailable,
                                                [languageTabStyles.japaneseTabLocked]: japaneseTabLocked
                                            })}
                                            data-testid="gui-tab-japanese"
                                            disabled={!japaneseTabAvailable || japaneseTabLocked}
                                            role="tab"
                                            tabIndex="0"
                                            title={japaneseTabLocked ?
                                                intl.formatMessage(studuinoMode ?
                                                    japaneseTabMessages.lockedInStuduinoMode :
                                                    japaneseTabMessages.lockedInLesson) :
                                                intl.formatMessage(japaneseTabMessages.title)}
                                        >
                                            <img
                                                draggable={false}
                                                src={japaneseIcon}
                                            />
                                            <FormattedMessage
                                                defaultMessage="Japanese"
                                                description="Button to get to the Japanese (共通テスト用プログラム表記) panel"
                                                id="gui.smalruby3.gui.japaneseTab"
                                            />
                                        </Tab>
                                        {/* === Smalruby: End of ruby tab === */}
                                    </TabList>
                                    {/* === Smalruby: Start of version update notification slot === */}
                                    <UpdateNotificationSlot />
                                    {/* === Smalruby: End of version update notification slot === */}
                                    {/* === Smalruby: Start of legal links === */}
                                    {/*
                                     * Only 「不具合を報告」 stays above the code, and only on the Ruby and
                                     * Japanese tabs, where a student most often finds a bug of the
                                     * converter. The privacy policy and feedback are in the "?" menu
                                     * (textbook layout: docs/design-system/textbook-layout.md).
                                     */}
                                    {isBugReportConfigured() &&
                                    (activeTabIndex === RUBY_TAB_INDEX || activeTabIndex === JAPANESE_TAB_INDEX) ? (
                                        <div className={styles.legalLinks}>
                                            {/* === Smalruby: Start of bug report modal === */}
                                            <a
                                                className={styles.feedbackLink}
                                                href="#"
                                                data-testid="bug-report-link"
                                                onClick={handleBugReportClick}
                                            >
                                                <FormattedMessage
                                                    defaultMessage="Report a bug"
                                                    description="Link to report a program bug"
                                                    id="gui.smalruby3.gui.bugReport"
                                                />
                                            </a>
                                            {/* === Smalruby: End of bug report modal === */}
                                        </div>
                                    ) : null}
                                    {/* === Smalruby: End of legal links === */}
                                </Box>
                                <TabPanel
                                    className={tabClassNames.tabPanel}
                                    role="tabpanel"
                                >
                                    <Box
                                        className={styles.blocksWrapper}
                                        role="region"
                                        aria-label={intl.formatMessage(ariaMessages.codePanel)}
                                        element="section"
                                    >
                                        <Blocks
                                            key={`${blocksId}/${colorMode}/${theme}`}
                                            canUseCloud={canUseCloud}
                                            grow={1}
                                            isVisible={blocksTabVisible}
                                            options={{
                                                media: `${basePath}static/${colorModeMap[colorMode].blocksMediaFolder}/`
                                            }}
                                            stageSize={stageSize}
                                            theme={theme}
                                            vm={vm}
                                            colorMode={colorMode}
                                        />
                                        {/* === Smalruby: Start of DNCL mode notice === */}
                                        <DnclModeNotice
                                            dnclMode={dnclMode}
                                            onExitDnclMode={onRequestExitDnclMode}
                                        />
                                        {/* === Smalruby: End of DNCL mode notice === */}
                                        {/* === Smalruby: Start of genai concierge === */}
                                        <GenaiConcierge vm={vm} />
                                        {/* === Smalruby: End of genai concierge === */}
                                    </Box>
                                    <ExtensionsButton
                                        intl={intl}
                                        onExtensionButtonClick={onExtensionButtonClick}
                                        // === Smalruby: Start of studuino mode extension button ===
                                        studuinoMode={studuinoMode}
                                        // === Smalruby: End of studuino mode extension button ===
                                    />
                                    <Box className={styles.watermark}>
                                        <Watermark />
                                    </Box>
                                </TabPanel>
                                <TabPanel
                                    className={tabClassNames.tabPanel}
                                    role="tabpanel"
                                >
                                    {costumesTabVisible ? <CostumeTab
                                        ariaLabel={targetIsStage ? intl.formatMessage(ariaMessages.backdropsPanel) :
                                            intl.formatMessage(ariaMessages.costumesPanel)}
                                        ariaRole="region"
                                        vm={vm}
                                        onNewLibraryBackdropClick={onNewLibraryBackdropClick}
                                        onNewLibraryCostumeClick={onNewLibraryCostumeClick}
                                    /> : null}
                                </TabPanel>
                                <TabPanel
                                    className={tabClassNames.tabPanel}
                                    role="tabpanel"
                                >
                                    {soundsTabVisible ?
                                        <SoundTab
                                            ariaLabel={intl.formatMessage(ariaMessages.soundsPanel)}
                                            ariaRole="region"
                                            vm={vm}
                                        /> : null}
                                </TabPanel>
                                {/* === Smalruby: Start of ruby tab === */}
                                {/* The Japanese tab shows this panel too: RubyTab writes the program in
                                    Japanese while the Japanese tab is active */}
                                <TabPanel
                                    className={classNames(tabClassNames.tabPanel, {
                                        [tabClassNames.tabPanelSelected]: japaneseTabActive
                                    })}
                                    role="tabpanel"
                                >
                                    <RubyTab
                                        isVisible={rubyTabVisible}
                                        vm={vm}
                                        onProjectTelemetryEvent={onProjectTelemetryEvent}
                                    />
                                </TabPanel>
                                <TabPanel
                                    className={classNames(tabClassNames.tabPanel, languageTabStyles.japaneseTabPanel)}
                                    role="tabpanel"
                                />
                                {/* === Smalruby: End of ruby tab === */}
                            </Tabs>
                            {/* === Smalruby: Start of textbook layout === */}
                            {/* The backpack shows only with the handy features on. */}
                            {backpackVisible && backpackConfigured && handyFeatures ? (
                            /* === Smalruby: End of textbook layout === */
                                <Backpack
                                    host={backpackHost}
                                    ariaRole="region"
                                    ariaLabel={intl.formatMessage(ariaMessages.backpack)}
                                />
                            ) : null}
                        </Box>

                        <Box
                            role="complementary"
                            aria-label={intl.formatMessage(ariaMessages.stageAndTarget)}
                            className={classNames(styles.stageAndTargetWrapper, styles[stageSize])}
                            element="aside"
                            // === Smalruby: Start of release button focus ===
                            onClick={releaseButtonFocus}
                            // === Smalruby: End of release button focus ===
                        >
                            <StageWrapper
                                isFullScreen={isFullScreen}
                                isRendererSupported={isRendererSupported}
                                isRtl={isRtl}
                                isCreating={isCreating}
                                stageSize={stageSize}
                                vm={vm}
                                ariaRole="region"
                                ariaLabel={intl.formatMessage(ariaMessages.stage)}
                                manuallySaveThumbnails={manuallySaveThumbnails}
                                onSetManualThumbnail={onSetManualThumbnail}
                                onSetManualThumbnailButtonClick={onSetManualThumbnailButtonClick}
                                loading={loading}
                                showNewFeatureCallouts={showNewFeatureCallouts}
                                userOwnsProject={userOwnsProject}
                                username={username}
                                onUpdateProjectThumbnail={onUpdateProjectThumbnail}
                            />
                            {/* === Smalruby: Start of lesson mode === */}
                            {/* 答えを書く問題のあいだだけ、右の列をレッスンの欄に差しかえる */}
                            <LessonAnswer>
                            {/* === Smalruby: End of lesson mode === */}
                            {/* === Smalruby: Start of Japanese right column === */}
                            <JapaneseRightColumn
                                active={activeTabIndex === JAPANESE_TAB_INDEX}
                                stageSize={stageSize}
                            >
                                {/* === Smalruby: End of Japanese right column === */}
                                {/* === Smalruby: Start of studuino practice board in the right column === */}
                                <StuduinoRightColumn stageSize={stageSize}>
                                {/* === Smalruby: End of studuino practice board in the right column === */}
                                {/* === Smalruby: Start of koshien practice game in the right column === */}
                                <KoshienRightColumn stageSize={stageSize}>
                                {/* === Smalruby: End of koshien practice game in the right column === */}
                                <Box
                                    className={styles.targetWrapper}
                                    role="region"
                                    aria-label={intl.formatMessage(ariaMessages.targetPane)}
                                    element="section"
                                >
                                    <TargetPane
                                        stageSize={stageSize}
                                        vm={vm}
                                        onNewSpriteClick={onNewSpriteClick}
                                        onNewBackdropClick={onNewLibraryBackdropClick}
                                    />
                                </Box>
                                {/* === Smalruby: Start of koshien practice game in the right column === */}
                                </KoshienRightColumn>
                                {/* === Smalruby: End of koshien practice game in the right column === */}
                                {/* === Smalruby: Start of studuino practice board in the right column === */}
                                </StuduinoRightColumn>
                                {/* === Smalruby: End of studuino practice board in the right column === */}
                                {/* === Smalruby: Start of Japanese right column === */}
                            </JapaneseRightColumn>
                            {/* === Smalruby: End of Japanese right column === */}
                            {/* === Smalruby: Start of lesson mode === */}
                            </LessonAnswer>
                            {/* === Smalruby: End of lesson mode === */}
                        </Box>
                    </Box>
                    <DragLayer />
                </Box>
            </ModalFocusProvider>
        );
        // === Smalruby: Start of iPad portrait narrow desktop stage size ===
        }}</MediaQuery>
    )}</MediaQuery>);
        // === Smalruby: End of iPad portrait narrow desktop stage size ===
};

GUIComponent.propTypes = {
    accountNavOpen: PropTypes.bool,
    accountMenuOptions: AccountMenuOptionsPropTypes,
    activeTabIndex: PropTypes.number,
    authorId: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]), // can be false
    authorThumbnailUrl: PropTypes.string,
    authorUsername: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]), // can be false
    authorAvatarBadge: PropTypes.number,
    backdropLibraryVisible: PropTypes.bool,
    backpackConfigured: PropTypes.bool,
    backpackHost: PropTypes.string,
    backpackVisible: PropTypes.bool,
    handyFeatures: PropTypes.bool, // === Smalruby: textbook layout ===
    basePath: PropTypes.string,
    // === Smalruby: Start of block display modal ===
    blockDisplayModalVisible: PropTypes.bool,
    // === Smalruby: End of block display modal ===
    classroomModalVisible: PropTypes.bool, // === Smalruby: classroom modal ===
    teacherModalVisible: PropTypes.bool, // === Smalruby: classroom modal ===
    teacherWorkBarVisible: PropTypes.bool, // === Smalruby: classroom modal ===
    onOpenBugReportModal: PropTypes.func, // === Smalruby: bug report modal ===
    smalrubotFirmwareModalVisible: PropTypes.bool, // === Smalruby: smalrubot firmware modal ===
    blocksTabVisible: PropTypes.bool,
    dnclMode: PropTypes.bool, // === Smalruby: DNCL block filtering ===
    // === Smalruby: Start of lesson mode ===
    lessonTaskBarVisible: PropTypes.bool,
    // === Smalruby: End of lesson mode ===
    // === Smalruby: Start of studuino mode extension button ===
    studuinoMode: PropTypes.bool,
    // === Smalruby: End of studuino mode extension button ===
    blocksId: PropTypes.string,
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
    canUseCloud: PropTypes.bool,
    cardsVisible: PropTypes.bool,
    children: PropTypes.node,
    costumeLibraryVisible: PropTypes.bool,
    costumesTabVisible: PropTypes.bool,
    debugModalVisible: PropTypes.bool,
    hasActiveMembership: PropTypes.bool,
    onDebugModalClose: PropTypes.func,
    onTutorialSelect: PropTypes.func,
    enableCommunity: PropTypes.bool,
    isCreating: PropTypes.bool,
    isFetchingUserData: PropTypes.bool,
    isFullScreen: PropTypes.bool,
    isPlayerOnly: PropTypes.bool,
    isRtl: PropTypes.bool,
    isShared: PropTypes.bool,
    isTotallyNormal: PropTypes.bool,
    // === Smalruby: Start of koshien ===
    koshienTestModalVisible: PropTypes.bool,
    koshienSettingsModalVisible: PropTypes.bool,
    // === Smalruby: End of koshien ===
    loading: PropTypes.bool,
    logo: PropTypes.string,
    manuallySaveThumbnails: PropTypes.bool,
    onSetManualThumbnail: PropTypes.func,
    onSetManualThumbnailButtonClick: PropTypes.func,
    menuBarHidden: PropTypes.bool,
    onActivateCostumesTab: PropTypes.func,
    // === Smalruby: Start of ruby tab ===
    onActivateRubyTab: PropTypes.func,
    // === Smalruby: End of ruby tab ===
    onActivateSoundsTab: PropTypes.func,
    onActivateTab: PropTypes.func,
    onClickAccountNav: PropTypes.func,
    onClickLogo: PropTypes.func,
    onCloseAccountNav: PropTypes.func,
    onExtensionButtonClick: PropTypes.func,
    onRequestExitDnclMode: PropTypes.func, // === Smalruby: DNCL mode notice ===
    onLogOut: PropTypes.func,
    onNewSpriteClick: PropTypes.func,
    onNewLibraryCostumeClick: PropTypes.func,
    onClickLogin: PropTypes.func,
    onOpenRegistration: PropTypes.func,
    onRequestCloseBackdropLibrary: PropTypes.func,
    onRequestCloseCostumeLibrary: PropTypes.func,
    onRequestCloseDebugModal: PropTypes.func,
    // === Smalruby: Start of koshien ===
    onRequestCloseKoshienTestModal: PropTypes.func,
    onRequestCloseKoshienSettingsModal: PropTypes.func,
    // === Smalruby: End of koshien ===
    onRequestCloseTelemetryModal: PropTypes.func,
    // === Smalruby: Start of tips library close ===
    onRequestCloseTipsLibrary: PropTypes.func,
    // === Smalruby: End of tips library close ===
    // === Smalruby: Start of url loader ===
    onRequestCloseUrlLoaderModal: PropTypes.func,
    // === Smalruby: End of url loader ===
    onSeeCommunity: PropTypes.func,
    onShare: PropTypes.func,
    // === Smalruby: Start of welcome modal ===
    onShowWelcomeModal: PropTypes.func,
    // === Smalruby: End of welcome modal ===
    onShowPrivacyPolicy: PropTypes.func,
    onStartSelectingFileUpload: PropTypes.func,
    // === Smalruby: Start of url loader ===
    onStartSelectingUrlLoad: PropTypes.func,
    // === Smalruby: End of url loader ===
    onTabSelect: PropTypes.func,
    onTelemetryModalCancel: PropTypes.func,
    onTelemetryModalOptIn: PropTypes.func,
    onTelemetryModalOptOut: PropTypes.func,
    onToggleLoginOpen: PropTypes.func,
    onUpdateProjectThumbnail: PropTypes.func,
    // === Smalruby: Start of url loader ===
    onUrlLoaderSubmit: PropTypes.func,
    urlLoaderLoading: PropTypes.bool, // === Smalruby: url loader loading state (#972) ===
    // === Smalruby: End of url loader ===
    platform: PropTypes.oneOf(Object.keys(PLATFORM)),
    renderLogin: PropTypes.func,
    // === Smalruby: Start of ruby tab ===
    rubyTabVisible: PropTypes.bool,
    japaneseTabActive: PropTypes.bool,
    japaneseTabAvailable: PropTypes.bool,
    japaneseTabLocked: PropTypes.bool,
    // === Smalruby: End of ruby tab ===
    setTheme: PropTypes.func.isRequired,
    showComingSoon: PropTypes.bool,
    // === Smalruby: Start of new feature callouts removal ===
    // Upstream has a showNewFeatureCallouts prop; Smalruby removed it.
    // === Smalruby: End of new feature callouts removal ===
    soundsTabVisible: PropTypes.bool,
    stageSizeMode: PropTypes.oneOf(Object.keys(STAGE_SIZE_MODES)),
    setPlatform: PropTypes.func,
    targetIsStage: PropTypes.bool,
    telemetryModalVisible: PropTypes.bool,
    colorMode: PropTypes.string,
    theme: PropTypes.string,
    tipsLibraryVisible: PropTypes.bool,
    // === Smalruby: Start of url loader ===
    urlLoaderModalVisible: PropTypes.bool,
    // === Smalruby: End of url loader ===
    useExternalPeripheralList: PropTypes.bool, // true for CDM, false for normal Scratch Link
    username: PropTypes.string,
    userOwnsProject: PropTypes.bool,
    hideTutorialProjects: PropTypes.bool,
    vm: PropTypes.instanceOf(VM).isRequired
};

GUIComponent.defaultProps = {
    backpackHost: null,
    backpackVisible: false,
    basePath: './',
    blocksId: 'original',
    // TODO: Currently all of those are always true. Do we actually need them?
    canChangeLanguage: true,
    canChangeColorMode: true,
    canChangeTheme: true,
    canCreateNew: false,
    canEditTitle: false,
    canManageFiles: true,
    canRemix: false,
    canSave: false,
    canCreateCopy: false,
    canShare: false,
    canUseCloud: false,
    enableCommunity: false,
    isCreating: false,
    isShared: false,
    isTotallyNormal: false,
    loading: false,
    menuBarHidden: false,
    showComingSoon: false,
    // === Smalruby: Start of new feature callouts removal ===
    // Upstream has a showNewFeatureCallouts prop; Smalruby removed it.
    // === Smalruby: End of new feature callouts removal ===
    stageSizeMode: STAGE_SIZE_MODES.large,
    useExternalPeripheralList: false
};

const mapStateToProps = state => ({
    // This is the button's mode, as opposed to the actual current state
    blocksId: state.scratchGui.timeTravel.year.toString(),
    stageSizeMode: state.scratchGui.stageSize.stageSize,
    colorMode: state.scratchGui.settings.colorMode,
    theme: state.scratchGui.settings.theme,
    backpackConfigured: !!state.scratchGui.config.storage?.backpackStorage
});

const mapDispatchToProps = dispatch => ({
    setPlatform: platform => dispatch(setPlatform(platform)),
    setTheme: theme => dispatch(setTheme(theme))
});

export default connect(mapStateToProps,
    mapDispatchToProps)(GUIComponent);
