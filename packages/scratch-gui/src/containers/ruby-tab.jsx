// === Smalruby: This file is Smalruby-specific (Ruby tab with Monaco Editor, DNCL mode, furigana) ===
import { settingsOfSource } from '@smalruby/ja-notation';
import VM from '@smalruby/scratch-vm';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo } from 'react';
import { defineMessages, injectIntl } from 'react-intl';
import { connect } from 'react-redux';
import AutoCorrectModal from '../components/auto-correct-modal/auto-correct-modal.jsx';
import cameraIcon from '../components/blocks-screenshot-button/icon--camera.svg';
import CommandList from '../components/command-list/command-list.jsx';
import commandListMessages from '../components/command-list/messages';
import { answerMessage } from '../components/lesson-answer/answer-messages';
import LessonEditor from '../components/lesson-answer/lesson-editor.jsx';
import ProblemSettingsBandItem from '../components/problem-settings-modal/problem-settings-band-item.jsx';
import ProblemSettingsModal from '../components/problem-settings-modal/problem-settings-modal.jsx';
import RubyScriptPreview from '../components/ruby-script-preview/ruby-script-preview.jsx';
import rubyToolbarMessages from '../components/ruby-toolbar/messages.js';
import RubyToolbar from '../components/ruby-toolbar/ruby-toolbar.jsx';
import { CLEAR_EVENT as CLEAR_CONSOLE_EVENT } from '../components/smalruby-console/smalruby-console.jsx';
import analytics from '../lib/analytics';
import { autoCorrect, defaultSettings as defaultAutoCorrectSettings } from '../lib/auto-correct';
import collectMetadata from '../lib/collect-metadata.js';
import {
    isCommandListOverlay,
    isCommandListShown,
    isNarrowEditor,
    loadCommandListOpen,
    saveCommandListOpen,
} from '../lib/command-list/command-list-view';
import { JA_COMMAND_LANGUAGE, JA_KOSHIEN_COMMAND_LANGUAGE } from '../lib/command-list/ja-commands';
import { rubyLessonCommandLanguage } from '../lib/command-list/ruby-commands';
import { askConfirm } from '../lib/confirm-dialog';
import { findArrayIndexHints } from '../lib/dncl/dncl-array-index-hint';
import {
    japaneseBlockErrors,
    MULTIPLE_ASSIGNMENT_ERROR_ID,
    STRING_PLUS_NUMBER_ERROR_ID,
    withJapaneseErrorIds,
} from '../lib/dncl/dncl-block-check';
import {
    callsWithoutDefinition,
    codeTabProblems,
    failingScriptProblems,
    scriptLines,
} from '../lib/dncl/dncl-code-tab-problems';
import { createTypedRuby, japaneseTextForRuby } from '../lib/dncl/dncl-display-sync';
import { dnclTextBlob, dnclTextFilename } from '../lib/dncl/dncl-download';
import { dropJapaneseDraft, japaneseDraftFor, keepJapaneseDraft } from '../lib/dncl/dncl-draft';
import {
    leavesJapaneseMode,
    noteJapaneseEdit,
    noteJapaneseModeLeft,
    noteJapaneseProjectOpened,
    noteJapaneseRun,
    startJapaneseVisit,
} from '../lib/dncl/dncl-japanese-visit';
import { NIL_PLACEMENT_ERROR_ID } from '../lib/dncl/dncl-nil-placement';
import { errorsInPaste, isEmptyRange, shiftRangeLines } from '../lib/dncl/dncl-paste-report';
import { slashCommentRows, tidyPastedDncl, withDoubleSlashHint } from '../lib/dncl/dncl-paste-tidy';
import { problemFormText } from '../lib/dncl/dncl-problem-form';
import { firstErrorText, rubyTabBlockErrors } from '../lib/dncl/dncl-ruby-block-errors';
import { rubyAfterRun, rubyInScriptOrder } from '../lib/dncl/dncl-script-order';
import { dnclSettingsPatternId, dnclWithSettingsPattern } from '../lib/dncl/dncl-settings';
import { stringArithmeticRows } from '../lib/dncl/dncl-string-arithmetic-hint';
import { dnclToRuby, rubyForLeavingDncl } from '../lib/dncl/dncl-to-ruby';
import {
    BLANK_ERROR_ID,
    FORBIDDEN_PREFIX_ERROR_ID,
    isRubyCommandName,
    POST_TEST_LOOP_ERROR_ID,
    stageBlockOf,
    STAGE_VARIABLE_ERROR_ID,
    UNSUPPORTED_COMMAND_ERROR_ID,
    UNSUPPORTED_NOTATION_ERROR_ID,
    UNSUPPORTED_NUMBER_ERROR_ID,
    findBlanks,
} from '../lib/dncl/dncl-validator';
import { BAD_ARGUMENTS_ERROR_ID, RUBY_SYNTAX_ERROR_ID } from '../lib/dncl/ja-notation-errors';
import { CONNECT_GAME_ERROR_ID } from '../lib/dncl/koshien-connect-game';
import { rubyToDncl } from '../lib/dncl/ruby-to-dncl';
import downloadBlob from '../lib/download-blob';
import FuriganaAnnotator from '../lib/furigana-annotator';
import { makeRubyTabAdapterFactory } from '../lib/genai-ruby-adapter.js';
import { wrapCurrentCodeWithClass } from '../lib/insert-class';
import intlShape from '../lib/intlShape.js';
import { markJapaneseUsable, noteJapaneseProjectLoaded } from '../lib/japanese-tab-lock.js';
import { clearVariables } from '../lib/lessons/answer-problems/fresh-variables';
import {
    getLessonProgram,
    isFocusKeptByLesson,
    setLessonPutter,
    setLessonRunner,
    useKeptLessonProgram,
    useLessonProgram,
} from '../lib/lessons/answer-problems/lesson-program';
import { promiseLineCount } from '../lib/lessons/answer-problems/program-lines';
import { STOPPING_CHECKS } from '../lib/lessons/answer-problems/stopping-checks';
import { FURIGANA_SETTING_EVENT } from '../lib/lessons/apply-setup';
import { emitRubyEditApplied } from '../lib/lessons/goal-monitor';
import { isJapaneseTabOffered } from '../lib/lessons/japanese-tab-offered';
import { isJapaneseLocale } from '../lib/locale-utils';
import { loadMonacoLocale } from '../lib/monaco-i18n-helper';
import { getPrism, loadPrism } from '../lib/prism-parser';
import RubyGenerator from '../lib/ruby-generator';
import { installRubyInputGate, rubyNeedsConversion } from '../lib/ruby-input-gate';
import { downloadRubyAsImage } from '../lib/ruby-screenshot';
import { generatePreviewCode } from '../lib/ruby-script-preview';
import { targetCodeToBlocks } from '../lib/ruby-to-blocks-converter';
import RubyToBlocksConverterHOC from '../lib/ruby-to-blocks-converter-hoc.jsx';
import { containsV1Code } from '../lib/ruby-to-blocks-converter/v1-detection';
import {
    defaultSmalrubyConsoleAction,
    hideDefaultSmalrubyConsoleForKoshien,
    hideSmalrubyConsole,
    loadSmalrubyConsoleExtension,
    shouldLoadSmalrubyConsoleExtension,
    shouldShowSmalrubyConsoleByDefault,
    showSmalrubyConsole,
} from '../lib/smalruby-console.js';
import { getUrlParams } from '../lib/url-params';
import { useExtensionLoaded } from '../lib/use-extension-loaded';
import useIsNarrowScreen from '../lib/use-is-narrow-screen';
import { showAlertWithTimeout, closeAlertWithId } from '../reducers/alerts';
import {
    setDnclMode as setDnclModeAction,
    clearExternalExitDnclModeRequest,
    setCodeTabProblems,
    setJapaneseEditError,
    getInitialDnclMode,
    requestPaletteRestore,
    clearPaletteRestoreRequest,
} from '../reducers/dncl-mode';
import {
    BLOCKS_TAB_INDEX,
    JAPANESE_TAB_INDEX,
    RUBY_TAB_INDEX,
    activateTab,
    isTextTabIndex,
} from '../reducers/editor-tab';
import { setAiSaveStatus, clearAiSaveStatus } from '../reducers/koshien-file';
import {
    getLessonAllowedBlocks,
    getLessonDnclModeAllowed,
    isAskingRubyLine,
    isLessonMode,
    keepJapaneseTab,
} from '../reducers/lesson-mode';
import { closeFileMenu } from '../reducers/menus.js';
import { setProjectChanged } from '../reducers/project-changed';
import {
    convertedRubyCode,
    rubyCodeShape,
    updateRubyCode,
    updateRubyCodeErrors,
    updateRubyCodeTarget,
    updateRubyFontSize,
} from '../reducers/ruby-code';
import { setRubyVersion, dismissV1Prompt } from '../reducers/settings';
import { isStuduinoMode } from '../reducers/studuino-mode';
import { selectHandyFeaturesShown } from '../reducers/textbook-layout.js';
import { markRubyTabUsed } from '../reducers/tutorial-onboarding';
import DnclPasteReport from './dncl-paste-report.jsx';
import GenaiConcierge from './genai-concierge.jsx';
import RubyDownloader from './ruby-downloader.jsx';
import { applyAutoCorrection } from './ruby-tab/auto-correct-apply';
import { insertCommandInEditor, registerBlankTab } from './ruby-tab/command-list-monaco';
import {
    FONT_SIZES,
    DEFAULT_FONT_SIZE,
    FURIGANA_ENABLED_KEY,
    AUTO_CORRECT_ENABLED_KEY,
    AUTO_CORRECT_SETTINGS_KEY,
    DNCL_MODE_KEY,
    DNCL_INDEX_HINT_OWNER,
    DNCL_UNSUPPORTED_OWNER,
    DNCL_SLASH_COMMENT_OWNER,
    DNCL_STRING_ARITHMETIC_OWNER,
    DNCL_BLOCKS_OWNER,
} from './ruby-tab/constants';
import updateDebugGlobals from './ruby-tab/debug-globals';
import { createDnclAutoOutdent } from './ruby-tab/dncl-auto-outdent';
import {
    japaneseScriptsToRun,
    japaneseGreenFlagRun,
    japaneseRunToKeep,
    japaneseScriptsToStart,
    koshienGameToRestart,
} from './ruby-tab/dncl-green-flag';
import { offerDnclIndexSetting } from './ruby-tab/dncl-index-setting';
import {
    createProblemFormView,
    problemFormLineNumbers,
    problemFormLineNumbersMinChars,
} from './ruby-tab/dncl-problem-form-view';
import { isScriptRunning, runScriptsInOrder, stopFromToolbar } from './ruby-tab/dncl-run-in-order';
import { DnclRuntimeWarnings } from './ruby-tab/dncl-runtime-warnings';
import {
    registerCustomPasteAction,
    setupPasteTransform,
    shareThemeColorsWithContextMenu,
    setupPasteDuplicateHider,
    registerLanguageAndProviders,
} from './ruby-tab/editor-setup';
import { editorTextOf, isSameButBlankLines, placesOf, replaceEditorText } from './ruby-tab/editor-text';
import { JAPANESE_PAPER_THEME, defineEditorThemes } from './ruby-tab/editor-themes';
import {
    clearDecoration,
    highlightLine,
    highlightLineRange,
    findExecutableLine,
} from './ruby-tab/execution-highlighter';
import FuriganaRenderer from './ruby-tab/furigana-renderer';
import { closeMarkerNavigation, isConvertedToBlocks } from './ruby-tab/marker-navigation';
import QuickFixProvider from './ruby-tab/quick-fix-provider';
import styles from './ruby-tab/ruby-tab.css';
import SyncedEditor from './ruby-tab/synced-editor.jsx';
import { useConsoleRubyRefresh } from './ruby-tab/use-console-ruby-refresh';
import { showBubble, dismissBubble, removeBubble } from './ruby-tab/visual-report-bubble';

const languageBandMessages = defineMessages({
    japanese: {
        id: 'gui.rubyTab.japaneseLanguageBand',
        defaultMessage: 'Japanese (the program notation of the common test)',
        description: 'The name of the language shown over the editor of the Japanese tab',
    },
});

// === Initialization helpers ===

const loadBool = (key, defaultVal) => {
    if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key) !== 'false';
    }
    return defaultVal;
};

const loadAutoCorrectSettings = () => {
    if (typeof window !== 'undefined' && window.localStorage) {
        try {
            const raw = window.localStorage.getItem(AUTO_CORRECT_SETTINGS_KEY);
            if (raw) return { ...defaultAutoCorrectSettings, ...JSON.parse(raw) };
        } catch (_e) {
            /* use defaults */
        }
    }
    return defaultAutoCorrectSettings;
};

// === Component ===

// How long the Japanese tab waits after the last key before it checks that the program can become
// blocks (Issue #2547): the check converts the whole program, so it is not done on every key.
const JAPANESE_BLOCKS_CHECK_DELAY_MS = 500;

const v1ConfirmMessages = defineMessages({
    title: {
        id: 'gui.rubyTab.v1Confirm.title',
        defaultMessage: 'Ruby version',
        description: 'Title of the dialog shown when the code is written in the v1 syntax',
    },
    body: {
        id: 'gui.rubyTab.v1Confirm.body',
        defaultMessage:
            'The code you entered uses the "v1" syntax found in textbooks. Switching to "v1" lets you program with the same syntax as the textbook.',
        description: 'Body of the dialog shown when the code is written in the v1 syntax',
    },
    confirm: {
        id: 'gui.rubyTab.v1Confirm.confirm',
        defaultMessage: 'Switch to v1',
        description: 'Button that switches the Ruby version to v1',
    },
    cancel: {
        id: 'gui.rubyTab.v1Confirm.keep',
        defaultMessage: 'Keep as is',
        description: 'Button that keeps the Ruby version',
    },
});

/**
 * How the auto-correct reads the code: in the Japanese tab, `「…」` is a string
 * and, when the settings at its top say so, `//` starts a comment. What is
 * written in a comment is kept as it is (Issue #1731, S10).
 * @param {string} code - The code in the editor.
 * @param {boolean} dncl - Whether it is the Japanese tab's code.
 * @returns {object} The options of `autoCorrect`.
 */
const autoCorrectOptionsOf = (code, dncl) =>
    dncl ? { japanese: true, slashComments: settingsOfSource(code).commentMarker === '//' } : {};

const RubyTab = (props) => {
    const {
        vm,
        intl,
        rubyCode,
        rubyVersion,
        locale,
        activeTabIndex,
        isVisible,
        editingTarget,
        blocksTabVisible,
        onChange,
        onConvertedRubyCode,
        onOpenLessonProgram,
        updateRubyCodeErrorsState,
        updateRubyCodeTargetState,
        targetCodeToBlocks: targetCodeToBlocksHOC,
        onRevertRubyVersion,
        onShowAlert,
        onDismissAlert,
        onRequestCloseFile,
        onProjectTelemetryEvent,
        onSetAiSaveStatus,
        onClearAiSaveStatus,
        onFontSizeChange,
        onMarkRubyTabUsed,
        v1PromptDismissed,
        onDismissV1Prompt,
        onSetDnclMode,
        onSetJapaneseEditError,
        onSetCodeTabProblems,
        exitDnclModeExternallyRequested,
        dnclModeLocked,
        lessonMode,
        lessonAllowedBlocks,
        lessonAsksLine,
        lessonStarting,
        studuinoMode,
        handyFeatures,
        onClearExitDnclModeRequest,
        japaneseOffered,
        blocksOfJapanese,
        onKeepJapaneseTab,
        onActivateTab,
        onShowSmalrubyConsole,
        onHideSmalrubyConsole,
        onHideDefaultSmalrubyConsole,
        onRequestPaletteRestore,
        onClearPaletteRestoreRequest,
    } = props;

    // --- State ---
    const [runningBlockId, setRunningBlockId] = useState(null);
    const [executingLine, setExecutingLine] = useState(null); // set by execution, read for future use
    void executingLine;
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);
    const [furiganaEnabled, setFuriganaEnabled] = useState(() => {
        if (!isJapaneseLocale(locale)) return false;
        const urlRubyMode = getUrlParams().rubyMode;
        if (urlRubyMode === 'furigana') return true;
        if (urlRubyMode === 'ruby') return false;
        // Furigana is a setting of the Ruby tab: the Japanese tab never draws it, and keeps it
        // for the Ruby tab (docs/dncl/design.md 1 章).
        return loadBool(FURIGANA_ENABLED_KEY, true);
    });
    const [autoCorrectEnabled, setAutoCorrectEnabled] = useState(() => loadBool(AUTO_CORRECT_ENABLED_KEY, true));
    const [autoCorrectSettings, setAutoCorrectSettings] = useState(loadAutoCorrectSettings);
    const [showAutoCorrectModal, setShowAutoCorrectModal] = useState(false);
    const [showProblemSettingsModal, setShowProblemSettingsModal] = useState(false);
    // Whether the toolbar of the Japanese tab is too narrow for the rules of the problem (Issue #3556): then the
    // green band shows them as letters, and the ⋯ menu of the toolbar changes them.
    const [problemSettingsInBand, setProblemSettingsInBand] = useState(false);
    const [showScriptPreview, setShowScriptPreview] = useState(false);
    const [previewCode, setPreviewCode] = useState('');
    const [dnclValidating, setDnclValidating] = useState(false);
    // Whether the editor holds the program in Japanese. It follows the tab: true in the
    // Japanese tab, false in the Ruby tab (docs/dncl/design.md 1 章). On the other tabs it keeps
    // the language of the last text tab, and the Code tab narrows the blocks while it is true.
    // Changing the display language makes the tab anew: in the Japanese tab the program is still in Japanese, whatever
    // the URL asked for when the page was opened.
    // The Japanese text with errors the tab had before it was made anew (the window changed
    // between the PC and the phone layouts, or the display language): the blocks do not hold it (issue #2774), so it
    // is shown again also in a locale without the Japanese tab, which then stays (`onKeepJapaneseTab`).
    const [restoredJapaneseDraft] = useState(() =>
        activeTabIndex === JAPANESE_TAB_INDEX || (japaneseOffered && getInitialDnclMode())
            ? japaneseDraftFor({ targetId: rubyCode.target ? rubyCode.target.id : null, ruby: rubyCode.code })
            : null,
    );
    const [dnclMode, setDnclMode] = useState(
        () =>
            restoredJapaneseDraft !== null ||
            (japaneseOffered && (activeTabIndex === JAPANESE_TAB_INDEX || getInitialDnclMode())),
    );
    // Separate DNCL display code to prevent editor from showing Ruby
    const [dnclDisplayCode, setDnclDisplayCode] = useState(() => restoredJapaneseDraft ?? '');
    // Ruby → Japanese parses the Ruby with prism (ja-notation), so the Japanese is
    // shown once prism is loaded.
    const [prismReady, setPrismReady] = useState(() => Boolean(getPrism()));
    // Whether Monaco has mounted. The editor comes after the first effects, and the tab is drawn
    // anew when the window changes between the PC and the phone layouts: the Japanese is shown
    // once the editor is there (issue #2765).
    const [editorMounted, setEditorMounted] = useState(false);
    useEffect(() => {
        if (prismReady) return;
        let alive = true;
        loadPrism().then(() => {
            if (alive) setPrismReady(true);
        });
        return () => {
            alive = false;
        };
    }, []);
    // A lesson with answers to write (lib/lessons/answer-problems/lesson-program.js): the editor shows its program
    // instead of the program of the project. What the student writes goes to the lesson, and the program the lesson
    // would leave if it ended now is kept as the Ruby of the project (see "A lesson with answers to write" below).
    const lessonProgram = useLessonProgram();
    const lesson = dnclMode ? lessonProgram : null;
    const japaneseOfferedRef = useRef(japaneseOffered);
    japaneseOfferedRef.current = japaneseOffered;
    const lessonRef = useRef(lesson);
    lessonRef.current = lesson;
    // The Ruby of the project put by the lesson. A project opened later must not get it.
    const lessonRubyRef = useRef(null);
    // The number of the lessons that ended because another project was opened
    const [discardedLessons, setDiscardedLessons] = useState(0);
    const [lessonFootHeight, setLessonFootHeight] = useState(0);
    // The editor and the monaco of the lesson: made anew when the locale changes
    const [mounted, setMounted] = useState(null);
    const leaveJapaneseModeUntouchedRef = useRef(null);
    // Whether the editor shows the read mode (line numbers and rules as in the
    // questions) of the Japanese mode (Issue #1755, #2380).
    const [problemFormShown, setProblemFormShown] = useState(false);
    const problemFormViewRef = useRef(null);
    const dnclAutoOutdentRef = useRef(null);
    // Room in the line number column for the labels `(01)` / `(100)` / `(1000)`.
    const [lineNumbersMinChars, setLineNumbersMinChars] = useState(5);
    const dnclSourceMapRef = useRef(null);
    // The warnings of a run of the Japanese program on the console and the editor (Issue #2782).
    const runtimeWarningsRef = useRef(null);
    // Whether the Japanese text the student typed makes no Ruby. Such text is kept only in
    // the editor (dispatchCode does not send it), so it must not be left behind (Issue #2546).
    const dnclEditErrorRef = useRef(restoredJapaneseDraft !== null);
    // A paste the Japanese tab could not read, offered to be reported (#2379), and the height of
    // its band over the editor.
    const [pasteReport, setPasteReport] = useState(null);
    const pasteReportCountRef = useRef(0);
    const [pasteReportHeight, setPasteReportHeight] = useState(0);
    // The HOC reads it from Redux to stop saving, submitting and running too (Issue #2560).
    const onSetJapaneseEditErrorRef = useRef(onSetJapaneseEditError);
    onSetJapaneseEditErrorRef.current = onSetJapaneseEditError;
    const setDnclEditError = useCallback((error) => {
        const value = Boolean(error);
        // Text that makes Ruby, or that was given up, is not kept for a tab made anew (issue #2774).
        if (!value) dropJapaneseDraft();
        // Japanese that makes Ruby again has no paste to report.
        if (!value) setPasteReport(null);
        if (dnclEditErrorRef.current === value) return;
        dnclEditErrorRef.current = value;
        if (onSetJapaneseEditErrorRef.current) onSetJapaneseEditErrorRef.current(value);
    }, []);
    // Set when the Japanese tab gives way from outside the editor: that switch is not stopped.
    const externalDnclExitRef = useRef(false);
    // The Studuino mode already sent the Japanese tab to the Code tab (#3084): not again while it lasts.
    const studuinoLeftJapaneseRef = useRef(false);
    // Counts the requests to leave Japanese from outside the editor, so that a check of the Japanese
    // tab that ends on the Code tab after "use all blocks" does not narrow the blocks again (issue #2607).
    const externalDnclExitCountRef = useRef(0);
    const dnclModeRef = useRef(dnclMode);
    dnclModeRef.current = dnclMode;
    // The tab made anew tells its state: the text shown again has errors, and saving, submitting
    // and running stay stopped. Without it (another sprite or Ruby) the kept text is of no use, and
    // the flag the old tab left must not stop them (issue #2774).
    useEffect(() => {
        if (restoredJapaneseDraft === null) dropJapaneseDraft();
        if (onSetJapaneseEditErrorRef.current) onSetJapaneseEditErrorRef.current(restoredJapaneseDraft !== null);
    }, []);
    // The toggle reads it through a ref so that a stale callback (requestAnimationFrame) sees the latest lock
    // The Japanese failed coming from the Code tab, which kept the notice (issue #2654).
    const japaneseKeptForCodeTabRef = useRef(false);
    // The visit of the Japanese tab opened from another tab: whether the student made a program there.
    // Left without making anything, the usual mode comes back (docs/design-system/textbook-layout.md).
    // The page opened in the Japanese tab (the URL) has no visit and stays in Japanese.
    const japaneseVisitRef = useRef(null);
    // The project opened was made in the Japanese mode (the mark of #4397): its visits keep the Japanese mode.
    // Read when the project is loaded, as the mark is written again when the Japanese tab is opened.
    // The student leaving the Japanese mode (the "use all blocks" of the band, the Ruby tab) lowers it
    // until the next project is opened (issue #4470).
    const projectMadeInJapaneseRef = useRef(false);
    const japaneseVisitPendingRef = useRef(false);
    const lessonModeRef = useRef(lessonMode);
    lessonModeRef.current = lessonMode;
    const dnclModeLockedRef = useRef(dnclModeLocked);
    dnclModeLockedRef.current = dnclModeLocked;
    // The student left the Japanese mode: the visits from now on follow the usual rule, also for a
    // project made in Japanese (docs/design-system/textbook-layout.md, issue #4470).
    const noteStudentLeftJapaneseMode = () => {
        projectMadeInJapaneseRef.current = false;
        japaneseVisitRef.current = noteJapaneseModeLeft(japaneseVisitRef.current, {
            lesson: lessonModeRef.current,
        });
    };

    // --- Instance refs ---
    const editorRef = useRef(null);
    const monacoRef = useRef(null);
    // The command list beside the editor (Issue #2777): the commands of the tab, whether it is
    // open (the browser remembers it), and whether the editor is so narrow that it is a drawer
    // over the editor. The Ruby tab lists them in a lesson only, narrowed to the blocks of the
    // challenge as the block palette is (Issue #3041).
    // The koshien commands are listed while the koshien extension is loaded (#2716).
    const koshienLoaded = useExtensionLoaded(vm, 'koshien');
    // The koshien practice game can be the right column (not in the Studuino mode, whose column is the practice board).
    const koshienGame = koshienLoaded && !studuinoMode;
    const japaneseCommandList = koshienLoaded ? JA_KOSHIEN_COMMAND_LANGUAGE : JA_COMMAND_LANGUAGE;
    const rubyCommandLanguage = useMemo(
        () => rubyLessonCommandLanguage({ inLesson: lessonMode, allowedBlocks: lessonAllowedBlocks }),
        [lessonMode, lessonAllowedBlocks],
    );
    const commandListLanguage = dnclMode ? japaneseCommandList : rubyCommandLanguage;
    const commandListLanguageRef = useRef(commandListLanguage);
    commandListLanguageRef.current = commandListLanguage;
    const [commandListOpen, setCommandListOpen] = useState(loadCommandListOpen);
    // In a lesson with answers to write, the list starts closed and what the browser remembers is left alone
    const [lessonCommandListOpen, setLessonCommandListOpen] = useState(false);
    const lessonProgramId = lessonProgram ? lessonProgram.id : null;
    useEffect(() => setLessonCommandListOpen(false), [lessonProgramId]);
    const [narrowEditor, setNarrowEditor] = useState(false);
    const narrowScreen = useIsNarrowScreen();
    const commandListOverlay = isCommandListOverlay({ narrowScreen, narrowEditor });
    // A drawer over the editor is put away while a lesson asks a line of the program (Issues #4944, #4949).
    // The width that makes it a drawer is the tab's, not the editor's, so hiding it does not change it back.
    const commandListShown = isCommandListShown({
        open: lessonProgram ? lessonProgram.limits.commandList && lessonCommandListOpen : commandListOpen,
        overlay: commandListOverlay,
        askingLine: lessonAsksLine,
    });
    const commandListPutAwayRef = useRef(false);
    commandListPutAwayRef.current = commandListOverlay && lessonAsksLine;
    const blankTabRef = useRef(null);
    const containerRef = useRef(null);
    const resizeObserverRef = useRef(null);
    const completionProviderManagerRef = useRef(null);
    const lastProcessedVersionRef = useRef(rubyVersion);
    const downloadCallbackRef = useRef(null);
    const executingLineDecorationRef = useRef(null);
    const contentChangeListenerRef = useRef(null);
    const configChangeListenerRef = useRef(null);
    const pasteMutationObserverRef = useRef(null);
    const removePasteTransformRef = useRef(null);
    const pasteListenerRef = useRef(null);
    const bodyMutationObserverRef = useRef(null);
    const bubbleElRef = useRef(null);
    const quickFixProviderRef = useRef(null);
    const furiganaAnnotatorRef = useRef(null);
    const furiganaRendererRef = useRef(null);
    const furiganaDebounceTimerRef = useRef(null);
    const furiganaLastMsRef = useRef(0);
    const isAutoCorrectUpdateRef = useRef(false);
    const isModeSwitchRef = useRef(false);

    // Lazy initialization of heavy objects
    if (!quickFixProviderRef.current) quickFixProviderRef.current = new QuickFixProvider();
    if (!furiganaAnnotatorRef.current) furiganaAnnotatorRef.current = new FuriganaAnnotator();
    if (!furiganaRendererRef.current) furiganaRendererRef.current = new FuriganaRenderer();

    // --- State/Props refs for stable callbacks ---
    const runningBlockIdRef = useRef(runningBlockId);
    runningBlockIdRef.current = runningBlockId;
    const furiganaEnabledRef = useRef(furiganaEnabled);
    furiganaEnabledRef.current = furiganaEnabled;
    const autoCorrectEnabledRef = useRef(autoCorrectEnabled);
    autoCorrectEnabledRef.current = autoCorrectEnabled;
    const autoCorrectSettingsRef = useRef(autoCorrectSettings);
    autoCorrectSettingsRef.current = autoCorrectSettings;
    const activeTabIndexRef = useRef(activeTabIndex);
    activeTabIndexRef.current = activeTabIndex;
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const intlRef = useRef(intl);
    intlRef.current = intl;
    const vmRef = useRef(vm);
    vmRef.current = vm;
    const rubyVersionRef = useRef(rubyVersion);
    rubyVersionRef.current = rubyVersion;
    // "生成AI に相談" in the Ruby, furigana (#1398) and Japanese (DNCL, #1402) modes. The
    // adapter reads the editor and the mode when it needs them, so this function stays the
    // same between renders. The sprite in the editor is rubyCode.target, not
    // vm.editingTarget: the editor keeps the code (and its sprite) that cannot become blocks
    // while the VM switches to another sprite (#1435).
    const rubyCodeTargetRef = useRef(rubyCode.target);
    rubyCodeTargetRef.current = rubyCode.target;
    // The Ruby of the Japanese being typed (not to be written back over the next letters)
    const typedRubyRef = useRef(null);
    if (typedRubyRef.current === null) typedRubyRef.current = createTypedRuby();
    // The program of the sprite in a language, for the cursor (./ruby-tab/editor-text.js)
    const placeIn = (language) => `${language}:${rubyCodeTargetRef.current ? rubyCodeTargetRef.current.id : ''}`;
    // The last Ruby of the editor, kept when the DNCL cannot become Ruby (#1626).
    const rubyCodeCodeRef = useRef(rubyCode.code);
    rubyCodeCodeRef.current = rubyCode.code;
    const rubyCodeModifiedRef = useRef(rubyCode.modified);
    rubyCodeModifiedRef.current = rubyCode.modified;
    const targetCodeToBlocksHOCRef = useRef(targetCodeToBlocksHOC);
    targetCodeToBlocksHOCRef.current = targetCodeToBlocksHOC;
    const editorTargetListenersRef = useRef(new Set());
    const genaiAdapterRef = useRef(null);
    if (!genaiAdapterRef.current) {
        genaiAdapterRef.current = makeRubyTabAdapterFactory({
            getEditor: () => editorRef.current,
            getMonaco: () => monacoRef.current,
            getMode: () => {
                if (dnclModeRef.current) return 'dncl';
                return furiganaEnabledRef.current ? 'furigana' : 'ruby';
            },
            getEditorTarget: () => rubyCodeTargetRef.current,
            onEditorTargetChange: (listener) => {
                editorTargetListenersRef.current.add(listener);
                return () => editorTargetListenersRef.current.delete(listener);
            },
        });
    }
    // Told after the editor (a child, whose effects run first) has the new sprite's code. In
    // the DNCL mode the DNCL comes in a later render; the adapter waits for it then.
    useEffect(() => {
        editorTargetListenersRef.current.forEach((listener) => listener());
    }, [rubyCode.target]);
    // Load Monaco locale synchronously before first render
    const localeLoadedRef = useRef(false);
    if (!localeLoadedRef.current) {
        loadMonacoLocale(locale);
        localeLoadedRef.current = true;
    }

    // --- Helper functions ---

    // `focusEditor: false` leaves the focus where it is: the errors cleared after a save or a run
    // started outside the editor (Issue #3662).
    const clearErrors = ({ focusEditor = true } = {}) => {
        if (editorRef.current && monacoRef.current) {
            monacoRef.current.editor.setModelMarkers(editorRef.current.getModel(), 'smalruby', []);
            // The Japanese mode keeps the focus where it is, so the run button shows the read mode (Issue #2553).
            // A lesson whose answers keep the focus (the full practice) too: its next question is a new project.
            closeMarkerNavigation(editorRef.current, {
                focusEditor: focusEditor && !dnclModeRef.current && !isFocusKeptByLesson(),
            });
        }
        if (rubyCode.errors.length > 0) {
            updateRubyCodeErrorsState([]);
        }
        onDismissAlert('convertRubyToBlocksError');
        onDismissAlert('rubyVersionChangeFailed');
    };

    // The words of the errors on the Japanese lines. A `+` of a string and a number literal
    // (Issue #2547) and several variables assigned at once (B21 of #1731) say how to write them,
    // and a line with `//` tells to use `#` (Issue #1192); the others keep the words of the
    // converter. The conversion of the Code tab and the check of the blocks while writing both
    // use it, so they say the same words.
    const withJapaneseErrorWords = (errors) => {
        const lines = editorRef.current.getModel().getLinesContent();
        // The example is the expression the student wrote (B21 of #1731).
        const stringPlusNumber = (example) =>
            intlRef.current.formatMessage(
                {
                    id: 'gui.rubyTab.dnclStringPlusNumberError',
                    defaultMessage:
                        'To join a string and a number with "+", make the number a string like "文字列({number})" (e.g. {fixed}). You may also write the number in the string, like {inline}.',
                },
                example,
            );
        // `a, b = b, a` is told to assign one by one, not in the words of the blocks.
        const multipleAssignment = (example) =>
            example
                ? intlRef.current.formatMessage(
                      {
                          id: 'gui.rubyTab.dnclMultipleAssignmentError',
                          defaultMessage:
                              'Several variables cannot be assigned at once with ",". Assign them one by one (e.g. {example}).',
                      },
                      { example },
                  )
                : intlRef.current.formatMessage({
                      id: 'gui.rubyTab.dnclMultipleAssignmentErrorNoExample',
                      defaultMessage:
                          'Several variables cannot be assigned at once with ",". Assign them one by one.',
                  });
        const hint = intlRef.current.formatMessage({
            id: 'gui.rubyTab.dnclDoubleSlashHint',
            defaultMessage: 'In Smalruby, // is not a comment (it is integer division). Use # for comments.',
        });
        const worded = withJapaneseErrorIds(errors, lines).map((err) => {
            if (err.id === STRING_PLUS_NUMBER_ERROR_ID) return { ...err, text: stringPlusNumber(err.example) };
            if (err.id === MULTIPLE_ASSIGNMENT_ERROR_ID) return { ...err, text: multipleAssignment(err.example) };
            return err;
        });
        return withDoubleSlashHint(worded, lines, hint);
    };

    const showErrors = (rawErrors) => {
        if (editorRef.current && monacoRef.current) {
            // Conversion errors point at Ruby lines. In DNCL mode the editor
            // shows DNCL, whose lines do not match the Ruby ones 1:1, so move
            // each error to its DNCL line. Ruby columns have no DNCL
            // counterpart, so the whole DNCL line is marked.
            const sourceMap = dnclModeRef.current ? dnclSourceMapRef.current : null;
            // A missing or extra closer of DNCL makes no Ruby, so it is told
            // on its DNCL line by the DNCL error markers below, never as a
            // missing `end` of the converter (Issue #1419).
            let errors = sourceMap ? sourceMap.rubyErrorsToDncl(rawErrors) : rawErrors;
            if (dnclModeRef.current) {
                // `//` is integer division in Smalruby DNCL, never a comment,
                // so a 共通テスト style `//` comment fails to convert. Tell
                // the user to use `#` on such lines (Issue #1192).
                errors = withJapaneseErrorWords(errors);
            }
            const markers = errors.map((err) => ({
                startLineNumber: err.row + 1,
                startColumn: err.column + 1,
                endLineNumber: err.row + 1,
                endColumn: err.source ? err.column + err.source.length + 1 : 1000,
                message: err.text,
                severity: monacoRef.current.MarkerSeverity.Error,
            }));
            monacoRef.current.editor.setModelMarkers(editorRef.current.getModel(), 'smalruby', markers);
            // The same errors as the check of the blocks while writing (Issue #2547): show them once.
            if (dnclModeRef.current) {
                monacoRef.current.editor.setModelMarkers(editorRef.current.getModel(), DNCL_BLOCKS_OWNER, []);
            }
            if (markers.length > 0) {
                const error = errors[0];
                editorRef.current.setPosition({
                    lineNumber: error.row + 1,
                    column: error.column + 1,
                });
                editorRef.current.focus();
                editorRef.current.trigger('source', 'editor.action.marker.next');
            }
        }
    };

    const renderFurigana = () => {
        if (!editorRef.current || !monacoRef.current) return;
        // Furigana annotations target Ruby source; in DNCL mode the editor
        // shows Japanese pseudo-code, so suppress rendering entirely.
        if (dnclModeRef.current) return;
        const code = editorRef.current.getValue() || '';
        const prism = getPrism();
        if (prism) {
            const t0 = performance.now();
            const parseResult = prism.parse(code);
            const annotations = furiganaAnnotatorRef.current.annotate(code, parseResult);
            furiganaRendererRef.current.render(editorRef.current, monacoRef.current, annotations);
            furiganaLastMsRef.current = performance.now() - t0;
        } else {
            loadPrism().then((loadedPrism) => {
                if (!furiganaEnabledRef.current) return;
                if (dnclModeRef.current) return;
                if (!editorRef.current || !monacoRef.current) return;
                const currentCode = editorRef.current.getValue() || '';
                const t0 = performance.now();
                const parseResult = loadedPrism.parse(currentCode);
                const annotations = furiganaAnnotatorRef.current.annotate(currentCode, parseResult);
                furiganaRendererRef.current.render(editorRef.current, monacoRef.current, annotations);
                furiganaLastMsRef.current = performance.now() - t0;
            });
        }
    };

    const scheduleFuriganaUpdate = () => {
        if (furiganaDebounceTimerRef.current) {
            clearTimeout(furiganaDebounceTimerRef.current);
        }
        const delay = Math.max(50, furiganaLastMsRef.current * 2);
        furiganaDebounceTimerRef.current = setTimeout(() => {
            furiganaDebounceTimerRef.current = null;
            if (furiganaEnabledRef.current && !dnclModeRef.current) {
                renderFurigana();
            }
        }, delay);
    };

    const updateUndoRedoState = () => {
        if (!editorRef.current) return;
        const model = editorRef.current.getModel();
        if (!model) return;
        const undoRedoService = model._undoRedoService;
        if (undoRedoService && typeof undoRedoService.canUndo === 'function') {
            const resource = model.uri;
            setCanUndo(undoRedoService.canUndo(resource));
            setCanRedo(undoRedoService.canRedo(resource));
        }
    };

    const doHighlightLine = (lineNumber) => {
        if (!editorRef.current || !monacoRef.current) return;
        executingLineDecorationRef.current = highlightLine(
            editorRef.current,
            monacoRef.current,
            lineNumber,
            executingLineDecorationRef.current,
        );
    };

    const doHighlightLineRange = (startLine, endLine) => {
        if (!editorRef.current || !monacoRef.current) return;
        executingLineDecorationRef.current = highlightLineRange(
            editorRef.current,
            monacoRef.current,
            startLine,
            endLine,
            executingLineDecorationRef.current,
        );
    };

    // --- Stable VM event handlers ---

    const handleScriptGlowOn = useCallback((data) => {
        setRunningBlockId(data.id);
    }, []);

    const handleScriptGlowOff = useCallback((data) => {
        if (runningBlockIdRef.current === data.id) {
            setRunningBlockId(null);
            setExecutingLine(null);
            clearDecoration(executingLineDecorationRef.current);
            executingLineDecorationRef.current = null;
        }
    }, []);

    const handleVisualReport = useCallback((data) => {
        if (!isTextTabIndex(activeTabIndexRef.current)) return;
        bubbleElRef.current = showBubble(bubbleElRef.current, data.value);
    }, []);

    const handleDismissBubbleStable = useCallback(() => {
        dismissBubble(bubbleElRef.current);
    }, []);

    // --- Stable Editor callbacks ---

    const dispatchCode = useCallback((code) => {
        if (lessonRef.current) {
            lessonRef.current.onWrite(code);
            return;
        }
        lessonRubyRef.current = null;
        if (dnclModeRef.current) {
            setDnclDisplayCode(code);
            const result = dnclToRuby(code);
            setDnclEditError(Boolean(result.errors && result.errors.length > 0));
            if (dnclEditErrorRef.current) {
                // Kept out of the tab, so that the tab made anew shows it again (issue #2774).
                keepJapaneseDraft({
                    targetId: rubyCodeTargetRef.current ? rubyCodeTargetRef.current.id : null,
                    ruby: rubyCodeCodeRef.current,
                    text: code,
                });
                // Don't dispatch code that makes no Ruby: its errors are shown
                // on their DNCL lines by the DNCL error markers, so the markers
                // of the last conversion of the blocks are taken off.
                dnclSourceMapRef.current = null;
                if (editorRef.current && monacoRef.current) {
                    monacoRef.current.editor.setModelMarkers(editorRef.current.getModel(), 'smalruby', []);
                }
                return;
            }
            dnclSourceMapRef.current = result.sourceMap;
            typedRubyRef.current.note(result.ruby);
            onChangeRef.current(result.ruby);
        } else {
            onChangeRef.current(code);
        }
    }, []);

    const handleEditorChange = useCallback(
        (value, event) => {
            // Skip change events triggered by mode switch (Ruby↔DNCL) to
            // prevent a Redux dispatch that causes a re-render race where
            // the dnclMode state hasn't committed yet.
            if (isModeSwitchRef.current) return;
            // The program of the lesson was put in the editor, not written by the student
            const { current: shownLesson } = lessonRef;
            if (shownLesson && (!shownLesson.isEditable || value === shownLesson.program)) return;
            if (dnclModeRef.current && activeTabIndexRef.current === JAPANESE_TAB_INDEX) {
                const visit = japaneseVisitRef.current;
                // Writing in the Japanese tab keeps the tab usable (lib/japanese-tab-lock.js): not the
                // text the tab opened with
                if (!visit || visit.touched || value !== visit.text) markJapaneseUsable();
                japaneseVisitRef.current = noteJapaneseEdit(visit, value);
            }
            // Editing the program takes the wavy lines of the last run off (D5 of #2696).
            if (runtimeWarningsRef.current) runtimeWarningsRef.current.clearMarkers();
            if (isAutoCorrectUpdateRef.current) {
                isAutoCorrectUpdateRef.current = false;
                dispatchCode(value);
                return;
            }
            if (autoCorrectEnabledRef.current && editorRef.current) {
                const options = autoCorrectOptionsOf(value, dnclModeRef.current);
                const corrected = autoCorrect(value, autoCorrectSettingsRef.current, options);
                if (corrected !== value) {
                    applyAutoCorrection(
                        editorRef.current,
                        value,
                        corrected,
                        (text) => autoCorrect(text, autoCorrectSettingsRef.current, options),
                        () => {
                            isAutoCorrectUpdateRef.current = true;
                        },
                        event ? event.changes : [],
                    );
                    return;
                }
            }
            dispatchCode(value);
        },
        [dispatchCode],
    );

    const handleEditorDidMount = useCallback((editor, monaco) => {
        editorRef.current = editor;
        monacoRef.current = monaco;
        setEditorMounted(true);
        setMounted({ editor, monaco });
        window.monacoEditor = editor;
        window.monaco = monaco;

        const pasteLabel = intlRef.current.formatMessage({
            id: 'gui.rubyTab.paste',
            defaultMessage: 'Paste',
        });
        // Japanese (DNCL) mode tidies pasted 共通テスト code: line numbers
        // and `//` comments (Issue #1192).
        const transformPastedText = (text) => (dnclModeRef.current ? tidyPastedDncl(text, editor.getValue()) : text);
        registerCustomPasteAction(editor, pasteLabel, transformPastedText);
        removePasteTransformRef.current = setupPasteTransform(editor, transformPastedText);
        // Japanese (DNCL) mode offers to take a note of pasted code that the
        // indexes start at 1 as the setting of the program (the sentence at its
        // top; docs/dncl/design.md 4 章). The dialog waits until Monaco has
        // finished handling the paste.
        pasteListenerRef.current = editor.onDidPaste((event) => {
            if (!dnclModeRef.current || lessonRef.current) return;
            const isStillEditing = () => dnclModeRef.current && editorRef.current === editor;
            setTimeout(async () => {
                if (!isStillEditing()) return;
                const lineCount = () => (editor.getModel() ? editor.getModel().getLineCount() : 0);
                const linesBefore = lineCount();
                const settingWritten = await offerDnclIndexSetting({ editor, range: event.range });
                if (!isStillEditing()) return;
                // The setting is written at the top: the pasted lines moved down by the lines it added.
                const addedLines = settingWritten ? lineCount() - linesBefore : 0;
                offerPasteReportRef.current(editor, shiftRangeLines(event.range, addedLines));
            }, 0);
        });
        shareThemeColorsWithContextMenu(editor);
        const observers = setupPasteDuplicateHider();
        pasteMutationObserverRef.current = observers.pasteMutationObserver;
        bodyMutationObserverRef.current = observers.bodyMutationObserver;

        completionProviderManagerRef.current = registerLanguageAndProviders(
            monaco,
            editor,
            vmRef.current,
            quickFixProviderRef.current,
            completionProviderManagerRef.current,
        );

        if (containerRef.current) {
            resizeObserverRef.current = new ResizeObserver(() => {
                editor.layout();
                if (containerRef.current) setNarrowEditor(isNarrowEditor(containerRef.current.clientWidth));
            });
            resizeObserverRef.current.observe(containerRef.current);
        }

        // The view switches between the read mode and the write mode with the
        // focus, the input and the paste itself (Issue #2380).
        problemFormViewRef.current = createProblemFormView(
            editor,
            monaco,
            () => dnclModeRef.current,
            setProblemFormShown,
            () => Boolean(lessonRef.current && !lessonRef.current.isEditable),
        );
        setLineNumbersMinChars(problemFormLineNumbersMinChars(editor.getValue()));
        // An else or a closing line typed in the Japanese mode goes back to the
        // depth of its block (Issue #2554).
        dnclAutoOutdentRef.current = createDnclAutoOutdent(editor, () => dnclModeRef.current);
        // Tab goes to the next blank □ a command of the command list left (Issue #2777); a □ in a
        // string or a comment is not a blank, as the check of the Japanese tells (Issue #2776).
        if (blankTabRef.current) blankTabRef.current.dispose();
        // The Ruby commands put no blank, and a □ in Ruby is not one.
        blankTabRef.current = registerBlankTab(editor, monaco, (text) =>
            commandListLanguageRef.current === JA_COMMAND_LANGUAGE ? findBlanks(text) : [],
        );

        contentChangeListenerRef.current = editor.onDidChangeModelContent(() => {
            updateUndoRedoState();
            problemFormViewRef.current.textChanged();
            setLineNumbersMinChars(problemFormLineNumbersMinChars(editor.getValue()));
            if (furiganaEnabledRef.current) {
                scheduleFuriganaUpdate();
            }
        });

        configChangeListenerRef.current = editor.onDidChangeConfiguration((e) => {
            if (e.hasChanged(monaco.editor.EditorOption.fontInfo)) {
                if (furiganaEnabledRef.current) {
                    renderFurigana();
                }
            }
        });

        if (furiganaEnabledRef.current) {
            renderFurigana();
        }

        editor.onDidChangeCursorPosition(() => {
            dismissBubble(bubbleElRef.current);
        });

        editor.onMouseDown(() => {
            dismissBubble(bubbleElRef.current);
        });

        updateUndoRedoState();
        // A new editor (reload in the Japanese mode, another language) starts
        // without the problem form: make React and the view agree, then show
        // it if the mode asks for it.
        setProblemFormShown(false);
        problemFormViewRef.current.sync();
    }, []);

    // --- UI event handlers (useCallback for react/jsx-no-bind) ---

    const handleToggleCommandList = useCallback(() => {
        // The switch can still be reached with a keyboard: do not change what is remembered unseen
        if (commandListPutAwayRef.current) return;
        if (lessonRef.current) {
            setLessonCommandListOpen((open) => !open);
            return;
        }
        setCommandListOpen((open) => {
            saveCommandListOpen(!open);
            return !open;
        });
    }, []);

    const handleInsertCommand = useCallback(
        (command) => {
            if (!editorRef.current || !monacoRef.current || !commandListLanguageRef.current) return;
            insertCommandInEditor(editorRef.current, monacoRef.current, command, commandListLanguageRef.current);
            // A drawer closes for now when a command goes in, so the student sees it in the
            // editor; the browser still remembers the list as open.
            if (commandListOverlay) {
                if (lessonRef.current) setLessonCommandListOpen(false);
                else setCommandListOpen(false);
            }
        },
        [commandListOverlay],
    );

    useEffect(() => {
        if (blankTabRef.current) blankTabRef.current.refresh();
    }, [dnclMode]);

    const handleZoomIn = useCallback(() => {
        const currentSize = rubyCode.fontSize || DEFAULT_FONT_SIZE;
        const nextSize = FONT_SIZES.find((s) => s > currentSize);
        if (nextSize) onFontSizeChange(nextSize);
    }, [rubyCode.fontSize, onFontSizeChange]);

    const handleZoomOut = useCallback(() => {
        const currentSize = rubyCode.fontSize || DEFAULT_FONT_SIZE;
        const prevSize = FONT_SIZES.slice()
            .reverse()
            .find((s) => s < currentSize);
        if (prevSize) onFontSizeChange(prevSize);
    }, [rubyCode.fontSize, onFontSizeChange]);

    const handleZoomReset = useCallback(() => {
        onFontSizeChange(DEFAULT_FONT_SIZE);
    }, [onFontSizeChange]);

    const handleScreenshot = useCallback(() => {
        if (!editorRef.current) return;
        const target = vm.editingTarget;
        const spriteName = target ? target.sprite.name : 'sprite';
        const title = props.projectTitle || 'project';
        downloadRubyAsImage(editorRef.current, title, spriteName);
    }, [vm, props.projectTitle]);

    const handleSelectTarget = useCallback(
        (targetId) => {
            const target = vm.runtime.getTargetById(targetId);
            if (target) vm.setEditingTarget(target.id);
        },
        [vm],
    );

    const getSaveToComputerHandler = useCallback(
        (downloadProjectCallback) => () => {
            onRequestCloseFile();
            downloadProjectCallback();
            if (onProjectTelemetryEvent) {
                const metadata = collectMetadata(vm, props.projectTitle, locale);
                onProjectTelemetryEvent('projectDidSave', metadata);
            }
        },
        [onRequestCloseFile, onProjectTelemetryEvent, vm, props.projectTitle, locale],
    );

    const handleDownload = useCallback(() => {
        if (downloadCallbackRef.current) {
            const handler = getSaveToComputerHandler(downloadCallbackRef.current);
            handler();
        }
    }, [getSaveToComputerHandler]);

    // Save the Japanese program as it is in the editor, as a text file in
    // UTF-8 (Issue #2453).
    const handleDownloadJapanese = useCallback(() => {
        if (!editorRef.current) return;
        const target = vm.editingTarget;
        const spriteName = target ? target.sprite.name : 'sprite';
        downloadBlob(dnclTextFilename(props.projectTitle, spriteName), dnclTextBlob(editorRef.current.getValue()));
    }, [vm, props.projectTitle]);

    // The toggle of the toolbar: the read mode, or back to the write mode
    // (Issue #2380).
    const handleToggleReadMode = useCallback(() => {
        if (problemFormViewRef.current) problemFormViewRef.current.toggle();
    }, []);

    const problemFormLineNumberLabels = useCallback(
        (lineNumber, unnumbered) => problemFormLineNumbers(editorRef.current, unnumbered)(lineNumber),
        [],
    );

    // Copy the program as the questions show it: line numbers and rules as
    // characters (Issue #1755). The usual copy keeps the text.
    const handleCopyProblemForm = useCallback(async () => {
        if (!editorRef.current) return;
        try {
            await navigator.clipboard.writeText(problemFormText(editorRef.current.getValue()));
        } catch (error) {
            console.error('Failed to copy the problem form:', error); // eslint-disable-line no-console
        }
    }, []);

    // A pattern of settings picked in the popup of 「問題の約束」 (docs/dncl/design.md 4 章):
    // the sentences at the top are written for it, and the program again by
    // them, so it means the same. One undo step takes it back.
    const handleSelectSettingsPattern = useCallback((patternId) => {
        setShowProblemSettingsModal(false);
        if (!editorRef.current || !getPrism()) return;
        replaceEditorText(
            editorRef.current,
            dnclWithSettingsPattern(editorRef.current.getValue(), patternId, rubyCodeTargetRef.current),
            'smalruby.dnclSettingsPattern',
        );
    }, []);

    const handleOpenProblemSettings = useCallback(() => {
        handleDismissBubbleStable();
        setShowProblemSettingsModal(true);
    }, [handleDismissBubbleStable]);

    const handleCloseProblemSettings = useCallback(() => {
        setShowProblemSettingsModal(false);
    }, []);

    // The rules the program is written by, read from the sentences at its top (#2606).
    const problemSettingsPatternId = useMemo(
        () => (dnclMode ? dnclSettingsPatternId(dnclDisplayCode) : null),
        [dnclMode, dnclDisplayCode],
    );

    const handleInsertClass = useCallback(() => {
        if (!editorRef.current) return;
        const code = editorRef.current.getValue() || '';
        const target = vm.editingTarget;
        if (!target) return;
        const wrapped = wrapCurrentCodeWithClass(code, target);
        if (wrapped === null) return; // class already exists
        editorTextOf(editorRef.current).show(wrapped);
    }, [vm]);

    const handleAISaveFinished = useCallback(() => {
        onSetAiSaveStatus('saved');
        setTimeout(() => {
            onClearAiSaveStatus();
        }, 3000);
    }, [onSetAiSaveStatus, onClearAiSaveStatus]);

    const handleAISaveError = useCallback(() => {
        onClearAiSaveStatus();
    }, [onClearAiSaveStatus]);

    const handleConversionError = useCallback(
        (errors) => {
            onShowAlert('convertRubyToBlocksError');
            updateRubyCodeErrorsState(errors);
            showErrors(errors);
        },
        [onShowAlert, updateRubyCodeErrorsState],
    ); // showErrors uses refs, safe in stale closure

    const dnclValidationErrorMessage = intl.formatMessage({
        id: 'gui.rubyTab.dnclValidationError',
        defaultMessage:
            'This code contains constructs not supported in the Japanese tab.\nPlease use only supported instructions before opening the Japanese tab.',
    });

    const dnclPostTestLoopErrorMessage = intl.formatMessage({
        id: 'gui.rubyTab.dnclPostTestLoopError',
        defaultMessage:
            'A post-test loop (a loop that runs once before it checks the condition) cannot be written in Japanese. Write the first run before the loop, then make it a "〜の間繰り返す" loop. You can write it in the Ruby tab.',
    });

    // The message of a DNCL conversion error, by its id.
    const dnclErrorText = useCallback(
        (err) => {
            if (err.id === POST_TEST_LOOP_ERROR_ID) return dnclPostTestLoopErrorMessage;
            // A blank `□` left from the list of commands (Issue #2776).
            if (err.id === BLANK_ERROR_ID) {
                return intl.formatMessage({
                    id: 'gui.rubyTab.dnclBlankError',
                    defaultMessage:
                        'Write something in the place of □ (delete □ and write a value, a name or an expression).',
                });
            }
            // Ruby prism cannot read (Japanese typed in the Ruby tab): its words are Japanese, as
            // the Japanese tab is only in the Japanese locales (Issue #2547).
            if (err.id === RUBY_SYNTAX_ERROR_ID) return err.message;
            // A statement out of the koshien connect HAT, or a second HAT (#2733): Japanese too.
            if (err.id === CONNECT_GAME_ERROR_ID) return err.message;
            // An argument the table tells the reason of (a koshien list not chosen, #5025): Japanese too.
            if (err.id === BAD_ARGUMENTS_ERROR_ID) return err.message;
            // `不定` where the blocks cannot have it (#3371): Japanese too, it says where to write it.
            if (err.id === NIL_PLACEMENT_ERROR_ID) return err.message;
            if (err.id === UNSUPPORTED_COMMAND_ERROR_ID && !isRubyCommandName(err.name)) {
                // A Japanese name is a function to define, not a Ruby command.
                return intl.formatMessage(
                    {
                        id: 'gui.rubyTab.dnclUndefinedFunctionError',
                        defaultMessage:
                            '"{name}" is a function that is not defined. Define it with "関数 {name}(…):".',
                    },
                    { name: err.name },
                );
            }
            if (err.id === UNSUPPORTED_NUMBER_ERROR_ID) {
                return intl.formatMessage(
                    {
                        id: 'gui.rubyTab.dnclUnsupportedNumberError',
                        defaultMessage:
                            '"{name}" is a way of writing a number that cannot be used in the Japanese tab (a hex number, _ between digits, an exponent and so on). Write it like "1000" or "0.5". You can write it in the Ruby tab.',
                    },
                    { name: err.name },
                );
            }
            if (err.id === FORBIDDEN_PREFIX_ERROR_ID) {
                return intl.formatMessage(
                    {
                        id: 'gui.rubyTab.dnclForbiddenPrefixError',
                        defaultMessage: '"{name}" cannot be used in a variable in the Japanese tab.',
                    },
                    { name: err.name },
                );
            }
            if (err.id === STAGE_VARIABLE_ERROR_ID) {
                return intl.formatMessage(
                    {
                        id: 'gui.rubyTab.dnclStageVariableError',
                        defaultMessage:
                            'A variable of the stage ({name}) cannot be written in the Japanese tab. You can write it in the Ruby tab.',
                    },
                    { name: err.name },
                );
            }
            if (err.id === UNSUPPORTED_NOTATION_ERROR_ID) {
                return intl.formatMessage(
                    {
                        id: 'gui.rubyTab.dnclUnsupportedNotationError',
                        defaultMessage:
                            '"{name}" cannot be written in the Japanese tab. You can write it in the Ruby tab.',
                    },
                    { name: err.name },
                );
            }
            // The say block and ask and answer of the stage tell the console block to use (#2623).
            if (err.id === UNSUPPORTED_COMMAND_ERROR_ID && stageBlockOf(err.name) === 'say') {
                return intl.formatMessage({
                    id: 'gui.rubyTab.dnclSayBlockError',
                    defaultMessage:
                        'The "say" block cannot be used in the Japanese tab. Use "print (…)" of the console instead.',
                });
            }
            if (err.id === UNSUPPORTED_COMMAND_ERROR_ID && stageBlockOf(err.name) === 'ask') {
                return intl.formatMessage({
                    id: 'gui.rubyTab.dnclAskBlockError',
                    defaultMessage:
                        'The "ask and wait" and "answer" blocks cannot be used in the Japanese tab. Use "input" of the console instead.',
                });
            }
            if (err.id === UNSUPPORTED_COMMAND_ERROR_ID) {
                return intl.formatMessage(
                    {
                        id: 'gui.rubyTab.dnclUnsupportedCommandError',
                        defaultMessage:
                            '"{name}" is a command that cannot be written in the Japanese tab. You can write it in the Ruby tab.',
                    },
                    { name: err.name },
                );
            }
            return dnclValidationErrorMessage;
        },
        [intl, dnclPostTestLoopErrorMessage, dnclValidationErrorMessage],
    );

    // After a paste into the Japanese tab: when the pasted lines cannot be read, offer to report
    // them (#2379). The pasted text is kept as it is: a shift of the spaces is not put right, it
    // is an error the student sees (the errors are on their lines as markers).
    const offerPasteReportRef = useRef(null);
    offerPasteReportRef.current = (editor, range) => {
        const model = editor.getModel();
        if (!model || !range || isEmptyRange(range)) return;
        const text = model.getValue();
        const errors = errorsInPaste(dnclToRuby(text).errors || [], range);
        if (errors.length === 0) return;
        pasteReportCountRef.current += 1;
        setPasteReport({
            key: pasteReportCountRef.current,
            pastedText: model.getValueInRange(range),
            errors: errors.map((err) => {
                const worded = dnclErrorText(err);
                return {
                    line: err.line,
                    text: worded === dnclValidationErrorMessage ? err.message || worded : worded,
                };
            }),
            patternId: dnclSettingsPatternId(text),
            autoCorrect: !!autoCorrectEnabledRef.current,
        });
    };
    // The paste is of the Japanese of this sprite: leaving the Japanese tab or the sprite takes it off.
    useEffect(() => {
        setPasteReport(null);
    }, [dnclMode, editingTarget]);

    // Write the program in Japanese (enabling) or in Ruby. The tab decides it: the Japanese tab
    // calls it with true, the Ruby tab with false (docs/dncl/design.md 1 章). Resolves to whether
    // the editor is now in the asked language: false when the Ruby cannot be written in
    // Japanese (the errors are shown on the Ruby lines) or the lesson does not allow Japanese.
    // `ruby` is the Ruby to write in Japanese when the editor may not show it yet: coming back
    // from the Code tab, the editor can still hold the Japanese of before (issue #2577).
    // `externalExitCount` is the count of the requests to leave Japanese when the Japanese tab was
    // opened: one made after it keeps Ruby (issue #2607).
    // `rubyTarget` is the target `ruby` was just generated from: the Ruby of its blocks is then not
    // generated again to put the scripts in order (issue #1731, D59).
    // `onCannotWrite` takes the reasons when the program cannot be written in Japanese, instead of
    // showing them on the Ruby lines: the Code tab tells them on its blocks (issue #2654). It gets
    // `{rubyErrors, ruby}` (the errors on the lines of the Ruby `ruby`) or `{texts}`.
    const switchLanguage = useCallback(
        async (
            enabling,
            {
                ruby: givenRuby = null,
                rubyTarget = null,
                externalExitCount = externalDnclExitCountRef.current,
                onCannotWrite = null,
            } = {},
        ) => {
            if (enabling === dnclModeRef.current) return true;
            // A lesson that does not allow the Japanese mode (#1741): never enter it (leaving it is always fine).
            if (enabling && dnclModeLockedRef.current) return false;

            // Clear any existing errors before mode switch attempt.
            clearErrors();
            // The Ruby of the blocks of the target the Japanese is written for, when it is known.
            const blocksRubyFor = (target) =>
                givenRuby !== null && rubyTarget !== null && rubyTarget === target ? givenRuby : null;
            // Ruby → Japanese parses the Ruby with prism.
            if (enabling) await loadPrism();

            // Validate before switching TO DNCL mode:
            // Dry-run Ruby → DNCL → Ruby → Blocks to check for unsupported code.
            // The conversions are kept so the switch below can reuse them.
            let dryRun = null;
            if (enabling && editorRef.current && monacoRef.current) {
                setDnclValidating(true);
                try {
                    const currentRuby = givenRuby === null ? editorRef.current.getModel().getValue() : givenRuby;
                    // The Japanese keeps the scripts in the order they were written (issue #2550).
                    const orderedRuby = rubyInScriptOrder(
                        rubyCodeTargetRef.current,
                        currentRuby,
                        rubyVersion,
                        blocksRubyFor(rubyCodeTargetRef.current),
                    );
                    const dnclResult = rubyToDncl(orderedRuby, rubyCodeTargetRef.current);

                    // Code that has no DNCL form, such as the post-test loop
                    // `begin ... end while` (Issue #1626), on its Ruby lines. The lines are
                    // those of the Ruby the editor shows, not of the Ruby in the script order.
                    if (dnclResult.errors.length > 0) {
                        if (onCannotWrite) {
                            onCannotWrite({ rubyErrors: dnclResult.errors, ruby: orderedRuby });
                            return false;
                        }
                        const lineErrors =
                            orderedRuby === currentRuby
                                ? dnclResult.errors
                                : rubyToDncl(currentRuby, rubyCodeTargetRef.current).errors;
                        showErrors(
                            lineErrors.map((err) => ({
                                row: err.line - 1,
                                column: err.column - 1,
                                text: dnclErrorText(err),
                                type: 'error',
                            })),
                        );
                        return false;
                    }

                    const rubyResult = dnclToRuby(dnclResult.dncl);

                    // Check DNCL → Ruby conversion errors (e.g. @ or $ in DNCL)
                    if (rubyResult.errors && rubyResult.errors.length > 0) {
                        const errors = rubyResult.errors.map((err) => ({
                            row: err.line - 1,
                            column: err.column - 1,
                            text: dnclErrorText(err),
                            type: 'error',
                        }));
                        if (onCannotWrite) {
                            onCannotWrite({ texts: errors.map((err) => err.text) });
                            return false;
                        }
                        showErrors(errors);
                        return false;
                    }

                    // Dry-run blocks conversion (no apply — no side effects)
                    const convert = (ruby) =>
                        targetCodeToBlocks(vm, rubyCode.target, ruby, intl, { version: rubyVersion });
                    const converter = await convert(rubyResult.ruby);
                    if (!converter.result) {
                        if (onCannotWrite) {
                            onCannotWrite({ texts: [firstErrorText(converter.errors, dnclValidationErrorMessage)] });
                            return false;
                        }
                        showErrors(
                            await rubyTabBlockErrors({
                                ruby: currentRuby,
                                backErrors: converter.errors,
                                convert,
                                fallback: dnclValidationErrorMessage,
                            }),
                        );
                        return false;
                    }
                    dryRun = { ruby: currentRuby, dncl: dnclResult.dncl, sourceMap: rubyResult.sourceMap };
                } finally {
                    setDnclValidating(false);
                }
            }
            // The Ruby tab was opened while the program was being checked: stay in Ruby. Another tab
            // (the Code tab) does not change the language: the program is still written in Japanese,
            // and the Code tab keeps the blocks and the notice of Japanese (issue #2607). All the blocks
            // asked for meanwhile ("use all blocks", the extension button), or a lesson that does not
            // allow Japanese started meanwhile, also stay in Ruby.
            if (
                enabling &&
                (activeTabIndexRef.current === RUBY_TAB_INDEX ||
                    externalDnclExitCountRef.current !== externalExitCount ||
                    dnclModeLockedRef.current)
            ) {
                return false;
            }

            // Suppress handleEditorChange during mode switch to prevent a
            // re-render race: model.setValue triggers onChange synchronously,
            // which dispatches to Redux, causing a re-render where dnclMode
            // state hasn't committed yet — overwriting the editor content.
            isModeSwitchRef.current = true;

            dnclModeRef.current = enabling; // eslint-disable-line require-atomic-updates

            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem(DNCL_MODE_KEY, enabling);
            }

            if (editorRef.current && monacoRef.current) {
                const model = editorRef.current.getModel();
                if (enabling) {
                    // Switching to DNCL: convert Ruby → DNCL
                    const currentRuby = givenRuby === null ? model.getValue() : givenRuby;
                    // Reuse the dry-run conversions unless the code was edited
                    // while the blocks conversion was being checked.
                    let dncl;
                    if (dryRun && dryRun.ruby === currentRuby) {
                        dncl = dryRun.dncl;
                        dnclSourceMapRef.current = dryRun.sourceMap;
                    } else {
                        dncl = rubyToDncl(
                            rubyInScriptOrder(
                                rubyCodeTargetRef.current,
                                currentRuby,
                                rubyVersion,
                                blocksRubyFor(rubyCodeTargetRef.current),
                            ),
                            rubyCodeTargetRef.current,
                        ).dncl;
                        dnclSourceMapRef.current = dnclToRuby(dncl).sourceMap;
                    }
                    monacoRef.current.editor.setModelLanguage(model, 'dncl');
                    editorTextOf(editorRef.current).show(dncl, { place: placeIn('dncl'), isNew: true });
                    setDnclEditError(false);
                    setDnclDisplayCode(dncl);
                } else {
                    // Switching to Ruby: convert DNCL → Ruby
                    const currentDncl = model.getValue();
                    const ruby = rubyForLeavingDncl(currentDncl, rubyCodeCodeRef.current, rubyCodeTargetRef.current);
                    dnclSourceMapRef.current = null;
                    monacoRef.current.editor.setModelLanguage(model, 'smalruby');
                    editorTextOf(editorRef.current).show(ruby, { place: placeIn('smalruby'), isNew: true });
                    setDnclEditError(false);
                    setDnclDisplayCode('');
                    onChangeRef.current(ruby);
                }
            }

            isModeSwitchRef.current = false;
            setDnclMode(enabling);
            onSetDnclMode(enabling);

            // Furigana is meaningless in DNCL view (Japanese pseudo-code, not Ruby).
            // Clear annotations on enable; restore them on disable when the user
            // had furigana on.
            if (enabling) {
                furiganaRendererRef.current?.clear(editorRef.current);
            } else if (furiganaEnabledRef.current) {
                renderFurigana();
            }
            return true;
        },
        [vm, rubyCode.target, intl, rubyVersion, dnclValidationErrorMessage, dnclErrorText, onSetDnclMode],
    );

    // The blocks of a target that keep the Code tab from opening the Japanese tab, to tell them on
    // the Code tab (issue #2654): the block of each script with an error, or the reason alone when
    // no block is found.
    const codeTabProblemsOf = useCallback(
        async (target, { rubyErrors = null, ruby = null, texts = null }) => {
            const targetId = target ? target.id : null;
            const toProblem = (problem) => ({
                blockId: problem.blockId,
                targetId,
                kind: problem.kind,
                opcode: problem.opcode,
                name: problem.name || null,
                detail: problem.error ? problem.error.text || dnclErrorText(problem.error) : null,
            });
            const lines = rubyErrors && target ? scriptLines(target, rubyVersion, ruby) : null;
            let found = lines
                ? codeTabProblems({ ...lines, errors: rubyErrors, getBlock: (id) => target.blocks.getBlock(id) })
                : [];
            if (found.length === 0 && target) {
                // The errors are not on the lines of the Ruby (the Japanese makes no Ruby, or the Ruby
                // makes no blocks): each script is checked by itself to find the block.
                found = await failingScriptProblems({
                    target,
                    version: rubyVersion,
                    check: async (scriptRuby) => {
                        const japanese = rubyToDncl(scriptRuby, target);
                        if (japanese.errors.length > 0) {
                            return { ...japanese.errors[0], text: dnclErrorText(japanese.errors[0]) };
                        }
                        const back = dnclToRuby(japanese.dncl);
                        if (back.errors && back.errors.length > 0) {
                            return { ...back.errors[0], text: dnclErrorText(back.errors[0]) };
                        }
                        const converter = await targetCodeToBlocks(vm, target, back.ruby, intl, {
                            version: rubyVersion,
                        });
                        return converter.result
                            ? null
                            : { text: firstErrorText(converter.errors, dnclValidationErrorMessage) };
                    },
                });
            }
            if (found.length > 0) return found.map(toProblem);
            const reason = rubyErrors
                ? dnclErrorText(rubyErrors[0])
                : (texts && texts[0]) || dnclValidationErrorMessage;
            return [{ blockId: null, targetId, kind: 'other', opcode: null, name: null, detail: reason }];
        },
        [vm, intl, rubyVersion, dnclErrorText, dnclValidationErrorMessage],
    );

    // The Japanese tab was chosen: write the program in Japanese. When it cannot be written in
    // Japanese, go to the Ruby tab, where the errors are shown on the Ruby lines. Coming from the
    // Code tab (`fromCodeTab`), go back to the Code tab instead, which tells the blocks to fix: the
    // student made them there, and the Ruby tab does not tell what to fix (issue #2654). The program
    // stays in the language it was in (the notice of the Code tab stays).
    const enterJapaneseTab = useCallback(
        async ({ fromCodeTab = false, ...options } = {}) => {
            // The Code tab is left alone: the program stays written in Japanese (issue #2607).
            if (activeTabIndexRef.current === RUBY_TAB_INDEX) {
                onSetDnclMode(false);
                return;
            }
            const backToCodeTab = (problems) => {
                onSetCodeTabProblems(problems);
                japaneseKeptForCodeTabRef.current = true;
                if (activeTabIndexRef.current === JAPANESE_TAB_INDEX) onActivateTab(BLOCKS_TAB_INDEX);
            };
            // A call of a function that is not defined has no Ruby: the Japanese would drop it.
            const target = options.rubyTarget || rubyCodeTargetRef.current;
            const calls = fromCodeTab ? callsWithoutDefinition(target) : [];
            if (calls.length > 0) {
                backToCodeTab(calls.map((call) => ({ ...call, targetId: target.id, detail: null })));
                return;
            }
            let reasons = null;
            const onCannotWrite = fromCodeTab
                ? (given) => {
                      reasons = given;
                  }
                : null;
            const switched = await switchLanguage(true, { ...options, onCannotWrite });
            if (switched) {
                japaneseKeptForCodeTabRef.current = false;
                if (japaneseVisitPendingRef.current && activeTabIndexRef.current === JAPANESE_TAB_INDEX) {
                    japaneseVisitPendingRef.current = false;
                    japaneseVisitRef.current = startJapaneseVisit({
                        text: editorRef.current ? editorRef.current.getValue() : '',
                        // A lesson that writes in Japanese keeps it, as does a project made in Japanese.
                        keepJapanese: lessonModeRef.current || projectMadeInJapaneseRef.current,
                    });
                }
                return;
            }
            if (reasons) {
                // The target is the one the Ruby was checked for.
                backToCodeTab(await codeTabProblemsOf(rubyCodeTargetRef.current, reasons));
                return;
            }
            // The program cannot be written in Japanese (or the Ruby tab was opened meanwhile).
            onSetDnclMode(false);
            if (activeTabIndexRef.current === JAPANESE_TAB_INDEX) onActivateTab(RUBY_TAB_INDEX);
        },
        [switchLanguage, codeTabProblemsOf, onActivateTab, onSetDnclMode, onSetCodeTabProblems],
    );

    // The errors of the blocks of the Japanese on its lines (a dry run of the conversion, the
    // same check as going to the Code tab; Issue #2547), or null when it makes no Ruby.
    const checkJapaneseBlocks = useCallback(async (dncl) => {
        await loadPrism();
        try {
            return await japaneseBlockErrors(dncl, async (ruby) => {
                const converter = await targetCodeToBlocks(
                    vmRef.current,
                    rubyCodeTargetRef.current,
                    ruby,
                    intlRef.current,
                    { version: rubyVersionRef.current },
                );
                return { result: converter.result, errors: converter.errors };
            });
        } catch (e) {
            // The check only tells; it must never stop the editor.
            console.warn('Failed to check the blocks of the Japanese:', e); // eslint-disable-line no-console
            return null;
        }
    }, []);

    // Show the errors of `checkJapaneseBlocks` on their Japanese lines (and go to the first one).
    // A line that still has an error of the conversion of the Code tab (`smalruby`) keeps that
    // one: the same error is shown once, also after the student edits other lines.
    const showJapaneseBlockErrors = useCallback((errors, { focus = false } = {}) => {
        if (!editorRef.current || !monacoRef.current) return;
        const model = editorRef.current.getModel();
        const shownRows = new Set(
            monacoRef.current.editor
                .getModelMarkers({ owner: 'smalruby', resource: model.uri })
                .map((marker) => marker.startLineNumber - 1),
        );
        const markers = withJapaneseErrorWords(errors)
            .filter((err) => !shownRows.has(err.row))
            .map((err) => ({
                startLineNumber: err.row + 1,
                startColumn: 1,
                endLineNumber: err.row + 1,
                endColumn: 1000,
                message: err.text,
                severity: monacoRef.current.MarkerSeverity.Error,
            }));
        monacoRef.current.editor.setModelMarkers(model, DNCL_BLOCKS_OWNER, markers);
        if (focus && errors.length > 0) {
            const lineNumber = errors[0].row + 1;
            editorRef.current.setPosition({ lineNumber, column: 1 });
            editorRef.current.revealLineInCenter(lineNumber);
            editorRef.current.focus();
        }
    }, []);

    // The Ruby tab was chosen from the Japanese tab: write the program in Ruby. Japanese that makes
    // Ruby with no blocks stays in the Japanese tab with its errors on its lines, as going to the
    // Code tab does: in the Ruby tab it could not come back to the Japanese tab (Issue #2547).
    const leaveJapaneseTab = useCallback(async () => {
        // The editor shows the program of a lesson, not of the project (the next challenge starts from the usual mode):
        // nothing to write in Ruby
        if (lessonRef.current) {
            leaveJapaneseModeUntouchedRef.current();
            return;
        }
        if (dnclModeRef.current && editorRef.current) {
            const errors = await checkJapaneseBlocks(editorRef.current.getModel().getValue());
            if (errors && errors.length > 0) {
                // The Japanese tab is going away (the class was left): it stays for the lines to fix. Without it the
                // two tabs would take turns forever.
                if (!japaneseOfferedRef.current) onKeepJapaneseTab();
                if (activeTabIndexRef.current === RUBY_TAB_INDEX) onActivateTab(JAPANESE_TAB_INDEX);
                showJapaneseBlockErrors(errors, { focus: true });
                return;
            }
        }
        // The Japanese tab was chosen again while the program was being checked.
        if (activeTabIndexRef.current === JAPANESE_TAB_INDEX) return;
        switchLanguage(false);
    }, [checkJapaneseBlocks, showJapaneseBlockErrors, switchLanguage, onActivateTab, onKeepJapaneseTab]);

    // The Japanese tab was left for a tab other than the Ruby tab without making anything: the usual
    // mode comes back, as if the student had never opened it (docs/design-system/textbook-layout.md).
    // Nothing was rewritten, so the Ruby and the blocks are those of before: only the editor goes back
    // to Ruby. The console extension the Japanese mode added stays; the console the Japanese tab showed
    // gives the stage back, as the Ruby tab does. With the koshien practice game, the console the person
    // opened or closed is kept (#3741, #4435).
    const leaveJapaneseModeUntouched = useCallback(() => {
        dnclModeRef.current = false;
        dnclSourceMapRef.current = null;
        if (typeof window !== 'undefined' && window.localStorage) {
            try {
                window.localStorage.setItem(DNCL_MODE_KEY, 'false');
            } catch (_e) {
                // The flag lives in the state anyway.
            }
        }
        if (editorRef.current && monacoRef.current) {
            const model = editorRef.current.getModel();
            monacoRef.current.editor.setModelLanguage(model, 'smalruby');
            // Set the Ruby as switchLanguage does, which starts the undo history anew: left to the editor
            // prop, the Ruby is an edit that the undo of the Ruby tab takes back to the Japanese.
            isModeSwitchRef.current = true;
            editorTextOf(editorRef.current).show(rubyCodeCodeRef.current || '', {
                place: placeIn('smalruby'),
                isNew: true,
            });
            isModeSwitchRef.current = false;
        }
        setDnclEditError(false);
        setDnclDisplayCode('');
        setDnclMode(false);
        onSetDnclMode(false);
        onHideSmalrubyConsole?.({ koshienGame });
    }, [onSetDnclMode, onHideSmalrubyConsole, koshienGame]);

    leaveJapaneseModeUntouchedRef.current = leaveJapaneseModeUntouched;

    const handleToggleFurigana = useCallback(() => {
        setFuriganaEnabled((prev) => {
            const enabled = !prev;
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem(FURIGANA_ENABLED_KEY, enabled);
            }
            return enabled;
        });
    }, []);

    // A lesson's setup changed the furigana setting (lib/lessons/apply-setup.js): this tab is mounted all
    // the time and reads the setting only when it is made, so follow it here. Only in Japanese, like the
    // setting itself (#3288).
    useEffect(() => {
        if (typeof window === 'undefined') return () => {};
        const handleFuriganaSetting = (event) => {
            const enabled = !!(event && event.detail && event.detail.enabled);
            setFuriganaEnabled(isJapaneseLocale(locale) && enabled);
        };
        window.addEventListener(FURIGANA_SETTING_EVENT, handleFuriganaSetting);
        return () => window.removeEventListener(FURIGANA_SETTING_EVENT, handleFuriganaSetting);
    }, [locale]);

    const handleToggleAutoCorrect = useCallback(() => {
        setAutoCorrectEnabled((prev) => {
            const enabled = !prev;
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem(AUTO_CORRECT_ENABLED_KEY, enabled);
            }
            if (enabled && editorRef.current) {
                const value = editorRef.current.getValue();
                if (value) {
                    const corrected = autoCorrect(
                        value,
                        autoCorrectSettingsRef.current,
                        autoCorrectOptionsOf(value, dnclModeRef.current),
                    );
                    if (corrected !== value) {
                        isAutoCorrectUpdateRef.current = true;
                        editorTextOf(editorRef.current).show(corrected);
                    }
                }
            }
            return enabled;
        });
    }, []);

    const handleOpenAutoCorrectSettings = useCallback(() => {
        setShowAutoCorrectModal(true);
    }, []);

    const handleCloseAutoCorrectSettings = useCallback(() => {
        setShowAutoCorrectModal(false);
    }, []);

    const handlePreviewRubyScript = useCallback(async () => {
        // Validate and convert Ruby code to blocks (same as download flow)
        if (rubyCode.modified) {
            const converter = await targetCodeToBlocks(vm, rubyCode.target, rubyCode.code, intl, {
                version: rubyVersion,
            });
            if (!converter.result) {
                onShowAlert('convertRubyToBlocksError');
                updateRubyCodeErrorsState(converter.errors);
                showErrors(converter.errors);
                return;
            }
            try {
                await converter.apply();
            } catch (error) {
                // eslint-disable-next-line no-console
                console.error('[handlePreviewRubyScript] Apply error:', error);
                onShowAlert('convertRubyToBlocksError');
                return;
            }
            props.onChange(rubyCode.code);
        }
        const code = generatePreviewCode(vm.editingTarget, rubyVersion);
        setPreviewCode(code);
        setShowScriptPreview(true);
    }, [vm, rubyCode, intl, rubyVersion, onShowAlert, updateRubyCodeErrorsState, props]);

    const handleCloseScriptPreview = useCallback(() => {
        setShowScriptPreview(false);
    }, []);

    const handleAutoCorrectSettingChange = useCallback((key, value) => {
        setAutoCorrectSettings((prev) => {
            const newSettings = { ...prev, [key]: value };
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem(AUTO_CORRECT_SETTINGS_KEY, JSON.stringify(newSettings));
            }
            return newSettings;
        });
    }, []);

    const handleRubyVersionChange = async (oldVersion, newVersion) => {
        lastProcessedVersionRef.current = newVersion;
        // The program is written again from the blocks after the switch, which lack the
        // Japanese lines with an error: keep the version and show the lines (Issue #2560).
        if (dnclEditErrorRef.current && dnclModeRef.current) {
            lastProcessedVersionRef.current = oldVersion;
            onRevertRubyVersion(oldVersion);
            onShowAlert('convertJapaneseError');
            return;
        }
        if (rubyCode.modified) {
            const converter = await targetCodeToBlocksHOC(intl);
            if (converter.result) {
                converter
                    .apply()
                    .then(() => {
                        clearErrors();
                        // The HOC synced the modules to the other sprites in the apply (v2, Issue #3562)
                        updateRubyCodeTargetState(vm.editingTarget, newVersion);
                    })
                    .catch((error) => {
                        // eslint-disable-next-line no-console
                        console.error('[handleRubyVersionChange] Apply error:', error);
                        lastProcessedVersionRef.current = oldVersion;
                        onRevertRubyVersion(oldVersion);
                        onShowAlert('rubyVersionChangeFailed');
                    });
            } else {
                lastProcessedVersionRef.current = oldVersion;
                onRevertRubyVersion(oldVersion);
                onShowAlert('rubyVersionChangeFailed');
                showErrors(converter.errors);
            }
        } else {
            clearErrors();
            updateRubyCodeTargetState(vm.editingTarget, newVersion);
        }
    };

    // Counts the green flags: a run of the Japanese program that a newer green flag has started
    // over gives way, or the two runs would replace the blocks under each other (Issue #2552).
    const greenFlagRunRef = useRef(0);
    // The run of the Japanese program that starts its scripts one by one (Issue #2647).
    const japaneseRunRef = useRef(null);
    // The blocks last made from the Japanese (a run, or leaving the Japanese tab), for the lines of the
    // runtime warnings of the green flag on the other tabs (Issue #2858).
    const lastJapaneseRunRef = useRef(null);
    const stopJapaneseRun = () => {
        if (japaneseRunRef.current) japaneseRunRef.current.stop();
        japaneseRunRef.current = null;
    };
    const handleExecuteLine = useCallback(
        // The green flag runs the Japanese program too (Issue #2552): it has stopped everything and
        // started the hat scripts already, so the scripts are started, not toggled.
        // `lessonToRun` (lib/lessons/answer-problems/lesson-program.js) runs its program instead of the program
        // of the project, started over if it runs already; the editor keeps the text of the lesson.
        async (lineNumber, { greenFlag = false, lessonToRun = null } = {}) => {
            // While the time of a practice is measured, nothing runs from any button, key or line
            const shownProgram = getLessonProgram();
            if (shownProgram && shownProgram.stopsRunning) return;
            const greenFlagRun = greenFlagRunRef.current;
            const isStartedOver = () => Boolean(greenFlag || lessonToRun) && greenFlagRunRef.current !== greenFlagRun;
            // A run of the Japanese tab keeps the Japanese mode. PROJECT_RUN_START does not tell it when
            // threads are running already (an edge-activated hat is started every frame).
            if (activeTabIndexRef.current === JAPANESE_TAB_INDEX) {
                markJapaneseUsable();
                japaneseVisitRef.current = noteJapaneseRun(japaneseVisitRef.current);
            }
            // Between two scripts of the Japanese program no script glows: the run tells it runs.
            const japaneseRun = japaneseRunRef.current;
            if (!greenFlag && (runningBlockIdRef.current || (japaneseRun && japaneseRun.isRunning()))) {
                // Stopping the Japanese program leaves the rest of its scripts unstarted.
                stopJapaneseRun();
                const topBlockId = runningBlockIdRef.current || japaneseRun.current();
                const isRunning = runningBlockIdRef.current || isScriptRunning(vm.runtime.threads, topBlockId);
                // Stopping also drops the answer `入力する` waits for (Issue #2655).
                stopFromToolbar(vm.runtime, vm.editingTarget, isRunning ? topBlockId : null, {
                    wholeProgram: dnclModeRef.current,
                });
                if (!lessonToRun) return;
            }

            clearErrors();

            // In DNCL mode, execute all top-level scripts from top to bottom
            // instead of just the cursor line.
            const isDncl = dnclModeRef.current;
            // The Ruby lacks the Japanese lines with an error: stop as the green flag does (Issue #2560).
            const lessonRuby = lessonToRun && dnclToRuby(lessonToRun.finalSource);
            if (lessonRuby ? lessonRuby.errors.length > 0 : isDncl && dnclEditErrorRef.current) {
                onShowAlert('convertJapaneseError');
                return;
            }
            // The Ruby made from the blocks puts the function definitions first: run the program
            // in the order it was written, or the blocks take that order (Issue #2620).
            let { code, target: codeTarget } = rubyCode;
            if (lessonRuby) {
                code = lessonRuby.ruby;
                codeTarget = vm.editingTarget;
            } else if (isDncl) {
                code = rubyInScriptOrder(codeTarget, code, rubyVersion);
            }
            // The Japanese as it is run, for the lines of the runtime warnings: running writes the
            // program again from the blocks (Issue #2782).
            let runSourceMap = isDncl ? dnclSourceMapRef.current : null;
            const textToRun = editorRef.current ? editorRef.current.getValue() : '';
            let runJapanese = isDncl ? textToRun : '';
            if (lessonRuby) {
                runSourceMap = lessonRuby.sourceMap;
                runJapanese = lessonToRun.finalSource;
            }
            // The checks watch only the Japanese program: the Ruby runs as it is.
            if (!isDncl && runtimeWarningsRef.current) runtimeWarningsRef.current.stopChecks();
            // Running shows the read mode, to follow the program by the line numbers (Issue #2380).
            if (isDncl && problemFormViewRef.current) problemFormViewRef.current.showReadMode();
            const targetLine = isDncl ? 1 : findExecutableLine(code, lineNumber);

            if (!targetLine) {
                // eslint-disable-next-line no-console
                console.warn('[handleExecuteLine] No non-empty line found');
                onShowAlert('cannotExecuteLine');
                return;
            }

            const converter = await targetCodeToBlocks(vm, codeTarget, code, intl, { version: rubyVersion });
            if (isStartedOver()) return;

            if (!converter.result) {
                onShowAlert('convertRubyToBlocksError');
                updateRubyCodeErrorsState(converter.errors);
                showErrors(converter.errors);
                return;
            }

            // The lessons count "edited in the Ruby tab and run" (Issue #3042): only the Ruby
            // written in this tab, not the Japanese program, and only when it was changed.
            const editedRuby = !isDncl && rubyCode.modified;
            converter
                .apply()
                .then(() => {
                    if (isStartedOver()) return;
                    if (editedRuby) emitRubyEditApplied(vm);
                    // The blocks are the program of the lesson now: saving does not make them again, which would
                    // stop the program while it runs
                    if (lessonRuby && lessonRuby.ruby === rubyCodeCodeRef.current) onConvertedRubyCode();
                    // Regenerate Ruby code from blocks so that auto-imported
                    // modules are reflected in the editor immediately.
                    // Using direct editor setValue because Redux prop-driven
                    // updates via @monaco-editor/react may not take effect
                    // reliably within the same callback.
                    // The Japanese tab keeps the scripts in the written order (issue #2550).
                    const regenerated = lessonToRun
                        ? null
                        : rubyAfterRun(vm.editingTarget, code, {
                              version: rubyVersion,
                              isJapanese: dnclModeRef.current,
                          });
                    // What was typed while the program was made into blocks is not in them: keep it
                    const typedMeanwhile = editorRef.current && editorRef.current.getValue() !== textToRun;
                    if (editorRef.current && regenerated !== null && !typedMeanwhile) {
                        // Convert regenerated Ruby back to DNCL for display
                        const text = dnclModeRef.current
                            ? rubyToDncl(regenerated, rubyCodeTargetRef.current).dncl
                            : regenerated;
                        // The blocks do not know the blank lines the person put to read the program easily
                        if (!isSameButBlankLines(text, textToRun)) {
                            if (dnclModeRef.current) {
                                setDnclEditError(false);
                                setDnclDisplayCode(text);
                            }
                            editorTextOf(editorRef.current).show(text);
                        }
                    }

                    if (isDncl) {
                        // Execute the top-level scripts in the written order
                        const blocks = vm.editingTarget.blocks;
                        const allTopBlocks = greenFlag
                            ? japaneseScriptsToStart(blocks, vm.runtime)
                            : japaneseScriptsToRun(blocks);
                        // Making the blocks again retired the koshien connect HAT the green flag
                        // had started: start the game over with the new blocks.
                        const restartKoshien = greenFlag && koshienGameToRestart(blocks, vm.runtime);
                        if (allTopBlocks.length === 0 && !restartKoshien) {
                            if (!greenFlag) onShowAlert('cannotExecuteLine');
                            return;
                        }

                        // Highlight all lines (a lesson lights up the line it follows instead)
                        const totalLines = code.split('\n').length;
                        if (!lessonToRun) doHighlightLineRange(1, totalLines);

                        // Watch the blocks that silently give a wrong result, such as an index out
                        // of range, and tell them on the console and the editor (Issue #2782).
                        const warningsRun = {
                            converter,
                            code,
                            sourceMap: runSourceMap,
                            japanese: runJapanese,
                            shown: lessonToRun ? lessonToRun.program : null,
                        };
                        // The green flag on the other tabs finds the lines through this run (Issue #2858).
                        lastJapaneseRunRef.current = { targetId: vm.editingTarget.id, ...warningsRun };
                        if (runtimeWarningsRef.current) {
                            // A lesson stops where the record its message is made from stops. It may have ended
                            // while its program was being made into blocks
                            runtimeWarningsRef.current.startRun(
                                lessonToRun && getLessonProgram()
                                    ? { ...warningsRun, stopOn: STOPPING_CHECKS }
                                    : warningsRun,
                            );
                        }

                        // Running the whole program starts it over, as the green flag
                        // does: the lines of the last run are cleared (Issue #2557, B17-4).
                        if (!greenFlag) vm.runtime.emit(CLEAR_CONSOLE_EVENT);

                        // Run the scripts one by one, in the written order: started together, a
                        // script with a loop gives way to the later ones (Issue #2647). A new run
                        // drops the rest of the last one.
                        stopJapaneseRun();
                        if (restartKoshien) vm.runtime.emit('KOSHIEN_RESTART_GAME');
                        const target = vm.editingTarget;
                        // The record the message of a lesson is made from starts with no values: so does the run
                        // here, or the values of the last run stay (Issue #5815). Not once the lesson has ended,
                        // nor in another project opened meanwhile
                        if (lessonToRun && getLessonProgram() && target === codeTarget) clearVariables(vm);
                        japaneseRunRef.current = runScriptsInOrder(vm.runtime, allTopBlocks, (topBlockId) =>
                            vm.runtime.toggleScript(topBlockId, { target, stackClick: true }),
                        );
                        return;
                    }

                    const blockId = converter.getBlockIdForLine(targetLine);
                    if (!blockId) {
                        // eslint-disable-next-line no-console
                        console.warn(`[handleExecuteLine] No executable block at line ${targetLine}`);
                        onShowAlert('cannotExecuteLine');
                        return;
                    }

                    const topBlockId = vm.editingTarget.blocks.getTopLevelScript(blockId);
                    if (!topBlockId) {
                        // eslint-disable-next-line no-console
                        console.warn(`[handleExecuteLine] No top-level block for ${blockId}`);
                        onShowAlert('cannotExecuteLine');
                        return;
                    }

                    const blocks = vm.editingTarget.blocks;
                    const lineRange = converter.getLineRangeForTopLevelScript(topBlockId, blocks);

                    setExecutingLine(targetLine);
                    if (lineRange) {
                        doHighlightLineRange(lineRange.startLine, lineRange.endLine);
                    } else {
                        doHighlightLine(targetLine);
                    }

                    vm.runtime.toggleScript(topBlockId, {
                        target: vm.editingTarget,
                        stackClick: true,
                    });
                })
                .catch((error) => {
                    // eslint-disable-next-line no-console
                    console.error('[handleExecuteLine] Apply error:', error);
                    onShowAlert('convertRubyToBlocksError');
                });
        },
        [vm, rubyCode, intl, rubyVersion, onShowAlert, updateRubyCodeErrorsState, onDismissAlert],
    );
    const handleExecuteLineRef = useRef(handleExecuteLine);
    handleExecuteLineRef.current = handleExecuteLine;
    // The run button and the flag of a lesson with answers to write run its program the same way. The program is read
    // from where the lesson puts it: this tab may not have drawn the last one yet.
    useEffect(
        () =>
            setLessonRunner(() => {
                greenFlagRunRef.current += 1;
                handleExecuteLineRef.current(1, { lessonToRun: getLessonProgram() });
            }),
        [],
    );

    // The green flag on a tab other than the Japanese tab runs the blocks as they are, in the written
    // order (Issue #2858): the blocks may have been changed there. The runtime warnings find their
    // lines through the blocks last made from the Japanese, or are told without a line number.
    const runJapaneseBlocks = () => {
        const target = vm.editingTarget;
        if (!target) return;
        const scripts = japaneseScriptsToStart(target.blocks, vm.runtime);
        if (scripts.length === 0) return;
        if (runtimeWarningsRef.current) {
            const last = lastJapaneseRunRef.current;
            runtimeWarningsRef.current.startRun(
                last && last.targetId === target.id
                    ? last
                    : {
                          converter: { getLineForBlockId: () => null },
                          code: '',
                          sourceMap: null,
                          japanese: editorRef.current ? editorRef.current.getValue() : '',
                      },
            );
        }
        stopJapaneseRun();
        japaneseRunRef.current = runScriptsInOrder(vm.runtime, scripts, (topBlockId) =>
            vm.runtime.toggleScript(topBlockId, { target, stackClick: true }),
        );
    };
    const runJapaneseBlocksRef = useRef(runJapaneseBlocks);
    runJapaneseBlocksRef.current = runJapaneseBlocks;

    const renderDownloaderChildren = useCallback((_, downloadProjectCallback) => {
        downloadCallbackRef.current = downloadProjectCallback;
        return null;
    }, []);

    // --- Effects ---

    // Mount + Unmount
    useEffect(() => {
        vm.addListener('SCRIPT_GLOW_ON', handleScriptGlowOn);
        vm.addListener('SCRIPT_GLOW_OFF', handleScriptGlowOff);
        vm.addListener('VISUAL_REPORT', handleVisualReport);

        runtimeWarningsRef.current = new DnclRuntimeWarnings({
            vm,
            getEditor: () => editorRef.current,
            getMonaco: () => monacoRef.current,
            getIntl: () => intlRef.current,
            isActive: () => dnclModeRef.current,
            // The same count as `lessonLineNumbers`, for the numbers of the console
            getUnnumberedLineCount: () => {
                const shownLesson = getLessonProgram();
                return shownLesson ? promiseLineCount(shownLesson.program) : 0;
            },
        });

        window.smalruby = window.smalruby || {};
        window.smalruby.vm = vm;
        // Whether the visit of the Japanese tab has started (it starts once its Japanese is written):
        // the tests wait for it instead of a fixed time.
        window.smalruby.japaneseVisitStarted = () => japaneseVisitRef.current !== null;
        updateDebugGlobals(vm, {
            enabled: autoCorrectEnabledRef.current,
            settings: autoCorrectSettingsRef.current,
        });

        return () => {
            if (window.smalruby) delete window.smalruby.japaneseVisitStarted;
            vm.removeListener('SCRIPT_GLOW_ON', handleScriptGlowOn);
            vm.removeListener('SCRIPT_GLOW_OFF', handleScriptGlowOff);
            vm.removeListener('VISUAL_REPORT', handleVisualReport);
            dismissBubble(bubbleElRef.current);
            removeBubble(bubbleElRef.current);
            bubbleElRef.current = null;
            clearDecoration(executingLineDecorationRef.current);
            executingLineDecorationRef.current = null;
            if (resizeObserverRef.current) resizeObserverRef.current.disconnect();
            if (completionProviderManagerRef.current) {
                completionProviderManagerRef.current.dispose();
                completionProviderManagerRef.current = null;
            }
            if (contentChangeListenerRef.current) {
                contentChangeListenerRef.current.dispose();
                contentChangeListenerRef.current = null;
            }
            if (problemFormViewRef.current) {
                problemFormViewRef.current.dispose();
                problemFormViewRef.current = null;
            }
            if (dnclAutoOutdentRef.current) {
                dnclAutoOutdentRef.current.dispose();
                dnclAutoOutdentRef.current = null;
            }
            if (runtimeWarningsRef.current) {
                runtimeWarningsRef.current.dispose();
                runtimeWarningsRef.current = null;
            }
            if (blankTabRef.current) {
                blankTabRef.current.dispose();
                blankTabRef.current = null;
            }
            if (configChangeListenerRef.current) {
                configChangeListenerRef.current.dispose();
                configChangeListenerRef.current = null;
            }
            if (removePasteTransformRef.current) {
                removePasteTransformRef.current();
                removePasteTransformRef.current = null;
            }
            if (pasteListenerRef.current) {
                pasteListenerRef.current.dispose();
                pasteListenerRef.current = null;
            }
            if (pasteMutationObserverRef.current) {
                pasteMutationObserverRef.current.disconnect();
                pasteMutationObserverRef.current = null;
            }
            if (bodyMutationObserverRef.current) {
                bodyMutationObserverRef.current.disconnect();
                bodyMutationObserverRef.current = null;
            }
            if (furiganaDebounceTimerRef.current) {
                clearTimeout(furiganaDebounceTimerRef.current);
                furiganaDebounceTimerRef.current = null;
            }
        };
    }, [vm, handleScriptGlowOn, handleScriptGlowOff, handleVisualReport]);

    // Locale change
    useEffect(() => {
        loadMonacoLocale(locale);
    }, [locale]);

    // The furigana follows the locale.
    // Skip the initial render — initial state is already set correctly by useState.
    const localeInitRef = useRef(false);
    useEffect(() => {
        if (!localeInitRef.current) {
            localeInitRef.current = true;
            return;
        }
        if (isJapaneseLocale(locale)) {
            // Restore saved preferences when switching back to Japanese. The language follows
            // the tab, so the Japanese tab is chosen again by the user.
            setFuriganaEnabled(loadBool(FURIGANA_ENABLED_KEY, true));
        } else if (furiganaEnabled) {
            // Non-Japanese locale: no furigana, without updating its setting.
            setFuriganaEnabled(false);
        }
    }, [locale]);

    // Without the Japanese tab, the Code tab does not keep the blocks of Japanese: neither the ones of the last
    // visit when the page is opened, nor when the tab goes away (the class was left). The editor follows when the
    // Ruby tab is opened next, as with "use all blocks". In the Japanese tab, the effect below leaves it.
    // The blocks can be those of Japanese while the editor is in Ruby (the Japanese failed coming from the Code tab).
    useEffect(() => {
        if (japaneseOffered || !blocksOfJapanese) return;
        if (dnclModeRef.current && activeTabIndexRef.current === JAPANESE_TAB_INDEX) return;
        externalDnclExitCountRef.current += 1;
        noteStudentLeftJapaneseMode();
        onSetDnclMode(false);
    }, [japaneseOffered]);

    // Leaving Japanese from outside the editor (the notice of the Code tab, the extension
    // button, a lesson that does not allow Japanese): the Japanese tab gives way to the
    // Ruby tab. On the other tabs the editor follows when a text tab is opened next.
    // The Japanese tab is not offered in the other locales either (`japaneseOffered`). A line which cannot be read has
    // no Ruby, so the tab stays with it.
    // The Studuino mode (#3084) gives way to the Code tab instead, as if the student chose it: the
    // Japanese is made into blocks. It is done once: Japanese that cannot be made into blocks brings the
    // Japanese tab back with its errors, and it stays there until the student fixes it. Japanese text that
    // makes no Ruby is not an outside switch either: it stays, as when the student chose the Code tab (#2546).
    useEffect(() => {
        if (!studuinoMode) studuinoLeftJapaneseRef.current = false;
        const japaneseUnavailable = dnclModeLocked || !japaneseOffered;
        if (
            !japaneseOffered &&
            !dnclModeLocked &&
            !exitDnclModeExternallyRequested &&
            activeTabIndex === JAPANESE_TAB_INDEX &&
            dnclEditErrorRef.current
        ) {
            onKeepJapaneseTab();
            return;
        }
        if (!exitDnclModeExternallyRequested && !japaneseUnavailable) return;
        if (exitDnclModeExternallyRequested) {
            externalDnclExitCountRef.current += 1;
            noteStudentLeftJapaneseMode();
        }
        if (activeTabIndex === JAPANESE_TAB_INDEX) {
            if (!studuinoMode) {
                externalDnclExitRef.current = true;
                onActivateTab(RUBY_TAB_INDEX);
            } else if (!studuinoLeftJapaneseRef.current) {
                studuinoLeftJapaneseRef.current = true;
                if (!dnclEditErrorRef.current) externalDnclExitRef.current = true;
                onActivateTab(BLOCKS_TAB_INDEX);
            }
        }
        if (exitDnclModeExternallyRequested) onClearExitDnclModeRequest?.();
    }, [exitDnclModeExternallyRequested, dnclModeLocked, studuinoMode, japaneseOffered, activeTabIndex]);

    // The console is the stage of the Japanese mode (docs/dncl/design.md 5 章): it is shown while the
    // program is written in Japanese, in the Japanese tab and in the other tabs (a reload in the Code
    // tab shows it too, B31), and the Ruby tab gives the stage back. The editing target is a dependency
    // so that the console comes back after a project is loaded.
    // With the koshien practice game (not in the Studuino mode, whose column is the practice board), only the
    // Japanese tab shows the console: leaving it hides the console it showed, so that the game, the stage the
    // person chose or the console opened with `>_` is back as before the Japanese tab (#3741).
    const showsConsoleByDefault = shouldShowSmalrubyConsoleByDefault({
        dnclMode,
        dnclModeLocked,
        activeTabIndex,
        koshienGame,
    });
    // The Japanese tab can show the practice game too: choosing another sprite there does not show the console
    // over the game the person brought back (#4208).
    const consoleShownByDefaultRef = useRef(false);
    useEffect(() => {
        const action = defaultSmalrubyConsoleAction({
            showsConsoleByDefault,
            shownBefore: consoleShownByDefaultRef.current,
            koshienGame,
        });
        consoleShownByDefaultRef.current = showsConsoleByDefault;
        if (action === 'show') {
            onShowSmalrubyConsole?.();
        } else if (action === 'hideDefault') {
            onHideDefaultSmalrubyConsole?.();
        }
    }, [showsConsoleByDefault, koshienGame, editingTarget]);
    // The palette of the Japanese mode offers the console blocks (`表示する` / `【外部からの入力】`)
    // from the start, in a new project too (B32). Loading the extension does not change the project:
    // a project saves only the extensions its blocks use.
    useEffect(() => {
        if (!shouldLoadSmalrubyConsoleExtension({ dnclMode, dnclModeLocked })) return;
        loadSmalrubyConsoleExtension(vm).catch((error) => {
            console.error('Failed to load the console extension:', error); // eslint-disable-line no-console
        });
    }, [dnclMode, dnclModeLocked, editingTarget]);
    // The Ruby tab gives the stage back. With the koshien practice game, it is one of the tabs of the game: only the
    // console the Japanese tab showed is hidden, what the person opened or closed is kept (#4435, #4732).
    useEffect(() => {
        if (activeTabIndex === RUBY_TAB_INDEX) onHideSmalrubyConsole?.({ koshienGame });
    }, [activeTabIndex]);
    // `puts` / `gets` turn into the console when the extension is added (issue #2378).
    useConsoleRubyRefresh({
        vm,
        active: activeTabIndex === RUBY_TAB_INDEX && !dnclMode && !rubyCode.modified,
        onRefresh: () => {
            if (vm.editingTarget) updateRubyCodeTargetState(vm.editingTarget, rubyVersion);
        },
    });
    // A lesson that does not allow Japanese gives the stage back too, even when it starts in the
    // Code tab of the Japanese mode (the console shown there would hide the stage of the lesson).
    useEffect(() => {
        if (dnclModeLocked && dnclModeRef.current) onHideSmalrubyConsole?.();
    }, [dnclModeLocked]);

    // Furigana toggle effect
    useEffect(() => {
        if (!editorRef.current || !monacoRef.current) return;
        if (furiganaEnabled) {
            renderFurigana();
        } else {
            furiganaRendererRef.current.clear(editorRef.current);
        }
    }, [furiganaEnabled]);

    // --- A lesson with answers to write ---

    // Put a text in the editor as a new one: the undo does not bring back the text before it
    const replaceQuietly = useCallback((text) => {
        if (!editorRef.current || !editorRef.current.getModel()) return;
        isModeSwitchRef.current = true;
        editorTextOf(editorRef.current).show(text, { isNew: true });
        isModeSwitchRef.current = false;
    }, []);
    // The program of the lesson comes and goes through the props of the editor, which tells it as a change: not an edit
    // of the project (this layout effect runs before the effects of the editor, and the effect after them)
    const showsLesson = lesson !== null;
    useLayoutEffect(() => {
        isModeSwitchRef.current = true;
    }, [showsLesson]);
    useEffect(() => {
        isModeSwitchRef.current = false;
    }, [showsLesson]);
    // The mistakes stop the program only in the lesson, on any tab (docs/lessons/README.md)
    useEffect(() => {
        if (!showsLesson && runtimeWarningsRef.current) runtimeWarningsRef.current.goOn();
    }, [showsLesson]);
    // A choice in a blank does not change the text of the editor, and the next problem is not an edit: take the wavy
    // lines of the last run off here
    const lessonValues = lessonProgram ? lessonProgram.values : null;
    useEffect(() => {
        if (runtimeWarningsRef.current) runtimeWarningsRef.current.clearMarkers();
    }, [lessonProgramId, lessonValues]);
    // The lesson ended: the program the student wrote or chose becomes the program of the project, as if it had been
    // written in the Japanese tab.
    useKeptLessonProgram(
        lessonProgram,
        (text, { fillsBlanks }) => {
            if (!dnclModeRef.current) return;
            if (fillsBlanks) onShowAlert('lessonBlanksFilled');
            if (!editorRef.current) return;
            replaceQuietly(text);
            dispatchCode(text);
        },
        // Another project was opened, maybe before the lesson ended: its program is read again and written in Japanese.
        // The lines with an error went away with the lesson.
        () => {
            setDnclEditError(false);
            lessonRubyRef.current = null;
            if (vm.editingTarget) updateRubyCodeTargetState(vm.editingTarget, rubyVersion);
            dnclShownTargetIdRef.current = null;
            setDiscardedLessons((count) => count + 1);
        },
    );
    // During the lesson, the program it would leave if it ended now is the Ruby of the project, as if it had been written
    // in the Japanese tab: saving and submitting make it into blocks the usual way (lib/ruby-to-blocks-converter-hoc.jsx).
    // Put again when the project is made anew for the next challenge, once the tab has its sprite.
    const lessonSource = lesson && lesson.finalSource;
    const lessonId = lesson && lesson.id;
    const openedLessonRef = useRef({ id: null, source: null, targetId: null });
    useEffect(() => {
        if (!lesson) return;
        const { target } = rubyCode;
        if (!target || !vm.editingTarget || target.id !== vm.editingTarget.id) return;
        const { current: opened } = openedLessonRef;
        if (opened.id !== lessonId) {
            openedLessonRef.current = { id: lessonId, source: lessonSource, targetId: target.id };
        } else if (opened.targetId !== target.id) {
            // Another project was opened: the lesson is about to end, and its program does not go there
            if (!lessonStarting) return;
            opened.targetId = target.id;
        }
        const { errors, ruby, sourceMap } = dnclToRuby(lessonSource);
        setDnclEditError(errors.length > 0);
        if (errors.length > 0) {
            // The markers of the last conversion are taken off, as in the Japanese tab (dispatchCode): the lines
            // which cannot be read have their own
            if (rubyCode.errors.length > 0) updateRubyCodeErrorsState([]);
            return;
        }
        // The editor has no lines of the rules of the course, which are over the program in the project
        const addedLines = lessonSource.split('\n').length - lesson.program.split('\n').length;
        dnclSourceMapRef.current = Object.assign(Object.create(sourceMap), {
            rubyErrorsToDncl: (found) =>
                sourceMap
                    .rubyErrorsToDncl(found)
                    .map((error) => ({ ...error, row: Math.max(0, error.row - addedLines) })),
        });
        lessonRubyRef.current = ruby;
        if (rubyCode.code === ruby) return;
        // Opening a problem is not a change of the student
        if (openedLessonRef.current.source === lessonSource) onOpenLessonProgram(ruby);
        else onChange(ruby);
    }, [lessonId, lessonSource, rubyCode.code, rubyCode.target, editingTarget]);
    // For the places which save the project without converting (putLessonProgramInProject)
    const convertForLessonRef = useRef(null);
    convertForLessonRef.current = () => targetCodeToBlocksHOC(intl, { silent: true });
    useEffect(
        () =>
            setLessonPutter(async () => {
                const converter = await convertForLessonRef.current();
                if (converter.result) await converter.apply();
                return Boolean(converter.result);
            }),
        [],
    );
    // The rules of the problem over the program are not numbered: (01) is the first line of the program, as in the text
    const lessonPromises = lesson ? promiseLineCount(lesson.program) : 0;
    const lessonLineNumbers = useCallback(
        (line) => problemFormLineNumberLabels(line, lessonPromises),
        [lessonPromises],
    );
    const handleLessonReset = useCallback(() => {
        const { current: editor } = editorRef;
        if (!editor || !lessonRef.current) return;
        editor.pushUndoStop();
        editor.executeEdits('lesson-reset', [
            { range: editor.getModel().getFullModelRange(), text: lessonRef.current.firstProgram },
        ]);
        editor.pushUndoStop();
        editor.focus();
    }, []);
    const handleLessonRun = useCallback(() => {
        const { current: shownLesson } = lessonRef;
        // The button is the stop button while the program runs, as usual
        if (runningBlockIdRef.current) handleExecuteLineRef.current(1);
        else if (shownLesson && shownLesson.canRun) shownLesson.onRun();
    }, []);
    const lessonWords = (key, params) => intl.formatMessage(answerMessage(key), params);
    const lessonNote = lesson && lessonWords(lesson.blanks && !lesson.isLocked ? 'blankOnly' : 'readOnly');
    const lessonToolbar = lesson && {
        canRun: lesson.canRun,
        hasProgram: lesson.hasProgram,
        isEditable: lesson.isEditable,
        note: lessonNote,
        onReset: handleLessonReset,
        onRun: handleLessonRun,
        resetLabel: lessonWords('reset'),
        runTitle: lessonWords(lesson.canRun ? 'run' : lesson.runLocked),
    };
    // Every key is always given: @monaco-editor/react only updates the options it is given
    const lessonIsLocked = Boolean(lesson && !lesson.isEditable);
    const lessonEditorOptions = {
        readOnly: lessonIsLocked,
        readOnlyMessage: { value: lessonNote || '' },
        renderLineHighlight: lessonIsLocked ? 'none' : 'line',
        // A program which is only read shows the wavy lines of its run too (Monaco hides them by default)
        renderValidationDecorations: lesson ? 'on' : 'editable',
        scrollBeyondLastLine: !lesson,
    };

    // When code changes from blocks tab (Ruby → DNCL display), sync DNCL display
    const rubyCodeStr = rubyCode.code;
    const rubyCodeTargetId = rubyCode.target ? rubyCode.target.id : null;
    // The target the Japanese tab last showed, so that a target without a program empties it (Issue #2576).
    const dnclShownTargetIdRef = useRef(rubyCodeTargetId);
    const dnclShownRubyRef = useRef(rubyCodeStr);
    useEffect(() => {
        if (!dnclMode || !prismReady || !editorMounted) return;
        if (!editorRef.current || !monacoRef.current) return;
        const targetChanged = dnclShownTargetIdRef.current !== rubyCodeTargetId;
        const rubyChanged = dnclShownRubyRef.current !== rubyCodeStr;
        dnclShownTargetIdRef.current = rubyCodeTargetId;
        dnclShownRubyRef.current = rubyCodeStr;
        // The editor shows the program of a lesson, not of the project
        if (lessonRef.current) return;
        // A switch of the Ruby version that was stopped changes nothing: keep the lines with an error (Issue #2560).
        if (dnclEditErrorRef.current && !targetChanged && !rubyChanged) return;
        // The Ruby of the letters typed in this tab, maybe already older than the editor
        if (rubyChanged && typedRubyRef.current.isEcho(rubyCodeStr) && !targetChanged) return;
        // Only sync when the Ruby code changed externally (e.g., from blocks)
        // not from our own editor change (which already sets dnclDisplayCode)
        const japanese = editorRef.current.getValue();
        let editorRuby = dnclToRuby(japanese).ruby;
        if (rubyCodeStr && editorRuby !== rubyCodeStr) {
            // The Ruby of the blocks writes the console as `puts`, the Ruby of the editor as `console.puts`.
            const bareRuby = rubyForLeavingDncl(japanese, null, rubyCodeTargetRef.current);
            if (bareRuby === rubyCodeStr) editorRuby = bareRuby;
        }
        const text = japaneseTextForRuby({
            editorRuby,
            ruby: rubyCodeStr,
            targetChanged,
            toJapanese: (code) =>
                rubyToDncl(rubyInScriptOrder(rubyCodeTargetRef.current, code, rubyVersion), rubyCodeTargetRef.current)
                    .dncl,
        });
        if (text !== null) {
            setDnclEditError(false);
            setDnclDisplayCode(text);
        }
    }, [rubyCodeStr, rubyCodeTargetId, dnclMode, prismReady, editorMounted, rubyVersion, discardedLessons]);

    // The read mode is drawn only in the Japanese mode.
    useEffect(() => {
        if (problemFormViewRef.current) problemFormViewRef.current.sync();
    }, [dnclMode]);

    // Leaving the Japanese mode stops the runtime checks and takes their wavy lines off (Issue #2782).
    useEffect(() => {
        if (dnclMode || !runtimeWarningsRef.current) return;
        runtimeWarningsRef.current.stopChecks();
        runtimeWarningsRef.current.clearMarkers();
    }, [dnclMode]);

    // A key or a click on the stage right after editing the Ruby runs the edited program, as the
    // green flag does: the Ruby becomes blocks before the press reaches the VM (Issue #3043).
    useEffect(
        () =>
            installRubyInputGate(vm, {
                needsConversion: () =>
                    rubyNeedsConversion({
                        modified: rubyCodeModifiedRef.current,
                        target: rubyCodeTargetRef.current,
                        dnclMode: dnclModeRef.current,
                        japaneseEditError: dnclEditErrorRef.current,
                    }),
                convert: async () => {
                    const converter = await targetCodeToBlocksHOCRef.current(intlRef.current);
                    if (!converter.result) return false;
                    await converter.apply();
                    return true;
                },
            }),
        [vm],
    );

    // The green flag shows the read mode too, as the run button of the toolbar does (Issue #2380).
    // In the Japanese mode it runs the Japanese program as well, on any tab (Issues #2552, #2858).
    useEffect(() => {
        const handleProjectStart = () => {
            const shownProgram = getLessonProgram();
            if (shownProgram && shownProgram.stopsRunning) return;
            greenFlagRunRef.current += 1;
            const state = { dnclMode: dnclModeRef.current, activeTabIndex: activeTabIndexRef.current };
            const run = japaneseGreenFlagRun(state);
            if (run === 'japanese') {
                handleExecuteLineRef.current(1, { greenFlag: true });
                return;
            }
            if (dnclModeRef.current && problemFormViewRef.current) problemFormViewRef.current.showReadMode();
            if (run === 'blocks') runJapaneseBlocksRef.current();
        };
        vm.addListener('PROJECT_START', handleProjectStart);
        return () => vm.removeListener('PROJECT_START', handleProjectStart);
    }, [vm]);

    // The lock of the Japanese tab (lib/japanese-tab-lock.js): a page opened in the Japanese tab
    // (`?tab=japanese`) and a project made in Japanese keep the tab usable, and opening another project
    // with a block the Japanese cannot write makes it unusable for a while.
    useEffect(() => {
        if (getUrlParams().initialTab === JAPANESE_TAB_INDEX) markJapaneseUsable();
        const handleProjectLoaded = () => {
            projectMadeInJapaneseRef.current = noteJapaneseProjectLoaded(vm);
            // Opened while the Japanese tab is visited: the visit follows the project now open, not the one
            // before (a project with no mark no longer keeps the Japanese mode, issue #4521).
            japaneseVisitRef.current = noteJapaneseProjectOpened(japaneseVisitRef.current, {
                madeInJapanese: projectMadeInJapaneseRef.current,
                lesson: lessonModeRef.current,
            });
        };
        // The VM does not pass PROJECT_LOADED on: the runtime emits it
        vm.runtime.on('PROJECT_LOADED', handleProjectLoaded);
        return () => vm.runtime.removeListener('PROJECT_LOADED', handleProjectLoaded);
    }, [vm]);

    // Running anything while the Japanese tab is open makes the visit one that keeps the Japanese mode.
    useEffect(() => {
        const handleRunStart = () => {
            if (activeTabIndexRef.current === JAPANESE_TAB_INDEX) {
                markJapaneseUsable();
                japaneseVisitRef.current = noteJapaneseRun(japaneseVisitRef.current);
            }
        };
        vm.addListener('PROJECT_RUN_START', handleRunStart);
        return () => vm.removeListener('PROJECT_RUN_START', handleRunStart);
    }, [vm]);

    // Smalruby DNCL arrays start at index 0. A program written with 1-based
    // indices reads past the end of an array, where the VM silently returns
    // an empty value, so warn about such accesses in the editor. The markers
    // use their own owner so clearing conversion errors keeps them (Issue #1357).
    useEffect(() => {
        if (!editorRef.current || !monacoRef.current) return;
        // In a lesson with answers to write, the indices follow the rules of the course, and running tells the line
        const isTold = dnclMode && !lessonRef.current;
        const lines = isTold ? dnclDisplayCode.split('\n') : [];
        const hints = isTold ? findArrayIndexHints(dnclDisplayCode) : [];
        const markers = hints
            .filter((hint) => hint.line <= lines.length)
            .map((hint) => {
                const text = lines[hint.line - 1];
                const column = text.indexOf(hint.access);
                return {
                    startLineNumber: hint.line,
                    startColumn: column >= 0 ? column + 1 : 1,
                    endLineNumber: hint.line,
                    endColumn: column >= 0 ? column + hint.access.length + 1 : text.length + 1,
                    message: intl.formatMessage(
                        {
                            id: 'gui.rubyTab.dnclArrayIndexHint',
                            defaultMessage:
                                '{access} reads past the end of the array. In the Japanese tab of Smalruby, array indices start at 0 (the first element is {array}[0] and the last is {array}[{last}]). If the problem counts from 1, shift the index by 1, like {fixed}, or write "すべての配列の添字は 1 から始まる。" at the top of the program (the menu "A problem whose indices start at 1" writes it).',
                        },
                        hint,
                    ),
                    severity: monacoRef.current.MarkerSeverity.Warning,
                };
            });
        monacoRef.current.editor.setModelMarkers(editorRef.current.getModel(), DNCL_INDEX_HINT_OWNER, markers);
    }, [dnclMode, dnclDisplayCode, editorMounted, showsLesson, intl]);

    // The Japanese whose lines are told below: what the student writes in a lesson with answers to write too
    const writtenJapanese = lesson ? (lesson.isEditable && lesson.program) || '' : dnclDisplayCode;

    // `//` is the quotient in Smalruby DNCL, so a 共通テスト style `//` comment
    // (`a = 1 // 生徒番号`) converts without an error, into a different program.
    // Warn on such lines (see `slashCommentRows`) so that the user writes `#`.
    // The markers use their own owner so clearing conversion errors keeps them
    // (Issue #1192, #1711).
    useEffect(() => {
        if (!editorRef.current || !monacoRef.current) return;
        const lines = dnclMode ? writtenJapanese.split('\n') : [];
        const rows = dnclMode ? slashCommentRows(lines) : [];
        const message = intl.formatMessage({
            id: 'gui.rubyTab.dnclDoubleSlashHint',
            defaultMessage: 'In Smalruby, // is not a comment (it is integer division). Use # for comments.',
        });
        const markers = rows.map((row) => ({
            startLineNumber: row + 1,
            startColumn: 1,
            endLineNumber: row + 1,
            endColumn: lines[row].length + 1,
            message,
            severity: monacoRef.current.MarkerSeverity.Warning,
        }));
        monacoRef.current.editor.setModelMarkers(editorRef.current.getModel(), DNCL_SLASH_COMMENT_OWNER, markers);
    }, [dnclMode, writtenJapanese, editorMounted, intl]);

    // `+` with a string and `-` / `*` / `/` are worked out from the left, so in
    // `"残り" + a - 1` the `- 1` is taken from a string and only a number is shown.
    // The order is kept (Ruby reads it the same way); warn on such lines so that
    // the number part is put in parentheses (see `stringArithmeticRows`). The
    // markers use their own owner so clearing conversion errors keeps them
    // (Issue #1465).
    useEffect(() => {
        if (!editorRef.current || !monacoRef.current) return;
        const lines = dnclMode ? writtenJapanese.split('\n') : [];
        const rows = dnclMode ? stringArithmeticRows(lines) : [];
        const message = intl.formatMessage({
            id: 'gui.rubyTab.dnclStringArithmeticHint',
            defaultMessage:
                'With a string, - * / are worked out from the left, so "a" + x - 1 subtracts from the string "a" + x. Put the number part in parentheses, like "a" + (x - 1).',
        });
        const markers = rows.map((row) => ({
            startLineNumber: row + 1,
            startColumn: 1,
            endLineNumber: row + 1,
            endColumn: lines[row].length + 1,
            message,
            severity: monacoRef.current.MarkerSeverity.Warning,
        }));
        monacoRef.current.editor.setModelMarkers(editorRef.current.getModel(), DNCL_STRING_ARITHMETIC_OWNER, markers);
    }, [dnclMode, writtenJapanese, editorMounted, intl]);

    // DNCL that makes no Ruby is told on its lines, whether it was typed or
    // shown from blocks: the post-test loop (Issue #1626), the Ruby commands
    // (Issue #1679), the numbers of Ruby, a missing or extra closer (Issue
    // #1419) and a line that cannot be read. The markers use their own owner
    // so clearing conversion errors keeps them.
    useEffect(() => {
        if (!editorRef.current || !monacoRef.current) return;
        const errors = dnclMode ? dnclToRuby(writtenJapanese).errors : [];
        const lines = writtenJapanese.split('\n');
        const translated = (err) =>
            err.id === POST_TEST_LOOP_ERROR_ID ||
            err.id === BLANK_ERROR_ID ||
            err.id === UNSUPPORTED_COMMAND_ERROR_ID ||
            err.id === UNSUPPORTED_NUMBER_ERROR_ID ||
            err.id === FORBIDDEN_PREFIX_ERROR_ID;
        // `//` is integer division in Smalruby DNCL, never a comment (Issue #1192).
        const doubleSlashHint = intl.formatMessage({
            id: 'gui.rubyTab.dnclDoubleSlashHint',
            defaultMessage: 'In Smalruby, // is not a comment (it is integer division). Use # for comments.',
        });
        const markers = errors
            .filter((err) => err.line <= lines.length)
            .map((err) => {
                const lineEnd = lines[err.line - 1].length + 1;
                // A command, a number, `@` / `$` (issue #1674), a blank `□` (issue #2776) and a
                // misplaced `不定` (issue #3371) are marked where they are written.
                const command =
                    (err.id === UNSUPPORTED_COMMAND_ERROR_ID ||
                        err.id === BLANK_ERROR_ID ||
                        err.id === NIL_PLACEMENT_ERROR_ID ||
                        err.id === UNSUPPORTED_NUMBER_ERROR_ID ||
                        err.id === FORBIDDEN_PREFIX_ERROR_ID) &&
                    err.column + err.name.length <= lineEnd;
                const [hinted] = translated(err)
                    ? [{ text: dnclErrorText(err) }]
                    : withDoubleSlashHint([{ row: err.line - 1, text: err.message }], lines, doubleSlashHint);
                return {
                    startLineNumber: err.line,
                    startColumn: command ? err.column : 1,
                    endLineNumber: err.line,
                    endColumn: command ? err.column + err.name.length : lineEnd,
                    message: hinted.text,
                    severity: monacoRef.current.MarkerSeverity.Error,
                };
            });
        monacoRef.current.editor.setModelMarkers(editorRef.current.getModel(), DNCL_UNSUPPORTED_OWNER, markers);
    }, [dnclMode, writtenJapanese, editorMounted, dnclErrorText, intl]);

    // Japanese that makes Ruby with no blocks (`a, b = b, a`, `"a" + 1`, a change of an argument)
    // is told on its lines while the student writes, a moment after the last key (Issue #2547).
    // A later check wins over one still running.
    const japaneseBlocksCheckRef = useRef(0);
    useEffect(() => {
        const check = ++japaneseBlocksCheckRef.current;
        if (!dnclMode) {
            showJapaneseBlockErrors([]);
            return;
        }
        const timer = setTimeout(async () => {
            const errors = await checkJapaneseBlocks(writtenJapanese);
            if (check !== japaneseBlocksCheckRef.current || !dnclModeRef.current) return;
            showJapaneseBlockErrors(errors || []);
        }, JAPANESE_BLOCKS_CHECK_DELAY_MS);
        return () => clearTimeout(timer);
    }, [dnclMode, writtenJapanese, editorMounted, rubyCode.target, rubyVersion]);

    // componentDidUpdate equivalent
    const prevPropsRef = useRef(null);
    // Guard against starting a second Ruby→blocks conversion while one is
    // already running. The conversion's own side effects (extension loads,
    // emitWorkspaceUpdate, alerts) re-render this component while
    // rubyCode.modified is still true, so without this guard the effect
    // below starts the whole convert+apply pipeline twice per tab switch
    // (issue #710).
    const conversionInFlightRef = useRef(false);
    // When the user leaves the Ruby tab with modified code, this holds the
    // tab they were headed to. The effect below bounces back to the Ruby tab
    // while the conversion runs and activates this destination once the
    // blocks were applied successfully. RubyTab is the single owner of this
    // transition (the equivalent hook that used to live in containers/gui.jsx
    // was removed to stop the two pipelines from racing — issue #710).
    const pendingDestinationTabRef = useRef(null);
    // The question about the v1 code is on the screen (Issue #3118). Until the answer, the effect below does
    // nothing and keeps prev, so that the changes it was handling (a tab, a sprite) are handled after it.
    const askingV1Ref = useRef(false);
    useEffect(() => {
        const prev = prevPropsRef.current;
        const savePrev = () => {
            prevPropsRef.current = {
                rubyVersion,
                locale,
                activeTabIndex,
                isVisible,
                editingTarget,
                rubyCode,
                blocksTabVisible,
            };
        };

        if (!prev) {
            savePrev();
            return;
        }

        if (askingV1Ref.current) return;

        // Japanese text that makes no Ruby is only in the editor: leaving the Japanese tab or
        // the sprite would write the program again from the blocks, and the lines the student
        // typed would be lost without a word (Issue #2546). Stay, as the Ruby tab stays when
        // its Ruby cannot be converted, and keep prev so that coming back is no change at all.
        // A switch asked from outside the editor (a lesson, the notice of the Code tab) is not stopped.
        if (dnclEditErrorRef.current && dnclModeRef.current) {
            const leavingTab = prev.activeTabIndex === JAPANESE_TAB_INDEX && activeTabIndex !== JAPANESE_TAB_INDEX;
            const heldTarget = rubyCode.target ? vm.runtime.getTargetById(rubyCode.target.id) : null;
            const leavingTarget =
                editingTarget !== prev.editingTarget && heldTarget && vm.editingTarget !== heldTarget;
            if (leavingTab && externalDnclExitRef.current) {
                setDnclEditError(false);
            } else if (leavingTab || leavingTarget) {
                if (leavingTarget) vm.setEditingTarget(heldTarget.id);
                if (leavingTab) onActivateTab(JAPANESE_TAB_INDEX);
                onShowAlert('convertJapaneseError');
                return;
            }
            // The sprite the text was written for is gone (a project was loaded): nothing to keep.
            if (editingTarget !== prev.editingTarget && !heldTarget) setDnclEditError(false);
        }
        // A visit of the Japanese tab (docs/design-system/textbook-layout.md の「何もせずに戻ったら日本語モードを
        // 抜ける」): it starts when the tab is opened from another tab, and leaving it without making anything
        // gives the usual mode back. A switch asked from outside (a lesson, the notice) is not a visit, nor is
        // the way back while the Ruby edited before is made into blocks (the bounce below): the visit was
        // already judged, and the palette is still to be put back.
        if (
            prev.activeTabIndex !== JAPANESE_TAB_INDEX &&
            activeTabIndex === JAPANESE_TAB_INDEX &&
            pendingDestinationTabRef.current === null
        ) {
            japaneseVisitRef.current = null;
            japaneseVisitPendingRef.current = true;
            onClearPaletteRestoreRequest?.();
        }
        // The Ruby tab opened in the Japanese mode writes the program in Ruby: the student left the Japanese mode.
        if (prev.activeTabIndex !== RUBY_TAB_INDEX && activeTabIndex === RUBY_TAB_INDEX && dnclModeRef.current) {
            noteStudentLeftJapaneseMode();
        }
        if (prev.activeTabIndex === JAPANESE_TAB_INDEX && activeTabIndex !== JAPANESE_TAB_INDEX) {
            const untouched =
                leavesJapaneseMode(japaneseVisitRef.current) && dnclModeRef.current && !externalDnclExitRef.current;
            japaneseVisitRef.current = null;
            japaneseVisitPendingRef.current = false;
            if (untouched) {
                onRequestPaletteRestore?.();
                // The Ruby tab writes in Ruby anyway (leaveJapaneseTab below).
                if (!isTextTabIndex(activeTabIndex)) leaveJapaneseModeUntouched();
            }
        }
        if (activeTabIndex !== JAPANESE_TAB_INDEX) externalDnclExitRef.current = false;

        // The label of the `ruby_tab/open` GA event: the language of the tab that was
        // opened (the Japanese tab is 'dncl'), not the transient state of the editor
        // while it is switched.
        const rubyTabOpenLabel =
            isVisible && !prev.isVisible
                ? activeTabIndex === JAPANESE_TAB_INDEX
                    ? 'dncl'
                    : furiganaEnabledRef.current
                      ? 'furigana'
                      : 'ruby'
                : null;

        // Ruby version change
        if (rubyVersion !== prev.rubyVersion) {
            if (rubyVersion === lastProcessedVersionRef.current) {
                savePrev();
                return;
            }
            handleRubyVersionChange(prev.rubyVersion, rubyVersion);
        }

        const wasTextTab = isTextTabIndex(prev.activeTabIndex);
        const isTextTab = isTextTabIndex(activeTabIndex);

        // Tab switch away → dismiss bubble
        if (wasTextTab && activeTabIndex !== prev.activeTabIndex) {
            handleDismissBubbleStable();
        }

        // Between the Ruby tab and the Japanese tab: the same editor shows the
        // program in the language of the tab (docs/dncl/design.md 1 章).
        if (wasTextTab && isTextTab && activeTabIndex !== prev.activeTabIndex) {
            const toJapanese = activeTabIndex === JAPANESE_TAB_INDEX;
            if (toJapanese) {
                enterJapaneseTab();
            } else {
                leaveJapaneseTab();
            }
            try {
                analytics.event({
                    category: 'mode_switch',
                    action: 'change',
                    label: toJapanese ? 'dncl' : furiganaEnabledRef.current ? 'furigana' : 'ruby',
                });
            } catch (_e) {
                // Swallow analytics failures so the editor never breaks.
            }
        }

        // Leaving the Ruby tab (or the Japanese tab) with modified code: remember
        // the destination tab and immediately bounce back to that tab while the
        // conversion runs. The conversion itself is started by the
        // `modified` block below, and the destination is activated once the
        // blocks were applied successfully.
        if (wasTextTab && !isTextTab && rubyCode.modified) {
            pendingDestinationTabRef.current = activeTabIndex;
            onActivateTab(prev.activeTabIndex);
        }

        // Visibility off → clear errors
        if (prev.isVisible && !isVisible) {
            if (editorRef.current && monacoRef.current) {
                clearErrors();
            }
        }

        // Code change (not modified) → clear errors
        if (rubyCode.code !== prev.rubyCode.code && !rubyCode.modified) {
            clearErrors();
        }

        // The edited code was made into blocks outside the tab (the autosave to a computer file, the
        // save now, Ctrl+S, the green flag): its errors are out of date (Issue #3662). The flows of this tab clear
        // them on their own; clearing again changes nothing.
        if (isConvertedToBlocks(prev.rubyCode, rubyCode)) {
            clearErrors({ focusEditor: false });
        }

        // Error display
        if (rubyCode.errors !== prev.rubyCode.errors) {
            showErrors(rubyCode.errors);
        }

        // Modified → convert to blocks
        let modified = rubyCode.modified;
        const targetId = rubyCode.target ? rubyCode.target.id : null;
        const changedTarget = vm.editingTarget && rubyCode.target && vm.editingTarget.id !== targetId;
        // A lesson with answers to write has no list of the sprites: the project was made anew (the next challenge)
        // or another one was opened. The program of the lesson went away with the project before.
        if (modified && changedTarget && lessonRubyRef.current === rubyCode.code) {
            lessonRubyRef.current = null;
            modified = false;
        }
        if (modified) {
            if (changedTarget || blocksTabVisible || pendingDestinationTabRef.current !== null) {
                if (String(rubyVersion) === '2' && !v1PromptDismissed && containsV1Code(rubyCode.code)) {
                    askingV1Ref.current = true;
                    askConfirm(v1ConfirmMessages).then((switchToV1) => {
                        askingV1Ref.current = false;
                        // Either answer changes the settings, which runs this effect again.
                        if (switchToV1) {
                            // Stay on the Ruby tab after switching versions; the
                            // version-change flow runs its own conversion.
                            pendingDestinationTabRef.current = null;
                            onRevertRubyVersion('1');
                        } else {
                            onDismissV1Prompt();
                        }
                    });
                    return;
                }
                if (!conversionInFlightRef.current) {
                    conversionInFlightRef.current = true;
                    targetCodeToBlocksHOC(intl)
                        .then((converter) => {
                            if (converter.result) {
                                return converter.apply().then(() => {
                                    modified = false;
                                    clearErrors();
                                    // Leaving the Japanese tab makes the blocks again (new ids): the green
                                    // flag on the other tabs finds the lines through them (Issue #2858).
                                    if (dnclModeRef.current && rubyCode.target) {
                                        lastJapaneseRunRef.current = japaneseRunToKeep({
                                            targetId: rubyCode.target.id,
                                            converter,
                                            code: rubyCode.code,
                                            sourceMap: dnclSourceMapRef.current,
                                            japanese: editorRef.current ? editorRef.current.getValue() : '',
                                        });
                                    }
                                    // The HOC synced the modules to the other sprites in the apply
                                    // (v2, Issue #3562)
                                    if (!modified) {
                                        const etChanged = editingTarget && editingTarget !== prev.editingTarget;
                                        if ((isVisible && !prev.isVisible) || etChanged) {
                                            updateRubyCodeTargetState(vm.editingTarget, rubyVersion);
                                        }
                                    }
                                    if (isVisible && !prev.isVisible) {
                                        if (editorRef.current) {
                                            if (!isFocusKeptByLesson()) editorRef.current.focus();
                                            editorRef.current.layout();
                                        }
                                    }
                                    // The user was headed to another tab when
                                    // the conversion started — take them
                                    // there now that the blocks are applied.
                                    if (pendingDestinationTabRef.current !== null) {
                                        const destination = pendingDestinationTabRef.current;
                                        pendingDestinationTabRef.current = null;
                                        onActivateTab(destination);
                                    }
                                });
                            }
                            showErrors(converter.errors);
                        })
                        .catch((error) => {
                            // apply() failed and rolled the target back
                            // (issue #710) — surface the error instead of
                            // letting it vanish as an unhandled rejection.
                            // eslint-disable-next-line no-console
                            console.error('[RubyTab] Ruby to blocks apply error:', error);
                            onShowAlert('convertRubyToBlocksError');
                        })
                        .finally(() => {
                            conversionInFlightRef.current = false;
                            // Conversion failed or produced errors: stay on
                            // the Ruby tab so the user can fix the code.
                            pendingDestinationTabRef.current = null;
                        });
                }
            }
        }

        // The code was made into blocks outside the tab while the question about the v1 code was on the
        // screen: nothing is left to convert, so go to the tab the user was headed to.
        if (!modified && pendingDestinationTabRef.current !== null && !conversionInFlightRef.current) {
            const destination = pendingDestinationTabRef.current;
            pendingDestinationTabRef.current = null;
            onActivateTab(destination);
        }

        if (!modified) {
            const etChanged = editingTarget && editingTarget !== prev.editingTarget;
            if ((isVisible && !prev.isVisible) || etChanged) {
                // Coming to the Ruby tab or the Japanese tab with the program in
                // Japanese: fall back to Ruby so blocks→Ruby generation works. In the
                // Ruby tab this is the end; in the Japanese tab the program is written
                // in Japanese again once the Ruby is ready (docs/dncl/design.md 1 章).
                const becameVisible = isVisible && !prev.isVisible;
                const wasDncl = becameVisible && dnclModeRef.current;
                const wantJapanese = becameVisible && activeTabIndex === JAPANESE_TAB_INDEX;
                // The blocks the Code tab told are told again only if the Japanese fails again.
                if (becameVisible) onSetCodeTabProblems([]);
                // The Code tab kept the notice after the Japanese failed (issue #2654): the Ruby tab
                // writes in Ruby, so the blocks are not narrowed any more.
                if (becameVisible && !wantJapanese && japaneseKeptForCodeTabRef.current) {
                    japaneseKeptForCodeTabRef.current = false;
                    onSetDnclMode(false);
                }
                if (wasDncl) {
                    dnclModeRef.current = false;
                    setDnclMode(false);
                    // Coming back to the Japanese tab, the program is still written in Japanese while
                    // it is checked: the Code tab, opened before the check ends, keeps the notice and
                    // the blocks of Japanese. enterJapaneseTab clears it when Japanese fails (issue #2607).
                    if (!wantJapanese) onSetDnclMode(false);
                    setFuriganaEnabled(isJapaneseLocale(locale) && loadBool(FURIGANA_ENABLED_KEY, true));
                    if (typeof window !== 'undefined' && window.localStorage) {
                        window.localStorage.setItem(DNCL_MODE_KEY, 'false');
                    }
                    if (editorRef.current && monacoRef.current) {
                        monacoRef.current.editor.setModelLanguage(editorRef.current.getModel(), 'smalruby');
                    }
                }
                // Write the program in Japanese after React re-renders with the new
                // Ruby code. The Ruby is given, not read from the editor: the editor
                // may still hold the Japanese of before, which would be read as wrong
                // Ruby and send the student to the Ruby tab (issue #2577).
                // The Ruby is generated once here and given to the reducer and to the
                // Japanese tab, which do not generate it again (issue #1731, D59).
                if (wantJapanese) {
                    const rubyTarget = vm.editingTarget;
                    const ruby = RubyGenerator.targetToCode(rubyTarget, { version: rubyVersion });
                    updateRubyCodeTargetState(rubyTarget, rubyVersion, ruby);
                    const externalExitCount = externalDnclExitCountRef.current;
                    requestAnimationFrame(() => {
                        setTimeout(() => {
                            enterJapaneseTab({ ruby, rubyTarget, externalExitCount, fromCodeTab: true });
                        }, 0);
                    });
                } else {
                    updateRubyCodeTargetState(vm.editingTarget, rubyVersion);
                }
            }
        }

        if (isVisible && !prev.isVisible) {
            if (editorRef.current) {
                if (!isFocusKeptByLesson()) editorRef.current.focus();
                editorRef.current.layout();
            }
            onMarkRubyTabUsed();
            try {
                analytics.event({
                    category: 'ruby_tab',
                    action: 'open',
                    label: rubyTabOpenLabel,
                });
            } catch (_e) {
                // Swallow analytics failures so the editor never breaks.
            }
        }

        updateDebugGlobals(vm, {
            enabled: autoCorrectEnabled,
            settings: autoCorrectSettings,
        });
        savePrev();
    });

    // --- Render ---

    const { code, fontSize } = rubyCode;

    return (
        <>
            <div
                ref={containerRef}
                className={styles.editorContainer}
                // The editor moves down by the band of a paste to report (#2379).
                style={{
                    '--dncl-paste-report-height': `${dnclMode && pasteReport ? pasteReportHeight : 0}px`,
                    '--lesson-foot-height': `${lesson ? lessonFootHeight : 0}px`,
                }}
                // The place the hints of a lesson with answers point at (lib/lessons/hint-targets.js ANSWER_PROGRAM)
                data-testid={lesson ? 'lesson-answer-program-area' : null}
            >
                <RubyToolbar
                    editingTarget={vm.editingTarget}
                    vm={vm}
                    editorRef={editorRef.current}
                    onSelectTarget={handleSelectTarget}
                    onDownload={handleDownload}
                    onDownloadJapanese={handleDownloadJapanese}
                    onInsertClass={handleInsertClass}
                    onExecuteLine={handleExecuteLine}
                    onDismissBubble={handleDismissBubbleStable}
                    isRunning={!!runningBlockId}
                    canUndo={canUndo}
                    canRedo={canRedo}
                    furiganaEnabled={furiganaEnabled}
                    onToggleFurigana={handleToggleFurigana}
                    autoCorrectEnabled={autoCorrectEnabled}
                    onToggleAutoCorrect={handleToggleAutoCorrect}
                    onOpenAutoCorrectSettings={handleOpenAutoCorrectSettings}
                    onPreviewRubyScript={handlePreviewRubyScript}
                    dnclMode={dnclMode}
                    dnclValidating={dnclValidating}
                    onCopyProblemForm={handleCopyProblemForm}
                    readMode={problemFormShown}
                    onToggleReadMode={handleToggleReadMode}
                    problemSettingsPatternId={problemSettingsPatternId}
                    onOpenProblemSettings={handleOpenProblemSettings}
                    onProblemSettingsPlaceChange={setProblemSettingsInBand}
                    commandListOpen={commandListShown}
                    onToggleCommandList={
                        commandListLanguage && (!lesson || lesson.limits.commandList) ? handleToggleCommandList : null
                    }
                    lesson={lessonToolbar}
                    locale={locale}
                />
                {/* The name of the language over the editor of the Japanese tab
                    (docs/dncl/design.md 1 章) */}
                {(dnclMode || dnclValidating) && (
                    <div className={styles.languageBand} data-testid="ruby-tab-language-band">
                        <span className={styles.languageName}>
                            {intl.formatMessage(languageBandMessages.japanese)}
                        </span>
                        {lesson && lesson.promises.length > 0 && (
                            <span className={styles.languageBandRules} data-testid="lesson-answer-promise">
                                <span>{lessonWords('promise', { text: lesson.promises.join(' ') })}</span>
                            </span>
                        )}
                        {dnclMode && !lesson && problemSettingsInBand && (
                            <span className={styles.languageBandRules}>
                                <ProblemSettingsBandItem patternId={problemSettingsPatternId} />
                            </span>
                        )}
                    </div>
                )}
                {dnclMode && pasteReport && (
                    <DnclPasteReport report={pasteReport} vm={vm} onHeightChange={setPasteReportHeight} />
                )}
                {commandListLanguage && commandListShown && (
                    <div
                        className={classNames(styles.commandListSlot, {
                            [styles.commandListSlotWithBand]: dnclMode || dnclValidating,
                            [styles.commandListSlotOverlay]: commandListOverlay,
                        })}
                    >
                        <CommandList
                            language={commandListLanguage}
                            overlay={commandListOverlay}
                            showNames={!dnclMode && furiganaEnabled}
                            note={
                                commandListLanguage.narrowed
                                    ? intl.formatMessage(commandListMessages.lessonNote)
                                    : null
                            }
                            onInsert={handleInsertCommand}
                        />
                    </div>
                )}
                <div
                    className={classNames(styles.editorWrapper, {
                        [styles.editorWrapperWithBand]: dnclMode || dnclValidating,
                        [styles.editorWrapperWithCommandList]:
                            commandListLanguage && commandListShown && !commandListOverlay,
                    })}
                    // レッスンのヒントがエディタと行を指すときの目印（lib/lessons/hint-targets.js の RUBY_EDITOR）
                    data-testid="ruby-editor"
                >
                    <SyncedEditor
                        key={locale}
                        height="100%"
                        language={dnclMode ? 'dncl' : 'smalruby'}
                        beforeMount={defineEditorThemes}
                        onMount={handleEditorDidMount}
                        onChange={handleEditorChange}
                        options={{
                            fontSize: fontSize || DEFAULT_FONT_SIZE,
                            fontFamily: 'Monaco, Menlo, Consolas, "source-code-pro", monospace',
                            minimap: { enabled: false },
                            // The problem form of the Japanese mode shows no dots for the
                            // spaces and no indent guides, and the line numbers as (01).
                            renderWhitespace: problemFormShown ? 'none' : 'all',
                            guides: { indentation: !problemFormShown },
                            lineNumbers: lesson ? lessonLineNumbers : dnclMode ? problemFormLineNumberLabels : 'on',
                            lineNumbersMinChars: dnclMode ? lineNumbersMinChars : 5,
                            ...lessonEditorOptions,
                            // The Japanese tab writes the standard form indented 4 spaces (as
                            // ja-notation and the snippets write it), so Enter after `:` and Tab
                            // indent by 4 there too.
                            tabSize: dnclMode ? 4 : 2,
                            fixedOverflowWidgets: true,
                            wordBasedSuggestions: 'off',
                            autoIndent: 'full',
                            // The editor forgets the `]` it put after a line break inside the
                            // brackets, and the `]` typed then became `]]` (issue #5897).
                            autoClosingOvertype: 'always',
                            // Android Chrome でキーボード出現により親 div の高さが
                            // 縮んだとき、Monaco を ResizeObserver で自動再レイアウト
                            // させる。未設定だと内部キャッシュ寸法のままになり、
                            // キーボードに隠れた領域に caret が残って入力できない。
                            automaticLayout: true,
                        }}
                        theme={dnclMode ? JAPANESE_PAPER_THEME : 'vs'}
                        value={lesson ? lesson.program : dnclMode ? dnclDisplayCode : code}
                        place={lesson ? `lesson:${lesson.id}` : placeIn(dnclMode ? 'dncl' : 'smalruby')}
                        places={placesOf(vm)}
                        width="100%"
                    />
                    {/* Switching to or from DNCL starts the consultation again: the question, the
                        answer and the two versions are in the language of the mode (#1402). */}
                    {!lesson && (
                        <GenaiConcierge
                            key={dnclMode ? 'genai-dncl' : 'genai-ruby'}
                            vm={vm}
                            rubyTab
                            dnclMode={dnclMode}
                            createAdapter={genaiAdapterRef.current}
                        />
                    )}
                </div>
                {lesson && mounted && (
                    <LessonEditor
                        editor={mounted.editor}
                        lesson={lesson}
                        monaco={mounted.monaco}
                        onHeightChange={setLessonFootHeight}
                        onOpen={replaceQuietly}
                    />
                )}
            </div>
            {/* Hidden RubyDownloader for storing download callback */}
            <RubyDownloader
                onConversionError={handleConversionError}
                onSaveError={handleAISaveError}
                onSaveFinished={handleAISaveFinished}
            >
                {renderDownloaderChildren}
            </RubyDownloader>
            <div className={styles.zoomControlsWrapper} hidden={Boolean(lesson)}>
                {handyFeatures && (
                    <button
                        className={styles.zoomButton}
                        data-testid="ruby-screenshot"
                        title="Rubyコードを画像として保存"
                        onClick={handleScreenshot}
                    >
                        <img
                            alt="Rubyコードを画像として保存"
                            className={styles.zoomIcon}
                            draggable={false}
                            src={cameraIcon}
                        />
                    </button>
                )}
                <button className={styles.zoomButton} data-testid="ruby-zoom-in" onClick={handleZoomIn}>
                    <img src="./static/blocks-media/default/zoom-in.svg" className={styles.zoomIcon} />
                </button>
                <button className={styles.zoomButton} data-testid="ruby-zoom-out" onClick={handleZoomOut}>
                    <img src="./static/blocks-media/default/zoom-out.svg" className={styles.zoomIcon} />
                </button>
                <button className={styles.zoomButton} data-testid="ruby-zoom-reset" onClick={handleZoomReset}>
                    <img src="./static/blocks-media/default/zoom-reset.svg" className={styles.zoomIcon} />
                </button>
            </div>
            {showAutoCorrectModal && (
                <AutoCorrectModal
                    settings={autoCorrectSettings}
                    onSettingChange={handleAutoCorrectSettingChange}
                    onRequestClose={handleCloseAutoCorrectSettings}
                />
            )}
            {showProblemSettingsModal && (
                <ProblemSettingsModal
                    currentPatternId={problemSettingsPatternId}
                    onDecide={handleSelectSettingsPattern}
                    onRequestClose={handleCloseProblemSettings}
                />
            )}
            {showScriptPreview && (
                <RubyScriptPreview
                    code={previewCode}
                    title={dnclMode ? intl.formatMessage(rubyToolbarMessages.previewRubyOfJapanese) : null}
                    onClose={handleCloseScriptPreview}
                />
            )}
        </>
    );
};

RubyTab.propTypes = {
    blocksTabVisible: PropTypes.bool,
    editingTarget: PropTypes.string,
    intl: intlShape.isRequired,
    isVisible: PropTypes.bool,
    onChange: PropTypes.func,
    onConvertedRubyCode: PropTypes.func,
    onOpenLessonProgram: PropTypes.func,
    onRequestCloseFile: PropTypes.func,
    onProjectTelemetryEvent: PropTypes.func,
    onSetAiSaveStatus: PropTypes.func,
    onClearAiSaveStatus: PropTypes.func,
    onFontSizeChange: PropTypes.func,
    onRevertRubyVersion: PropTypes.func,
    onShowAlert: PropTypes.func,
    onDismissAlert: PropTypes.func,
    onMarkRubyTabUsed: PropTypes.func,
    rubyCode: rubyCodeShape,
    rubyVersion: PropTypes.string,
    targetCodeToBlocks: PropTypes.func,
    updateRubyCodeErrorsState: PropTypes.func,
    updateRubyCodeTargetState: PropTypes.func,
    vm: PropTypes.instanceOf(VM).isRequired,
    projectTitle: PropTypes.string,
    locale: PropTypes.string,
    activeTabIndex: PropTypes.number,
    v1PromptDismissed: PropTypes.bool,
    onDismissV1Prompt: PropTypes.func,
    onSetDnclMode: PropTypes.func,
    onSetJapaneseEditError: PropTypes.func,
    onSetCodeTabProblems: PropTypes.func,
    exitDnclModeExternallyRequested: PropTypes.bool,
    dnclModeLocked: PropTypes.bool,
    japaneseOffered: PropTypes.bool,
    // Whether the Code tab shows only the blocks that can be written in Japanese
    blocksOfJapanese: PropTypes.bool,
    onKeepJapaneseTab: PropTypes.func,
    lessonMode: PropTypes.bool,
    lessonAsksLine: PropTypes.bool,
    // A challenge is being started: the project is being made anew for it
    lessonStarting: PropTypes.bool,
    lessonAllowedBlocks: PropTypes.object,
    studuinoMode: PropTypes.bool,
    handyFeatures: PropTypes.bool,
    onClearExitDnclModeRequest: PropTypes.func,
    onActivateTab: PropTypes.func,
    onShowSmalrubyConsole: PropTypes.func,
    onHideSmalrubyConsole: PropTypes.func,
    onHideDefaultSmalrubyConsole: PropTypes.func,
    onRequestPaletteRestore: PropTypes.func,
    onClearPaletteRestoreRequest: PropTypes.func,
};

const mapStateToProps = (state) => ({
    blocksTabVisible: state.scratchGui.editorTab.activeTabIndex === BLOCKS_TAB_INDEX,
    editingTarget: state.scratchGui.targets.editingTarget,
    rubyCode: state.scratchGui.rubyCode,
    rubyVersion: state.scratchGui.settings.rubyVersion,
    vm: state.scratchGui.vm,
    projectTitle: state.scratchGui.projectTitle,
    locale: state.locales.locale,
    activeTabIndex: state.scratchGui.editorTab.activeTabIndex,
    v1PromptDismissed: state.scratchGui.settings.v1PromptDismissed,
    exitDnclModeExternallyRequested: state.scratchGui.dnclMode.exitDnclModeExternallyRequested,
    // A lesson that does not allow the Japanese mode (#1741), and the Studuino mode (#3084)
    dnclModeLocked: !getLessonDnclModeAllowed(state) || isStuduinoMode(state),
    studuinoMode: isStuduinoMode(state),
    japaneseOffered: isJapaneseTabOffered(state),
    blocksOfJapanese: Boolean(state.scratchGui.dnclMode.dnclMode),
    // The camera shows only with the handy features on, like the one above the blocks (textbook layout)
    handyFeatures: selectHandyFeaturesShown(state),
    // The command list of a lesson in the Ruby tab (#3041); the same reference while the challenge is open
    lessonMode: isLessonMode(state),
    lessonAllowedBlocks: getLessonAllowedBlocks(state),
    lessonAsksLine: isAskingRubyLine(state),
    lessonStarting: Boolean(state.scratchGui.lessonMode?.pendingChallengeId),
});

const mapDispatchToProps = (dispatch) => ({
    onChange: (code) => {
        dispatch(updateRubyCode(code));
        dispatch(setProjectChanged());
    },
    onConvertedRubyCode: () => dispatch(convertedRubyCode()),
    onOpenLessonProgram: (code) => dispatch(updateRubyCode(code)),
    updateRubyCodeErrorsState: (errors) => dispatch(updateRubyCodeErrors(errors)),
    updateRubyCodeTargetState: (target, version, code) => dispatch(updateRubyCodeTarget(target, version, code)),
    onRevertRubyVersion: (version) => dispatch(setRubyVersion(version)),
    onShowAlert: (alertId) => showAlertWithTimeout(dispatch, alertId),
    onDismissAlert: (alertId) => dispatch(closeAlertWithId(alertId)),
    onRequestCloseFile: () => dispatch(closeFileMenu()),
    onSetAiSaveStatus: (status) => dispatch(setAiSaveStatus(status)),
    onClearAiSaveStatus: () => dispatch(clearAiSaveStatus()),
    onFontSizeChange: (fontSize) => dispatch(updateRubyFontSize(fontSize)),
    onMarkRubyTabUsed: () => dispatch(markRubyTabUsed()),
    onDismissV1Prompt: () => dispatch(dismissV1Prompt()),
    onSetDnclMode: (dnclMode) => dispatch(setDnclModeAction(dnclMode)),
    onSetJapaneseEditError: (error) => dispatch(setJapaneseEditError(error)),
    onSetCodeTabProblems: (problems) => dispatch(setCodeTabProblems(problems)),
    onKeepJapaneseTab: () => dispatch(keepJapaneseTab()),
    onClearExitDnclModeRequest: () => dispatch(clearExternalExitDnclModeRequest()),
    onActivateTab: (tab) => dispatch(activateTab(tab)),
    onShowSmalrubyConsole: () => showSmalrubyConsole(dispatch),
    onHideSmalrubyConsole: (options) => hideSmalrubyConsole(dispatch, options),
    onHideDefaultSmalrubyConsole: () => hideDefaultSmalrubyConsoleForKoshien(dispatch),
    onRequestPaletteRestore: () => dispatch(requestPaletteRestore()),
    onClearPaletteRestoreRequest: () => dispatch(clearPaletteRestoreRequest()),
});

const ConnectedRubyTab = RubyToBlocksConverterHOC(injectIntl(connect(mapStateToProps, mapDispatchToProps)(RubyTab)));

export default ConnectedRubyTab;
