import VM from '@smalruby/scratch-vm';
import PropTypes from 'prop-types';
import React, { useState, useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import { useIntl } from 'react-intl';
import analytics from '../../lib/analytics';
import isImeComposing from '../../lib/ime-composing.js';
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
import { maxFitLevel, nextFitLevel } from './toolbar-fit.js';

const RubyToolbar = (props) => {
    const intl = useIntl();
    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [keyboardVisible, setKeyboardVisible] = useState(false);
    const moreMenuRef = useRef(null);
    const moreMenuButtonRef = useRef(null);
    const toolbarRef = useRef(null);

    // Parts of the toolbar leave it one by one when the toolbar is wider than its column (toolbar-fit.js):
    // 1. The middle part.
    //    - Issue #3556: the rules of the problem of the Japanese tab (a middle or large stage on a 1024px
    //      screen). The green band shows them as letters and the ⋯ menu changes them
    //      (docs/dncl/README.md の「設定（冒頭の説明文）」).
    //    - Issue #4326: the sprite selector of the Ruby tab (a 768px iPad held upright). The sprites are still
    //      chosen from the sprite pane beside the stage.
    // 2. Issue #4345: the switch of the line numbers and the rules of the Japanese tab (a 768px iPad held
    //    upright). It is a switch item of the ⋯ menu then.
    // 3, 4. Issue #4651: the switches of the run counts and of the auto-correct of the Japanese tab, switch items
    //    of the ⋯ menu as well (the iPads, and the small phones by Issue #4671).
    const [fitLevel, setFitLevel] = useState(0);
    const fitLevelRef = useRef(0);
    const fullWidthsRef = useRef([]);
    const { dnclMode, problemSettingsPatternId, onProblemSettingsPlaceChange } = props;
    const maxLevel = maxFitLevel({ dnclMode: !!dnclMode });
    const middleOutOfToolbar = fitLevel >= 1;
    const rulesOutOfToolbar = !!dnclMode && fitLevel >= 2;
    const runCountsOutOfToolbar = !!dnclMode && fitLevel >= 3;
    const autoCorrectOutOfToolbar = !!dnclMode && fitLevel >= 4;
    // The level the toolbar on the screen was rendered with: the measures are of that toolbar
    const renderedLevelRef = useRef(0);
    // What had the focus in the toolbar before the parts moved: a part that leaves would take the focus with it
    const focusBeforeMoveRef = useRef(null);
    // Parts that change the width of the toolbar: the switch of the list of the commands, and 「1 行進める」 of the
    // Japanese tab, which comes and goes with the switch of the run counts and the trace
    const hasCommandList = !!props.onToggleCommandList;
    const hasStepLine = !!dnclMode && !!props.onStepLine;

    const placeParts = useCallback((level) => {
        if (fitLevelRef.current === level) return;
        const focused = document.activeElement;
        focusBeforeMoveRef.current = toolbarRef.current && toolbarRef.current.contains(focused) ? focused : null;
        fitLevelRef.current = level;
        setFitLevel(level);
    }, []);

    const measureMiddle = useCallback(() => {
        const toolbar = toolbarRef.current;
        // The parts are about to move: the toolbar is measured after they have moved. Measured now, the width
        // without a part would be taken for the width with it, and the next part would not leave
        if (!toolbar || renderedLevelRef.current !== fitLevelRef.current) return;
        const next = nextFitLevel({
            level: fitLevelRef.current,
            max: maxLevel,
            scrollWidth: toolbar.scrollWidth,
            clientWidth: toolbar.clientWidth,
            fullWidths: fullWidthsRef.current,
        });
        fullWidthsRef.current = next.fullWidths;
        placeParts(next.level);
    }, [placeParts, maxLevel]);

    useLayoutEffect(() => {
        renderedLevelRef.current = fitLevel;
        // The focus goes to ⋯, where the part has gone (the switch of the run counts leaves when it is pressed
        // on a 1024px screen, because 「1 行進める」 comes)
        const focused = focusBeforeMoveRef.current;
        focusBeforeMoveRef.current = null;
        if (focused && !focused.isConnected && moreMenuButtonRef.current) moreMenuButtonRef.current.focus();
    }, [fitLevel]);

    // Measure again with every part in the toolbar when they or the locale change: their widths change.
    useLayoutEffect(() => {
        fullWidthsRef.current = [];
        placeParts(0);
    }, [dnclMode, maxLevel, problemSettingsPatternId, intl.locale, hasCommandList, hasStepLine, placeParts]);

    // Before the paint, so that the toolbar is never seen too wide; again after the middle part has moved, and
    // when the letters change (the pattern is read from the editor text while the student writes, and the
    // locale). The toolbar is contained, so a wider content does not resize it and the ResizeObserver does not
    // see it.
    useLayoutEffect(() => {
        measureMiddle();
    }, [dnclMode, fitLevel, problemSettingsPatternId, intl.locale, hasCommandList, hasStepLine, measureMiddle]);

    useEffect(() => {
        const toolbar = toolbarRef.current;
        if (!toolbar || typeof ResizeObserver === 'undefined') return () => {};
        const observer = new ResizeObserver(() => measureMiddle());
        observer.observe(toolbar);
        return () => observer.disconnect();
    }, [measureMiddle]);

    // Only the rules of the problem of the Japanese tab go to the green band
    useEffect(() => {
        if (onProblemSettingsPlaceChange) onProblemSettingsPlaceChange(!!dnclMode && middleOutOfToolbar);
    }, [dnclMode, middleOutOfToolbar, onProblemSettingsPlaceChange]);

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

    // Issue #4808: Escape closes the open menu and puts the focus back on ⋯. The key is taken on the document,
    // because the focus may not be in the menu (Safari does not focus a button pressed with the mouse), and
    // before the others (capture), so that one Escape closes the menu only. The menu closes when the focus
    // goes elsewhere, so Escape in the editor (Monaco) or in the full screen is never taken from them.
    // The focus is not put on ⋯ when the menu opens: on an iPad it would leave the editor and bring the read
    // mode of the Japanese tab back
    useEffect(() => {
        if (!showMoreMenu) return () => {};
        const handleKeyDown = (e) => {
            // The Escape that cancels a conversion belongs to the editor, which can keep the focus (iPad)
            if (e.key !== 'Escape' || isImeComposing(e)) return;
            e.preventDefault();
            e.stopPropagation();
            setShowMoreMenu(false);
            if (moreMenuButtonRef.current) moreMenuButtonRef.current.focus();
        };
        const handleFocusIn = (e) => {
            const wrapper = moreMenuRef.current;
            // A press on the menu itself can focus an element around the toolbar
            if (!wrapper || wrapper.contains(e.target) || e.target.contains(wrapper)) return;
            setShowMoreMenu(false);
        };
        document.addEventListener('keydown', handleKeyDown, true);
        document.addEventListener('focusin', handleFocusIn);
        return () => {
            document.removeEventListener('keydown', handleKeyDown, true);
            document.removeEventListener('focusin', handleFocusIn);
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

    const handleToggleRunCounts = useCallback(() => {
        if (props.onToggleRunCounts) props.onToggleRunCounts();
    }, [props]);

    const handleToggleReadModeFromMenu = useCallback(() => {
        setShowMoreMenu(false);
        if (props.onToggleReadMode) props.onToggleReadMode();
    }, [props]);

    const handleToggleRunCountsFromMenu = useCallback(() => {
        setShowMoreMenu(false);
        handleToggleRunCounts();
    }, [handleToggleRunCounts]);

    const handleToggleAutoCorrectFromMenu = useCallback(() => {
        setShowMoreMenu(false);
        handleToggleAutoCorrect();
    }, [handleToggleAutoCorrect]);

    // Issue #4445, #4472: the items of the menu are divs, so that Tab reaches them and Enter / Space press them
    // as on a button. Enter presses at keydown and Space at keyup, as a button does: if Space pressed at
    // keydown, its keyup would go to ⋯ (the focus has moved there) and could open the menu again
    const menuItemKeyProps = (press) => ({
        role: 'menuitem',
        tabIndex: 0,
        onKeyDown: (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                press();
            } else if (e.key === ' ') {
                // Do not scroll the page
                e.preventDefault();
            }
        },
        onKeyUp: (e) => {
            if (e.key !== ' ') return;
            e.preventDefault();
            press();
        },
    });

    // The focus goes back to ⋯ before the item is pressed, so that it is not lost when the menu closes and a
    // dialog the item opens can take it
    const pressMenuItemByKey = (press) => () => {
        if (moreMenuButtonRef.current) moreMenuButtonRef.current.focus();
        press();
    };

    // Turning the read mode off (the write mode) leaves the focus in the editor, where the toggle puts it:
    // the focus on ⋯ would blur the editor and bring the read mode back (Issue #4472). Turning it on puts
    // the focus back on ⋯
    const toggleReadModeFromMenuByKey = () => {
        const turnsOn = !props.readMode;
        handleToggleReadModeFromMenu();
        if (turnsOn && moreMenuButtonRef.current) moreMenuButtonRef.current.focus();
    };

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

    const autoCorrectTitle = props.autoCorrectEnabled ? messages.autoCorrectOn : messages.autoCorrectOff;

    const autoCorrectSettingsItem = (
        <div
            className={styles.moreMenuItem}
            data-testid="ruby-toolbar-menu-auto-correct-settings"
            onClick={handleOpenAutoCorrectSettings}
            {...menuItemKeyProps(pressMenuItemByKey(handleOpenAutoCorrectSettings))}
        >
            <img className={styles.moreMenuIconImg} src={iconAutoCorrect} alt="" />
            {intl.formatMessage(messages.autoCorrectSettings)}
        </div>
    );

    // Issue #4345, #4651: a switch that is out of the toolbar, as an item of the menu of the Japanese tab. The
    // same track as the switch, so that ON / OFF can be seen
    const renderMenuSwitch = ({ testId, checked, onToggle, onToggleByKey, title, label }) => (
        <div
            className={`${styles.moreMenuItem} ${styles.moreMenuSwitchItem}`}
            data-testid={testId}
            aria-checked={!!checked}
            {...menuItemKeyProps(onToggleByKey)}
            role="switch"
            onClick={onToggle}
            onMouseDown={handleReadModeMouseDown}
            title={intl.formatMessage(title)}
        >
            <span className={styles.switchTrack} aria-hidden="true">
                <span className={styles.switchThumb} />
            </span>
            {intl.formatMessage(label)}
        </div>
    );

    return (
        // The data-testid is where the hint of a lesson points at (lib/lessons/hint-targets.js RUBY_TOOLBAR)
        <div className={styles.toolbar} data-testid="ruby-toolbar" ref={toolbarRef}>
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
                {/* Right of ▶: run one line and stop (docs/dncl/design.md の「1 行ずつ進める」) */}
                {props.dnclMode && props.onStepLine && (
                    <button
                        type="button"
                        className={styles.stepButton}
                        data-testid="ruby-toolbar-step-line"
                        onClick={props.onStepLine}
                        disabled={!props.editorRef}
                        title={intl.formatMessage(messages.stepLineTitle)}
                    >
                        {`⤵ ${intl.formatMessage(messages.stepLine)}`}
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
            {!autoCorrectOutOfToolbar && (
                <div className={`${styles.toolbarPart} ${styles.modDashedBorder}`}>
                    <button
                        className={styles.switch}
                        data-testid="ruby-toolbar-auto-correct"
                        type="button"
                        role="switch"
                        aria-checked={!!props.autoCorrectEnabled}
                        onClick={handleToggleAutoCorrect}
                        title={intl.formatMessage(autoCorrectTitle)}
                    >
                        <span className={styles.switchTrack} aria-hidden="true">
                            <span className={styles.switchThumb} />
                        </span>
                        <span className={styles.switchLabel}>{intl.formatMessage(messages.autoCorrectSwitch)}</span>
                    </button>
                </div>
            )}

            {/* Center: Navigation. The Japanese tab has no sprite selector (Issue #2453); it shows the rules
                of the problem there instead, where 「変える」 gets the whole height of the toolbar (#1731 D104) */}
            {!middleOutOfToolbar && (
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
            {props.dnclMode && !rulesOutOfToolbar && (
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
            {/* The switch of the run counts (and the trace): how many times each line ran, right of
                its line number (docs/dncl/design.md の「8. トレースと実行回数」) */}
            {props.dnclMode && !runCountsOutOfToolbar && (
                <div className={`${styles.toolbarPart} ${styles.modDashedBorder}`}>
                    <button
                        className={styles.switch}
                        data-testid="ruby-toolbar-run-counts"
                        type="button"
                        role="switch"
                        aria-checked={!!props.runCountsShown}
                        onClick={handleToggleRunCounts}
                        onMouseDown={handleReadModeMouseDown}
                        title={intl.formatMessage(messages.runCountsSwitchTitle)}
                    >
                        <span className={styles.switchTrack} aria-hidden="true">
                            <span className={styles.switchThumb} />
                        </span>
                        <span className={styles.switchLabel}>{intl.formatMessage(messages.runCountsSwitch)}</span>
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
                        ref={moreMenuButtonRef}
                        onClick={handleToggleMoreMenu}
                        aria-label={intl.formatMessage(messages.moreOptions)}
                        title={intl.formatMessage(messages.moreOptions)}
                    >
                        <span className={styles.moreIcon}>{'⋯'}</span>
                    </button>
                    {showMoreMenu && !props.dnclMode && (
                        <div className={styles.moreMenu} role="menu">
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-download"
                                onClick={handleDownload}
                                {...menuItemKeyProps(pressMenuItemByKey(handleDownload))}
                            >
                                <img className={styles.moreMenuIconImg} src={iconDownload} alt="" />
                                {intl.formatMessage(messages.saveRubyScript)}
                            </div>
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-insert-class"
                                onClick={handleInsertClass}
                                {...menuItemKeyProps(pressMenuItemByKey(handleInsertClass))}
                            >
                                <span className={styles.moreMenuIcon}>{'{ }'}</span>
                                {intl.formatMessage(messages.insertClass)}
                            </div>
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-preview"
                                onClick={handlePreviewRubyScript}
                                {...menuItemKeyProps(pressMenuItemByKey(handlePreviewRubyScript))}
                            >
                                <span className={styles.moreMenuIcon}>{'</>'}</span>
                                {intl.formatMessage(messages.previewRubyScript)}
                            </div>
                            {autoCorrectSettingsItem}
                        </div>
                    )}
                    {/* The menu of the Japanese tab: the items for the Japanese program only (Issue #2453) */}
                    {showMoreMenu && props.dnclMode && (
                        <div className={styles.moreMenu} role="menu">
                            {middleOutOfToolbar && props.onOpenProblemSettings && (
                                <div
                                    className={styles.moreMenuItem}
                                    data-testid="ruby-toolbar-menu-problem-settings"
                                    onClick={handleChangeProblemSettings}
                                    {...menuItemKeyProps(pressMenuItemByKey(handleChangeProblemSettings))}
                                >
                                    <span className={styles.moreMenuIcon}>{'✎'}</span>
                                    {intl.formatMessage(messages.changeProblemSettings)}
                                </div>
                            )}
                            {/* The switches that are out of the toolbar, in the order they leave it */}
                            {rulesOutOfToolbar &&
                                renderMenuSwitch({
                                    testId: 'ruby-toolbar-menu-rules',
                                    checked: props.readMode,
                                    onToggle: handleToggleReadModeFromMenu,
                                    onToggleByKey: toggleReadModeFromMenuByKey,
                                    title: messages.rulesSwitchTitle,
                                    label: messages.rulesSwitch,
                                })}
                            {runCountsOutOfToolbar &&
                                renderMenuSwitch({
                                    testId: 'ruby-toolbar-menu-run-counts',
                                    checked: props.runCountsShown,
                                    onToggle: handleToggleRunCountsFromMenu,
                                    onToggleByKey: pressMenuItemByKey(handleToggleRunCountsFromMenu),
                                    title: messages.runCountsSwitchTitle,
                                    label: messages.runCountsSwitch,
                                })}
                            {autoCorrectOutOfToolbar &&
                                renderMenuSwitch({
                                    testId: 'ruby-toolbar-menu-auto-correct',
                                    checked: props.autoCorrectEnabled,
                                    onToggle: handleToggleAutoCorrectFromMenu,
                                    onToggleByKey: pressMenuItemByKey(handleToggleAutoCorrectFromMenu),
                                    title: autoCorrectTitle,
                                    label: messages.autoCorrectSwitch,
                                })}
                            {(rulesOutOfToolbar || (middleOutOfToolbar && props.onOpenProblemSettings)) && (
                                <div className={styles.moreMenuSeparator} role="separator" />
                            )}
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-copy-problem-form"
                                onClick={handleCopyProblemForm}
                                {...menuItemKeyProps(pressMenuItemByKey(handleCopyProblemForm))}
                            >
                                <span className={styles.moreMenuIcon}>{'(01)'}</span>
                                {intl.formatMessage(messages.copyProblemForm)}
                            </div>
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-preview"
                                onClick={handlePreviewRubyScript}
                                {...menuItemKeyProps(pressMenuItemByKey(handlePreviewRubyScript))}
                            >
                                <span className={styles.moreMenuIcon}>{'</>'}</span>
                                {intl.formatMessage(messages.previewRubyOfJapanese)}
                            </div>
                            <div
                                className={styles.moreMenuItem}
                                data-testid="ruby-toolbar-menu-download-japanese"
                                onClick={handleDownloadJapanese}
                                {...menuItemKeyProps(pressMenuItemByKey(handleDownloadJapanese))}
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
    onStepLine: PropTypes.func,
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
    runCountsShown: PropTypes.bool,
    onToggleReadMode: PropTypes.func,
    onToggleRunCounts: PropTypes.func,
    problemSettingsPatternId: PropTypes.string,
    onOpenProblemSettings: PropTypes.func,
    onProblemSettingsPlaceChange: PropTypes.func,
    commandListOpen: PropTypes.bool,
    onToggleCommandList: PropTypes.func,
    locale: PropTypes.string,
};

export default RubyToolbar;
