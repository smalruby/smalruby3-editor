import bindAll from 'lodash.bindall';
import debounce from 'lodash.debounce';
import defaultsDeep from 'lodash.defaultsdeep';
// === Smalruby: Start of studuino mode palette ===
import makeToolboxXML, {HIDE_ALL_EXTENSIONS} from '../lib/make-toolbox-xml';
// === Smalruby: End of studuino mode palette ===
// === Smalruby: Start of only blocks filter ===
import {CATEGORY_BLOCKS} from '../lib/block-utils';
// === Smalruby: End of only blocks filter ===
import PropTypes from 'prop-types';
// === Smalruby: Start of only blocks filter ===
import queryString from '../lib/url-query';
// === Smalruby: End of only blocks filter ===
import React from 'react';
import VMScratchBlocks from '../lib/blocks';
// === Smalruby: Start of DNCL mathop menu ===
import {setDnclMathopMenuNarrowed} from '../lib/dncl/dncl-mathop-menu';
// === Smalruby: End of DNCL mathop menu ===
// === Smalruby: Start of DNCL variable menu ===
import {setDnclVariableMenuNarrowed} from '../lib/dncl/dncl-variable-menu';
// === Smalruby: End of DNCL variable menu ===
import VM from '@smalruby/scratch-vm';

import analytics from '../lib/analytics';
import log from '../lib/log.js';
import Prompt from './prompt.jsx';
import BlocksComponent from '../components/blocks/blocks.jsx';
import ExtensionLibrary from './extension-library.jsx';
import extensionData from '../lib/libraries/extensions/index.jsx';
import CustomProcedures from './custom-procedures.jsx';
import errorBoundaryHOC from '../lib/error-boundary-hoc.jsx';
import {BLOCKS_DEFAULT_SCALE, STAGE_DISPLAY_SIZES} from '../lib/layout-constants';
import DropAreaHOC from '../lib/drop-area-hoc.jsx';
import DragConstants from '../lib/drag-constants';
import defineDynamicBlock from '../lib/define-dynamic-block';
import {DEFAULT_MODE, getColorsForMode, colorModeMap} from '../lib/settings/color-mode';
import {CAT_BLOCKS_THEME} from '../lib/settings/theme';
import {
    getExtensionColors,
    injectExtensionBlockIcons,
    injectExtensionCategoryMode
} from '../lib/settings/color-mode/blockHelpers';

import {connect} from 'react-redux';
import {updateToolbox} from '../reducers/toolbox';
// === Smalruby: Start of block display modal ===
import {setScratchBlocks} from '../reducers/block-display';
// === Smalruby: End of block display modal ===
import {activateColorPicker} from '../reducers/color-picker';
import {closeExtensionLibrary, openSoundRecorder, openConnectionModal} from '../reducers/modals';
import {activateCustomProcedures, deactivateCustomProcedures} from '../reducers/custom-procedures';
// === Smalruby: Start of lesson mode ===
import {getLessonAllowedBlocks} from '../reducers/lesson-mode';
import {allowedBlocksToIds, filterDynamicCategoryXmlList} from '../lib/lesson-dynamic-categories';
// === Smalruby: Start of lesson palette block defaults ===
import {
    allowedBlockDefaults,
    applyBlockDefaultsToElements,
    applyBlockDefaultsToToolboxXml
} from '../lib/lessons/block-defaults';
// === Smalruby: End of lesson palette block defaults ===
// === Smalruby: End of lesson mode ===
import {setConnectionModalExtensionId} from '../reducers/connection-modal';
import {updateMetrics} from '../reducers/workspace-metrics';
import {isTimeTravel2020} from '../reducers/time-travel';

import {
    activateTab,
    SOUNDS_TAB_INDEX,
    // === Smalruby: Start of ruby tab ===
    isTextTabIndex
    // === Smalruby: End of ruby tab ===
} from '../reducers/editor-tab';
// === Smalruby: Start of palette toggle ===
import {togglePalette} from '../reducers/palette-visibility';
import PaletteToggle from '../components/palette-toggle/palette-toggle.jsx';
// === Smalruby: End of palette toggle ===
// === Smalruby: Start of blocks screenshot ===
import BlocksScreenshotButton from '../components/blocks-screenshot-button/blocks-screenshot-button.jsx';
import {downloadBlocksAsImage} from '../lib/blocks-screenshot';
// === Smalruby: End of blocks screenshot ===
// === Smalruby: Start of DNCL block filtering ===
import {DNCL_ALLOWED_BLOCKS} from '../lib/dncl/dncl-block-filter';
import {getDnclVariablesCategory} from '../lib/dncl/dncl-variables-category';
import {
    paletteCategoryToKeep,
    paletteScrollYOf,
    paletteSnapshotOf,
    scrollsToAddedExtension
} from '../lib/dncl/dncl-palette-restore';
import {clearPaletteRestoreRequest} from '../reducers/dncl-mode';
// === Smalruby: End of DNCL block filtering ===
// === Smalruby: Start of studuino mode palette ===
import {
    STUDUINO_ALLOWED_BLOCKS,
    makeStuduinoCategoryXml,
    makeStuduinoPartBlocksXml,
    prependToolboxCategory,
    registerStuduinoPaletteButtons
} from '../lib/studuino-mode';
import {getStuduinoModeSettings, isStuduinoMode, openStuduinoPortSettings} from '../reducers/studuino-mode';
// === Smalruby: End of studuino mode palette ===
// === Smalruby: Start of textbook layout ===
import {selectHandyFeaturesShown, selectPaletteToggleShown} from '../reducers/textbook-layout.js';
// === Smalruby: End of textbook layout ===
// === Smalruby: Start of stale block delete event guard ===
import {createStaleBlockDeleteGuard} from '../lib/stale-block-delete-guard';
// === Smalruby: End of stale block delete event guard ===
// === Smalruby: Start of Japanese tab lock ===
import {createJapaneseUnusableBlockListener} from '../lib/japanese-tab-lock.js';
// === Smalruby: End of Japanese tab lock ===

const addFunctionListener = (object, property, callback) => {
    const oldFn = object[property];
    object[property] = function (...args) {
        const result = oldFn.apply(this, args);
        callback.apply(this, result);
        return result;
    };
};

// === Smalruby: Start of only blocks filter ===
const TOTAL_DEFAULT_BLOCKS = Object.values(CATEGORY_BLOCKS).reduce((total, blocks) => total + blocks.length, 0);
// === Smalruby: End of only blocks filter ===

const DroppableBlocks = DropAreaHOC([
    DragConstants.BACKPACK_CODE
])(BlocksComponent);

class Blocks extends React.Component {
    constructor (props) {
        super(props);
        this.ScratchBlocks = VMScratchBlocks(props.vm);
        bindAll(this, [
            'attachVM',
            'detachVM',
            'getToolboxXML',
            'handleCategorySelected',
            'handleConnectionModalStart',
            'handleDrop',
            'handleStatusButtonUpdate',
            'handleOpenSoundRecorder',
            'handlePromptStart',
            'handlePromptCallback',
            'handlePromptClose',
            'handleCustomProceduresClose',
            // === Smalruby: Start of palette toggle ===
            'handleTogglePalette',
            // === Smalruby: End of palette toggle ===
            'onScriptGlowOn',
            'onScriptGlowOff',
            'onBlockGlowOn',
            'onBlockGlowOff',
            'handleMonitorsUpdate',
            'handleExtensionAdded',
            'handleBlocksInfoUpdate',
            'onTargetsUpdate',
            'onVisualReport',
            'onWorkspaceUpdate',
            'onWorkspaceMetricsChange',
            'setBlocks',
            'setLocale',
            // === Smalruby: Start of blocks screenshot ===
            'handleDownloadBlocksImage'
            // === Smalruby: End of blocks screenshot ===
        ]);
        this.ScratchBlocks.dialog.setPrompt(this.handlePromptStart);
        this.ScratchBlocks.ScratchVariables.setPromptHandler(
            this.handlePromptStart
        );
        this.ScratchBlocks.StatusIndicatorLabel.statusButtonCallback = this.handleConnectionModalStart;
        this.ScratchBlocks.recordSoundCallback = this.handleOpenSoundRecorder;

        this.state = {
            prompt: null
        };
        this.onTargetsUpdate = debounce(this.onTargetsUpdate, 100);
        this.toolboxUpdateQueue = [];
        // === Smalruby: Start of Ruby-converted block positioning ===
        this._pendingScrollCenter = false;
        // === Smalruby: End of Ruby-converted block positioning ===
        // === Smalruby: Start of deferred flyout rebuild ===
        // Track whether the code tab has ever been visible. When the workspace
        // is first created while a non-code tab is active (?tab=ruby etc.),
        // Blockly computes SVG text widths as 0 because the container is hidden.
        // On the first visibility we must rebuild the flyout without recycling
        // so that all blocks get correct measurements.
        this._hasBeenVisible = false;
        // === Smalruby: End of deferred flyout rebuild ===
        // === Smalruby: Start of iOS flyout touch bleed fix ===
        // On iOS Safari, tapping "ブロックを作る" in the Blockly flyout can
        // spuriously fire the "変数を作る" callback first due to SVG touch
        // event propagation. These are used by handlePromptStart and the
        // externalProcedureDefCallback wrapper below to cancel the spurious
        // variable prompt when a procedure modal is about to open. (#698)
        this._pendingPromptTimer = null;
        this._pendingPromptArgs = null;
        this._procedureJustActivated = false;
        this._procedureActivatedTimer = null;
        // === Smalruby: End of iOS flyout touch bleed fix ===
    }
    componentDidMount () {
        // === Smalruby: Start of VMScratchBlocks without useCatBlocks ===
        this.ScratchBlocks = VMScratchBlocks(this.props.vm);
        // === Smalruby: End of VMScratchBlocks without useCatBlocks ===
        // === Smalruby: Start of DNCL mathop menu ===
        setDnclMathopMenuNarrowed(this.props.dnclMode);
        // === Smalruby: End of DNCL mathop menu ===
        // === Smalruby: Start of DNCL variable menu ===
        setDnclVariableMenuNarrowed(this.props.dnclMode && !this.props.studuinoMode);
        // === Smalruby: End of DNCL variable menu ===
        // === Smalruby: Start of block display modal ===
        this.props.onSetScratchBlocks(this.ScratchBlocks);
        // === Smalruby: End of block display modal ===
        this.ScratchBlocks.dialog.setPrompt(this.handlePromptStart);
        // === Smalruby: Start of scratch-blocks v2 variable prompt ===
        this.ScratchBlocks.ScratchVariables.setPromptHandler(
            this.handlePromptStart
        );
        // === Smalruby: End of scratch-blocks v2 variable prompt ===
        this.ScratchBlocks.StatusIndicatorLabel.statusButtonCallback = this.handleConnectionModalStart;
        this.ScratchBlocks.recordSoundCallback = this.handleOpenSoundRecorder;

        this.ScratchBlocks.FieldColourSlider.activateEyedropper_ = this.props.onActivateColorPicker;
        // === Smalruby: Start of iOS flyout touch bleed fix ===
        // On iOS Safari with MobileGui, tapping "ブロックを作る" can also fire
        // the "変数を作る" callback due to Blockly flyout event propagation.
        // Wrap externalProcedureDefCallback to cancel any pending variable
        // prompt before opening the custom procedures modal. (#698)
        this.ScratchBlocks.ScratchProcedures.externalProcedureDefCallback = (data, callback) => {
            if (this._pendingPromptTimer) {
                clearTimeout(this._pendingPromptTimer);
                this._pendingPromptTimer = null;
            }
            this._pendingPromptArgs = null;
            // Set a flag so handlePromptStart (which may fire up to ~200ms after
            // this callback) knows to skip showing the variable modal. (#698)
            this._procedureJustActivated = true;
            if (this._procedureActivatedTimer) clearTimeout(this._procedureActivatedTimer);
            this._procedureActivatedTimer = setTimeout(() => {
                this._procedureJustActivated = false;
                this._procedureActivatedTimer = null;
            }, 300);
            this.props.onActivateCustomProcedures(data, callback);
        };
        // === Smalruby: End of iOS flyout touch bleed fix ===
        this.ScratchBlocks.ScratchMsgs.setLocale(this.props.locale);

        const workspaceConfig = defaultsDeep({},
            Blocks.defaultOptions,
            this.props.options,
            {
                rtl: this.props.isRtl,
                toolbox: this.props.toolboxXML,
                theme: new this.ScratchBlocks.Theme(
                    this.props.colorMode,
                    getColorsForMode(this.props.colorMode)
                ),
                // TODO: use scratch-blocks constants instead of bare strings
                scratchTheme: this.props.useCatBlocks ? 'catblocks' : 'classic'
            }
        );
        this.workspace = this.ScratchBlocks.inject(this.blocks, workspaceConfig);
        // === Smalruby: Start of lesson dynamic category filtering ===
        // Variables / My Blocks are built by these callbacks each time the flyout is shown, so the
        // lesson / tutorial allowedBlocks has to be applied here (make-toolbox-xml cannot see them).
        // The Japanese mode narrows them too (getDynamicCategoryAllowedIds).
        this.workspace.registerToolboxCategoryCallback(
            'VARIABLE',
            ws => applyBlockDefaultsToElements(
                filterDynamicCategoryXmlList(
                    this.getVariablesCategory(ws),
                    this.getDynamicCategoryAllowedIds()
                ),
                this.getTutorialBlockDefaults()
            )
        );
        this.workspace.registerToolboxCategoryCallback(
            'PROCEDURE',
            ws => applyBlockDefaultsToElements(
                filterDynamicCategoryXmlList(
                    this.ScratchBlocks.ScratchProcedures.getProceduresCategory(ws),
                    this.getDynamicCategoryAllowedIds()
                ),
                this.getTutorialBlockDefaults()
            )
        );
        // === Smalruby: End of lesson dynamic category filtering ===

        this.toolboxUpdateChangeListener = event => {
            if (
                event.type === this.ScratchBlocks.Events.VAR_CREATE ||
                event.type === this.ScratchBlocks.Events.VAR_RENAME ||
                event.type === this.ScratchBlocks.Events.VAR_DELETE ||
                (event.type === this.ScratchBlocks.Events.BLOCK_DELETE &&
                    event.oldJson.type === 'procedures_definition') ||
                // Only refresh the toolbox when procedure block creations are
                // triggered by undoing a deletion (implied by recordUndo being
                // false on the event).
                (event.type === this.ScratchBlocks.Events.BLOCK_CREATE &&
                    event.json.type === 'procedures_definition' &&
                    !event.recordUndo)
            ) {
                this.requestToolboxUpdate();
            }
        };
        this.workspace.addChangeListener(this.toolboxUpdateChangeListener);

        // Register buttons under new callback keys for creating variables,
        // lists, and procedures from extensions.

        const toolboxWorkspace = this.workspace.getFlyout().getWorkspace();

        const varListButtonCallback = type =>
            (() => this.ScratchBlocks.ScratchVariables.createVariable(this.workspace, null, type));
        const procButtonCallback = () => {
            this.ScratchBlocks.ScratchProcedures.createProcedureDefCallback(this.workspace);
        };

        toolboxWorkspace.registerButtonCallback('MAKE_A_VARIABLE', varListButtonCallback(''));
        toolboxWorkspace.registerButtonCallback('MAKE_A_LIST', varListButtonCallback('list'));
        toolboxWorkspace.registerButtonCallback('MAKE_A_PROCEDURE', procButtonCallback);
        // === Smalruby: Start of studuino mode palette ===
        registerStuduinoPaletteButtons(this.workspace, () => this.props.onOpenStuduinoPortSettings());
        // === Smalruby: End of studuino mode palette ===

        // Store the xml of the toolbox that is actually rendered.
        // This is used in componentDidUpdate instead of prevProps, because
        // the xml can change while e.g. on the costumes tab.
        this._renderedToolboxXML = this.props.toolboxXML;

        // === Smalruby: scratch-blocks v2 removed workspace.setToolboxRefreshEnabled.
        // The toolbox refresh suppression is handled differently in v2.

        // @todo change this when blockly supports UI events
        addFunctionListener(this.workspace, 'translate', this.onWorkspaceMetricsChange);
        addFunctionListener(this.workspace, 'zoom', this.onWorkspaceMetricsChange);
        // === Smalruby: Start of scratch-blocks v2 toolbox ===
        // Upstream calls this.workspace.getToolbox().selectItemByPosition(0) here; Smalruby does not.
        // === Smalruby: End of scratch-blocks v2 toolbox ===

        this.attachVM();
        // Only update blocks/vm locale when visible to avoid sizing issues
        // If locale changes while not visible it will get handled in didUpdate
        if (this.props.isVisible) {
            this.setLocale();
            this._hasBeenVisible = true; // === Smalruby: deferred flyout rebuild ===
        }

        window.addEventListener('load-extension', () => {
            this.props.vm.extensionManager.loadExtensionURL('faceSensing').then(() => {
                this.handleCategorySelected('faceSensing');
            });
        });

        // === Smalruby: Start of palette-toggle initial render ===
        // this.workspace is an instance variable, not React state, so inject()
        // above does not trigger a re-render. The first render() ran before
        // componentDidMount with workspace=null, skipping PaletteToggle.
        // Call _applyPaletteVisibility here to forceUpdate() after workspace is
        // ready, so PaletteToggle appears immediately on mount (e.g. after the
        // ResponsiveGui swaps MobileGui ↔ GUI on viewport orientation change).
        this._applyPaletteVisibility(this.props.paletteVisible);
        // === Smalruby: End of palette-toggle initial render ===
    }
    shouldComponentUpdate (nextProps, nextState) {
        return (
            this.state.prompt !== nextState.prompt ||
            this.props.isVisible !== nextProps.isVisible ||
            this._renderedToolboxXML !== nextProps.toolboxXML ||
            this.props.extensionLibraryVisible !== nextProps.extensionLibraryVisible ||
            this.props.customProceduresVisible !== nextProps.customProceduresVisible ||
            this.props.locale !== nextProps.locale ||
            this.props.anyModalVisible !== nextProps.anyModalVisible ||
            this.props.stageSize !== nextProps.stageSize ||
            // === Smalruby: Start of toolbox filters and palette toggle ===
            this.props.selectedBlocks !== nextProps.selectedBlocks ||
            this.props.tutorialAllowedBlocks !== nextProps.tutorialAllowedBlocks ||
            this.props.paletteVisible !== nextProps.paletteVisible ||
            this.props.handyFeatures !== nextProps.handyFeatures || // === Smalruby: textbook layout ===
            this.props.paletteToggleShown !== nextProps.paletteToggleShown || // === Smalruby: textbook layout ===
            this.props.dnclMode !== nextProps.dnclMode || // === Smalruby: DNCL block filtering ===
            this.props.paletteRestoreRequested !== nextProps.paletteRestoreRequested ||
            this.props.studuinoMode !== nextProps.studuinoMode ||
            this.props.studuinoSettings !== nextProps.studuinoSettings // === Smalruby: studuino mode palette ===
            // === Smalruby: End of toolbox filters and palette toggle ===
        );
    }
    componentDidUpdate (prevProps) {
        // If any modals are open, call hideChaff to close z-indexed field editors
        if (this.props.anyModalVisible && !prevProps.anyModalVisible) {
            this.ScratchBlocks.hideChaff();
        }

        // === Smalruby: Start of DNCL mathop menu ===
        // The menu of "数学の関数" has only the choices the Japanese writes (#2640).
        if (this.props.dnclMode !== prevProps.dnclMode) {
            setDnclMathopMenuNarrowed(this.props.dnclMode);
        }
        // === Smalruby: End of DNCL mathop menu ===

        // === Smalruby: Start of DNCL variable menu ===
        // The menus of the variables / lists have no stage ones, which the Japanese cannot write (#3540).
        setDnclVariableMenuNarrowed(this.props.dnclMode && !this.props.studuinoMode);
        // === Smalruby: End of DNCL variable menu ===

        // === Smalruby: Start of toolbox filters ===
        // If selectedBlocks, tutorialAllowedBlocks, or dnclMode changed, update toolbox
        if (this.props.selectedBlocks !== prevProps.selectedBlocks ||
            this.props.tutorialAllowedBlocks !== prevProps.tutorialAllowedBlocks ||
            this.props.dnclMode !== prevProps.dnclMode || // === Smalruby: DNCL block filtering ===
            this.props.studuinoMode !== prevProps.studuinoMode ||
            this.props.studuinoSettings !== prevProps.studuinoSettings) { // === Smalruby: studuino mode palette ===
            const toolboxXML = this.getToolboxXML();
            if (toolboxXML) {
                this.props.updateToolboxState(toolboxXML);
            }
        }
        // === Smalruby: End of toolbox filters ===

        // Only rerender the toolbox when the blocks are visible and the xml is
        // different from the previously rendered toolbox xml.
        // Do not check against prevProps.toolboxXML because that may not have been rendered.
        if (this.props.isVisible && this.props.toolboxXML !== this._renderedToolboxXML) {
            this.requestToolboxUpdate();
        }

        // === Smalruby: Start of palette toggle ===
        if (this.props.paletteVisible !== prevProps.paletteVisible) {
            this._applyPaletteVisibility(this.props.paletteVisible);
        }
        // === Smalruby: End of palette toggle ===

        // === Smalruby: Start of DNCL palette restore ===
        // The Japanese tab was left without making anything while the Code tab is shown: put the
        // palette back now (otherwise the next rebuild of the toolbox does it).
        if (this.props.isVisible && this.props.paletteRestoreRequested && !prevProps.paletteRestoreRequested) {
            this.requestToolboxUpdate();
        }
        // === Smalruby: End of DNCL palette restore ===

        if (this.props.isVisible === prevProps.isVisible) {
            if (this.props.stageSize !== prevProps.stageSize) {
                // force workspace to redraw for the new stage size
                window.dispatchEvent(new Event('resize'));
            }
            // === Smalruby: Start of textbook layout ===
            // The backpack under the blocks comes and goes with the handy features, so the
            // workspace gets shorter or taller: redraw it, or the zoom buttons stay where
            // they were and run into the backpack.
            if (this.props.handyFeatures !== prevProps.handyFeatures) {
                window.dispatchEvent(new Event('resize'));
            }
            // === Smalruby: End of textbook layout ===
            return;
        }
        // @todo hack to resize blockly manually in case resize happened while hidden
        // @todo hack to reload the workspace due to gui bug #413
        if (this.props.isVisible) { // Scripts tab
            this.workspace.setVisible(true);
            // === Smalruby: Start of deferred flyout rebuild ===
            if (!this._hasBeenVisible) {
                // First time the code tab becomes visible after being initially
                // hidden (e.g. ?tab=ruby). Flyout blocks were created while the
                // container was display:none, so their SVG text measurements are
                // wrong. Disable flyout recycling and force a full rebuild.
                this._hasBeenVisible = true;
                this.workspace.getFlyout().setRecyclingEnabled(false);
                this.props.vm.refreshWorkspace();
                this.requestToolboxUpdate();
                this.withToolboxUpdates(() => {
                    this.workspace.getFlyout().setRecyclingEnabled(true);
                });
            } else
            // === Smalruby: End of deferred flyout rebuild ===
            if (prevProps.locale !== this.props.locale || this.props.locale !== this.props.vm.getLocale()) {
                // call setLocale if the locale has changed, or changed while the blocks were hidden.
                // vm.getLocale() will be out of sync if locale was changed while not visible
                this.setLocale();
            } else {
                this.props.vm.refreshWorkspace();
                // === Smalruby: Start of toolbox refresh on tab show ===
                this.requestToolboxUpdate();
                // === Smalruby: End of toolbox refresh on tab show ===
            }

            window.dispatchEvent(new Event('resize'));

            // === Smalruby: Start of palette toggle ===
            // Restore palette visibility state when switching back to the code tab
            this._applyPaletteVisibility(this.props.paletteVisible);
            // === Smalruby: End of palette toggle ===

            // === Smalruby: Start of Ruby-converted block positioning ===
            if (this._pendingScrollCenter) {
                this._pendingScrollCenter = false;
                if (this.workspace.options && this.workspace.options.zoomOptions) {
                    this.workspace.markFocused();
                    this.workspace.setScale(this.workspace.options.zoomOptions.startScale);
                    this.workspace.scrollCenter();
                }
            // === Smalruby: End of Ruby-converted block positioning ===
            }
        } else {
            // === Smalruby: Start of DNCL palette restore ===
            this._keepPaletteBeforeHide();
            // === Smalruby: End of DNCL palette restore ===
            this.workspace.setVisible(false);
        }
    }
    componentWillUnmount () {
        this.detachVM();
        // Hide any open field editor and move Blockly focus to the workspace
        // root before disposing. Without this, BlockSvg.dispose() detects the
        // focused element is inside a block and schedules a stale
        // setTimeout(() => focusTree(workspace)), which fires after the
        // workspace is unregistered and throws
        // "Attempted to focus unregistered tree" (scratch-blocks#3460).
        //
        // focusNode(workspace) — not focusTree(workspace) — is used here
        // because focusTree would restore focus to whatever was previously
        // focused in this workspace (likely the same block about to be
        // disposed). focusNode pins focus to the workspace root directly,
        // ensuring no block is focused when dispose() runs.
        // === Smalruby: Start of scratch-blocks v2 unmount focus guard ===
        try {
            this.ScratchBlocks.WidgetDiv?.hide?.();
            // focusNode requires the workspace to be a focusable IFocusableNode;
            // skip silently if the workspace is already in a non-focusable state.
            if (this.workspace?.canBeFocused?.()) {
                this.ScratchBlocks.getFocusManager().focusNode(this.workspace);
            }
        } catch {
            // Workspace may already be unregistered — fall through to dispose.
        }
        this.workspace?.dispose?.();
        // === Smalruby: End of scratch-blocks v2 unmount focus guard ===
        clearTimeout(this.toolboxUpdateTimeout);

        // Clear the flyout blocks so that they can be recreated on mount.
        this.props.vm.clearFlyoutBlocks();
    }
    // === Smalruby: Start of palette toggle ===
    handleTogglePalette () {
        this.props.onTogglePalette();
    }
    _applyPaletteVisibility (visible) {
        if (!this.workspace) return;
        const flyout = this.workspace.getFlyout();
        const toolbox = this.workspace.getToolbox();
        if (!flyout || !toolbox) return;
        const extensionButton = document.querySelector('[class*="extension-button_extension-button-container"]');
        if (visible) {
            toolbox.HtmlDiv.style.display = '';
            if (extensionButton) extensionButton.style.display = '';
            if (flyout.svgGroup_) flyout.svgGroup_.style.display = '';
            const selectedItem = toolbox.getSelectedItem();
            if (selectedItem) {
                toolbox.setSelectedItem(selectedItem);
            }
        } else {
            flyout.hide();
            toolbox.HtmlDiv.style.display = 'none';
            if (extensionButton) extensionButton.style.display = 'none';
            // flyout.hide() only sets isVisible_=false, but workspace.setVisible(true)
            // restores containerVisible_=true which makes updateDisplay_ show the flyout again.
            // Directly hide the SVG group to ensure it stays hidden regardless of containerVisible_.
            if (flyout.svgGroup_) flyout.svgGroup_.style.display = 'none';
        }
        this.ScratchBlocks.svgResize(this.workspace);
        // Re-render so the palette-toggle button picks up the now-correct
        // toolbox.getWidth() + flyout.getWidth() — render() runs *before*
        // this method, so the first render after a paletteVisible change
        // sees stale flyout dimensions and lands the toggle on top of the
        // blocks (issue: toggle button at toolbox.getWidth() instead of
        // toolbox.getWidth() + flyout.getWidth() after re-open).
        this.forceUpdate();
    }
    // === Smalruby: End of palette toggle ===
    // === Smalruby: Start of DNCL palette restore ===
    // Keep where the palette is when the Code tab is left, to put it back when the student comes
    // back from the Japanese tab without making anything (docs/design-system/textbook-layout.md).
    _keepPaletteBeforeHide () {
        // While a restore is asked for, the Code tab has not been shown since the Japanese tab: the
        // tab is only passing (leaving the Ruby tab with changed code shows it for a moment), and
        // the hidden flyout does not tell the place. Keep the place of before the Japanese tab.
        if (this.props.paletteRestoreRequested) return;
        try {
            const flyout = this.workspace.getFlyout();
            const toolbox = this.workspace.getToolbox();
            const selectedItem = toolbox?.getSelectedItem?.();
            // Just opened, reloaded or with the display reset, nothing is selected yet (Issue #4501).
            const firstItem = (toolbox?.getToolboxItems?.() || []).find(item => typeof item.getName === 'function');
            const categoryName = paletteCategoryToKeep({
                selectedName: selectedItem ? selectedItem.getName() : null,
                firstName: firstItem ? firstItem.getName() : null
            });
            this._paletteBeforeHide = paletteSnapshotOf({
                categoryName,
                categoryTop: categoryName ? flyout.getCategoryScrollPosition(categoryName) : 0,
                viewTop: flyout.getWorkspace().getMetrics().viewTop,
                scale: flyout.getWorkspace().scale
            });
        } catch (_e) {
            // Keeping the place only helps; it must never stop the tab switch.
            this._paletteBeforeHide = null;
        }
    }
    // Put the palette back where it was kept, once the usual toolbox is shown again.
    // @returns {boolean} Whether it was put back (the pending scroll to a new extension is dropped).
    _restorePaletteIfRequested () {
        if (!this.props.paletteRestoreRequested || !this.props.isVisible) return false;
        // Shown in the Japanese mode, the request is of no use any more: drop it.
        this.props.onClearPaletteRestoreRequest();
        if (this.props.dnclMode) return false;
        const snapshot = this._paletteBeforeHide;
        if (!snapshot) return false;
        try {
            const toolbox = this.workspace.getToolbox();
            const flyout = this.workspace.getFlyout();
            const items = toolbox?.getToolboxItems?.() || [];
            const found = items.some(item => item.getName?.() === snapshot.categoryName);
            const y = paletteScrollYOf(snapshot, {
                categoryTop: found ? flyout.getCategoryScrollPosition(snapshot.categoryName) : null,
                scale: flyout.getWorkspace().scale
            });
            if (y === null) return false;
            // The rebuild selects the category again, which starts an animated scroll to its top
            // (continuous-toolbox `scrollTarget`): stop it, or it pulls the palette off the place.
            // The selection follows the scroll by itself.
            flyout.scrollTarget = undefined; // eslint-disable-line no-undefined
            flyout.getWorkspace().scrollbar.setY(y);
            return true;
        } catch (err) {
            log.warn('Failed to put the palette back:', err);
            return false;
        }
    }
    // === Smalruby: End of DNCL palette restore ===
    requestToolboxUpdate () {
        clearTimeout(this.toolboxUpdateTimeout);
        this.toolboxUpdateTimeout = setTimeout(() => {
            this.updateToolbox();
        }, 0);
    }
    setLocale () {
        this.ScratchBlocks.ScratchMsgs.setLocale(this.props.locale);

        // === Smalruby: Start of sensing_online Japanese translation ===
        // Add Smalruby-specific block translations that differ from upstream
        if (this.props.locale === 'ja' || this.props.locale === 'ja-Hira') {
            // Override Japanese translation for sensing_online to use Japanese text
            this.ScratchBlocks.Msg.SENSING_ONLINE = 'オンライン?';
        }
        // === Smalruby: End of sensing_online Japanese translation ===

        this.props.vm.setLocale(this.props.locale, this.props.messages)
            .then(() => {
                this.workspace.getFlyout().setRecyclingEnabled(false);
                this.props.vm.refreshWorkspace();
                this.requestToolboxUpdate();
                this.withToolboxUpdates(() => {
                    this.workspace.getFlyout().setRecyclingEnabled(true);
                });
            });
    }

    updateToolbox () {
        this.toolboxUpdateTimeout = false;

        const scale = this.workspace.getFlyout().getWorkspace().scale;
        // === Smalruby: Start of toolbox selection null guard ===
        let selectedCategoryName = null;
        const selectedItem = this.workspace.getToolbox()?.getSelectedItem?.();
        if (selectedItem) {
            selectedCategoryName = selectedItem.getName();
        }
        const selectedCategoryScrollPosition = selectedCategoryName ?
            this.workspace
                .getFlyout()
                .getCategoryScrollPosition(selectedCategoryName) * scale :
            0;
        const offsetWithinCategory =
            this.workspace.getFlyout().getWorkspace()
                .getMetrics().viewTop -
            selectedCategoryScrollPosition;

        this.workspace.updateToolbox(this.props.toolboxXML);
        if (selectedCategoryName) {
            this.workspace.getToolbox().runAfterRerender(() => {
                const newCategoryScrollPosition = this.workspace
                    .getFlyout()
                    .getCategoryScrollPosition(selectedCategoryName);
                if (newCategoryScrollPosition) {
                    this.workspace
                        .getFlyout()
                        .getWorkspace()
                        .scrollbar.setY(
                            (newCategoryScrollPosition * scale) + offsetWithinCategory
                        );
                }
            });
        }
        // === Smalruby: End of toolbox selection null guard ===
        // === Smalruby: Start of forceRerender error guard ===
        // scratch-blocks v2 throws "Cannot read properties of undefined
        // (reading '2')" inside the toolbox flyout's recycling/dispose path
        // (clearOldBlocks → disposeItem → block.dispose) for some Ruby
        // converted scripts (e.g. `a = [1,2,3]; a.each do |i| puts i end`
        // creates a list variable that, when the dynamic Variables category
        // re-renders, hits a v2 bug). If forceRerender throws and we don't
        // mark _renderedToolboxXML as updated, componentDidUpdate immediately
        // queues another updateToolbox via requestToolboxUpdate(), causing
        // an infinite loop that floods the console and freezes the UI.
        //
        // Always update _renderedToolboxXML so the loop is broken, and
        // swallow the v2 internal error: the toolbox shows previously
        // recycled / fallback content, but the editor stays usable.
        // Recycling is also disabled across the call to take the
        // non-recycling dispose path when possible.
        this._renderedToolboxXML = this.props.toolboxXML;
        const flyout = this.workspace.getFlyout();
        const recyclingWasEnabled = flyout && typeof flyout.recyclingEnabled === 'function' ?
            flyout.recyclingEnabled() : true;
        if (flyout && typeof flyout.setRecyclingEnabled === 'function') {
            flyout.setRecyclingEnabled(false);
        }
        try {
            this.workspace.getToolbox().forceRerender();
        } catch (err) {
            log.error('Toolbox forceRerender failed (scratch-blocks v2):', err);
        } finally {
            if (flyout && typeof flyout.setRecyclingEnabled === 'function') {
                flyout.setRecyclingEnabled(recyclingWasEnabled);
            }
        }
        // === Smalruby: End of forceRerender error guard ===

        const queue = this.toolboxUpdateQueue;
        this.toolboxUpdateQueue = [];
        queue.forEach(fn => fn());

        // === Smalruby: Start of palette toggle ===
        // === Smalruby: Re-apply palette visibility since updateToolbox may re-show the flyout
        if (!this.props.paletteVisible) {
            this._applyPaletteVisibility(false);
        }
        // === Smalruby: End of palette toggle ===

        // === Smalruby: Start of extension category flyout scroll ===
        // === Smalruby: scroll the flyout to a newly added extension category.
        // `handleExtensionAdded` flags the extension id; once the toolbox has
        // been rebuilt (now), look the category up and scroll to it.
        // The place of before the Japanese tab (DNCL palette restore) wins over the scroll to the
        // console extension the Japanese mode added.
        if (this._restorePaletteIfRequested()) this._pendingScrollToCategoryId = null;
        const pendingId = this._pendingScrollToCategoryId;
        if (pendingId) {
            this._pendingScrollToCategoryId = null;
            const toolbox = this.workspace?.getToolbox?.();
            const items = toolbox?.getToolboxItems?.() || [];
            const item = items.find(it => it.toolboxItemDef_?.id === pendingId);
            const name = item?.toolboxItemDef_?.name || item?.name_;
            if (item && name) {
                if (typeof toolbox.selectCategoryByName === 'function') {
                    toolbox.selectCategoryByName(name);
                }
                // ContinuousToolbox.selectCategoryByName updates the toolbox
                // selection but does not scroll the flyout. The continuous
                // flyout exposes scrollToCategory(item) for that.
                const pendingFlyout = this.workspace.getFlyout?.();
                if (pendingFlyout && typeof pendingFlyout.scrollToCategory === 'function') {
                    pendingFlyout.scrollToCategory(item);
                }
            }
        // === Smalruby: End of extension category flyout scroll ===
        }
    }

    withToolboxUpdates (fn) {
        // if there is a queued toolbox update, we need to wait
        if (this.toolboxUpdateTimeout) {
            this.toolboxUpdateQueue.push(fn);
        } else {
            fn();
        }
    }

    attachVM () {
        // === Smalruby: Start of stale block delete event guard ===
        // scratch-blocks v2 delivers events asynchronously (~1 frame later),
        // so a queued delete can arrive after onWorkspaceUpdate reloaded the
        // workspace and wipe the just-reloaded script from the VM
        // (issue #710). Drop deletes for blocks that are still rendered —
        // only possible when the event is stale.
        this.workspace.addChangeListener(
            createStaleBlockDeleteGuard(this.workspace, this.props.vm.blockListener)
        );
        // === Smalruby: End of stale block delete event guard ===
        this.flyoutWorkspace = this.workspace
            .getFlyout()
            .getWorkspace();
        this.flyoutWorkspace.addChangeListener(this.props.vm.flyoutBlockListener);
        this.flyoutWorkspace.addChangeListener(this.props.vm.monitorBlockListener);
        // === Smalruby: Start of Japanese tab lock ===
        // Putting or clicking a block the Japanese cannot write locks the Japanese tab for a while
        this.workspace.addChangeListener(createJapaneseUnusableBlockListener(this.workspace));
        this.flyoutWorkspace.addChangeListener(createJapaneseUnusableBlockListener(this.flyoutWorkspace, {clicksOnly: true}));
        // === Smalruby: End of Japanese tab lock ===
        this.props.vm.addListener('SCRIPT_GLOW_ON', this.onScriptGlowOn);
        this.props.vm.addListener('SCRIPT_GLOW_OFF', this.onScriptGlowOff);
        this.props.vm.addListener('BLOCK_GLOW_ON', this.onBlockGlowOn);
        this.props.vm.addListener('BLOCK_GLOW_OFF', this.onBlockGlowOff);
        this.props.vm.addListener('VISUAL_REPORT', this.onVisualReport);
        this.props.vm.addListener('workspaceUpdate', this.onWorkspaceUpdate);
        this.props.vm.addListener('targetsUpdate', this.onTargetsUpdate);
        this.props.vm.addListener('MONITORS_UPDATE', this.handleMonitorsUpdate);
        this.props.vm.addListener('EXTENSION_ADDED', this.handleExtensionAdded);
        this.props.vm.addListener('BLOCKSINFO_UPDATE', this.handleBlocksInfoUpdate);
        this.props.vm.addListener('PERIPHERAL_CONNECTED', this.handleStatusButtonUpdate);
        this.props.vm.addListener('PERIPHERAL_DISCONNECTED', this.handleStatusButtonUpdate);
    }
    detachVM () {
        this.props.vm.removeListener('SCRIPT_GLOW_ON', this.onScriptGlowOn);
        this.props.vm.removeListener('SCRIPT_GLOW_OFF', this.onScriptGlowOff);
        this.props.vm.removeListener('BLOCK_GLOW_ON', this.onBlockGlowOn);
        this.props.vm.removeListener('BLOCK_GLOW_OFF', this.onBlockGlowOff);
        this.props.vm.removeListener('VISUAL_REPORT', this.onVisualReport);
        this.props.vm.removeListener('workspaceUpdate', this.onWorkspaceUpdate);
        this.props.vm.removeListener('targetsUpdate', this.onTargetsUpdate);
        this.props.vm.removeListener('MONITORS_UPDATE', this.handleMonitorsUpdate);
        this.props.vm.removeListener('EXTENSION_ADDED', this.handleExtensionAdded);
        this.props.vm.removeListener('BLOCKSINFO_UPDATE', this.handleBlocksInfoUpdate);
        this.props.vm.removeListener('PERIPHERAL_CONNECTED', this.handleStatusButtonUpdate);
        this.props.vm.removeListener('PERIPHERAL_DISCONNECTED', this.handleStatusButtonUpdate);
    }

    updateToolboxBlockValue (id, value) {
        this.withToolboxUpdates(() => {
            const block = this.workspace
                .getFlyout()
                .getWorkspace()
                .getBlockById(id);
            if (block) {
                block.inputList[0].fieldRow[0].setValue(value);
            }
        });
    }

    onTargetsUpdate () {
        if (this.props.vm.editingTarget && this.workspace.getFlyout()) {
            ['glide', 'move', 'set'].forEach(prefix => {
                this.updateToolboxBlockValue(`${prefix}x`, Math.round(this.props.vm.editingTarget.x).toString());
                this.updateToolboxBlockValue(`${prefix}y`, Math.round(this.props.vm.editingTarget.y).toString());
            });
        }
    }
    onWorkspaceMetricsChange () {
        const target = this.props.vm.editingTarget;
        if (target && target.id) {
            // Dispatch updateMetrics later, since onWorkspaceMetricsChange may be (very indirectly)
            // called from a reducer, i.e. when you create a custom procedure.
            // TODO: Is this a vehement hack?
            setTimeout(() => {
                this.props.updateMetrics({
                    targetID: target.id,
                    scrollX: this.workspace.scrollX,
                    scrollY: this.workspace.scrollY,
                    scale: this.workspace.scale
                });
            }, 0);
        }
    }
    onScriptGlowOn (data) {
        this.ScratchBlocks.glowStack(data.id, true);
    }
    onScriptGlowOff (data) {
        this.ScratchBlocks.glowStack(data.id, false);
    }
    onBlockGlowOn (/* data */) {
        // No-op in scratch-blocks v2: per-block glow is not supported
        // by the Blockly v12 WorkspaceSvg API. Upstream upstreamed the
        // same no-op pattern; per-block glow may return in a future
        // scratch-blocks release.
    }
    onBlockGlowOff (/* data */) {
        // No-op (see onBlockGlowOn).
    }
    onVisualReport (data) {
        // === Smalruby: Start of ruby tab ===
        // Don't show visual report in Code tab when Ruby tab (or the Japanese tab) is active
        if (isTextTabIndex(this.props.activeTabIndex)) {
            return;
        }
        // === Smalruby: End of ruby tab ===
        this.ScratchBlocks.reportValue(data.id, data.value);
    }

    // === Smalruby: Start of only blocks filter ===
    // Extract only_blocks setting from Stage comments
    extractOnlyBlocksFromStageComments () {
        try {
            const stage = this.props.vm.runtime.getTargetForStage();
            if (!stage || !stage.comments) return null;

            // Search through Stage comments for only_blocks pattern
            for (const commentId in stage.comments) {
                const comment = stage.comments[commentId];
                if (comment && comment.text) {
                    const match = comment.text.match(/only_blocks=([^\s\n]+)/);
                    if (match) {
                        return match[1];
                    }
                }
            }
            return null;
        } catch (error) {
            return null;
        }
    }
    // === Smalruby: End of only blocks filter ===

    // === Smalruby: Start of lesson dynamic category filtering ===
    /**
     * The opcodes allowed by the lesson challenge / tutorial (allowedBlocks), or null when the palette
     * is not narrowed by them (no allowedBlocks, DNCL mode, no opcode at all, or every block allowed).
     * An allowedBlocks without any opcode never narrowed the palette (only_blocks became ''), so keep that.
     * @returns {?Array.<string>} allowed opcodes.
     */
    getTutorialAllowedBlockIds () {
        // === Smalruby: Start of studuino mode palette ===
        // Studuino mode narrows the palette the same way (the Variables flyout keeps only number variables,
        // My Blocks keeps "Make a Block" and the calls). It has priority over DNCL mode and lessons: the project
        // can only use these blocks.
        if (this.props.studuinoMode) return STUDUINO_ALLOWED_BLOCKS.slice();
        // === Smalruby: End of studuino mode palette ===
        if (this.props.dnclMode) return null;
        const ids = allowedBlocksToIds(this.props.tutorialAllowedBlocks);
        if (!ids || ids.length === 0 || ids.length >= TOTAL_DEFAULT_BLOCKS) return null;
        return ids;
    }
    // === Smalruby: End of lesson dynamic category filtering ===

    // === Smalruby: Start of DNCL dynamic category filtering ===
    /**
     * The opcodes the Variables / My Blocks flyouts keep, or null when they are not narrowed.
     * The Japanese mode keeps only the blocks the Japanese can write (no "show variable",
     * "delete of list" and so on, #2629), the same list as the other categories.
     * @returns {?Array.<string>} allowed opcodes.
     */
    getDynamicCategoryAllowedIds () {
        // === Smalruby: Start of studuino mode palette ===
        // The Studuino mode has the highest priority (docs/studuino-mode/README.md), also over the Japanese mode
        if (this.props.studuinoMode) return STUDUINO_ALLOWED_BLOCKS.slice();
        // === Smalruby: End of studuino mode palette ===
        if (this.props.dnclMode) return DNCL_ALLOWED_BLOCKS;
        return this.getTutorialAllowedBlockIds();
    }
    // === Smalruby: End of DNCL dynamic category filtering ===

    // === Smalruby: Start of DNCL stage variables in the palette ===
    /**
     * The contents of the Variables flyout. The Japanese mode does not show the stage variables / lists
     * (the Japanese cannot write them, #2641). The Studuino mode keeps the upstream flyout.
     * @param {object} ws - The Blockly workspace.
     * @returns {Array.<Element>} the flyout contents.
     */
    getVariablesCategory (ws) {
        const getVariablesCategory = this.ScratchBlocks.ScratchVariables.getVariablesCategory;
        if (!this.props.dnclMode || this.props.studuinoMode) return getVariablesCategory(ws);
        const target = this.props.vm.editingTarget;
        return getDnclVariablesCategory(getVariablesCategory, ws, !!(target && target.isStage));
    }
    // === Smalruby: End of DNCL stage variables in the palette ===

    // === Smalruby: Start of lesson palette block defaults ===
    /**
     * The initial values (fields / inputs) of the blocks in the lesson challenge / tutorial palette, or null.
     * @returns {?object} `{opcode: {fields, inputs}}` (lib/lessons/block-defaults.js).
     */
    getTutorialBlockDefaults () {
        // === Smalruby: Start of studuino mode palette ===
        if (this.props.studuinoMode) return null;
        // === Smalruby: End of studuino mode palette ===
        if (this.props.dnclMode) return null;
        return allowedBlockDefaults(this.props.tutorialAllowedBlocks, this.props.locale);
    }
    // === Smalruby: End of lesson palette block defaults ===

    // === Smalruby: Start of studuino mode palette ===
    /**
     * The ArtecRobo category put at the top of the palette in the Studuino mode (the port settings button).
     * @returns {string} category XML.
     */
    getStuduinoCategoryXml () {
        const messages = this.props.messages || {};
        const colors = getColorsForMode(this.props.colorMode).pen;
        return makeStuduinoCategoryXml({
            name: messages['gui.studuinoMode.categoryName'] || 'ArtecRobo',
            buttonText: messages['gui.studuinoMode.portSettingsButton'] || 'Port Settings',
            colors,
            // the part blocks of the assigned parts only (#2216)
            blocksXml: makeStuduinoPartBlocksXml(this.props.studuinoSettings)
        });
    }
    // === Smalruby: End of studuino mode palette ===

    getToolboxXML () {
        // Use try/catch because this requires digging pretty deep into the VM
        // Code inside intentionally ignores several error situations (no stage, etc.)
        // Because they would get caught by this try/catch
        try {
            let {editingTarget: target, runtime} = this.props.vm;
            const stage = runtime.getTargetForStage();
            if (!target) target = stage; // If no editingTarget, use the stage

            const stageCostumes = stage.getCostumes();
            const targetCostumes = target.getCostumes();
            const targetSounds = target.getSounds();
            const dynamicBlocksXML = injectExtensionCategoryMode(
                this.props.vm.runtime.getBlocksXML(target),
                this.props.colorMode
            );

            // === Smalruby: Start of only blocks filter ===
            let onlyBlocks;

            // === Smalruby: Start of DNCL block filtering ===
            // DNCL mode has the absolute highest priority for block filtering.
            if (this.props.dnclMode && !this.props.studuinoMode) { // === Smalruby: studuino mode palette ===
                onlyBlocks = DNCL_ALLOWED_BLOCKS.join(',');
            }
            // === Smalruby: End of DNCL block filtering ===

            // tutorialAllowedBlocks has highest priority (active tutorial overrides stage comments and URL params)
            // === Smalruby: Start of lesson dynamic category filtering ===
            const dynamicCategoryIds = this.getTutorialAllowedBlockIds();
            if (!onlyBlocks && dynamicCategoryIds) {
                onlyBlocks = dynamicCategoryIds.join(',');
            }
            // === Smalruby: End of lesson dynamic category filtering ===

            // Check for only_blocks setting in Stage comments (second priority)
            if (!onlyBlocks) {
                onlyBlocks = this.extractOnlyBlocksFromStageComments();
            }

            // If no Stage comment setting, check URL parameter
            if (!onlyBlocks) {
                const queryParams = queryString.parse(window.location.search);
                onlyBlocks = queryParams.only_blocks;
            }

            // If no URL parameter, use GUI selectedBlocks setting
            if (!onlyBlocks && this.props.selectedBlocks) {
                const selectedBlockIds = [];
                Object.values(this.props.selectedBlocks).forEach(categoryBlocks => {
                    selectedBlockIds.push(...categoryBlocks);
                });
                if (selectedBlockIds.length < TOTAL_DEFAULT_BLOCKS) {
                    onlyBlocks = selectedBlockIds.join(',');
                }
            }

            const toolboxXML = makeToolboxXML(false, target.isStage, target.id, dynamicBlocksXML,
                targetCostumes[targetCostumes.length - 1].name,
                stageCostumes[stageCostumes.length - 1].name,
                targetSounds.length > 0 ? targetSounds[targetSounds.length - 1].name : '',
                getColorsForMode(this.props.colorMode),
                onlyBlocks,
                !!onlyBlocks, // isOnlyBlocksSpecified: true if onlyBlocks has a value
                // === Smalruby: hide extensions in DNCL mode and studuino mode ===
                this.props.studuinoMode ? HIDE_ALL_EXTENSIONS : this.props.dnclMode,
                dynamicCategoryIds // === Smalruby: lesson dynamic category filtering ===
            // === Smalruby: End of only blocks filter ===
            );
            // === Smalruby: Start of lesson palette block defaults ===
            const xmlWithDefaults = applyBlockDefaultsToToolboxXml(toolboxXML, this.getTutorialBlockDefaults());
            // === Smalruby: Start of studuino mode palette ===
            if (this.props.studuinoMode) {
                return prependToolboxCategory(xmlWithDefaults, this.getStuduinoCategoryXml());
            }
            // === Smalruby: End of studuino mode palette ===
            return xmlWithDefaults;
            // === Smalruby: End of lesson palette block defaults ===
        } catch {
            return null;
        }
    }
    onWorkspaceUpdate (data) {
        // When we change sprites, update the toolbox to have the new sprite's blocks
        const toolboxXML = this.getToolboxXML();
        if (toolboxXML) {
            this.props.updateToolboxState(toolboxXML);
        }

        if (this.props.vm.editingTarget && !this.props.workspaceMetrics.targets[this.props.vm.editingTarget.id]) {
            this.onWorkspaceMetricsChange();
        }

        // Disable Blockly events during workspace reload. In Blockly v2, Events.fire()
        // enqueues events for async dispatch (after rendering), so the old pattern of
        // removing and re-adding the blockListener no longer prevents spurious events
        // from reaching the VM — the queued events fire after the listener is re-added.
        // Disabling events entirely during the load ensures nothing is queued.
        this.workspace.removeChangeListener(this.toolboxUpdateChangeListener);
        // === Smalruby: Start of Ruby-converted block positioning ===
        let fromRuby = false;
        // === Smalruby: End of Ruby-converted block positioning ===
        // === Smalruby: Start of Ruby-converted toolbox update deferral ===
        // Set inside the fromRuby branch below; the actual updateToolbox()
        // call runs after `finally { Events.enable(); }` so the flyout
        // rebuild's create/delete events reach vm.flyoutBlockListener /
        // vm.monitorBlockListener instead of being discarded by the
        // disable window (Blockly v12 drops events fired while disabled).
        let toolboxNeedsUpdate = false;
        // === Smalruby: End of Ruby-converted toolbox update deferral ===

        try {
            this.ScratchBlocks.Events.disable();
            const dom = this.ScratchBlocks.utils.xml.textToDom(data.xml);
            this.ScratchBlocks.clearWorkspaceAndLoadFromXml(dom, this.workspace);

            // === Smalruby: Start of Ruby-converted block positioning ===
            // When we converted blocks from Ruby, repositioning is left to
            // Blockly's `cleanUp()` only. Comment positions are intentionally
            // NOT touched — Blockly v12's bubble follows its block via the
            // anchor mechanism, and any explicit setBubbleLocation /
            // target.comments x/y override we did before would corrupt the
            // bubble's y after the user moved the block. Trust Blockly's
            // built-in positioning.
            if (this.props.vm.editingTarget) {
                const blocks = this.props.vm.editingTarget.blocks;
                const scripts = blocks.getScripts();
                for (let i = 0; i < scripts.length; i++) {
                    const topBlockId = scripts[i];
                    const topBlock = blocks.getBlock(topBlockId);
                    if (typeof topBlock.x === 'undefined' || typeof topBlock.y === 'undefined') {
                        fromRuby = true;
                        break;
                    }
                }
                if (fromRuby) {
                    this.workspace.cleanUp();

                    this.workspace.getTopBlocks(false).forEach(wsTopBlock => {
                        const topBlock = blocks.getBlock(wsTopBlock.id);
                        if (topBlock) {
                            const xy = wsTopBlock.getRelativeToSurfaceXY();
                            topBlock.x = xy.x;
                            topBlock.y = xy.y;
                        }
                    });

                    if (this.workspace.options && this.workspace.options.zoomOptions) {
                        if (this.props.isVisible) {
                            this.workspace.markFocused();
                            this.workspace.setScale(this.workspace.options.zoomOptions.startScale);
                            this.workspace.scrollCenter();
                        } else {
                            this._pendingScrollCenter = true;
                        }
                    }

                    // Defer the flyout rebuild until events are re-enabled
                    // (issue #719) — see toolboxNeedsUpdate above.
                    toolboxNeedsUpdate = true;
                }
            }
            // === Smalruby: End of Ruby-converted block positioning ===
        } catch (error) {
            // The workspace is likely incomplete. What did update should be
            // functional.
            //
            // Instead of throwing the error, by logging it and continuing as
            // normal lets the other workspace update processes complete in the
            // gui and vm, which lets the vm run even if the workspace is
            // incomplete. Throwing the error would keep things like setting the
            // correct editing target from happening which can interfere with
            // some blocks and processes in the vm.
            if (error.message) {
                error.message = `Workspace Update Error: ${error.message}`;
            }
            log.error(error);
        } finally {
            this.ScratchBlocks.Events.enable();
        }

        // === Smalruby: Start of Ruby-converted toolbox update deferral ===
        // Now that events are enabled, rebuild the toolbox/flyout so the
        // flyout workspace's create events (e.g. data_variable reporters for
        // variables created by the Ruby -> blocks conversion) are fired and
        // reach runtime.flyoutBlocks / runtime.monitorBlocks. Running this
        // inside the disable window silently dropped those events, leaving
        // monitor checkboxes inert for newly created variables (issue #719).
        if (toolboxNeedsUpdate) {
            try {
                this.updateToolbox();
            } catch (error) {
                // Keep the original swallow-and-log semantics this call had
                // when it lived inside the try block above: a toolbox
                // rebuild failure must not break the rest of the workspace
                // update (metrics restore, clearUndo, listener re-add).
                if (error.message) {
                    error.message = `Workspace Update Error: ${error.message}`;
                }
                log.error(error);
            }
        }
        // === Smalruby: End of Ruby-converted toolbox update deferral ===

        // === Smalruby: Start of Ruby-converted block positioning ===
        if (!fromRuby &&
            this.props.vm.editingTarget &&
            this.props.workspaceMetrics.targets[this.props.vm.editingTarget.id]
        ) {
        // === Smalruby: End of Ruby-converted block positioning ===
            const {scrollX, scrollY, scale} = this.props.workspaceMetrics.targets[this.props.vm.editingTarget.id];
            this.workspace.scrollX = scrollX;
            this.workspace.scrollY = scrollY;
            this.workspace.scale = scale;
            this.workspace.resize();
        }

        // Clear the undo state of the workspace since this is a
        // fresh workspace and we don't want any changes made to another sprites
        // workspace to be 'undone' here.
        this.workspace.clearUndo();
        // Let events get flushed before readding the toolbox-updater listener
        // to avoid unneeded refreshes.
        requestAnimationFrame(() => {
            setTimeout(() => {
                this.workspace.addChangeListener(
                    this.toolboxUpdateChangeListener
                );
            });
        });
    }
    handleMonitorsUpdate (monitors) {
        // Update the checkboxes of the relevant monitors.
        // TODO: What about monitors that have fields? See todo in scratch-vm blocks.js changeBlock:
        // https://github.com/LLK/scratch-vm/blob/2373f9483edaf705f11d62662f7bb2a57fbb5e28/src/engine/blocks.js#L569-L576
        const flyout = this.workspace.getFlyout();
        for (const monitor of monitors.values()) {
            const blockId = monitor.get('id');
            const isVisible = monitor.get('visible');
            flyout.setCheckboxState(blockId, isVisible);
            // We also need to update the isMonitored flag for this block on the VM, since it's used to determine
            // whether the checkbox is activated or not when the checkbox is re-displayed (e.g. local variables/blocks
            // when switching between sprites).
            const block = this.props.vm.runtime.monitorBlocks.getBlock(blockId);
            if (block) {
                block.isMonitored = isVisible;
            }
        }
    }
    handleExtensionAdded (categoryInfo) {
        analytics.event({
            category: 'extensions',
            action: 'added',
            label: categoryInfo.id
        });

        const defineBlocks = blockInfoArray => {
            if (blockInfoArray && blockInfoArray.length > 0) {
                const staticBlocksJson = [];
                const dynamicBlocksInfo = [];
                blockInfoArray.forEach(blockInfo => {
                    if (blockInfo.info && blockInfo.info.isDynamic) {
                        dynamicBlocksInfo.push(blockInfo);
                    } else if (blockInfo.json) {
                        staticBlocksJson.push(injectExtensionBlockIcons(blockInfo.json, this.props.colorMode));
                    }
                    // otherwise it's a non-block entry such as '---'
                });

                this.ScratchBlocks.defineBlocksWithJsonArray(staticBlocksJson);
                dynamicBlocksInfo.forEach(blockInfo => {
                    // This is creating the block factory / constructor -- NOT a specific instance of the block.
                    // The factory should only know static info about the block: the category info and the opcode.
                    // Anything else will be picked up from the XML attached to the block instance.
                    const extendedOpcode = `${categoryInfo.id}_${blockInfo.info.opcode}`;
                    const blockDefinition =
                        defineDynamicBlock(this.ScratchBlocks, categoryInfo, blockInfo, extendedOpcode);
                    this.ScratchBlocks.Blocks[extendedOpcode] = blockDefinition;
                });
            }
        };

        // scratch-blocks implements a menu or custom field as a special kind of block ("shadow" block)
        // these actually define blocks and MUST run regardless of the UI state
        defineBlocks(
            Object.getOwnPropertyNames(categoryInfo.customFieldTypes)
                .map(fieldTypeName => categoryInfo.customFieldTypes[fieldTypeName].scratchBlocksDefinition));
        defineBlocks(categoryInfo.menus);
        defineBlocks(categoryInfo.blocks);
        // Note that Blockly uses the UK spelling of "colour", so fields that
        // interact directly with Blockly follow that convention, while Scratch
        // code uses the US spelling of "color".
        let colourPrimary = categoryInfo.color1;
        let colourSecondary = categoryInfo.color2;
        let colourTertiary = categoryInfo.color3;
        let colourQuaternary = categoryInfo.color3;
        if (this.props.colorMode !== DEFAULT_MODE) {
            const colors = getExtensionColors(this.props.colorMode);
            colourPrimary = colors.colourPrimary;
            colourSecondary = colors.colourSecondary;
            colourTertiary = colors.colourTertiary;
            colourQuaternary = colors.colourQuaternary;
        }
        this.ScratchBlocks.getMainWorkspace()
            .getTheme()
            .setBlockStyle(categoryInfo.id, {
                colourPrimary,
                colourSecondary,
                colourTertiary,
                colourQuaternary
            });
        this.ScratchBlocks.getMainWorkspace()
            .getTheme()
            .setBlockStyle(`${categoryInfo.id}_selected`, {
                colourPrimary: colourQuaternary,
                colourSecondary: colourQuaternary,
                colourTertiary: colourQuaternary,
                colourQuaternary: colourQuaternary
            });
        this.ScratchBlocks.getMainWorkspace().setTheme(
            this.ScratchBlocks.getMainWorkspace().getTheme()
        );
        // Update the toolbox with new blocks if possible
        const toolboxXML = this.getToolboxXML();
        if (toolboxXML) {
            this.props.updateToolboxState(toolboxXML);
        }

        // === Smalruby: Start of extension category flyout scroll ===
        // After the toolbox finishes its async rebuild, scroll the flyout to
        // the newly added extension category. In scratch-blocks v1 the flyout
        // automatically focused the just-added category, but the v2
        // continuous toolbox does not do this on its own — the flyout stays
        // scrolled to wherever it was, so the user never sees the new blocks.
        //
        // `updateToolboxState` only dispatches the Redux update; the actual
        // `workspace.updateToolbox(...)` rebuild happens later from
        // `componentDidUpdate` -> `requestToolboxUpdate` (setTimeout 0). Mark
        // the pending category and let the post-rebuild path scroll to it.
        // The console the Japanese mode adds by itself does not move the palette (Issue #4501).
        if (scrollsToAddedExtension({extensionId: categoryInfo.id, dnclMode: this.props.dnclMode})) {
            this._pendingScrollToCategoryId = categoryInfo.id;
        }
        // === Smalruby: End of extension category flyout scroll ===
    }
    handleBlocksInfoUpdate (categoryInfo) {
        // @todo Later we should replace this to avoid all the warnings from redefining blocks.
        this.handleExtensionAdded(categoryInfo);
    }
    handleCategorySelected (categoryId) {
        const extension = extensionData.find(ext => ext.extensionId === categoryId);
        if (extension && extension.launchPeripheralConnectionFlow) {
            this.handleConnectionModalStart(categoryId);
        }

        this.withToolboxUpdates(() => {
            const toolbox = this.workspace.getToolbox();
            toolbox.setSelectedItem(toolbox.getToolboxItemById(categoryId));
        });
    }
    setBlocks (blocks) {
        this.blocks = blocks;
    }
    // === Smalruby: Start of iOS flyout touch bleed fix ===
    // Defer opening the variable/list prompt by 50ms so that if
    // externalProcedureDefCallback fires in the same rAF+setTimeout cycle
    // (iOS touch bleed), the pending prompt is cancelled before it shows. (#698)
    handlePromptStart (message, defaultValue, callback, optTitle, optVarType) {
        if (this._pendingPromptTimer) clearTimeout(this._pendingPromptTimer);
        this._pendingPromptArgs = [message, defaultValue, callback, optTitle, optVarType];
        this._pendingPromptTimer = setTimeout(() => {
            const args = this._pendingPromptArgs;
            this._pendingPromptArgs = null;
            this._pendingPromptTimer = null;
            if (!args) return;
            if (this._procedureJustActivated) return;
            const [msg, defVal, cb, title, varType] = args;
            const p = {prompt: {callback: cb, message: msg, defaultValue: defVal}};
            p.prompt.title = title ? title :
                this.ScratchBlocks.Msg.VARIABLE_MODAL_TITLE;
            p.prompt.varType = typeof varType === 'string' ?
                varType : this.ScratchBlocks.SCALAR_VARIABLE_TYPE;
            p.prompt.showVariableOptions = // This flag means that we should show variable/list options about scope
                varType !== this.ScratchBlocks.BROADCAST_MESSAGE_VARIABLE_TYPE &&
                p.prompt.title !== this.ScratchBlocks.Msg.RENAME_VARIABLE_MODAL_TITLE &&
                p.prompt.title !== this.ScratchBlocks.Msg.RENAME_LIST_MODAL_TITLE;
            p.prompt.showCloudOption = (varType === this.ScratchBlocks.SCALAR_VARIABLE_TYPE) && this.props.canUseCloud;
            this.setState(p);
        }, 50);
    }
    // === Smalruby: End of iOS flyout touch bleed fix ===
    handleConnectionModalStart (extensionId) {
        this.props.onOpenConnectionModal(extensionId);
    }
    handleStatusButtonUpdate () {
        this.workspace.getFlyout().refreshStatusButtons();
    }
    handleOpenSoundRecorder () {
        this.props.onOpenSoundRecorder();
    }

    /*
     * Pass along information about proposed name and variable options (scope and isCloud)
     * and additional potentially conflicting variable names from the VM
     * to the variable validation prompt callback used in scratch-blocks.
     */
    handlePromptCallback (input, variableOptions) {
        this.state.prompt.callback(
            input,
            this.props.vm.runtime.getAllVarNamesOfType(this.state.prompt.varType),
            variableOptions);
        this.handlePromptClose();
    }
    handlePromptClose () {
        this.setState({prompt: null});
    }
    handleCustomProceduresClose (data) {
        this.props.onRequestCloseCustomProcedures(data);
        const ws = this.workspace;
        // === Smalruby: Start of scratch-blocks v2 my blocks toolbox refresh ===
        // scratch-blocks v2 renamed `refreshToolboxSelection_` → `refreshToolboxSelection`.
        if (typeof ws.refreshToolboxSelection === 'function') {
            ws.refreshToolboxSelection();
        }
        // The new `procedures_definition` block has been created on the
        // workspace by `createProcedureCallbackFactory`. The "My Blocks"
        // toolbox category is dynamic (`custom="PROCEDURE"`), and its
        // `procedures_call` flyout entry only appears after the toolbox is
        // rebuilt. In scratch-blocks v1 `ContinuousToolbox.refreshSelection`
        // rebuilt the flyout on every BLOCK_CREATE; v2 made that a no-op,
        // so we must explicitly force a rebuild here. Defer until after the
        // pending block-create renders flush, otherwise `forceRerender`
        // sees the workspace mid-update.
        const toolbox = ws.getToolbox?.();
        const myBlocksId = 'myBlocks';
        const scrollMyBlocks = () => {
            const items = toolbox?.getToolboxItems?.() || [];
            const item = items.find(it => it.toolboxItemDef_?.toolboxitemid === myBlocksId);
            const name = item?.toolboxItemDef_?.name || item?.name_;
            if (name && typeof toolbox.selectCategoryByName === 'function') {
                toolbox.selectCategoryByName(name);
            }
            const flyout = ws.getFlyout?.();
            if (item && flyout && typeof flyout.scrollToCategory === 'function') {
                flyout.scrollToCategory(item);
            }
        };
        if (toolbox && typeof toolbox.forceRerender === 'function') {
            setTimeout(() => {
                try {
                    toolbox.forceRerender();
                } catch (err) {
                    // forceRerender can throw if dispose paths race; the
                    // surrounding scroll still works without a rebuild.
                }
                scrollMyBlocks();
            }, 0);
        } else {
            scrollMyBlocks();
        }
        // === Smalruby: End of scratch-blocks v2 my blocks toolbox refresh ===
    }
    handleDrop (dragInfo) {
        fetch(dragInfo.payload.bodyUrl)
            .then(response => response.json())
            .then(blocks => this.props.vm.shareBlocksToTarget(blocks, this.props.vm.editingTarget.id))
            .then(() => {
                this.props.vm.refreshWorkspace();
                // === Smalruby: Start of toolbox refresh after backpack drop ===
                this.updateToolbox(); // To show new variables/custom blocks
                // === Smalruby: End of toolbox refresh after backpack drop ===
            });
    }
    // === Smalruby: Start of blocks screenshot ===
    handleDownloadBlocksImage () {
        if (!this.workspace) return;
        const target = this.props.vm.editingTarget;
        const spriteName = target ? target.sprite.name : 'sprite';
        const projectTitle = this.props.projectTitle || 'project';
        const costumeDataUri = target?.sprite?.costumes?.[target.currentCostume]?.asset?.encodeDataURI();
        downloadBlocksAsImage(this.workspace, projectTitle, spriteName, costumeDataUri);
    }
    // === Smalruby: End of blocks screenshot ===
    render () {
        const {
            anyModalVisible: _anyModalVisible,
            canUseCloud: _canUseCloud,
            customProceduresVisible,
            extensionLibraryVisible,
            options,
            stageSize: _stageSize,
            vm,
            isRtl: _isRtl,
            isVisible: _isVisible,
            onActivateColorPicker: _onActivateColorPicker,
            onOpenConnectionModal: _onOpenConnectionModal,
            onOpenSoundRecorder: _onOpenSoundRecorder,
            // === Smalruby: Start of block display modal ===
            onSetScratchBlocks: _onSetScratchBlocks,
            // === Smalruby: End of block display modal ===
            updateToolboxState: _updateToolboxState,
            onActivateCustomProcedures: _onActivateCustomProcedures,
            onRequestCloseExtensionLibrary,
            onRequestCloseCustomProcedures: _onRequestCloseCustomProcedures,
            toolboxXML: _toolboxXML,
            updateMetrics: _updateMetricsProp,
            useCatBlocks: _useCatBlocks,
            workspaceMetrics: _workspaceMetrics,
            // === Smalruby: Start of palette toggle ===
            paletteVisible,
            onTogglePalette: _onTogglePalette,
            // === Smalruby: End of palette toggle ===
            // === Smalruby: Start of textbook layout ===
            handyFeatures,
            paletteToggleShown,
            // === Smalruby: End of textbook layout ===
            // === Smalruby: Start of blocks screenshot ===
            projectTitle: _projectTitle,
            // === Smalruby: End of blocks screenshot ===
            colorMode,
            // === Smalruby: Start of studuino mode palette ===
            studuinoMode: _studuinoMode,
            studuinoSettings: _studuinoSettings,
            onOpenStuduinoPortSettings: _onOpenStuduinoPortSettings,
            // === Smalruby: End of studuino mode palette ===
            // === Smalruby: Start of DNCL palette restore ===
            paletteRestoreRequested: _paletteRestoreRequested,
            onClearPaletteRestoreRequest: _onClearPaletteRestoreRequest,
            // === Smalruby: End of DNCL palette restore ===
            ...props
        } = this.props;

        // Calculate toggle button position based on toolbox + flyout combined width.
        // === Smalruby: Start of palette toggle ===
        // In scratch-blocks v2 toolbox.getWidth() returns only the category-column
        // width, so we add the flyout width separately to land on the visual edge
        // of the open palette (matching docs/mobile-ui/screenshots/02-code-palette-open.png).
        const toolbox = this.workspace ? this.workspace.getToolbox() : null;
        const flyout = this.workspace ? this.workspace.getFlyout() : null;
        const toggleButtonLeft = paletteVisible && toolbox ?
            toolbox.getWidth() + (flyout?.getWidth?.() ?? 0) :
            0;
        // === Smalruby: End of palette toggle ===

        return (
            <React.Fragment>
                <DroppableBlocks
                    componentRef={this.setBlocks}
                    onDrop={this.handleDrop}
                    {...props}
                />
                {/* === Smalruby: Start of palette toggle === */}
                {/* Folding the palette and the camera show only with the handy features
                    on, so the screen matches the textbook (textbook layout). The phone
                    screen always shows the fold, to make room for the code. */}
                {toolbox && paletteToggleShown ? (
                    <PaletteToggle
                        paletteVisible={paletteVisible}
                        style={{left: `${toggleButtonLeft}px`}}
                        onClick={this.handleTogglePalette}
                    />
                ) : null}
                {/* === Smalruby: End of palette toggle === */}
                {/* === Smalruby: Start of blocks screenshot === */}
                {toolbox && handyFeatures ? (
                    <BlocksScreenshotButton
                        onClick={this.handleDownloadBlocksImage}
                    />
                ) : null}
                {/* === Smalruby: End of blocks screenshot === */}
                {this.state.prompt ? (
                    <Prompt
                        // === Smalruby: Start of default local scope in Japanese mode ===
                        defaultLocal={!!this.props.dnclMode && !vm.runtime.getEditingTarget().isStage}
                        // === Smalruby: End of default local scope in Japanese mode ===
                        defaultValue={this.state.prompt.defaultValue}
                        isStage={vm.runtime.getEditingTarget().isStage}
                        showListMessage={this.state.prompt.varType === this.ScratchBlocks.LIST_VARIABLE_TYPE}
                        label={this.state.prompt.message}
                        showCloudOption={this.state.prompt.showCloudOption}
                        showVariableOptions={this.state.prompt.showVariableOptions}
                        title={this.state.prompt.title}
                        vm={vm}
                        onCancel={this.handlePromptClose}
                        onOk={this.handlePromptCallback}
                    />
                ) : null}
                {extensionLibraryVisible ? (
                    <ExtensionLibrary
                        vm={vm}
                        onCategorySelected={this.handleCategorySelected}
                        onRequestClose={onRequestCloseExtensionLibrary}
                    />
                ) : null}
                {customProceduresVisible ? (
                    <CustomProcedures
                        options={{
                            media: options.media
                        }}
                        onRequestClose={this.handleCustomProceduresClose}
                        colorMode={colorMode}
                    />
                ) : null}
            </React.Fragment>
        );
    }
}

Blocks.propTypes = {
    // === Smalruby: Start of toolbox filters ===
    selectedBlocks: PropTypes.object,
    tutorialAllowedBlocks: PropTypes.object,
    // === Smalruby: End of toolbox filters ===
    anyModalVisible: PropTypes.bool,
    canUseCloud: PropTypes.bool,
    customProceduresVisible: PropTypes.bool,
    extensionLibraryVisible: PropTypes.bool,
    isRtl: PropTypes.bool,
    isVisible: PropTypes.bool,
    locale: PropTypes.string.isRequired,
    // === Smalruby: Start of messages prop type ===
    messages: PropTypes.objectOf(PropTypes.oneOfType([
        PropTypes.string,
        PropTypes.object
    ])),
    // === Smalruby: End of messages prop type ===
    onActivateColorPicker: PropTypes.func,
    onActivateCustomProcedures: PropTypes.func,
    onOpenConnectionModal: PropTypes.func,
    onOpenSoundRecorder: PropTypes.func,
    onRequestCloseCustomProcedures: PropTypes.func,
    onRequestCloseExtensionLibrary: PropTypes.func,
    // === Smalruby: Start of block display modal ===
    onSetScratchBlocks: PropTypes.func,
    // === Smalruby: End of block display modal ===
    options: PropTypes.shape({
        media: PropTypes.string,
        zoom: PropTypes.shape({
            controls: PropTypes.bool,
            wheel: PropTypes.bool,
            startScale: PropTypes.number
        }),
        comments: PropTypes.bool,
        collapse: PropTypes.bool
    }),
    stageSize: PropTypes.oneOf(Object.keys(STAGE_DISPLAY_SIZES)).isRequired,
    colorMode: PropTypes.oneOf(Object.keys(colorModeMap)),
    dnclMode: PropTypes.bool, // === Smalruby: DNCL block filtering ===
    // === Smalruby: Start of DNCL palette restore ===
    paletteRestoreRequested: PropTypes.bool,
    onClearPaletteRestoreRequest: PropTypes.func,
    // === Smalruby: End of DNCL palette restore ===
    // === Smalruby: Start of studuino mode palette ===
    studuinoMode: PropTypes.bool,
    studuinoSettings: PropTypes.shape({ports: PropTypes.object}),
    onOpenStuduinoPortSettings: PropTypes.func,
    // === Smalruby: End of studuino mode palette ===
    toolboxXML: PropTypes.string,
    updateMetrics: PropTypes.func,
    updateToolboxState: PropTypes.func,
    useCatBlocks: PropTypes.bool,
    vm: PropTypes.instanceOf(VM).isRequired,
    // === Smalruby: Start of ruby tab ===
    activeTabIndex: PropTypes.number,
    // === Smalruby: End of ruby tab ===
    workspaceMetrics: PropTypes.shape({
        targets: PropTypes.objectOf(PropTypes.object)
    }),
    // === Smalruby: Start of palette toggle ===
    paletteVisible: PropTypes.bool,
    handyFeatures: PropTypes.bool, // === Smalruby: textbook layout ===
    paletteToggleShown: PropTypes.bool, // === Smalruby: textbook layout ===
    onTogglePalette: PropTypes.func,
    // === Smalruby: End of palette toggle ===
    // === Smalruby: Start of blocks screenshot ===
    projectTitle: PropTypes.string
    // === Smalruby: End of blocks screenshot ===
};

Blocks.defaultOptions = {
    zoom: {
        controls: true,
        wheel: true,
        pinch: true,
        startScale: BLOCKS_DEFAULT_SCALE
    },
    move: {
        wheel: true
    },
    grid: {
        spacing: 40,
        length: 2,
        colour: '#ddd'
    },
    comments: true,
    collapse: false,
    sounds: false,
    trashcan: false,
    modalInputs: false
};

Blocks.defaultProps = {
    isVisible: true,
    options: Blocks.defaultOptions,
    colorMode: DEFAULT_MODE
};

const mapStateToProps = state => ({
    anyModalVisible: (
        Object.keys(state.scratchGui.modals).some(key => state.scratchGui.modals[key]) ||
        state.scratchGui.mode.isFullScreen
    ),
    extensionLibraryVisible: state.scratchGui.modals.extensionLibrary,
    isRtl: state.locales.isRtl,
    locale: state.locales.locale,
    messages: state.locales.messages,
    dnclMode: state.scratchGui.dnclMode.dnclMode, // === Smalruby: DNCL block filtering ===
    // === Smalruby: Start of DNCL palette restore ===
    paletteRestoreRequested: state.scratchGui.dnclMode.paletteRestoreRequested,
    // === Smalruby: End of DNCL palette restore ===
    // === Smalruby: Start of studuino mode palette ===
    studuinoMode: isStuduinoMode(state),
    studuinoSettings: getStuduinoModeSettings(state),
    // === Smalruby: End of studuino mode palette ===
    // === Smalruby: Start of toolbox filters ===
    selectedBlocks: state.scratchGui.blockDisplay.selectedBlocks,
    // === Smalruby: End of toolbox filters ===
    // === Smalruby: Start of lesson mode ===
    // レッスンモードのチャレンジの allowedBlocks でパレットを絞る（チュートリアルは上流のまま絞らない）
    tutorialAllowedBlocks: getLessonAllowedBlocks(state),
    // === Smalruby: End of lesson mode ===
    toolboxXML: state.scratchGui.toolbox.toolboxXML,
    // === Smalruby: Start of ruby tab ===
    activeTabIndex: state.scratchGui.editorTab.activeTabIndex,
    // === Smalruby: End of ruby tab ===
    customProceduresVisible: state.scratchGui.customProcedures.active,
    workspaceMetrics: state.scratchGui.workspaceMetrics,
    useCatBlocks: isTimeTravel2020(state) || state.scratchGui.settings.theme === CAT_BLOCKS_THEME,
    // === Smalruby: Start of palette toggle ===
    paletteVisible: state.scratchGui.paletteVisibility.paletteVisible,
    // === Smalruby: End of palette toggle ===
    // === Smalruby: Start of textbook layout ===
    handyFeatures: selectHandyFeaturesShown(state),
    paletteToggleShown: selectPaletteToggleShown(state),
    // === Smalruby: End of textbook layout ===
    // === Smalruby: Start of blocks screenshot ===
    projectTitle: state.scratchGui.projectTitle
    // === Smalruby: End of blocks screenshot ===
});

const mapDispatchToProps = dispatch => ({
    onActivateColorPicker: callback => dispatch(activateColorPicker(callback)),
    // === Smalruby: Start of DNCL palette restore ===
    onClearPaletteRestoreRequest: () => dispatch(clearPaletteRestoreRequest()),
    // === Smalruby: End of DNCL palette restore ===
    // === Smalruby: Start of studuino mode palette ===
    onOpenStuduinoPortSettings: () => dispatch(openStuduinoPortSettings()),
    // === Smalruby: End of studuino mode palette ===
    onActivateCustomProcedures: (data, callback) => dispatch(activateCustomProcedures(data, callback)),
    onOpenConnectionModal: id => {
        dispatch(setConnectionModalExtensionId(id));
        dispatch(openConnectionModal());
    },
    onOpenSoundRecorder: () => {
        dispatch(activateTab(SOUNDS_TAB_INDEX));
        dispatch(openSoundRecorder());
    },
    onRequestCloseExtensionLibrary: () => {
        dispatch(closeExtensionLibrary());
    },
    onRequestCloseCustomProcedures: data => {
        dispatch(deactivateCustomProcedures(data));
    },
    // === Smalruby: Start of block display modal ===
    onSetScratchBlocks: scratchBlocks => {
        dispatch(setScratchBlocks(scratchBlocks));
    },
    // === Smalruby: End of block display modal ===
    updateToolboxState: toolboxXML => {
        dispatch(updateToolbox(toolboxXML));
    },
    updateMetrics: metrics => {
        dispatch(updateMetrics(metrics));
    },
    // === Smalruby: Start of palette toggle ===
    onTogglePalette: () => {
        dispatch(togglePalette());
    }
    // === Smalruby: End of palette toggle ===
});

export {Blocks};
export default errorBoundaryHOC('Blocks')(
    connect(
        mapStateToProps,
        mapDispatchToProps
    )(Blocks)
);
