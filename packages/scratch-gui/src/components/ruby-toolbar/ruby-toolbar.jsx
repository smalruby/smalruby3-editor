import VM from '@smalruby/scratch-vm';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useState, useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import { useIntl } from 'react-intl';
import analytics from '../../lib/analytics';
import { isJapaneseLocale } from '../../lib/locale-utils.js';
import { isTouchDevice } from '../../lib/touch-device.js';
import ProblemSettingsBandItem from '../problem-settings-modal/problem-settings-band-item.jsx';
import ToggleSwitch, { SwitchTrack } from '../toggle-switch/toggle-switch.jsx';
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
    // 答えを書く問題のあいだ（components/lesson-answer/）は、使える部品だけにする
    const { lesson = null } = props;
    const handleLessonReset = lesson && lesson.onReset;
    const canEdit = !lesson || lesson.isEditable;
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
    // 2. A switch, on a 768px iPad held upright. It is a switch item of the ⋯ menu then.
    //    - Issue #4345: the line numbers and the rules of the Japanese tab.
    //    - Issue #4881: 自動置換 of the Ruby tab, during a lesson. The switch of the list of the commands, which
    //      the lesson adds, stays because the hints point at it.
    // 3. Nothing leaves: the spaces between the parts get narrow (the longer words of ja-Hira on an iPad held
    //    upright). The letters and the buttons keep their size.
    // 4. Issue #4888: 自動置換 of the Japanese tab too (ja-Hira on a 744px iPad mini held upright).
    const [fitLevel, setFitLevel] = useState(0);
    const fitLevelRef = useRef(0);
    const renderedFitLevelRef = useRef(0);
    const fullWidthsRef = useRef([]);
    const { dnclMode, problemSettingsPatternId, onProblemSettingsPlaceChange } = props;
    const middleOutOfToolbar = fitLevel >= 1;
    const rulesOutOfToolbar = !!dnclMode && fitLevel >= 2;
    const autoCorrectOutOfToolbar = fitLevel >= (dnclMode ? 4 : 2);
    const narrowSpaces = fitLevel >= 3;
    // Parts that change the width of the toolbar of the Ruby tab
    const hasCommandList = !!props.onToggleCommandList;
    const lessonKind = lesson ? `${lesson.isEditable}` : '';

    const placeParts = useCallback((level) => {
        if (fitLevelRef.current === level) return;
        fitLevelRef.current = level;
        setFitLevel(level);
    }, []);

    const measureMiddle = useCallback(() => {
        const toolbar = toolbarRef.current;
        if (!toolbar) return;
        // The parts have not moved yet (a lesson has just started): the toolbar is measured after they have.
        // Measuring now would remember a wrong width and stop before the toolbar fits
        if (renderedFitLevelRef.current !== fitLevelRef.current) return;
        const next = nextFitLevel({
            level: fitLevelRef.current,
            max: maxFitLevel(!!dnclMode),
            scrollWidth: toolbar.scrollWidth,
            clientWidth: toolbar.clientWidth,
            fullWidths: fullWidthsRef.current,
        });
        fullWidthsRef.current = next.fullWidths;
        placeParts(next.level);
    }, [dnclMode, placeParts]);

    // Measure again with every part in the toolbar when they or the locale change: their widths change.
    useLayoutEffect(() => {
        fullWidthsRef.current = [];
        placeParts(0);
    }, [dnclMode, problemSettingsPatternId, intl.locale, hasCommandList, lessonKind, placeParts]);

    // Before the paint, so that the toolbar is never seen too wide; again after the middle part has moved, and
    // when the letters change (the pattern is read from the editor text while the student writes, and the
    // locale). The toolbar is contained, so a wider content does not resize it and the ResizeObserver does not
    // see it.
    useLayoutEffect(() => {
        renderedFitLevelRef.current = fitLevel;
        measureMiddle();
    }, [dnclMode, fitLevel, problemSettingsPatternId, intl.locale, hasCommandList, lessonKind, measureMiddle]);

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

    // Issue #4522: the keyboard closes the menu too. Escape (on ⋯ or an item) closes it and puts the focus
    // back on ⋯; the focus moving out of ⋯ and the menu (Tab past the last item) closes it. A focus that
    // goes nowhere (another window) keeps it open, as a mouse user left it
    const handleMoreMenuKeyDown = useCallback(
        (e) => {
            if (e.key !== 'Escape' || !showMoreMenu) return;
            e.preventDefault();
            // Issue #4872: one Escape closes one thing. The pinned full text of the lesson task bar listens on
            // the document, so it would close together with the menu.
            e.stopPropagation();
            setShowMoreMenu(false);
            if (moreMenuButtonRef.current) moreMenuButtonRef.current.focus();
        },
        [showMoreMenu],
    );

    const handleMoreMenuBlur = useCallback((e) => {
        const next = e.relatedTarget;
        if (!next || !moreMenuRef.current || moreMenuRef.current.contains(next)) return;
        setShowMoreMenu(false);
    }, []);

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

    const handleToggleAutoCorrectFromMenu = useCallback(() => {
        setShowMoreMenu(false);
        handleToggleAutoCorrect();
    }, [handleToggleAutoCorrect]);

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

    const handleToggleReadModeFromMenu = useCallback(() => {
        setShowMoreMenu(false);
        if (props.onToggleReadMode) props.onToggleReadMode();
    }, [props]);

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

    const autoCorrectTitle = intl.formatMessage(
        props.autoCorrectEnabled ? messages.autoCorrectOn : messages.autoCorrectOff,
    );

    // Issue #4881, #4888: 自動置換, when it is out of the toolbar. The same track as the switch, so that ON / OFF
    // can be seen
    const autoCorrectSwitchItem = (
        <div
            className={`${styles.moreMenuItem} ${styles.moreMenuSwitchItem}`}
            data-testid="ruby-toolbar-menu-auto-correct"
            aria-checked={!!props.autoCorrectEnabled}
            {...menuItemKeyProps(pressMenuItemByKey(handleToggleAutoCorrectFromMenu))}
            role="switch"
            onClick={handleToggleAutoCorrectFromMenu}
            title={autoCorrectTitle}
        >
            <SwitchTrack />
            {intl.formatMessage(messages.autoCorrectSwitch)}
        </div>
    );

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

    return (
        // The data-testid is where the hint of a lesson points at (lib/lessons/hint-targets.js RUBY_TOOLBAR)
        <div
            className={classNames(styles.toolbar, { [styles.modNarrowSpaces]: narrowSpaces })}
            data-testid="ruby-toolbar"
            ref={toolbarRef}
        >
            {/* Run Part */}
            <div
                className={`${styles.toolbarPart} ${styles.modDashedBorder}`}
                hidden={Boolean(lesson) && !lesson.hasProgram}
            >
                <button
                    className={styles.iconButton}
                    data-testid="ruby-toolbar-execute"
                    onClick={lesson ? lesson.onRun : handleExecuteLine}
                    disabled={!props.editorRef}
                    // 押せないあいだもフォーカスとツールチップが届くように、disabled ではなく aria-disabled にする
                    aria-disabled={lesson ? !lesson.canRun : null}
                    aria-label={lesson && !props.isRunning ? lesson.runTitle : intl.formatMessage(executeMessage)}
                    title={lesson && !props.isRunning ? lesson.runTitle : intl.formatMessage(executeMessage)}
                >
                    <img src={props.isRunning ? iconStop : iconPlay} alt="" />
                </button>
            </div>

            {/* Edit Part */}
            <div className={`${styles.toolbarPart} ${styles.modDashedBorder}`} hidden={!canEdit}>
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
                    <ToggleSwitch
                        checked={props.commandListOpen}
                        className={styles.commandListSwitch}
                        data-testid="ruby-toolbar-command-list"
                        label={intl.formatMessage(messages.commandList)}
                        onClick={props.onToggleCommandList}
                        title={intl.formatMessage(messages.commandListTitle)}
                    />
                </div>
            )}

            {/* Auto Correct Switch: the same switch as the line numbers and the rules, so that ON / OFF
                can be seen (Issue #2605. docs/design-system/components/buttons.md の「スイッチ」) */}
            {!autoCorrectOutOfToolbar && canEdit && (
                <div className={`${styles.toolbarPart} ${styles.modDashedBorder}`}>
                    <ToggleSwitch
                        checked={props.autoCorrectEnabled}
                        data-testid="ruby-toolbar-auto-correct"
                        label={intl.formatMessage(messages.autoCorrectSwitch)}
                        onClick={handleToggleAutoCorrect}
                        title={autoCorrectTitle}
                    />
                </div>
            )}

            {/* Center: Navigation. The Japanese tab has no sprite selector (Issue #2453); it shows the rules
                of the problem there instead, where 「変える」 gets the whole height of the toolbar (#1731 D104) */}
            {lesson && (
                <div className={`${styles.toolbarPart} ${styles.modCenter}`}>
                    {lesson.isEditable ? (
                        <button
                            className={styles.lessonReset}
                            data-testid="lesson-answer-reset"
                            type="button"
                            onClick={handleLessonReset}
                        >
                            {lesson.resetLabel}
                        </button>
                    ) : (
                        <span className={styles.lessonNote} data-testid="lesson-answer-read-only">
                            {lesson.note}
                        </span>
                    )}
                </div>
            )}
            {!middleOutOfToolbar && !lesson && (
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
            {props.dnclMode && !rulesOutOfToolbar && !lesson && (
                <div className={`${styles.toolbarPart} ${styles.modDashedBorder}`}>
                    <ToggleSwitch
                        checked={props.readMode}
                        data-testid="ruby-toolbar-rules"
                        label={intl.formatMessage(messages.rulesSwitch)}
                        onClick={handleToggleReadMode}
                        onMouseDown={handleReadModeMouseDown}
                        title={intl.formatMessage(messages.rulesSwitchTitle)}
                    />
                </div>
            )}
            {/* === Smalruby: End of mode toggle group === */}

            {/* More Menu Part */}
            <div className={styles.toolbarPart} hidden={Boolean(lesson)}>
                <div
                    className={styles.moreMenuWrapper}
                    ref={moreMenuRef}
                    onKeyDown={handleMoreMenuKeyDown}
                    onBlur={handleMoreMenuBlur}
                >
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
                            {autoCorrectOutOfToolbar && (
                                <>
                                    {autoCorrectSwitchItem}
                                    <div className={styles.moreMenuSeparator} role="separator" />
                                </>
                            )}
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
                            {/* Issue #4345: the switch of the line numbers and the rules, when it is out of the
                                toolbar. The same track as the switch, so that ON / OFF can be seen */}
                            {rulesOutOfToolbar && (
                                <div
                                    className={`${styles.moreMenuItem} ${styles.moreMenuSwitchItem}`}
                                    data-testid="ruby-toolbar-menu-rules"
                                    aria-checked={!!props.readMode}
                                    {...menuItemKeyProps(toggleReadModeFromMenuByKey)}
                                    role="switch"
                                    onClick={handleToggleReadModeFromMenu}
                                    onMouseDown={handleReadModeMouseDown}
                                    title={intl.formatMessage(messages.rulesSwitchTitle)}
                                >
                                    <SwitchTrack />
                                    {intl.formatMessage(messages.rulesSwitch)}
                                </div>
                            )}
                            {autoCorrectOutOfToolbar && autoCorrectSwitchItem}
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
    // 答えを書く問題のあいだの、▶ の動き・押せない理由・使える部品
    lesson: PropTypes.shape({
        canRun: PropTypes.bool.isRequired,
        // There is a program to run. The button is not shown when the editor has only the text of the problem
        hasProgram: PropTypes.bool.isRequired,
        isEditable: PropTypes.bool.isRequired,
        note: PropTypes.string.isRequired,
        onReset: PropTypes.func.isRequired,
        onRun: PropTypes.func.isRequired,
        resetLabel: PropTypes.string.isRequired,
        runTitle: PropTypes.string.isRequired,
    }),
    locale: PropTypes.string,
};

export default RubyToolbar;
