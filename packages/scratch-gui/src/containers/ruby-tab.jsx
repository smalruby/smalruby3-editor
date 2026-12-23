// === Smalruby: This file is Smalruby-specific (Ruby tab with Monaco Editor, DNCL mode, furigana) ===
import Editor from '@monaco-editor/react';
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
import ProblemSettingsBandItem from '../components/problem-settings-modal/problem-settings-band-item.jsx';
import ProblemSettingsModal from '../components/problem-settings-modal/problem-settings-modal.jsx';
import RubyRuntimeWarningsPanel, { isTallPanel } from '../components/ruby-runtime-warnings/ruby-runtime-warnings.jsx';
import RubyScriptPreview from '../components/ruby-script-preview/ruby-script-preview.jsx';
import rubyToolbarMessages from '../components/ruby-toolbar/messages.js';
import RubyToolbar from '../components/ruby-toolbar/ruby-toolbar.jsx';
import { CLEAR_EVENT as CLEAR_CONSOLE_EVENT } from '../components/smalruby-console/smalruby-console.jsx';
import analytics from '../lib/analytics';
import { autoCorrect, defaultSettings as defaultAutoCorrectSettings } from '../lib/auto-correct';
import collectMetadata from '../lib/collect-metadata.js';
import {
    isCommandListOverlay,
    isNarrowEditor,
    loadCommandListOpen,
    saveCommandListOpen,
} from '../lib/command-list/command-list-view';
import { JA_COMMAND_LANGUAGE, JA_KOSHIEN_COMMAND_LANGUAGE } from '../lib/command-list/ja-commands';
import { rubyLessonCommandLanguage } from '../lib/command-list/ruby-commands';
import { findArrayIndexHints } from '../lib/dncl/dncl-array-index-hint';
import {
    ARGUMENT_CHANGE_ERROR_ID,
    ARRAY_ADD_ERROR_ID,
    japaneseBlockErrors,
    LIST_PLUS_ASSIGN_ERROR_ID,
    MULTIPLE_ASSIGNMENT_ERROR_ID,
    RANDOM_LITERAL_ERROR_ID,
    STRING_PLUS_NUMBER_ERROR_ID,
    VARIABLE_AND_ARRAY_ERROR_ID,
    withJapaneseErrorIds,
} from '../lib/dncl/dncl-block-check';
import {
    callsWithoutDefinition,
    codeTabProblems,
    failingScriptProblems,
    scriptLines,
} from '../lib/dncl/dncl-code-tab-problems';
import { japaneseTextForRuby } from '../lib/dncl/dncl-display-sync';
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
import { errorsInPaste, isEmptyRange, shiftRangeLines } from '../lib/dncl/dncl-paste-report';
import { slashCommentRows, tidyPastedDncl, withDoubleSlashHint } from '../lib/dncl/dncl-paste-tidy';
import { problemFormText } from '../lib/dncl/dncl-problem-form';
import { rubyInScriptOrder } from '../lib/dncl/dncl-script-order';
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
import { RUBY_SYNTAX_ERROR_ID } from '../lib/dncl/ja-notation-errors';
import { CONNECT_GAME_ERROR_ID } from '../lib/dncl/koshien-connect-game';
import { rubyToDncl } from '../lib/dncl/ruby-to-dncl';
import downloadBlob from '../lib/download-blob';
import FuriganaAnnotator from '../lib/furigana-annotator';
import { makeRubyTabAdapterFactory } from '../lib/genai-ruby-adapter.js';
import { wrapCurrentCodeWithClass } from '../lib/insert-class';
import intlShape from '../lib/intlShape.js';
import { markJapaneseUsable, noteJapaneseProjectLoaded } from '../lib/japanese-tab-lock.js';
import { FURIGANA_SETTING_EVENT } from '../lib/lessons/apply-setup';
import { emitRubyEditApplied } from '../lib/lessons/goal-monitor';
import { isJapaneseLocale } from '../lib/locale-utils';
import { syncModules } from '../lib/module-sync';
import { loadMonacoLocale } from '../lib/monaco-i18n-helper';
import { getPrism, loadPrism } from '../lib/prism-parser';
import RubyGenerator from '../lib/ruby-generator';
import { installRubyInputGate, rubyNeedsConversion } from '../lib/ruby-input-gate';
import { warningCountsOf } from '../lib/ruby-runtime-warning-badges';
import { downloadRubyAsImage } from '../lib/ruby-screenshot';
import { generatePreviewCode } from '../lib/ruby-script-preview';
import { targetCodeToBlocks } from '../lib/ruby-to-blocks-converter';
import RubyToBlocksConverterHOC from '../lib/ruby-to-blocks-converter-hoc.jsx';
import { containsV1Code } from '../lib/ruby-to-blocks-converter/v1-detection';
import { assignedOutsideCode, findUnassignedReads } from '../lib/ruby-unassigned-variables';
import {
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
import { getLessonAllowedBlocks, getLessonDnclModeAllowed, isLessonMode } from '../reducers/lesson-mode';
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
import { setRubyRuntimeWarningCounts } from '../reducers/ruby-runtime-warning-badges';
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
    RUBY_UNASSIGNED_VARIABLE_OWNER,
    GREEN_FLAG_NOT_STARTED,
} from './ruby-tab/constants';
import updateDebugGlobals from './ruby-tab/debug-globals';
import { createDnclAutoOutdent } from './ruby-tab/dncl-auto-outdent';
import {
    japaneseScriptsToRun,
    japaneseGreenFlagRun,
    japaneseRunStart,
    japaneseRunToKeep,
    japaneseScriptsToStart,
    koshienGameToRestart,
} from './ruby-tab/dncl-green-flag';
import { offerDnclIndexSetting, replaceEditorText } from './ruby-tab/dncl-index-setting';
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
import { JAPANESE_PAPER_THEME, defineEditorThemes } from './ruby-tab/editor-themes';
import { clearDecoration, highlightLineRange, findExecutableLine } from './ruby-tab/execution-highlighter';
import FuriganaRenderer from './ruby-tab/furigana-renderer';
import { closeMarkerNavigation, isConvertedToBlocks } from './ruby-tab/marker-navigation';
import QuickFixProvider from './ruby-tab/quick-fix-provider';
import { RubyRunningLines } from './ruby-tab/ruby-running-lines';
import { RubyRuntimeWarnings, rubyRunWatched } from './ruby-tab/ruby-runtime-warnings';
import { RubyStepRun } from './ruby-tab/ruby-step-run';
import styles from './ruby-tab/ruby-tab.css';
import { isRunProgramShown } from './ruby-tab/run-applied';
import {
    checksAfterLeavingRubyTab,
    endsStopModeAtStep,
    isProgramRunning,
    japaneseStopModeAfterLeaving,
} from './ruby-tab/run-stop-mode';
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
// How long the Ruby tab waits after the last key before it looks for the reads of a variable that
// is never assigned (Issue #2917), so that a name being typed is not told.
const UNASSIGNED_CHECK_DELAY_MS = 500;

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
        studuinoMode,
        handyFeatures,
        onClearExitDnclModeRequest,
        onActivateTab,
        onShowSmalrubyConsole,
        onHideSmalrubyConsole,
        runtimeWarningFocus,
        onSetRuntimeWarningCounts,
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
    const [dnclMode, setDnclMode] = useState(() => isJapaneseLocale(locale) && getInitialDnclMode());
    // The Japanese text with errors the tab had before it was made anew (the window changed
    // between the PC and the phone layouts): the blocks do not hold it (issue #2774).
    const [restoredJapaneseDraft] = useState(() =>
        dnclMode
            ? japaneseDraftFor({ targetId: rubyCode.target ? rubyCode.target.id : null, ruby: rubyCode.code })
            : null,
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
    // The runtime warnings of a run started on the Ruby tab (Issue #2915), and the rows of the
    // panel under the editor (null before the first run: the panel is not shown).
    const rubyWarningsRef = useRef(null);
    // The lines running now of a run of the Ruby tab (Issue #2921).
    const runningLinesRef = useRef(null);
    // The step run of the Ruby tab (Issue #2922), and whether the scripts are stopped by it.
    const stepRunRef = useRef(null);
    const [stepPaused, setStepPaused] = useState(false);
    const [rubyWarningRows, setRubyWarningRows] = useState(null);
    // The keys of the rows whose values at that time are open (Issue #2919). A new run, which
    // empties the panel, closes them.
    const [openRubyWarningKeys, setOpenRubyWarningKeys] = useState([]);
    useEffect(() => {
        if (!rubyWarningRows || rubyWarningRows.length === 0) setOpenRubyWarningKeys([]);
    }, [rubyWarningRows]);
    // The badges "⚠ count" on the stage and in the sprite list follow the rows (Issue #2920): a new
    // run, which empties the panel, takes them away.
    useEffect(() => {
        if (onSetRuntimeWarningCounts) onSetRuntimeWarningCounts(warningCountsOf(rubyWarningRows));
    }, [rubyWarningRows, onSetRuntimeWarningCounts]);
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
    const japaneseCommandList = koshienLoaded ? JA_KOSHIEN_COMMAND_LANGUAGE : JA_COMMAND_LANGUAGE;
    const rubyCommandLanguage = useMemo(
        () => rubyLessonCommandLanguage({ inLesson: lessonMode, allowedBlocks: lessonAllowedBlocks }),
        [lessonMode, lessonAllowedBlocks],
    );
    const commandListLanguage = dnclMode ? japaneseCommandList : rubyCommandLanguage;
    const commandListLanguageRef = useRef(commandListLanguage);
    commandListLanguageRef.current = commandListLanguage;
    const [commandListOpen, setCommandListOpen] = useState(loadCommandListOpen);
    const [narrowEditor, setNarrowEditor] = useState(false);
    const narrowScreen = useIsNarrowScreen();
    const narrowScreenRef = useRef(narrowScreen);
    narrowScreenRef.current = narrowScreen;
    const commandListOverlay = isCommandListOverlay({ narrowScreen, narrowEditor });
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
    // Set while a badge on the stage goes to the line of another sprite (Issue #4054): the code of
    // that sprite coming into the editor clears the errors, which must not take the focus either.
    // It holds the press, so that the end of an earlier press does not clear a later one.
    const goingFromStageBadgeRef = useRef(null);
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
    // A badge on the stage going to a line keeps the focus off the editor (Issue #4054).
    const clearErrors = ({ focusEditor = !goingFromStageBadgeRef.current } = {}) => {
        if (editorRef.current && monacoRef.current) {
            monacoRef.current.editor.setModelMarkers(editorRef.current.getModel(), 'smalruby', []);
            // The Japanese mode keeps the focus where it is, so the run button shows the read mode (Issue #2553).
            closeMarkerNavigation(editorRef.current, { focusEditor: focusEditor && !dnclModeRef.current });
        }
        if (rubyCode.errors.length > 0) {
            updateRubyCodeErrorsState([]);
        }
        onDismissAlert('convertRubyToBlocksError');
        onDismissAlert('rubyVersionChangeFailed');
    };

    // The words of the errors on the Japanese lines. A `+` of a string and a number literal
    // (Issue #2547), several variables assigned at once (B21 of #1731), `乱数(0)` (issue #4105) and
    // an array added to an array with `+=` (issue #4107) or `+` (issue #4705) say how to write them, and a line with `//` tells to use `#` (Issue #1192); the others keep
    // the words of the converter. The conversion of the Code tab and the check of the blocks while writing both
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
        // `乱数(0)` is told with `乱数`, not with the `rand(0)` of the converter (issue #4105).
        const randomLiteral = ({ n, decimal }) =>
            intlRef.current.formatMessage(
                {
                    id: 'gui.rubyTab.dnclRandomLiteralError',
                    defaultMessage:
                        '乱数({n}) cannot be used. The n of 乱数(n) must be an integer of 1 or more.{decimal, select, yes { To get a decimal, write 乱数().} other {}}',
                },
                { n, decimal: decimal ? 'yes' : 'no' },
            );
        // `Data += [3]` is told with `を追加する`, not with the `push` of the converter (issue #4107).
        const listPlusAssign = (example) =>
            intlRef.current.formatMessage(
                {
                    id: 'gui.rubyTab.dnclListPlusAssignError',
                    defaultMessage:
                        'An array cannot be added to an array with "+=". To add an element, add the elements one by one with "を追加する" (e.g. {example}).',
                },
                { example },
            );
        // `A = A + [3]` too, not with the `@_array_A_` of the converter (issue #4705).
        const arrayAdd = ({ name, example }) =>
            intlRef.current.formatMessage(
                {
                    id: 'gui.rubyTab.dnclArrayAddError',
                    defaultMessage:
                        '"{name}" is an array, so "+" and "+=" cannot add an element to it. Add the elements one by one with "を追加する" (e.g. {example}).',
                },
                { name, example },
            );
        const variableAndArray = ({ name, arrayLine, variableLine }) =>
            intlRef.current.formatMessage(
                {
                    id: 'gui.rubyTab.dnclVariableAndArrayError',
                    defaultMessage:
                        '"{name}" is used as an array on line {arrayLine} and as a variable on line {variableLine}.\nOne name cannot be both an array and a variable. Rename one of them.',
                },
                { name, arrayLine, variableLine },
            );
        // The words of the converter, with the name as written (`A`, not `_A`).
        const argumentChange = ({ name }) =>
            intlRef.current.formatMessage(
                {
                    id: 'gui.smalruby3.rubyToBlocksConverter.cannotChangeArgument',
                    defaultMessage:
                        '"{NAME}" is an argument, so it cannot be changed.\nCopy it to another variable and change that one (e.g. x = {NAME}).',
                },
                { NAME: name },
            );
        const hint = intlRef.current.formatMessage({
            id: 'gui.rubyTab.dnclDoubleSlashHint',
            defaultMessage: 'In Smalruby, // is not a comment (it is integer division). Use # for comments.',
        });
        const worded = withJapaneseErrorIds(errors, lines).map((err) => {
            if (err.id === STRING_PLUS_NUMBER_ERROR_ID) return { ...err, text: stringPlusNumber(err.example) };
            if (err.id === MULTIPLE_ASSIGNMENT_ERROR_ID) return { ...err, text: multipleAssignment(err.example) };
            if (err.id === RANDOM_LITERAL_ERROR_ID) return { ...err, text: randomLiteral(err.random) };
            if (err.id === LIST_PLUS_ASSIGN_ERROR_ID) return { ...err, text: listPlusAssign(err.example) };
            if (err.id === ARRAY_ADD_ERROR_ID) return { ...err, text: arrayAdd(err) };
            if (err.id === VARIABLE_AND_ARRAY_ERROR_ID) return { ...err, text: variableAndArray(err) };
            if (err.id === ARGUMENT_CHANGE_ERROR_ID) return { ...err, text: argumentChange(err) };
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
            if (dnclModeRef.current && activeTabIndexRef.current === JAPANESE_TAB_INDEX) {
                const visit = japaneseVisitRef.current;
                // Writing in the Japanese tab keeps the tab usable (lib/japanese-tab-lock.js): not the
                // text the tab opened with
                if (!visit || visit.touched || value !== visit.text) markJapaneseUsable();
                japaneseVisitRef.current = noteJapaneseEdit(visit, value);
            }
            // Editing the program takes the wavy lines of the last run off (D5 of #2696).
            if (runtimeWarningsRef.current) runtimeWarningsRef.current.clearMarkers();
            if (rubyWarningsRef.current) rubyWarningsRef.current.clearMarkers();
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
            if (!dnclModeRef.current) return;
            setTimeout(() => {
                if (!dnclModeRef.current || editorRef.current !== editor) return;
                const lineCount = () => (editor.getModel() ? editor.getModel().getLineCount() : 0);
                const linesBefore = lineCount();
                const settingWritten = offerDnclIndexSetting({
                    editor,
                    range: event.range,
                    formatMessage: (descriptor, values) => intlRef.current.formatMessage(descriptor, values),
                });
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

    // "⤼ 1 行ずつ" of the toolbar (Issue #2922): the scripts go on one line of the sprite the editor
    // shows; with nothing running, the script at the cursor starts stopped on its first line, as the
    // run button starts it.
    const handleStep = useCallback(() => {
        if (!stepRunRef.current || !editorRef.current) return;
        const done = stepRunRef.current.step(() => {
            const position = editorRef.current.getPosition();
            handleExecuteLineRef.current(position ? position.lineNumber : 1, { step: true });
        });
        // A run started before (such as on another tab) is lit too, from now on.
        if (done === 'step' && runningLinesRef.current && !runningLinesRef.current.running) {
            runningLinesRef.current.start();
        }
    }, []);

    // "⏵ つづける": the scripts go on as usual.
    const handleContinue = useCallback(() => {
        if (stepRunRef.current) stepRunRef.current.resume();
    }, []);

    const handleToggleCommandList = useCallback(() => {
        setCommandListOpen((open) => {
            saveCommandListOpen(!open);
            return !open;
        });
    }, []);

    // The ◀ of a drawer closes it as the toolbar does, and the browser remembers it, so a phone
    // does not cover the editor again each time the tab opens.
    const handleCloseCommandListDrawer = useCallback(() => {
        saveCommandListOpen(false);
        setCommandListOpen(false);
    }, []);

    const handleInsertCommand = useCallback(
        (command) => {
            if (!editorRef.current || !monacoRef.current || !commandListLanguageRef.current) return;
            insertCommandInEditor(editorRef.current, monacoRef.current, command, commandListLanguageRef.current);
            // A drawer closes for now when a command goes in, so the student sees it in the
            // editor; the browser still remembers the list as open.
            if (commandListOverlay) setCommandListOpen(false);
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

    const handleGoToRubyWarning = useCallback((key) => {
        if (rubyWarningsRef.current) rubyWarningsRef.current.goToRow(key);
    }, []);

    // A badge on the stage is pressed (Issue #2920): go to the first warning of its sprite, on the
    // Ruby tab (the warnings come only from runs of the Ruby tab). The line is shown and lit, but the
    // focus stays off the editor: the arrow keys and the space of a running game would go into the
    // code and change it (Issue #4054).
    const rubyWarningRowsRef = useRef(rubyWarningRows);
    rubyWarningRowsRef.current = rubyWarningRows;
    // Set when a badge brings the Ruby tab up from another tab: the tab coming into view does not
    // take the focus to the editor either (read once by the effect of the visibility below).
    const keepFocusOffEditorOnShowRef = useRef(false);
    useEffect(() => {
        if (!runtimeWarningFocus || !rubyWarningsRef.current) return;
        const row = (rubyWarningRowsRef.current || []).find((r) => r.targetId === runtimeWarningFocus.targetId);
        if (!row) return;
        if (activeTabIndexRef.current !== RUBY_TAB_INDEX) {
            // From the Japanese tab the editor is in view already: it does not come into view.
            if (!isTextTabIndex(activeTabIndexRef.current)) keepFocusOffEditorOnShowRef.current = true;
            onActivateTab(RUBY_TAB_INDEX);
        }
        // The badge of another sprite switches the editor to it: the errors cleared then keep the
        // focus off the editor too, until the line is shown.
        const press = runtimeWarningFocus;
        goingFromStageBadgeRef.current = press;
        Promise.resolve(rubyWarningsRef.current.goToRow(row.key, { focus: false })).finally(() => {
            if (goingFromStageBadgeRef.current === press) goingFromStageBadgeRef.current = null;
        });
    }, [runtimeWarningFocus]);

    const handleToggleRubyWarningValues = useCallback((key) => {
        setOpenRubyWarningKeys((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]));
    }, []);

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
        (lineNumber) => problemFormLineNumbers(editorRef.current)(lineNumber),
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
        const model = editorRef.current.getModel();
        const fullRange = model.getFullModelRange();
        editorRef.current.executeEdits('insertClass', [
            {
                range: fullRange,
                text: wrapped,
            },
        ]);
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
                    const converter = await targetCodeToBlocks(vm, rubyCode.target, rubyResult.ruby, intl, {
                        version: rubyVersion,
                    });
                    if (!converter.result) {
                        if (onCannotWrite) {
                            onCannotWrite({ texts: [dnclValidationErrorMessage] });
                            return false;
                        }
                        const errors = converter.errors.map((err) => ({
                            ...err,
                            text: dnclValidationErrorMessage,
                        }));
                        showErrors(errors);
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
                    model.setValue(dncl);
                    setDnclEditError(false);
                    setDnclDisplayCode(dncl);
                } else {
                    // Switching to Ruby: convert DNCL → Ruby
                    const currentDncl = model.getValue();
                    const ruby = rubyForLeavingDncl(currentDncl, rubyCodeCodeRef.current);
                    dnclSourceMapRef.current = null;
                    monacoRef.current.editor.setModelLanguage(model, 'smalruby');
                    model.setValue(ruby);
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
                        return converter.result ? null : { text: dnclValidationErrorMessage };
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
        if (dnclModeRef.current && editorRef.current) {
            const errors = await checkJapaneseBlocks(editorRef.current.getModel().getValue());
            if (errors && errors.length > 0) {
                if (activeTabIndexRef.current === RUBY_TAB_INDEX) onActivateTab(JAPANESE_TAB_INDEX);
                showJapaneseBlockErrors(errors, { focus: true });
                return;
            }
        }
        // The Japanese tab was chosen again while the program was being checked.
        if (activeTabIndexRef.current === JAPANESE_TAB_INDEX) return;
        switchLanguage(false);
    }, [checkJapaneseBlocks, showJapaneseBlockErrors, switchLanguage, onActivateTab]);

    // The Japanese tab was left for a tab other than the Ruby tab without making anything: the usual
    // mode comes back, as if the student had never opened it (docs/design-system/textbook-layout.md).
    // Nothing was rewritten, so the Ruby and the blocks are those of before: only the editor goes back
    // to Ruby. The console extension the Japanese mode added stays; the console the Japanese tab showed
    // gives the stage back, as the Ruby tab does.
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
            model.setValue(rubyCodeCodeRef.current || '');
            isModeSwitchRef.current = false;
        }
        setDnclEditError(false);
        setDnclDisplayCode('');
        setDnclMode(false);
        onSetDnclMode(false);
        onHideSmalrubyConsole?.();
    }, [onSetDnclMode, onHideSmalrubyConsole]);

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
                        const model = editorRef.current.getModel();
                        model.setValue(corrected);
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
                    .then(async () => {
                        clearErrors();
                        if (rubyCode.target && String(newVersion) === '2') {
                            try {
                                await syncModules(vm, rubyCode.target, intl, newVersion);
                            } catch (e) {
                                // eslint-disable-next-line no-console
                                console.error('Module sync error:', e);
                            }
                        }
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
        async (lineNumber, { greenFlag = false, step = false } = {}) => {
            const greenFlagRun = greenFlagRunRef.current;
            const isStartedOver = () => greenFlag && greenFlagRunRef.current !== greenFlagRun;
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
                return;
            }

            clearErrors();

            // In DNCL mode, execute all top-level scripts from top to bottom
            // instead of just the cursor line.
            const isDncl = dnclModeRef.current;
            // Nothing starts: the warnings of the last run are not of this one, on the panel of the
            // Ruby tab (Issues #4049, #4106) or on the console of the Japanese tab (Issue #4704).
            // The green flag has cleared the console already (PROJECT_START), and the scripts it
            // started in the other sprites may have printed on it.
            const forgetLastRun = () => {
                if (!isDncl) {
                    if (rubyWarningsRef.current) rubyWarningsRef.current.forgetRun();
                } else if (!greenFlag && runtimeWarningsRef.current) {
                    runtimeWarningsRef.current.forgetRun();
                }
            };
            // The Ruby lacks the Japanese lines with an error: stop as the green flag does (Issue #2560).
            if (isDncl && dnclEditErrorRef.current) {
                forgetLastRun();
                onShowAlert('convertJapaneseError');
                return;
            }
            // The Ruby made from the blocks puts the function definitions first: run the program
            // in the order it was written, or the blocks take that order (Issue #2620).
            const code = isDncl ? rubyInScriptOrder(rubyCode.target, rubyCode.code, rubyVersion) : rubyCode.code;
            // The Japanese as it is run, for the lines of the runtime warnings: running writes the
            // program again from the blocks (Issue #2782).
            const runSourceMap = isDncl ? dnclSourceMapRef.current : null;
            const runJapanese = isDncl && editorRef.current ? editorRef.current.getValue() : '';
            // The checks of the Japanese tab watch only the Japanese program; the Ruby tab has its own
            // (Issue #2915), started below when the scripts start.
            if (!isDncl && runtimeWarningsRef.current) runtimeWarningsRef.current.stopChecks();
            if (isDncl && rubyWarningsRef.current) rubyWarningsRef.current.forgetRun();
            if (isDncl && runningLinesRef.current) runningLinesRef.current.stop();
            // Running shows the read mode, to follow the program by the line numbers (Issue #2380).
            if (isDncl && problemFormViewRef.current) problemFormViewRef.current.showReadMode();
            const targetLine = isDncl ? 1 : findExecutableLine(code, lineNumber);
            // The cursor line has no script to run (or the Japanese program is empty).
            const cannotExecute = () => {
                forgetLastRun();
                onShowAlert('cannotExecuteLine');
            };

            if (!targetLine) {
                // eslint-disable-next-line no-console
                console.warn('[handleExecuteLine] No non-empty line found');
                cannotExecute();
                return;
            }

            const converter = await targetCodeToBlocks(vm, rubyCode.target, code, intl, { version: rubyVersion });
            if (isStartedOver()) return;

            if (!converter.result) {
                forgetLastRun();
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
                    // Regenerate Ruby code from blocks so that auto-imported
                    // modules are reflected in the editor immediately.
                    // Using direct editor setValue because Redux prop-driven
                    // updates via @monaco-editor/react may not take effect
                    // reliably within the same callback.
                    // The Japanese tab keeps the scripts in the written order (issue #2550).
                    const regenerated = RubyGenerator.targetToCode(vm.editingTarget, {
                        version: rubyVersion,
                        keepScriptOrder: dnclModeRef.current,
                    });
                    if (editorRef.current && regenerated !== code) {
                        // Remember cursor content to restore position after setValue
                        const cursorLine = editorRef.current.getPosition().lineNumber;
                        const cursorContent = editorRef.current.getModel().getLineContent(cursorLine).trim();

                        if (dnclModeRef.current) {
                            // Convert regenerated Ruby back to DNCL for display
                            const dnclResult = rubyToDncl(regenerated, rubyCodeTargetRef.current);
                            setDnclEditError(false);
                            setDnclDisplayCode(dnclResult.dncl);
                            editorRef.current.setValue(dnclResult.dncl);
                        } else {
                            editorRef.current.setValue(regenerated);
                        }

                        // Restore cursor to matching line in regenerated code
                        if (typeof cursorContent === 'string' && cursorContent.length > 0) {
                            const currentValue = editorRef.current.getValue();
                            const lines = currentValue.split('\n');
                            for (let i = 0; i < lines.length; i++) {
                                if (lines[i].trim() === cursorContent) {
                                    const newLine = i + 1;
                                    editorRef.current.setPosition({
                                        lineNumber: newLine,
                                        column: 1,
                                    });
                                    editorRef.current.revealLineInCenter(newLine);
                                    break;
                                }
                            }
                        }
                    }

                    // The editor shows the program of the blocks the run made: the edit is made into
                    // blocks, and leaving the tab must not make them again. Making them again stopped
                    // the scripts the run started, while the green flag of the Code tab goes on in the
                    // other tabs (Issue #4056).
                    if (
                        onConvertedRubyCode &&
                        editorRef.current &&
                        isRunProgramShown({
                            editorText: editorRef.current.getValue(),
                            ruby: regenerated,
                            dnclMode: dnclModeRef.current,
                            runText: isDncl ? runJapanese : null,
                            toJapanese: (ruby) => rubyToDncl(ruby, rubyCodeTargetRef.current).dncl,
                        })
                    ) {
                        onConvertedRubyCode();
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
                        const start = japaneseRunStart({
                            greenFlag,
                            scriptCount: allTopBlocks.length,
                            restartKoshien,
                        });
                        if (start === 'cannot') {
                            cannotExecute();
                            return;
                        }

                        // Watch the blocks that silently give a wrong result, such as an index out
                        // of range, and tell them on the console and the editor (Issue #2782).
                        const warningsRun = {
                            converter,
                            code,
                            sourceMap: runSourceMap,
                            japanese: runJapanese,
                        };
                        // Only a run started on the Japanese tab stops at a violation (Issue #4432).
                        const stopOnViolation = activeTabIndexRef.current === JAPANESE_TAB_INDEX;
                        // The green flag on the other tabs finds the lines through this run (Issue #2858).
                        lastJapaneseRunRef.current = { targetId: vm.editingTarget.id, ...warningsRun };
                        if (runtimeWarningsRef.current) {
                            runtimeWarningsRef.current.startRun({ ...warningsRun, stopOnViolation });
                        }
                        // The editing sprite has nothing to run, but the green flag started the scripts
                        // of the other sprites: their warnings are told without a line (Issue #4128).
                        if (start === 'watch') return;

                        // Highlight all lines
                        const totalLines = code.split('\n').length;
                        doHighlightLineRange(1, totalLines);

                        // Running the whole program starts it over, as the green flag
                        // does: the lines of the last run are cleared (Issue #2557, B17-4).
                        if (!greenFlag) vm.runtime.emit(CLEAR_CONSOLE_EVENT);

                        // Run the scripts one by one, in the written order: started together, a
                        // script with a loop gives way to the later ones (Issue #2647). A new run
                        // drops the rest of the last one.
                        stopJapaneseRun();
                        if (restartKoshien) vm.runtime.emit('KOSHIEN_RESTART_GAME');
                        const target = vm.editingTarget;
                        japaneseRunRef.current = runScriptsInOrder(vm.runtime, allTopBlocks, (topBlockId) =>
                            vm.runtime.toggleScript(topBlockId, { target, stackClick: true }),
                        );
                        return;
                    }

                    const blockId = converter.getBlockIdForLine(targetLine);
                    if (!blockId) {
                        // eslint-disable-next-line no-console
                        console.warn(`[handleExecuteLine] No executable block at line ${targetLine}`);
                        cannotExecute();
                        return;
                    }

                    const topBlockId = vm.editingTarget.blocks.getTopLevelScript(blockId);
                    if (!topBlockId) {
                        // eslint-disable-next-line no-console
                        console.warn(`[handleExecuteLine] No top-level block for ${blockId}`);
                        cannotExecute();
                        return;
                    }

                    setExecutingLine(targetLine);

                    // Watch the blocks that silently give a wrong result while the script runs, and
                    // tell them on the panel under the editor (Issue #2915). Stopping the script
                    // does not start the checks again. When running wrote the Ruby again from the
                    // blocks in another way, the lines of this conversion are not the
                    // lines of the editor: they are found from the blocks, as for the green flag.
                    // The lines the script runs now are lit in the editor (Issue #2921): they take the
                    // place of lighting the whole script.
                    if (!isScriptRunning(vm.runtime.threads, topBlockId)) {
                        const run = regenerated === code ? { converter, code } : {};
                        if (rubyWarningsRef.current) rubyWarningsRef.current.startRun(run);
                        if (runningLinesRef.current) runningLinesRef.current.start(run);
                    }

                    vm.runtime.toggleScript(topBlockId, {
                        target: vm.editingTarget,
                        stackClick: true,
                    });
                    // "1 行ずつ" with nothing running starts the script stopped on its first line
                    // (Issue #2922).
                    if (step && stepRunRef.current) stepRunRef.current.begin();
                })
                .catch((error) => {
                    // eslint-disable-next-line no-console
                    console.error('[handleExecuteLine] Apply error:', error);
                    // The panel of the Ruby tab stays here, as before Issue #4704.
                    if (isDncl) forgetLastRun();
                    onShowAlert('convertRubyToBlocksError');
                });
        },
        [
            vm,
            rubyCode,
            intl,
            rubyVersion,
            onShowAlert,
            updateRubyCodeErrorsState,
            onDismissAlert,
            onConvertedRubyCode,
        ],
    );
    const handleExecuteLineRef = useRef(handleExecuteLine);
    handleExecuteLineRef.current = handleExecuteLine;

    // The green flag on a tab other than the Japanese tab runs the blocks as they are, in the written
    // order (Issue #2858): the blocks may have been changed there. The runtime warnings find their
    // lines through the blocks last made from the Japanese, or are told without a line number.
    const runJapaneseBlocks = () => {
        const target = vm.editingTarget;
        if (!target) return;
        const scripts = japaneseScriptsToStart(target.blocks, vm.runtime);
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
        // With no program in the editing sprite, the checks still watch the scripts the green flag
        // started in the other sprites (Issue #4128).
        if (japaneseRunStart({ greenFlag: true, scriptCount: scripts.length, restartKoshien: false }) === 'watch') {
            return;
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

        rubyWarningsRef.current = new RubyRuntimeWarnings({
            vm,
            getEditor: () => editorRef.current,
            getMonaco: () => monacoRef.current,
            getIntl: () => intlRef.current,
            getVersion: () => rubyVersionRef.current,
            onChange: setRubyWarningRows,
            isPhone: () => narrowScreenRef.current,
            selectTarget: (targetId) => vm.setEditingTarget(targetId),
        });

        runningLinesRef.current = new RubyRunningLines({
            vm,
            getEditor: () => editorRef.current,
            getMonaco: () => monacoRef.current,
            getVersion: () => rubyVersionRef.current,
            getEditorTarget: () => rubyCodeTargetRef.current,
        });

        stepRunRef.current = new RubyStepRun({ vm, onChange: setStepPaused });

        runtimeWarningsRef.current = new DnclRuntimeWarnings({
            vm,
            getEditor: () => editorRef.current,
            getMonaco: () => monacoRef.current,
            getIntl: () => intlRef.current,
            isActive: () => dnclModeRef.current,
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
            if (rubyWarningsRef.current) {
                rubyWarningsRef.current.dispose();
                rubyWarningsRef.current = null;
            }
            if (runningLinesRef.current) {
                runningLinesRef.current.dispose();
                runningLinesRef.current = null;
            }
            if (stepRunRef.current) {
                stepRunRef.current.resume();
                stepRunRef.current.dispose();
                stepRunRef.current = null;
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

    // Force Ruby mode when switching to a non-Japanese locale.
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
        } else {
            // Non-Japanese locale: force Ruby without updating the furigana setting. The
            // Japanese tab is hidden in these locales, so leave it for the Ruby tab.
            if (furiganaEnabled) {
                setFuriganaEnabled(false);
            }
            if (activeTabIndexRef.current === JAPANESE_TAB_INDEX) {
                onActivateTab(RUBY_TAB_INDEX);
            } else if (dnclModeRef.current) {
                switchLanguage(false);
            }
        }
    }, [locale]);

    // Leaving Japanese from outside the editor (the notice of the Code tab, the extension
    // button, a lesson that does not allow Japanese): the Japanese tab gives way to the
    // Ruby tab. On the other tabs the editor follows when a text tab is opened next.
    // The Japanese tab is not offered in the other locales either.
    // The Studuino mode (#3084) gives way to the Code tab instead, as if the student chose it: the
    // Japanese is made into blocks. It is done once: Japanese that cannot be made into blocks brings the
    // Japanese tab back with its errors, and it stays there until the student fixes it. Japanese text that
    // makes no Ruby is not an outside switch either: it stays, as when the student chose the Code tab (#2546).
    useEffect(() => {
        if (!studuinoMode) studuinoLeftJapaneseRef.current = false;
        const japaneseUnavailable = dnclModeLocked || !isJapaneseLocale(locale);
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
    }, [exitDnclModeExternallyRequested, dnclModeLocked, studuinoMode, locale, activeTabIndex]);

    // The console is the stage of the Japanese mode (docs/dncl/design.md 5 章): it is shown while the
    // program is written in Japanese, in the Japanese tab and in the other tabs (a reload in the Code
    // tab shows it too, B31), and the Ruby tab gives the stage back. The editing target is a dependency
    // so that the console comes back after a project is loaded.
    const showsConsoleByDefault = shouldShowSmalrubyConsoleByDefault({ dnclMode, dnclModeLocked, activeTabIndex });
    useEffect(() => {
        if (showsConsoleByDefault) onShowSmalrubyConsole?.();
    }, [showsConsoleByDefault, editingTarget]);
    // The palette of the Japanese mode offers the console blocks (`表示する` / `【外部からの入力】`)
    // from the start, in a new project too (B32). Loading the extension does not change the project:
    // a project saves only the extensions its blocks use.
    useEffect(() => {
        if (!shouldLoadSmalrubyConsoleExtension({ dnclMode, dnclModeLocked })) return;
        loadSmalrubyConsoleExtension(vm).catch((error) => {
            console.error('Failed to load the console extension:', error); // eslint-disable-line no-console
        });
    }, [dnclMode, dnclModeLocked, editingTarget]);
    useEffect(() => {
        if (activeTabIndex === RUBY_TAB_INDEX) onHideSmalrubyConsole?.();
    }, [activeTabIndex]);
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
        // A switch of the Ruby version that was stopped changes nothing: keep the lines with an error (Issue #2560).
        if (dnclEditErrorRef.current && !targetChanged && !rubyChanged) return;
        // Only sync when the Ruby code changed externally (e.g., from blocks)
        // not from our own editor change (which already sets dnclDisplayCode)
        const text = japaneseTextForRuby({
            editorRuby: dnclToRuby(editorRef.current.getValue()).ruby,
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
    }, [rubyCodeStr, rubyCodeTargetId, dnclMode, prismReady, editorMounted, rubyVersion]);

    // The read mode is drawn only in the Japanese mode.
    useEffect(() => {
        if (problemFormViewRef.current) problemFormViewRef.current.sync();
    }, [dnclMode]);

    // The runtime checks of the Ruby tab watch only the runs started on the Ruby tab (Issue #2915).
    // A run started there keeps stopping at a violation on the other tabs while it runs (Issue #4432):
    // the rule is decided when the run starts. Leaving the Ruby tab with nothing running, or entering
    // the Japanese mode, stops them. The Japanese mode has its own warnings, so the panel is not shown there.
    useEffect(() => {
        if (!rubyWarningsRef.current) return;
        if (rubyRunWatched({ dnclMode, activeTabIndex })) return;
        const checks = checksAfterLeavingRubyTab({
            dnclMode,
            activeTabIndex,
            programRunning: isProgramRunning(vm.runtime.threads, japaneseRunRef.current),
        });
        if (checks === 'stop') rubyWarningsRef.current.stopChecks();
        if (runningLinesRef.current) runningLinesRef.current.stop();
        // The scripts stopped by "1 行ずつ" go on: the other tabs run as Scratch does (Issue #2922).
        if (stepRunRef.current) stepRunRef.current.resume();
        // The panel is not shown in the Japanese mode: forget the rows too, so a flush still waiting
        // or a later wavy line does not bring them back on the Ruby tab (Issue #4049).
        if (dnclMode) rubyWarningsRef.current.forgetRun();
    }, [dnclMode, activeTabIndex]);

    // The editor shows another sprite: put the wavy lines of its warnings on it.
    useEffect(() => {
        const timer = setTimeout(() => {
            if (rubyWarningsRef.current && !dnclModeRef.current) rubyWarningsRef.current.showMarkers();
        }, 0);
        return () => clearTimeout(timer);
    }, [rubyCodeTargetId]);

    // Leaving the Japanese mode stops the runtime checks and takes their wavy lines off (Issue #2782).
    useEffect(() => {
        if (dnclMode || !runtimeWarningsRef.current) return;
        runtimeWarningsRef.current.stopChecks();
        runtimeWarningsRef.current.clearMarkers();
    }, [dnclMode]);

    // A run of the Japanese tab keeps stopping at a violation on the other tabs while it runs; with
    // nothing running, the other tabs run as Scratch does (Issue #4432). The warnings are still told.
    useEffect(() => {
        if (!dnclMode || !runtimeWarningsRef.current) return;
        const programRunning = isProgramRunning(vm.runtime.threads, japaneseRunRef.current);
        if (!japaneseStopModeAfterLeaving({ activeTabIndex, programRunning })) {
            runtimeWarningsRef.current.endStopMode();
        }
    }, [dnclMode, activeTabIndex]);

    // A run that starts on another tab (a block clicked or a key pressed on the Code tab) goes on at a
    // violation, as Scratch does, even when the last run of the Ruby tab or the Japanese tab stopped
    // (Issue #4432): the stop mode ends at the first step with nothing running on another tab, which
    // comes before the scripts of the next run step. The green flag is told by PROJECT_START below.
    useEffect(() => {
        const handleBeforeStep = () => {
            const ends = endsStopModeAtStep({
                activeTabIndex: activeTabIndexRef.current,
                programRunning: isProgramRunning(vm.runtime.threads, japaneseRunRef.current),
            });
            if (!ends) return;
            if (rubyWarningsRef.current) rubyWarningsRef.current.stopChecks();
            if (runtimeWarningsRef.current) runtimeWarningsRef.current.endStopMode();
        };
        vm.runtime.on('BEFORE_STEP', handleBeforeStep);
        return () => vm.runtime.removeListener('BEFORE_STEP', handleBeforeStep);
    }, [vm]);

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
            greenFlagRunRef.current += 1;
            const state = { dnclMode: dnclModeRef.current, activeTabIndex: activeTabIndexRef.current };
            // The green flag on the Ruby tab runs with the runtime checks; on the other tabs the
            // program runs as Scratch runs it (Issue #2915), and the rows of the last run of the Ruby
            // tab go: they are not the warnings of this run (Issue #4049).
            if (rubyWarningsRef.current) {
                if (rubyRunWatched(state)) {
                    rubyWarningsRef.current.startRun();
                } else {
                    rubyWarningsRef.current.forgetRun();
                }
            }
            // The lines running now are lit for the same runs (Issue #2921).
            if (runningLinesRef.current) {
                if (rubyRunWatched(state)) {
                    runningLinesRef.current.start();
                } else {
                    runningLinesRef.current.stop();
                }
            }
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

    // The green flag did not start the program (the Ruby or the Japanese could not be converted): the
    // warnings of the last run would be taken for those of this one (Issues #4049, #4704).
    useEffect(() => {
        const handleGreenFlagNotStarted = () => {
            const warnings = dnclModeRef.current ? runtimeWarningsRef.current : rubyWarningsRef.current;
            if (warnings) warnings.forgetRun();
        };
        vm.addListener(GREEN_FLAG_NOT_STARTED, handleGreenFlagNotStarted);
        return () => vm.removeListener(GREEN_FLAG_NOT_STARTED, handleGreenFlagNotStarted);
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
        const lines = dnclMode ? dnclDisplayCode.split('\n') : [];
        const hints = dnclMode ? findArrayIndexHints(dnclDisplayCode) : [];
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
    }, [dnclMode, dnclDisplayCode, editorMounted, intl]);

    // `//` is the quotient in Smalruby DNCL, so a 共通テスト style `//` comment
    // (`a = 1 // 生徒番号`) converts without an error, into a different program.
    // Warn on such lines (see `slashCommentRows`) so that the user writes `#`.
    // The markers use their own owner so clearing conversion errors keeps them
    // (Issue #1192, #1711).
    useEffect(() => {
        if (!editorRef.current || !monacoRef.current) return;
        const lines = dnclMode ? dnclDisplayCode.split('\n') : [];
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
    }, [dnclMode, dnclDisplayCode, editorMounted, intl]);

    // `+` with a string and `-` / `*` / `/` are worked out from the left, so in
    // `"残り" + a - 1` the `- 1` is taken from a string and only a number is shown.
    // The order is kept (Ruby reads it the same way); warn on such lines so that
    // the number part is put in parentheses (see `stringArithmeticRows`). The
    // markers use their own owner so clearing conversion errors keeps them
    // (Issue #1465).
    useEffect(() => {
        if (!editorRef.current || !monacoRef.current) return;
        const lines = dnclMode ? dnclDisplayCode.split('\n') : [];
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
    }, [dnclMode, dnclDisplayCode, editorMounted, intl]);

    // A read of `@a` / `$a` that the program never assigns is likely a misspelled name: the
    // converter makes a new variable and it reads as 0. Tell it where it is written, a moment
    // after the last key (Issue #2917). The markers use their own owner so clearing conversion
    // errors keeps them.
    useEffect(() => {
        if (!editorMounted || !editorRef.current || !monacoRef.current) return;
        const model = editorRef.current.getModel();
        if (!model) return;
        const prism = getPrism();
        const target = rubyCode.target;
        if (dnclMode || !prism || !target) {
            monacoRef.current.editor.setModelMarkers(model, RUBY_UNASSIGNED_VARIABLE_OWNER, []);
            return;
        }
        const code = rubyCode.code;
        const timer = setTimeout(() => {
            if (!editorRef.current || editorRef.current.getModel() !== model) return;
            const reads = findUnassignedReads(prism, code, { assignedElsewhere: assignedOutsideCode(vm, target) });
            const markers = reads
                .filter((read) => read.line <= model.getLineCount())
                .map((read) => ({
                    startLineNumber: read.line,
                    startColumn: read.startColumn,
                    endLineNumber: read.line,
                    endColumn: read.endColumn,
                    // `@sccore += 1` of a name that is never assigned otherwise (Issue #4051).
                    message: read.operator
                        ? intl.formatMessage(
                              {
                                  id: 'gui.rubyTab.unassignedOperatorWriteHint',
                                  defaultMessage:
                                      '{name}: {name} is never given a value before {operator}. Is the name misspelled? Ruby in Smalruby calculates from 0 for a variable that is never given a value.',
                              },
                              { name: read.name, operator: read.operator },
                          )
                        : intl.formatMessage(
                              {
                                  id: 'gui.rubyTab.unassignedVariableHint',
                                  defaultMessage:
                                      '{name}: {name} is never given a value. Is the name misspelled? Ruby in Smalruby reads a variable that is never given a value as 0 (a list as empty).',
                              },
                              { name: read.name },
                          ),
                    severity: monacoRef.current.MarkerSeverity.Warning,
                }));
            monacoRef.current.editor.setModelMarkers(model, RUBY_UNASSIGNED_VARIABLE_OWNER, markers);
        }, UNASSIGNED_CHECK_DELAY_MS);
        return () => clearTimeout(timer);
    }, [vm, rubyCode.code, rubyCode.target, dnclMode, prismReady, editorMounted, intl]);

    // DNCL that makes no Ruby is told on its lines, whether it was typed or
    // shown from blocks: the post-test loop (Issue #1626), the Ruby commands
    // (Issue #1679), the numbers of Ruby, a missing or extra closer (Issue
    // #1419) and a line that cannot be read. The markers use their own owner
    // so clearing conversion errors keeps them.
    useEffect(() => {
        if (!editorRef.current || !monacoRef.current) return;
        const errors = dnclMode ? dnclToRuby(dnclDisplayCode).errors : [];
        const lines = dnclDisplayCode.split('\n');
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
                // A command, a number, `@` / `$` (issue #1674) and a blank `□` (issue #2776) are
                // marked where they are written.
                const command =
                    (err.id === UNSUPPORTED_COMMAND_ERROR_ID ||
                        err.id === BLANK_ERROR_ID ||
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
    }, [dnclMode, dnclDisplayCode, editorMounted, dnclErrorText, intl]);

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
            const errors = await checkJapaneseBlocks(dnclDisplayCode);
            if (check !== japaneseBlocksCheckRef.current || !dnclModeRef.current) return;
            showJapaneseBlockErrors(errors || []);
        }, JAPANESE_BLOCKS_CHECK_DELAY_MS);
        return () => clearTimeout(timer);
    }, [dnclMode, dnclDisplayCode, editorMounted, rubyCode.target, rubyVersion]);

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
        if (modified) {
            const targetId = rubyCode.target ? rubyCode.target.id : null;
            const changedTarget = vm.editingTarget && rubyCode.target && vm.editingTarget.id !== targetId;
            if (changedTarget || blocksTabVisible || pendingDestinationTabRef.current !== null) {
                if (String(rubyVersion) === '2' && !v1PromptDismissed && containsV1Code(rubyCode.code)) {
                    const message = intlRef.current.formatMessage({
                        id: 'gui.rubyTab.v1CodeDetected',

                        defaultMessage:
                            'Switch Ruby version to "v1"?\n\nThe code you entered uses the "v1" syntax found in textbooks. Switching to "v1" lets you program with the same syntax as the textbook.',
                    });
                    // eslint-disable-next-line no-alert
                    if (window.confirm(message)) {
                        // Stay on the Ruby tab after switching versions; the
                        // version-change flow runs its own conversion.
                        pendingDestinationTabRef.current = null;
                        onRevertRubyVersion('1');
                        return;
                    }
                    onDismissV1Prompt();
                }
                if (!conversionInFlightRef.current) {
                    conversionInFlightRef.current = true;
                    targetCodeToBlocksHOC(intl)
                        .then((converter) => {
                            if (converter.result) {
                                return converter.apply().then(async () => {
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
                                    if (rubyCode.target && String(rubyVersion) === '2') {
                                        try {
                                            await syncModules(vm, rubyCode.target, intl, rubyVersion);
                                        } catch (e) {
                                            // eslint-disable-next-line no-console
                                            console.error('Module sync error:', e);
                                        }
                                    }
                                    if (!modified) {
                                        const etChanged = editingTarget && editingTarget !== prev.editingTarget;
                                        if ((isVisible && !prev.isVisible) || etChanged) {
                                            updateRubyCodeTargetState(vm.editingTarget, rubyVersion);
                                        }
                                    }
                                    if (isVisible && !prev.isVisible) {
                                        if (editorRef.current) {
                                            editorRef.current.focus();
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
                if (!keepFocusOffEditorOnShowRef.current) editorRef.current.focus();
                editorRef.current.layout();
            }
            keepFocusOffEditorOnShowRef.current = false;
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

    // The panel of the runtime warnings shows after the first run of the Ruby tab (Issue #2915).
    const showsRubyWarnings = !dnclMode && rubyWarningRows !== null;
    const showsTallRubyWarnings = showsRubyWarnings && isTallPanel(rubyWarningRows, openRubyWarningKeys);

    // Before the editor lays itself out for the new height, so that it can tell what was in view
    // (Issue #4703). A hidden tab has no height to fit.
    useLayoutEffect(() => {
        if (showsRubyWarnings && isVisible) rubyWarningsRef.current?.keepStopInView();
    }, [showsRubyWarnings, showsTallRubyWarnings]);

    return (
        <>
            <div
                ref={containerRef}
                className={styles.editorContainer}
                // The editor moves down by the band of a paste to report (#2379).
                style={{ '--dncl-paste-report-height': `${dnclMode && pasteReport ? pasteReportHeight : 0}px` }}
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
                    onStep={handleStep}
                    onContinue={handleContinue}
                    stepPaused={stepPaused}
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
                    commandListOpen={commandListOpen}
                    onToggleCommandList={commandListLanguage ? handleToggleCommandList : null}
                    locale={locale}
                />
                {/* The name of the language over the editor of the Japanese tab
                    (docs/dncl/design.md 1 章) */}
                {(dnclMode || dnclValidating) && (
                    <div className={styles.languageBand} data-testid="ruby-tab-language-band">
                        <span className={styles.languageName}>
                            {intl.formatMessage(languageBandMessages.japanese)}
                        </span>
                        {dnclMode && problemSettingsInBand && (
                            <span className={styles.languageBandRules}>
                                <ProblemSettingsBandItem patternId={problemSettingsPatternId} />
                            </span>
                        )}
                    </div>
                )}
                {dnclMode && pasteReport && (
                    <DnclPasteReport report={pasteReport} vm={vm} onHeightChange={setPasteReportHeight} />
                )}
                {commandListLanguage && commandListOpen && (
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
                            onClose={handleCloseCommandListDrawer}
                        />
                    </div>
                )}
                <div
                    className={classNames(styles.editorWrapper, {
                        [styles.editorWrapperWithBand]: dnclMode || dnclValidating,
                        [styles.editorWrapperWithCommandList]:
                            commandListLanguage && commandListOpen && !commandListOverlay,
                        [styles.editorWrapperWithRuntimePanel]: showsRubyWarnings,
                        [styles.editorWrapperWithTallRuntimePanel]: showsTallRubyWarnings,
                    })}
                    // レッスンのヒントがエディタと行を指すときの目印（lib/lessons/hint-targets.js の RUBY_EDITOR）
                    data-testid="ruby-editor"
                >
                    <Editor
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
                            lineNumbers: dnclMode ? problemFormLineNumberLabels : 'on',
                            lineNumbersMinChars: dnclMode ? lineNumbersMinChars : 5,
                            scrollBeyondLastLine: true,
                            // The Japanese tab writes the standard form indented 4 spaces (as
                            // ja-notation and the snippets write it), so Enter after `:` and Tab
                            // indent by 4 there too.
                            tabSize: dnclMode ? 4 : 2,
                            fixedOverflowWidgets: true,
                            wordBasedSuggestions: 'off',
                            autoIndent: 'full',
                            // Android Chrome でキーボード出現により親 div の高さが
                            // 縮んだとき、Monaco を ResizeObserver で自動再レイアウト
                            // させる。未設定だと内部キャッシュ寸法のままになり、
                            // キーボードに隠れた領域に caret が残って入力できない。
                            automaticLayout: true,
                        }}
                        theme={dnclMode ? JAPANESE_PAPER_THEME : 'vs'}
                        value={dnclMode ? dnclDisplayCode : code}
                        width="100%"
                    />
                    {/* Switching to or from DNCL starts the consultation again: the question, the
                        answer and the two versions are in the language of the mode (#1402). */}
                    <GenaiConcierge
                        key={dnclMode ? 'genai-dncl' : 'genai-ruby'}
                        vm={vm}
                        rubyTab
                        dnclMode={dnclMode}
                        createAdapter={genaiAdapterRef.current}
                    />
                </div>
                {showsRubyWarnings && (
                    <div className={styles.runtimePanelSlot}>
                        <RubyRuntimeWarningsPanel
                            rows={rubyWarningRows}
                            editingTargetId={rubyCodeTargetId}
                            openKeys={openRubyWarningKeys}
                            onGoToRow={handleGoToRubyWarning}
                            onToggleValues={handleToggleRubyWarningValues}
                        />
                    </div>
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
            <div
                className={classNames(styles.zoomControlsWrapper, {
                    [styles.zoomControlsOverRuntimePanel]: showsRubyWarnings,
                    [styles.zoomControlsOverTallRuntimePanel]: showsTallRubyWarnings,
                })}
            >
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
    onRequestCloseFile: PropTypes.func,
    onProjectTelemetryEvent: PropTypes.func,
    onSetAiSaveStatus: PropTypes.func,
    onClearAiSaveStatus: PropTypes.func,
    onFontSizeChange: PropTypes.func,
    onRevertRubyVersion: PropTypes.func,
    onShowAlert: PropTypes.func,
    onDismissAlert: PropTypes.func,
    onConvertedRubyCode: PropTypes.func,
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
    lessonMode: PropTypes.bool,
    lessonAllowedBlocks: PropTypes.object,
    studuinoMode: PropTypes.bool,
    handyFeatures: PropTypes.bool,
    onClearExitDnclModeRequest: PropTypes.func,
    onActivateTab: PropTypes.func,
    onShowSmalrubyConsole: PropTypes.func,
    onHideSmalrubyConsole: PropTypes.func,
    onSetRuntimeWarningCounts: PropTypes.func,
    runtimeWarningFocus: PropTypes.shape({ targetId: PropTypes.string, seq: PropTypes.number }),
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
    runtimeWarningFocus: state.scratchGui.rubyRuntimeWarningBadges?.focus ?? null,
    // The camera shows only with the handy features on, like the one above the blocks (textbook layout)
    handyFeatures: selectHandyFeaturesShown(state),
    // The command list of a lesson in the Ruby tab (#3041); the same reference while the challenge is open
    lessonMode: isLessonMode(state),
    lessonAllowedBlocks: getLessonAllowedBlocks(state),
});

const mapDispatchToProps = (dispatch) => ({
    onChange: (code) => {
        dispatch(updateRubyCode(code));
        dispatch(setProjectChanged());
    },
    onConvertedRubyCode: () => dispatch(convertedRubyCode()),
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
    onClearExitDnclModeRequest: () => dispatch(clearExternalExitDnclModeRequest()),
    onActivateTab: (tab) => dispatch(activateTab(tab)),
    onShowSmalrubyConsole: () => showSmalrubyConsole(dispatch),
    onHideSmalrubyConsole: () => hideSmalrubyConsole(dispatch),
    onSetRuntimeWarningCounts: (counts) => dispatch(setRubyRuntimeWarningCounts(counts)),
    onRequestPaletteRestore: () => dispatch(requestPaletteRestore()),
    onClearPaletteRestoreRequest: () => dispatch(clearPaletteRestoreRequest()),
});

const ConnectedRubyTab = RubyToBlocksConverterHOC(injectIntl(connect(mapStateToProps, mapDispatchToProps)(RubyTab)));

export default ConnectedRubyTab;
