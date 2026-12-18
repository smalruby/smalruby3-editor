import VM from '@smalruby/scratch-vm';
import PropTypes from 'prop-types';
import React, { useState, useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import { useIntl } from 'react-intl';
import analytics from '../../lib/analytics';
import { isJapaneseLocale } from '../../lib/locale-utils.js';
import { isTouchDevice } from '../../lib/touch-device.js';
import ProblemSettingsBandItem from '../problem-settings-modal/problem-settings-band-item.jsx';
import iconAutoCorrect from './icon--auto-correct.svg';
import iconDownload from './icon--download.svg';
import iconKeyboard from './icon--keyboard.svg';
import iconPlay from './icon--play.svg';
import iconRedo from './icon--redo.svg';
import iconSearch from './icon--search.svg';
import iconStop from './icon--stop.svg';
import iconUndo from './icon--undo.svg';
import messages from './messages.js';
import styles from './ruby-toolbar.css';
import TargetSelector from './target-selector.jsx';
import { nextRulesInMenu } from './toolbar-fit.js';

const RubyToolbar = (props) => {
    const intl = useIntl();
    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [keyboardVisible, setKeyboardVisible] = useState(false);
    const moreMenuRef = useRef(null);
    const toolbarRef = useRef(null);

    // Issue #3556: when the toolbar of the Japanese tab is wider than its column (a middle or large stage on
    // a 1024px screen), the rules of the problem leave it. The green band shows them as letters and the ⋯ menu
    // changes them (docs/dncl/README.md の「設定（冒頭の説明文）」).
    const [rulesInMenu, setRulesInMenu] = useState(false);
    const rulesInMenuRef = useRef(false);
    const rulesFullWidthRef = useRef(0);
    const { dnclMode, problemSettingsPatternId, onProblemSettingsPlaceChange } = props;

    const placeRules = useCallback((inMenu) => {
        if (rulesInMenuRef.current === inMenu) return;
        rulesInMenuRef.current = inMenu;
        setRulesInMenu(inMenu);
    }, []);

    const measureRules = useCallback(() => {
        const toolbar = toolbarRef.current;
        if (!toolbar) return;
        const next = nextRulesInMenu({
            inMenu: rulesInMenuRef.current,
            scrollWidth: toolbar.scrollWidth,
            clientWidth: toolbar.clientWidth,
            fullWidth: rulesFullWidthRef.current,
        });
        rulesFullWidthRef.current = next.fullWidth;
        placeRules(next.inMenu);
    }, [placeRules]);

    // Measure again with the rules in the toolbar when they or the locale change: their width changes.
    useLayoutEffect(() => {
        rulesFullWidthRef.current = 0;
        placeRules(false);
    }, [dnclMode, problemSettingsPatternId, intl.locale, placeRules]);

    // Before the paint, so that the toolbar is never seen too wide; again after the rules have moved, and when
    // the letters change (the pattern is read from the editor text while the student writes, and the locale).
    // The toolbar is contained, so a wider content does not resize it and the ResizeObserver does not see it.
    useLayoutEffect(() => {
        if (dnclMode) measureRules();
    }, [dnclMode, rulesInMenu, problemSettingsPatternId, intl.locale, measureRules]);

    useEffect(() => {
        const toolbar = toolbarRef.current;
        if (!dnclMode || !toolbar || typeof ResizeObserver === 'undefined') return () => {};
        const observer = new ResizeObserver(() => measureRules());
        observer.observe(toolbar);
        return () => observer.disconnect();
    }, [dnclMode, measureRules]);

    useEffect(() => {
        if (onProblemSettingsPlaceChange) onProblemSettingsPlaceChange(rulesInMenu);
    }, [rulesInMenu, onProblemSettingsPlaceChange]);

    // Track Monaco focus so the keyboard toggle button reflects whether the
    // software keyboard is shown (editor focused) on touch devices.
    useEffect(() => {
        const editor = props.editorRef;
        if (!editor || typeof editor.onDidFocusEditorText !== 'function') {
            setKeyboardVisible(false);
            return () => {};
        }
        setKeyboardVisible(typeof editor.hasTextFocus === 'function' && editor.hasTextFocus());
        const focusDisposable = editor.onDidFocusEditorText(() => setKeyboardVisible(true));
        const blurDisposable = editor.onDidBlurEditorText(() => setKeyboardVisible(false));
        return () => {
            focusDisposable.dispose();
            blurDisposable.dispose();
        };
    }, [props.editorRef]);

    // Close more menu when clicking outside
    useEffect(() => {
        if (!showMoreMenu) return () => {};
        const handleClickOutside = (e) => {
            if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
                setShowMoreMenu(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [showMoreMenu]);

    const handleSearch = useCallback(() => {
        if (props.onDismissBubble) props.onDismissBubble();
        if (props.editorRef) {
            props.editorRef.trigger('keyboard', 'actions.find', null);
        }
    }, [props]);

    const handleUndo = useCallback(() => {
        if (props.onDismissBubble) props.onDismissBubble();
        if (props.editorRef) {
            props.editorRef.trigger('keyboard', 'undo', null);
        }
    }, [props]);

    const handleRedo = useCallback(() => {
        if (props.onDismissBubble) props.onDismissBubble();
        if (props.editorRef) {
            props.editorRef.trigger('keyboard', 'redo', null);
        }
    }, [props]);

    const handleToggleKeyboard = useCallback(() => {
        const editor = props.editorRef;
        if (!editor) return;
        if (keyboardVisible) {
            // Monaco has no public blur API. The focused element depends on
            // its text input strategy (div.native-edit-context on 0.55+,
            // textarea.inputarea before), so blur whichever element inside
            // the editor currently has focus to dismiss the keyboard.
            const domNode = typeof editor.getDomNode === 'function' && editor.getDomNode();
            const active = document.activeElement;
            if (domNode && active && domNode.contains(active)) {
                active.blur();
            }
        } else {
            // Focusing within the button's user gesture summons the software
            // keyboard on iOS/Android (same mechanism as Monaco's built-in
            // iPad show-keyboard widget, hidden via ruby-tab.css).
            editor.focus();
        }
    }, [props.editorRef, keyboardVisible]);

    const handleKeyboardMouseDown = useCallback((e) => {
        // Keep focus on the editor: without this, pressing the button blurs
        // Monaco at mousedown time, keyboardVisible flips to false before the
        // click handler runs, and "hide" would re-focus instead.
        e.preventDefault();
    }, []);

    const handleDownload = useCallback(() => {
        setShowMoreMenu(false);
        if (props.onDismissBubble) props.onDismissBubble();
        if (props.onDownload) props.onDownload();
    }, [props]);

    const handleDownloadJapanese = useCallback(() => {
        setShowMoreMenu(false);
        if (props.onDismissBubble) props.onDismissBubble();
        if (props.onDownloadJapanese) props.onDownloadJapanese();
    }, [props]);

    const trackFuriganaToggle = useCallback((next) => {
        try {
            analytics.event({
                category: 'furigana_toggle',
                action: 'toggle',
                label: next ? 'on' : 'off',
            });
        } catch (_e) {
            // Swallow analytics failures so the editor never breaks.
        }
    }, []);

    const trackModeSwitch = useCallback((mode) => {
        try {
            analytics.event({
                category: 'mode_switch',
                action: 'change',
                label: mode,
            });
        } catch (_e) {
            // Swallow analytics failures so the editor never breaks.
        }
    }, []);

    const handleToggleFurigana = useCallback(() => {
        if (props.onDismissBubble) props.onDismissBubble();
        if (props.onToggleFurigana) {
            trackFuriganaToggle(!props.furiganaEnabled);
            props.onToggleFurigana();
        }
    }, [props, trackFuriganaToggle]);

    // === Smalruby: Start of mode selection handlers ===
    const handleSelectFuriganaMode = useCallback(() => {
        if (props.onDismissBubble) props.onDismissBubble();
        trackModeSwitch('furigana');
        // Furigana ON. Japanese is the Japanese tab, not a mode of this toolbar (docs/dncl/design.md 1 章)
        if (!props.furiganaEnabled && props.onToggleFurigana) {
            trackFuriganaToggle(true);
            props.onToggleFurigana();
        }
    }, [props, trackModeSwitch, trackFuriganaToggle]);

    const handleSelectRubyMode = useCallback(() => {
        if (props.onDismissBubble) props.onDismissBubble();
        trackModeSwitch('ruby');
        // Furigana OFF
        if (props.furiganaEnabled && props.onToggleFurigana) {
            trackFuriganaToggle(false);
            props.onToggleFurigana();
        }
    }, [props, trackModeSwitch, trackFuriganaToggle]);

    // === Smalruby: End of mode selection handlers ===

    const handleToggleAutoCorrect = useCallback(() => {
        if (props.onDismissBubble) props.onDismissBubble();
        if (props.onToggleAutoCorrect) props.onToggleAutoCorrect();
    }, [props]);

    const handleToggleMoreMenu = useCallback(() => {
        setShowMoreMenu((prev) => !prev);
    }, []);

    const handleInsertClass = useCallback(() => {
        setShowMoreMenu(false);
        if (props.onDismissBubble) props.onDismissBubble();
        if (props.onInsertClass) props.onInsertClass();
    }, [props]);

    const handleOpenAutoCorrectSettings = useCallback(() => {
        setShowMoreMenu(false);
        if (props.onOpenAutoCorrectSettings) props.onOpenAutoCorrectSettings();
    }, [props]);

    const handleToggleStopOnViolationFromMenu = useCallback(() => {
        setShowMoreMenu(false);
        if (props.onToggleStopOnViolation) props.onToggleStopOnViolation();
    }, [props]);

    const handleCopyProblemForm = useCallback(() => {
        setShowMoreMenu(false);
        if (props.onCopyProblemForm) props.onCopyProblemForm();
    }, [props]);

    const handleChangeProblemSettings = useCallback(() => {
        setShowMoreMenu(false);
        if (props.onOpenProblemSettings) props.onOpenProblemSettings();
    }, [props]);

    const handlePreviewRubyScript = useCallback(() => {
        setShowMoreMenu(false);
        if (props.onDismissBubble) props.onDismissBubble();
        if (props.onPreviewRubyScript) props.onPreviewRubyScript();
    }, [props]);

    const handleExecuteLine = useCallback(() => {
        if (!props.editorRef) return;
        const position = props.editorRef.getPosition();
        if (props.onExecuteLine) props.onExecuteLine(position.lineNumber);
    }, [props]);

    const handleToggleReadMode = useCallback(() => {
        if (props.onToggleReadMode) props.onToggleReadMode();
    }, [props]);

    // Keep the focus where it is: a press that blurred the editor would show
    // the read mode before the click toggles it away again.
    const handleReadModeMouseDown = useCallback((e) => {
        e.preventDefault();
    }, []);

    // === Smalruby: Start of DNCL execute button label ===
    const executeMessage = props.isRunning
        ? messages.stopExecution
        : props.dnclMode
          ? messages.executeAll
          : messages.executeLine;
    // === Smalruby: End of DNCL execute button label ===

    const autoCorrectSettingsItem = (
        <div
            className={styles.moreMenuItem}
            data-testid="ruby-toolbar-menu-auto-correct-settings"
            onClick={handleOpenAutoCorrectSettings}
        >
            <img className={styles.moreMenuIconImg} src={iconAutoCorrect} alt="" />
            {intl.formatMessage(messages.autoCorrectSettings)}
        </div>
    );

    return (
        // The data-testid is where the hint of a lesson points at (lib/lessons/hint-targets.js RUBY_TOOLBAR)
        <div
            className={props.dnclMode ? `${styles.toolbar} ${styles.toolbarJapanese}` : styles.toolbar}
            data-testid="ruby-toolbar"
            ref={toolbarRef}
        >
            {/* Run Part */}
            <div className={`${styles.toolbarPart} ${styles.modDashedBorder}`}>
                <button
                    className={styles.iconButton}
                    data-testid="ruby-toolbar-execute"
                    onClick={handleExecuteLine}
                    disabled={!props.editorRef}
                    aria-label={intl.formatMessage(executeMessage)}
                    title={intl.formatMessage(executeMessage)}
                >
                    <img src={props.isRunning ? iconStop : iconPlay} alt="" />
                </button>
                {/* Step run (Issue #2922): "1 行ずつ" right of the run button, and "つづける" only
                    while the program is stopped (docs/design-system/components/runtime-warnings.md). */}
                {props.onStep && !props.dnclMode && (
                    <button
                        className={styles.stepButton}
                        data-testid="ruby-toolbar-step"
                        onClick={props.onStep}
                        disabled={!props.editorRef}
                        title={intl.formatMessage(messages.stepTitle)}
                    >
                        <span className={styles.stepGlyph} aria-hidden="true">
                            ⤼
                        </span>
                        {intl.formatMessage(messages.step)}
                    </button>
                )}
                {props.onContinue && props.stepPaused && !props.dnclMode && (
                    <button
                        className={styles.stepButton}
                        data-testid="ruby-toolbar-continue"
                        onClick={props.onContinue}
                        title={intl.formatMessage(messages.continueRunTitle)}
                    >
                        <span className={styles.stepGlyph} aria-hidden="true">
                            ⏵
                        </span>
                        {intl.formatMessage(messages.continueRun)}
                    </button>
                )}
            </div>

            {/* Edit Part */}
            <div className={`${styles.toolbarPart} ${styles.modDashedBorder}`}>
                <div className={styles.buttonGroup}>
                    <button
                        className={styles.iconButton}
                        data-testid="ruby-toolbar-undo"
                        onClick={handleUndo}
                        disabled={!props.editorRef || !props.canUndo}
                        aria-label={intl.formatMessage(messages.undo)}
                        title={intl.formatMessage(messages.undo)}
                    >
                        <img src={iconUndo} alt="" />
                    </button>
                    <button
                        className={styles.iconButton}
                        data-testid="ruby-toolbar-redo"
                        onClick={handleRedo}
                        disabled={!props.editorRef || !props.canRedo}
                        aria-label={intl.formatMessage(messages.redo)}
                        title={intl.formatMessage(messages.redo)}
                    >
                        <img src={iconRedo} alt="" />
                    </button>
                </div>
                <button
                    className={styles.iconButton}
                    data-testid="ruby-toolbar-search"
                    onClick={handleSearch}
                    disabled={!props.editorRef}
                    aria-label={intl.formatMessage(messages.search)}
                    title={intl.formatMessage(messages.search)}
                >
                    <img src={iconSearch} alt="" />
                </button>
                {isTouchDevice() && (
                    <button
                        className={styles.iconButton}
                        data-testid="ruby-toolbar-keyboard"
                        onClick={handleToggleKeyboard}
                        onMouseDown={handleKeyboardMouseDown}
                        disabled={!props.editorRef}
                        aria-pressed={keyboardVisible}
                        aria-label={intl.formatMessage(
                            keyboardVisible ? messages.keyboardHide : messages.keyboardShow,
                        )}
                        title={intl.formatMessage(keyboardVisible ? messages.keyboardHide : messages.keyboardShow)}
                    >
                        <img src={iconKeyboard} alt="" />
                    </button>
                )}
            </div>

            {/* The switch of the list of the commands beside the editor: the same switch as 自動置換 and
                行番号と罫線 (Issue #2777, #2826. docs/design-system/components/command-list.md). Shown when the tab
                has one; the browser remembers whether it is open */}
            {props.onToggleCommandList && (
                <div className={`${styles.toolbarPart} ${styles.modDashedBorder}`}>
                    <button
                        className={`${styles.switch} ${styles.commandListSwitch}`}
                        data-testid="ruby-toolbar-command-list"
                        type="button"
                        role="switch"
                        aria-checked={!!props.commandListOpen}
                        onClick={props.onToggleCommandList}
                        title={intl.formatMessage(messages.commandListTitle)}
                    >
                        <span className={styles.switchTrack} aria-hidden="true">
                            <span className={styles.switchThumb} />
                        </span>
                        <span className={styles.switchLabel}>{intl.formatMessage(messages.commandList)}</span>
                    </button>
                </div>
            )}

            {/* Auto Correct Switch: the same switch as the line numbers and the rules, so that ON / OFF
                can be seen (Issue #2605. docs/design-system/components/buttons.md の「スイッチ」) */}
            <div className={`${styles.toolbarPart} ${styles.modDashedBorder}`}>
                <button
                    className={styles.switch}
                    data-testid="ruby-toolbar-auto-correct"
                    type="button"
                    role="switch"
                    aria-checked={!!props.autoCorrectEnabled}
                    onClick={handleToggleAutoCorrect}
                    title={intl.formatMessage(
                        props.autoCorrectEnabled ? messages.autoCorrectOn : messages.autoCorrectOff,
                    )}
                >
                    <span className={styles.switchTrack} aria-hidden="true">
                        <span className={styles.switchThumb} />
                    </span>
                    <span className={styles.switchLabel}>{intl.formatMessage(messages.autoCorrectSwitch)}</span>
                </button>
            </div>

            {/* The stop mode: stop where a check is broken, as Ruby stops at an exception (Issue #2918.
                docs/design-system/components/runtime-warnings.md の「違反で止めるモード」). The Ruby tab only.
                A narrow screen has it in the more menu, so that the toolbar does not push the stage out */}
            {props.onToggleStopOnViolation && !props.dnclMode && (
                <div className={`${styles.toolbarPart} ${styles.modDashedBorder} ${styles.stopOnViolationPart}`}>
                    <button
                        className={styles.switch}
                        data-testid="ruby-toolbar-stop-on-violation"
                        type="button"
                        role="switch"
                        aria-checked={!!props.stopOnViolation}
                        onClick={props.onToggleStopOnViolation}
                        title={intl.formatMessage(messages.stopOnViolationTitle)}
                    >
                        <span className={styles.switchTrack} aria-hidden="true">
                            <span className={styles.switchThumb} />
                        </span>
                        <span className={styles.switchLabel}>{intl.formatMessage(messages.stopOnViolation)}</span>
                    </button>
                </div>
            )}

            {/* Center: Navigation. The Japanese tab has no sprite selector (Issue #2453); it shows the rules
                of the problem there instead, where 「変える」 gets the whole height of the toolbar (#1731 D104) */}
            {!(props.dnclMode && rulesInMenu) && (
                <div className={`${styles.toolbarPart} ${styles.modDashedBorder} ${styles.modCenter}`}>
                    {props.dnclMode ? (
                        props.onOpenProblemSettings && (
                            <ProblemSettingsBandItem
                                patternId={props.problemSettingsPatternId}
                                onChange={props.onOpenProblemSettings}
                            />
                        )
                    ) : (
                        <TargetSelector
                            editingTarget={props.editingTarget}
                            vm={props.vm}
                            onSelectTarget={props.onSelectTarget}
                            onDismissBubble={props.onDismissBubble}
                        />
                    )}
                </div>
            )}

            {/* === Smalruby: Start of mode toggle group === */}
            {/* Furigana / Ruby: the two ways the Ruby tab shows Ruby. Not shown in the Japanese tab */}
            {isJapaneseLocale(props.locale) && !props.dnclMode && (
                <div className={`${styles.toolbarPart} ${styles.modDashedBorder}`}>
                    <div className={styles.modeToggleGroup}>
                        <button
                            className={`${styles.modeToggleItem} ${
                                props.furiganaEnabled ? styles.modeToggleItemActive : ''
                            }`}
                            data-testid="ruby-toolbar-mode-furigana"
                            disabled={props.dnclValidating}
                            onClick={handleSelectFuriganaMode}
                            title={intl.formatMessage(messages.modeFurigana)}
                        >
                            <span className={styles.modeToggleFuriganaLabel}>
                                <span className={styles.modeToggleFuriganaLine1}>
                                    {intl.formatMessage(messages.modeFuriganaLine1)}
                                </span>
                                <span className={styles.modeToggleFuriganaLine2}>
                                    {intl.formatMessage(messages.modeFuriganaLine2)}
                                </span>
                            </span>
                        </button>
                        <button
                            className={`${styles.modeToggleItem} ${
                                props.furiganaEnabled ? '' : styles.modeToggleItemActive
                            }`}
                            data-testid="ruby-toolbar-mode-ruby"
                            disabled={props.dnclValidating}
                            onClick={handleSelectRubyMode}
                            title={intl.formatMessage(messages.modeRuby)}
                        >
                            {'Ruby'}
                        </button>
                    </div>
                </div>
            )}
            {/* The switch of the line numbers and the rules: the read mode / the write mode of
                the Japanese tab (Issue #2380, #2453. docs/design-system/components/buttons.md の「スイッチ」) */}
            {props.dnclMode && (
                <div className={`${styles.toolbarPart} ${styles.modDashedBorder}`}>
                    <button
                        className={styles.switch}
                        data-testid="ruby-toolbar-rules"
                        type="button"
                        role="switch"
                        aria-checked={!!props.readMode}
                        onClick={handleToggleReadMode}
                        onMouseDown={handleReadModeMouseDown}
                        title={intl.formatMessage(messages.rulesSwitchTitle)}
                    >
                        <span className={styles.switchTrack} aria-hidden="true">
                            <span className={styles.switchThumb} />
                        </span>
                        <span className={styles.switchLabel}>{intl.formatMessage(messages.rulesSwitch)}</span>
                    </button>
                </div>
            )}
            {/* === Smalruby: End of mode toggle group === */}

            {/* More Menu Part */}
            <div className={styles.toolbarPart}>
                <div className={styles.moreMenuWrapper} ref={moreMenuRef}>
                    <button
                        className={styles.iconButton}
                        data-testid="ruby-toolbar-more-menu"
                        onClick={handleToggleMoreMenu}
                        aria-label={intl.formatMessage(messages.moreOptions)}
                        title={intl.formatMessage(messages.moreOptions)}
                    >
                        <span className={styles.moreIcon}>{'⋯'}</span>
                    </button>
                    {showMoreMenu && !props.dnclMode && (
                        <div className={styles.moreMenu}>
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-download"
                                onClick={handleDownload}
                            >
                                <img className={styles.moreMenuIconImg} src={iconDownload} alt="" />
                                {intl.formatMessage(messages.saveRubyScript)}
                            </div>
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-insert-class"
                                onClick={handleInsertClass}
                            >
                                <span className={styles.moreMenuIcon}>{'{ }'}</span>
                                {intl.formatMessage(messages.insertClass)}
                            </div>
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-preview"
                                onClick={handlePreviewRubyScript}
                            >
                                <span className={styles.moreMenuIcon}>{'</>'}</span>
                                {intl.formatMessage(messages.previewRubyScript)}
                            </div>
                            {autoCorrectSettingsItem}
                            {props.onToggleStopOnViolation && (
                                <div
                                    className={`${styles.moreMenuItem} ${styles.stopOnViolationMenuItem}`}
                                    data-testid="ruby-toolbar-menu-stop-on-violation"
                                    role="switch"
                                    aria-checked={!!props.stopOnViolation}
                                    onClick={handleToggleStopOnViolationFromMenu}
                                    title={intl.formatMessage(messages.stopOnViolationTitle)}
                                >
                                    <span className={styles.switchTrack} aria-hidden="true">
                                        <span className={styles.switchThumb} />
                                    </span>
                                    {intl.formatMessage(messages.stopOnViolation)}
                                </div>
                            )}
                        </div>
                    )}
                    {/* The menu of the Japanese tab: the items for the Japanese program only (Issue #2453) */}
                    {showMoreMenu && props.dnclMode && (
                        <div className={styles.moreMenu}>
                            {rulesInMenu && props.onOpenProblemSettings && (
                                <>
                                    <div
                                        className={styles.moreMenuItem}
                                        data-testid="ruby-toolbar-menu-problem-settings"
                                        onClick={handleChangeProblemSettings}
                                    >
                                        <span className={styles.moreMenuIcon}>{'✎'}</span>
                                        {intl.formatMessage(messages.changeProblemSettings)}
                                    </div>
                                    <div className={styles.moreMenuSeparator} role="separator" />
                                </>
                            )}
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-copy-problem-form"
                                onClick={handleCopyProblemForm}
                            >
                                <span className={styles.moreMenuIcon}>{'(01)'}</span>
                                {intl.formatMessage(messages.copyProblemForm)}
                            </div>
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-preview"
                                onClick={handlePreviewRubyScript}
                            >
                                <span className={styles.moreMenuIcon}>{'</>'}</span>
                                {intl.formatMessage(messages.previewRubyOfJapanese)}
                            </div>
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-download-japanese"
                                onClick={handleDownloadJapanese}
                            >
                                <img className={styles.moreMenuIconImg} src={iconDownload} alt="" />
                                {intl.formatMessage(messages.saveJapaneseProgram)}
                            </div>
                            <div className={styles.moreMenuSeparator} role="separator" />
                            {autoCorrectSettingsItem}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

RubyToolbar.propTypes = {
    editingTarget: PropTypes.object,
    vm: PropTypes.instanceOf(VM).isRequired,
    editorRef: PropTypes.object,
    onSelectTarget: PropTypes.func.isRequired,
    onDownload: PropTypes.func,
    onDownloadJapanese: PropTypes.func,
    onInsertClass: PropTypes.func,
    onExecuteLine: PropTypes.func,
    onStep: PropTypes.func,
    onContinue: PropTypes.func,
    stepPaused: PropTypes.bool,
    onDismissBubble: PropTypes.func,
    isRunning: PropTypes.bool,
    canUndo: PropTypes.bool,
    canRedo: PropTypes.bool,
    dnclMode: PropTypes.bool,
    dnclValidating: PropTypes.bool,
    furiganaEnabled: PropTypes.bool,
    onToggleFurigana: PropTypes.func,
    autoCorrectEnabled: PropTypes.bool,
    onToggleAutoCorrect: PropTypes.func,
    onOpenAutoCorrectSettings: PropTypes.func,
    onPreviewRubyScript: PropTypes.func,
    onCopyProblemForm: PropTypes.func,
    readMode: PropTypes.bool,
    onToggleReadMode: PropTypes.func,
    problemSettingsPatternId: PropTypes.string,
    onOpenProblemSettings: PropTypes.func,
    onProblemSettingsPlaceChange: PropTypes.func,
    commandListOpen: PropTypes.bool,
    onToggleCommandList: PropTypes.func,
    stopOnViolation: PropTypes.bool,
    onToggleStopOnViolation: PropTypes.func,
    locale: PropTypes.string,
};

export default RubyToolbar;
