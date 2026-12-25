// === Smalruby: This file is Smalruby-specific (runtime warnings of the Ruby tab) ===
//
// While a program started from the Ruby tab runs, the VM watches the blocks that silently give a
// wrong result (scratch-vm/src/smalruby/runtime-checks/), as the Japanese tab does
// (dncl-runtime-warnings.js). Each violation is put on a row of the panel under the editor: one row
// for the same check on the same line of the same sprite, with a count (D3). A clone is told on its
// sprite. The line of the sprite the editor shows gets a wavy line until it is edited or the
// program is run again (D5). docs/ruby-editor/README.md has the whole flow.
//
// A run started on the Ruby tab (the run button, "1 行ずつ" or the green flag there) stops every script
// at the first violation the panel tells, as Ruby stops at an exception (Issues #2918, #4432; there is
// no switch: a run started on another tab goes on as Scratch does): the name of the exception of Ruby, what Ruby says,
// the sprite and the line are put under that line of the editor (a view zone of Monaco).
//
// A row also keeps the values the block read the first time it was told, and the methods it was
// called from (Issue #2919): the VM takes them only when asked (`event.snapshot()`), and only the
// first violation of a block is asked, so a loop that breaks a check every frame stays light.
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { defineMessages } from 'react-intl';
import RubyGenerator from '../../lib/ruby-generator';
import { runtimeWarningDetails } from '../../lib/ruby-runtime-warning-details';
import {
    blockLineFinder,
    originalTargetOf,
    pairBlocks,
    relocateRubyLine,
} from '../../lib/ruby-runtime-warning-lines';
import { describeRubyViolation, rubyExceptionOf, rubyRuntimeWarningText } from '../../lib/ruby-runtime-warnings';
import { targetCodeToBlocks } from '../../lib/ruby-to-blocks-converter';
import { runtimeWarningKey } from '../../lib/runtime-warnings';
import { RUBY_TAB_INDEX } from '../../reducers/editor-tab';
import { RUBY_RUNTIME_WARNING_OWNER } from './constants';

const messages = defineMessages({
    stopWhere: {
        id: 'gui.rubyRuntimeStop.where',
        defaultMessage: '({stage, select, yes {Stage} other {{sprite}}}, line {line})',
        description:
            'Where the program of the Ruby tab stopped at a violation (the stop mode), shown after the name of the exception, such as "(Cat, line 3)"',
    },
});

/** How many lines of the editor the exception under the line it stopped at takes. */
const STOP_ZONE_LINES = 3;

/** How long the warnings wait to be shown together: a loop can break a check many times a frame. */
const FLUSH_MS = 50;
/** How long the line a warning goes to is lit (`$color-line-flash`). */
const FLASH_MS = 1200;
/** How long going to a line of another sprite waits for the editor to show that sprite. */
const SWITCH_WAIT_MS = 2000;
const SWITCH_POLL_MS = 50;
/** What the runtime emits when a project is loaded. */
const PROJECT_LOADED = 'PROJECT_LOADED';

/**
 * Whether a run is watched by the runtime checks of the Ruby tab: only a run started on the Ruby
 * tab, not in the Japanese mode (it has its own). On the other tabs the program runs as Scratch
 * runs it (the answer q1 of EPIC #2859).
 * @param {object} state - The editor state.
 * @param {boolean} state.dnclMode - Whether the editor shows the program in Japanese.
 * @param {number} state.activeTabIndex - The index of the open tab.
 * @returns {boolean} true to watch the run.
 */
const rubyRunWatched = ({ dnclMode, activeTabIndex }) => !dnclMode && activeTabIndex === RUBY_TAB_INDEX;

/**
 * The lines of the Ruby of a target, found by converting the Ruby made from its blocks again and
 * pairing the blocks (`pairBlocks`). The Ruby tab shows that Ruby when the target is selected.
 * @param {object} vm - The VM.
 * @param {object} target - The target (not a clone).
 * @param {string} version - The Ruby version.
 * @returns {Promise<object>} `{runLines, lineOf}`: the lines of the Ruby, and the line of a block.
 */
const lineResolverFromBlocks = async (vm, target, version) => {
    const code = RubyGenerator.targetToCode(target, { version });
    const runLines = code.split('\n');
    const converter = await targetCodeToBlocks(vm, target, code, null, { version });
    if (!converter.result) return { runLines, lineOf: () => null };
    const converted = converter.blocks;
    const pairs = pairBlocks(
        { topIds: target.blocks.getScripts(), getBlock: (id) => target.blocks.getBlock(id) },
        { topIds: Object.keys(converted).filter((id) => converted[id].topLevel), getBlock: (id) => converted[id] },
    );
    return {
        runLines,
        lineOf: blockLineFinder({
            lineOf: (id) => (pairs.has(id) ? converter.getLineForBlockId(pairs.get(id)) : null),
            getBlock: (id) => target.blocks.getBlock(id),
        }),
    };
};

/**
 * The expression a warning starts with (`7 / 0: ...`), to show it in the font of the code.
 * @param {object} described - What `describeRubyViolation` gives.
 * @param {string} text - The words of the warning.
 * @returns {?string} The expression, or null when the words do not start with it.
 */
const expressionOf = (described, text) => {
    let expression = described.expression;
    if (!expression && described.name) {
        expression = described.index === null ? described.name : `${described.name}[${described.index}]`;
    }
    return expression && text.startsWith(`${expression}:`) ? expression : null;
};

/**
 * The values of a violation, taken by the VM (`event.snapshot()`).
 * @param {object} event - The violation.
 * @returns {?object} The snapshot, or null when the VM gives none.
 */
const snapshotOf = (event) => {
    if (typeof event.snapshot !== 'function') return null;
    try {
        return event.snapshot();
    } catch (error) {
        // eslint-disable-next-line no-console
        console.error('[RubyRuntimeWarnings] cannot take the values of a warning:', error);
        return null;
    }
};

class RubyRuntimeWarnings {
    /**
     * @param {object} options - The options.
     * @param {object} options.vm - The VM.
     * @param {function(): ?object} options.getEditor - The Monaco editor.
     * @param {function(): ?object} options.getMonaco - The Monaco namespace.
     * @param {function(): object} options.getIntl - The intl object of react-intl.
     * @param {function(): string} options.getVersion - The Ruby version.
     * @param {function(?Array<object>): void} options.onChange - Gets the rows when they change (null
     *     when the run is forgotten, `forgetRun`: no panel until the next run).
     * @param {function(string): void} options.selectTarget - Selects a target in the editor.
     * @param {function(): boolean} [options.isPhone] - Whether the screen is a phone's: only there
     *     the editor scrolls to keep the line it stopped at in view (`keepStopInView`).
     * @param {function(object, object, string): Promise<object>} [options.resolveLines] - The
     *     lines of a target (`lineResolverFromBlocks`).
     */
    constructor({ vm, getEditor, getMonaco, getIntl, getVersion, onChange, selectTarget, isPhone, resolveLines }) {
        this.vm = vm;
        this.getEditor = getEditor;
        this.getMonaco = getMonaco;
        this.getIntl = getIntl;
        this.getVersion = getVersion;
        this.onChange = onChange;
        this.selectTarget = selectTarget;
        this.isPhone = isPhone || (() => false);
        this.resolveLines = resolveLines || lineResolverFromBlocks;
        this._run = null;
        // The row the program stopped at (the stop mode), and the view zone that shows it.
        this._stop = null;
        this._stopZone = null;
        // key -> row: the rows of the last run (kept after the checks are stopped).
        this._rows = new Map();
        this._markersShown = false;
        this._timer = null;
        this._flash = null;
        this._handleViolation = this._handleViolation.bind(this);
        this._stopsAt = this._stopsAt.bind(this);
        this._handleProjectLoaded = this._handleProjectLoaded.bind(this);
        vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, this._handleViolation);
        vm.runtime.on(PROJECT_LOADED, this._handleProjectLoaded);
    }

    dispose() {
        this.vm.runtime.removeListener(RuntimeChecks.RUNTIME_CHECK_VIOLATION, this._handleViolation);
        this.vm.runtime.removeListener(PROJECT_LOADED, this._handleProjectLoaded);
        this.stopChecks();
        this._clearTimer();
        this._clearStop();
        if (this._flash) clearTimeout(this._flash.timer);
    }

    /**
     * Whether the checks watch a run of the Ruby tab now.
     * @returns {boolean} true while they watch.
     */
    get running() {
        return this._run !== null;
    }

    /**
     * Start watching a run of the Ruby tab: the run button or the green flag on the Ruby tab.
     * Call it before the scripts start. The rows of the last run are cleared, and the run stops at
     * a violation the panel tells (`stopChecks` ends that: a run on another tab goes on).
     * @param {object} [run] - The run.
     * @param {?object} [run.converter] - The converter the blocks of the editing target were
     *     just made with (the run button), or null when the blocks run as they are.
     * @param {?string} [run.code] - The Ruby the converter was given.
     */
    startRun({ converter = null, code = null } = {}) {
        this._clearTimer();
        const editing = this.vm.editingTarget;
        const resolvers = new Map();
        if (converter && editing && code !== null) {
            resolvers.set(
                editing.id,
                Promise.resolve({
                    runLines: code.split('\n'),
                    lineOf: blockLineFinder({
                        lineOf: (id) => converter.getLineForBlockId(id),
                        getBlock: (id) => editing.blocks.getBlock(id),
                    }),
                }),
            );
        }
        this._run = {
            resolvers,
            // key of a sprite, a check and a block -> the key of its row, null when it is not
            // told, or the count waiting while its line is found.
            keys: new Map(),
        };
        this._rows = new Map();
        this.clearMarkers();
        const checks = RuntimeChecks.of(this.vm.runtime);
        checks.enable();
        checks.setStopOnViolation(this._stopsAt);
        this.onChange([]);
    }

    /**
     * Whether the run stops at a violation: only one the panel tells, so the
     * program never stops without saying why.
     * @param {object} event - The violation.
     * @returns {boolean} true to stop.
     */
    _stopsAt(event) {
        if (!this._run) return false;
        const runtime = this.vm.runtime;
        const ranOn = (event.targetId && runtime.getTargetById(event.targetId)) || this.vm.editingTarget;
        const stage = runtime.getTargetForStage ? runtime.getTargetForStage() : null;
        return describeRubyViolation(event, { target: ranOn, stage, version: this.getVersion() }) !== null;
    }

    /**
     * Stop watching (the rows stay): nothing runs on another tab, so the next run there goes on as
     * Scratch does (`run-stop-mode.js`). The green flag on another tab forgets the rows (`forgetRun`).
     */
    stopChecks() {
        if (!this._run) return;
        this._run = null;
        RuntimeChecks.of(this.vm.runtime).disable();
    }

    /**
     * Forget the last run: the checks stop, and the rows, the wavy lines and the panel go until the
     * next run of the Ruby tab. Called when the program runs on another tab or in the Japanese mode,
     * and when a run of the Ruby tab does not start (an error of the conversion): the rows of the
     * last run would be taken for the warnings of that run (Issue #4049).
     */
    forgetRun() {
        this.stopChecks();
        this._clearTimer();
        this._rows = new Map();
        this.clearMarkers();
        this.onChange(null);
    }

    /**
     * Another project is loaded: the rows of the last run are of its sprites, so the run is forgotten.
     */
    _handleProjectLoaded() {
        this.forgetRun();
    }

    /**
     * The rows of the last run.
     * @returns {Array<object>} The rows, in the order they first came.
     */
    get rows() {
        return [...this._rows.values()].map((row) => ({ ...row }));
    }

    /**
     * Take the wavy lines off: the program is edited or run again.
     */
    clearMarkers() {
        this._clearStop();
        if (!this._markersShown) return;
        this._markersShown = false;
        this._setMarkers([]);
    }

    /**
     * Put the wavy lines on the rows of the sprite the editor shows now (also after the editor
     * shows another sprite).
     */
    showMarkers() {
        const editing = this.vm.editingTarget;
        if (!editing) return;
        const current = this._editorLines();
        if (!current) return;
        const markers = [];
        for (const row of this._rows.values()) {
            if (row.targetId !== editing.id) continue;
            const line = relocateRubyLine(row.line, row.runLines, current);
            if (line) markers.push({ line, message: row.text });
        }
        this._markersShown = markers.length > 0;
        this._setMarkers(markers);
        this._syncStopZone();
    }

    /**
     * Go to the line of a row: select its sprite when the editor shows another one, then show
     * the line and light it for a moment (a row without a line only selects its sprite).
     * @param {string} key - The key of the row.
     * @param {object} [options] - How to go.
     * @param {boolean} [options.focus] - Put the focus on the editor (false from a badge on the
     *     stage: the keys of a running game stay with the stage, Issue #4054).
     * @returns {Promise<void>} Resolves when the line is shown (or cannot be).
     */
    async goToRow(key, { focus = true } = {}) {
        const row = this._rows.get(key);
        // The sprite may have been deleted since the run.
        if (!row || !this.vm.runtime.getTargetById(row.targetId)) return;
        if (!this.vm.editingTarget || this.vm.editingTarget.id !== row.targetId) {
            this.selectTarget(row.targetId);
        }
        // A warning without a line only selects its sprite.
        if (!row.line) return;
        const line = await this._waitForLine(row);
        const editor = this.getEditor();
        if (!editor || !line) return;
        editor.revealLineInCenter(line);
        editor.setPosition({ lineNumber: line, column: 1 });
        if (focus) editor.focus();
        this.showMarkers();
        this._flashLine(line);
    }

    _waitForLine(row) {
        const started = Date.now();
        return new Promise((resolve) => {
            const look = () => {
                const editing = this.vm.editingTarget;
                const current = this._editorLines();
                const line =
                    editing && editing.id === row.targetId && current
                        ? relocateRubyLine(row.line, row.runLines, current)
                        : null;
                if (line || Date.now() - started >= SWITCH_WAIT_MS) {
                    resolve(line);
                    return;
                }
                setTimeout(look, SWITCH_POLL_MS);
            };
            look();
        });
    }

    _flashLine(line) {
        const editor = this.getEditor();
        const monaco = this.getMonaco();
        if (!editor || !monaco || typeof editor.createDecorationsCollection !== 'function') return;
        const reduced =
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduced) return;
        if (this._flash) {
            clearTimeout(this._flash.timer);
            this._flash.decorations.clear();
        }
        const decorations = editor.createDecorationsCollection([
            {
                range: new monaco.Range(line, 1, line, 1),
                options: { isWholeLine: true, className: 'ruby-runtime-warning-flash' },
            },
        ]);
        this._flash = {
            decorations,
            timer: setTimeout(() => {
                decorations.clear();
                this._flash = null;
            }, FLASH_MS),
        };
    }

    _editorLines() {
        const editor = this.getEditor();
        const model = editor && editor.getModel();
        return model ? model.getValue().split('\n') : null;
    }

    _clearTimer() {
        if (this._timer) clearTimeout(this._timer);
        this._timer = null;
    }

    _changed() {
        if (!this._timer) this._timer = setTimeout(() => this.flush(), FLUSH_MS);
    }

    /**
     * Show the rows now (also called by a timer).
     */
    flush() {
        this._clearTimer();
        this.onChange(this.rows);
    }

    _handleViolation(event) {
        const run = this._run;
        // A block clicked on the Code tab is not of the run: the Code tab in Ruby tells nothing (Issue #4706).
        if (!run || !event || event.startedByBlockClick) return;
        const runtime = this.vm.runtime;
        const ranOn = (event.targetId && runtime.getTargetById(event.targetId)) || this.vm.editingTarget;
        const target = originalTargetOf(ranOn);
        if (!target) return;
        const blockKey = `${target.id}:${event.checkId}:${event.blockId}`;
        const known = run.keys.get(blockKey);
        if (typeof known === 'string') {
            this._rows.get(known).count += 1;
            if (event.stopped) this._stopAt(known);
            this._changed();
            return;
        }
        if (known === null) return;
        if (known) {
            known.count += 1;
            if (event.stopped) known.stopped = true;
            return;
        }
        // The values are taken now, while the block runs: by the time its line is found they change.
        const waiting = { count: 1, stopped: Boolean(event.stopped), snapshot: snapshotOf(event) };
        run.keys.set(blockKey, waiting);
        this._linesOf(run, target)
            .then((lines) => {
                if (this._run !== run) return;
                const stage = runtime.getTargetForStage ? runtime.getTargetForStage() : null;
                const described = describeRubyViolation(event, { target: ranOn, stage, version: this.getVersion() });
                if (!described) {
                    run.keys.set(blockKey, null);
                    return;
                }
                const line = lines.lineOf(event.blockId);
                const key = `${target.id}:${runtimeWarningKey({ checkId: described.checkId, line, blockId: event.blockId })}`;
                if (!this._rows.has(key)) {
                    const intl = this.getIntl();
                    const text = rubyRuntimeWarningText(described, intl);
                    this._rows.set(key, {
                        key,
                        targetId: target.id,
                        spriteName: target.isStage ? null : target.getName(),
                        isStage: Boolean(target.isStage),
                        line,
                        runLines: lines.runLines,
                        text,
                        expression: expressionOf(described, text),
                        exception: rubyExceptionOf(described),
                        // The words when the stop mode stops at it: it stopped there, not how it goes on.
                        stoppedText: rubyRuntimeWarningText(described, intl, { stopped: true }),
                        stopped: false,
                        count: 0,
                        details: runtimeWarningDetails(waiting.snapshot, {
                            lineOf: lines.lineOf,
                            runLines: lines.runLines,
                            targets: { target: ranOn, stage, all: runtime.targets },
                        }),
                    });
                }
                this._rows.get(key).count += waiting.count;
                run.keys.set(blockKey, key);
                if (this.vm.editingTarget && this.vm.editingTarget.id === target.id) this.showMarkers();
                if (waiting.stopped) this._stopAt(key);
                this._changed();
            })
            .catch((error) => {
                // eslint-disable-next-line no-console
                console.error('[RubyRuntimeWarnings] cannot find the line of a warning:', error);
                run.keys.set(blockKey, null);
            });
    }

    /**
     * The program stopped at a row (the stop mode): show its sprite and put the exception under its line.
     * @param {string} key - The key of the row.
     */
    async _stopAt(key) {
        const row = this._rows.get(key);
        // The same row stopping again (its script started again by a key, say) keeps what is shown.
        // Another row is a later stop of the run, such as of a script started after the stop: its
        // exception takes the place of the last, as Ruby shows the exception of the last run.
        if (!row || (this._stop && this._stop.key === key)) return;
        row.stopped = true;
        // The list, the exception under the line and the marker all say it stopped there (Issue #2945).
        row.text = row.stoppedText;
        this._stop = { key };
        this._changed();
        if (this.vm.editingTarget && this.vm.editingTarget.id === row.targetId) this.showMarkers();
        if (!this.vm.runtime.getTargetById(row.targetId)) return;
        if (!this.vm.editingTarget || this.vm.editingTarget.id !== row.targetId) this.selectTarget(row.targetId);
        if (!row.line) return;
        const line = await this._waitForLine(row);
        const editor = this.getEditor();
        if (!editor || !line || !this._stop || this._stop.key !== key) return;
        this._syncStopZone();
        editor.revealLineInCenter(line);
        // Centered, the exception under the line runs over the end of a low editor (a phone held sideways).
        this.keepStopInView();
    }

    /**
     * Put the exception under the line the program stopped at when the editor shows its sprite, and
     * take it away when the editor shows another sprite.
     */
    _syncStopZone() {
        const row = this._stop && this._rows.get(this._stop.key);
        const editing = this.vm.editingTarget;
        const current = this._editorLines();
        const line =
            row && row.line && editing && editing.id === row.targetId && current
                ? relocateRubyLine(row.line, row.runLines, current)
                : null;
        const key = row ? this._stop.key : null;
        if (this._stopZone && this._stopZone.line === line && this._stopZone.key === key) return;
        this._removeStopZone();
        const editor = this.getEditor();
        if (!line || !editor || typeof editor.changeViewZones !== 'function') return;
        const domNode = this._stopNode(row, line);
        editor.changeViewZones((accessor) => {
            // ordinal 0: right under the line, above the furigana of the next line (a zone after the same line).
            const id = accessor.addZone({
                afterLineNumber: line,
                heightInLines: STOP_ZONE_LINES,
                domNode,
                ordinal: 0,
            });
            this._stopZone = { id, line, key };
        });
    }

    /**
     * Fit the editor to the height the panel leaves, and keep the line the program stopped at and the
     * exception under it in view when the line was in view before (Issue #4703). Call it as soon as
     * the panel changes its height: until the editor is laid out, it still has the height from before,
     * also for `revealLineInCenter`. A line the user scrolled away from is left alone, and so is the
     * editor of a PC or an iPad, which has room for the line under the panel.
     */
    keepStopInView() {
        const editor = this.getEditor();
        if (!this.isPhone() || !editor || typeof editor.layout !== 'function') return;
        const monaco = this.getMonaco();
        if (!this._stopZone || !monaco) {
            editor.layout();
            return;
        }
        const lineHeight = editor.getOption(monaco.editor.EditorOption.lineHeight);
        const top = editor.getTopForLineNumber(this._stopZone.line);
        const isInView = (bottom) => {
            const scrollTop = editor.getScrollTop();
            return top >= scrollTop && bottom <= scrollTop + editor.getLayoutInfo().height;
        };
        const wasInView = isInView(top + lineHeight);
        editor.layout();
        const stopHeight = lineHeight * (1 + STOP_ZONE_LINES);
        if (!wasInView || isInView(top + stopHeight)) return;
        const space = Math.max(0, editor.getLayoutInfo().height - stopHeight);
        editor.setScrollTop(Math.max(0, top - space / 2));
    }

    _stopNode(row, line) {
        const intl = this.getIntl();
        const node = document.createElement('div');
        node.className = 'ruby-runtime-stop';
        node.setAttribute('data-testid', 'ruby-runtime-stop');
        node.setAttribute('role', 'alert');
        const head = document.createElement('div');
        head.className = 'ruby-runtime-stop-head';
        const name = document.createElement('strong');
        name.textContent = row.exception.name;
        head.appendChild(name);
        if (row.exception.message) {
            const message = document.createElement('span');
            message.className = 'ruby-runtime-stop-message';
            message.textContent = row.exception.message;
            head.appendChild(message);
        }
        const where = document.createElement('span');
        where.className = 'ruby-runtime-stop-where';
        where.textContent = intl.formatMessage(messages.stopWhere, {
            stage: row.isStage ? 'yes' : 'no',
            sprite: row.spriteName || '',
            line,
        });
        head.appendChild(where);
        const text = document.createElement('div');
        text.className = 'ruby-runtime-stop-text';
        text.textContent = row.text;
        text.title = row.text;
        node.appendChild(head);
        node.appendChild(text);
        return node;
    }

    _removeStopZone() {
        if (!this._stopZone) return;
        const { id } = this._stopZone;
        this._stopZone = null;
        const editor = this.getEditor();
        if (editor && typeof editor.changeViewZones === 'function') {
            editor.changeViewZones((accessor) => accessor.removeZone(id));
        }
    }

    _clearStop() {
        this._stop = null;
        this._removeStopZone();
    }

    _linesOf(run, target) {
        if (!run.resolvers.has(target.id)) {
            run.resolvers.set(target.id, this.resolveLines(this.vm, target, this.getVersion()));
        }
        return run.resolvers.get(target.id);
    }

    _setMarkers(lines) {
        const editor = this.getEditor();
        const monaco = this.getMonaco();
        const model = editor && editor.getModel();
        if (!model || !monaco) return;
        const lineCount = model.getLineCount();
        const markers = lines
            .filter(({ line }) => line <= lineCount)
            .map(({ line, message }) => ({
                startLineNumber: line,
                startColumn: model.getLineFirstNonWhitespaceColumn(line) || 1,
                endLineNumber: line,
                endColumn: model.getLineMaxColumn(line),
                message,
                severity: monaco.MarkerSeverity.Warning,
            }));
        monaco.editor.setModelMarkers(model, RUBY_RUNTIME_WARNING_OWNER, markers);
    }
}

export { FLASH_MS, FLUSH_MS, RubyRuntimeWarnings, lineResolverFromBlocks, rubyRunWatched };
