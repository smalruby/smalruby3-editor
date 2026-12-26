// === Smalruby: This file is Smalruby-specific (runtime warnings of the Japanese tab) ===
//
// While the Japanese tab runs its program, the VM watches the blocks that silently give a
// wrong result (scratch-vm/src/smalruby/runtime-checks/). Each violation is told on the
// console, one row for the same check on the same line with a count (D3), and the line
// gets a wavy line in the editor until it is edited or the program is run again (D5).
// A run started on the Japanese tab (its run button or its green flag) stops at the first violation it
// tells, as the Ruby tab does; a run started on another tab goes on as Scratch does (Issue #4432).
// docs/dncl/README.md has the whole flow.
import { settingsOfSource } from '@smalruby/ja-notation';
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { CLEAR_EVENT, GO_TO_LINE_EVENT, WARNING_EVENT } from '../../components/smalruby-console/smalruby-console.jsx';
import { numberedLineCount, problemFormLabel } from '../../lib/dncl/dncl-problem-form';
import {
    blockLineResolver,
    describeViolation,
    relocateLine,
    runtimeWarningKey,
    runtimeWarningText,
} from '../../lib/dncl/dncl-runtime-warnings';
import { originalTargetOf } from '../../lib/ruby-runtime-warning-lines';
import { DNCL_RUNTIME_WARNING_OWNER } from './constants';

/** How long the warnings wait to be told together: a loop can break a check many times a frame. */
const FLUSH_MS = 50;

/** The end of the keys of the violation the run stopped at. */
const STOPPED_KEY = ':stopped';

class DnclRuntimeWarnings {
    /**
     * @param {object} options - The options.
     * @param {object} options.vm - The VM.
     * @param {function(): ?object} options.getEditor - The Monaco editor.
     * @param {function(): ?object} options.getMonaco - The Monaco namespace.
     * @param {function(): object} options.getIntl - The intl object of react-intl.
     * @param {function(): boolean} options.isActive - Whether the Japanese tab shows the program.
     */
    constructor({ vm, getEditor, getMonaco, getIntl, isActive }) {
        this.vm = vm;
        this.getEditor = getEditor;
        this.getMonaco = getMonaco;
        this.getIntl = getIntl;
        this.isActive = isActive;
        this._run = null;
        // markerKey (the check and the line) -> {line, message}: the wavy lines in the editor.
        this._markers = new Map();
        // key -> {warning, count}: the warnings waiting to be told.
        this._pending = new Map();
        this._timer = null;
        this._handleViolation = this._handleViolation.bind(this);
        this._handleGoToLine = this._handleGoToLine.bind(this);
        this._stopsAt = this._stopsAt.bind(this);
        vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, this._handleViolation);
        vm.runtime.on(GO_TO_LINE_EVENT, this._handleGoToLine);
    }

    dispose() {
        this.vm.runtime.removeListener(RuntimeChecks.RUNTIME_CHECK_VIOLATION, this._handleViolation);
        this.vm.runtime.removeListener(GO_TO_LINE_EVENT, this._handleGoToLine);
        this.stopChecks();
        this.clearMarkers();
    }

    /**
     * Start watching a run of the Japanese program. Call it after the blocks are made from
     * the program, before its scripts start.
     * @param {object} run - The run.
     * @param {object} run.converter - The converter the blocks were made with.
     * @param {string} run.code - The Ruby the blocks were made from.
     * @param {?object} run.sourceMap - The `DnclSourceMap` of the Japanese of the editor.
     * @param {string} run.japanese - The Japanese of the editor.
     * @param {boolean} [run.stopOnViolation] - The run was started on the Japanese tab: it stops at a
     *     violation it tells. A run started on another tab goes on.
     */
    startRun({ converter, code, sourceMap, japanese, stopOnViolation = false }) {
        this._dropPending();
        this.clearMarkers();
        // The lines of another Ruby (the function definitions put in the written order) do not
        // match: the warnings are then told without a line number.
        const map = sourceMap && sourceMap.isOfRuby(code) ? sourceMap : null;
        const blocks = this.vm.editingTarget ? this.vm.editingTarget.blocks : null;
        const lineOfBlock = blockLineResolver({
            rubyLineOfBlock: (id) => converter.getLineForBlockId(id),
            sourceMap: map,
            blocks,
        });
        const cache = new Map();
        this._run = {
            runLines: (map && map.jaLines) || japanese.split('\n'),
            indexBase: settingsOfSource(japanese).indexBase === 1 ? 1 : 0,
            lineOfBlock: (id) => {
                if (!cache.has(id)) cache.set(id, lineOfBlock(id));
                return cache.get(id);
            },
            // key of a block, a check and whether it stopped -> the key of its row (null when not told).
            keys: new Map(),
            // key of a row -> {key, markerKey, text, stopped, line, label}.
            warnings: new Map(),
        };
        const checks = RuntimeChecks.of(this.vm.runtime);
        checks.enable();
        checks.setStopOnViolation(stopOnViolation ? this._stopsAt : null);
    }

    /**
     * Go on at the violations from now, still telling them: nothing runs on another tab, so the next run
     * there goes on as Scratch does (Issue #4432).
     */
    endStopMode() {
        if (!this._run) return;
        RuntimeChecks.of(this.vm.runtime).setStopOnViolation(null);
    }

    /**
     * Whether a violation stops the run: only one the console tells, so the program never stops
     * without saying why.
     * @param {object} event - The violation.
     * @returns {boolean} true to stop.
     */
    _stopsAt(event) {
        const run = this._run;
        if (!run || !this.isActive() || !event) return false;
        return this._describe(run, event) !== null;
    }

    /**
     * Stop watching: the Ruby tab runs its program, or the Japanese mode is left.
     */
    stopChecks() {
        const watching = this._run !== null;
        this._run = null;
        this._dropPending();
        // The checks are shared with the Ruby tab (Issue #2915): keep the ones its run turned on.
        if (watching) RuntimeChecks.of(this.vm.runtime).disable();
    }

    /**
     * Forget the last run when a run does not start (an error of the program, or nothing to run): its
     * warnings on the console would be taken for those of this run (Issue #4704). The whole console is
     * cleared, as when a run starts.
     */
    forgetRun() {
        this.stopChecks();
        this.clearMarkers();
        this.vm.runtime.emit(CLEAR_EVENT);
    }

    /**
     * Take the wavy lines off: the program is edited or run again.
     */
    clearMarkers() {
        if (this._markers.size === 0) return;
        this._markers.clear();
        this._setMarkers();
    }

    /**
     * Tell the warnings waiting now (also called by a timer).
     */
    flush() {
        if (this._timer) {
            clearTimeout(this._timer);
            this._timer = null;
        }
        const pending = [...this._pending.values()];
        this._pending.clear();
        for (const { warning, count } of pending) {
            const { markerKey: _markerKey, ...row } = warning;
            this.vm.runtime.emit(WARNING_EVENT, { ...row, count });
        }
    }

    _dropPending() {
        if (this._timer) clearTimeout(this._timer);
        this._timer = null;
        this._pending.clear();
    }

    _handleViolation(event) {
        const run = this._run;
        if (!run || !this.isActive() || !event) return;
        // The run stopped at one violation, and the same block can go on at the next ones (pressed on the
        // Code tab after the stop): they say different things, so they are different rows (Issue #4711).
        const blockKey = `${event.checkId}:${event.blockId}${event.stopped ? STOPPED_KEY : ''}`;
        let key = run.keys.get(blockKey);
        if (typeof key === 'undefined') {
            key = this._newWarning(run, event);
            run.keys.set(blockKey, key);
        }
        if (!key) return;
        const pending = this._pending.get(key);
        if (pending) {
            pending.count += 1;
        } else {
            this._pending.set(key, { warning: run.warnings.get(key), count: 1 });
        }
        const warning = run.warnings.get(key);
        // The rows of the stop and of going on share one wavy line, with the words of the first.
        if (warning.line && !this._markers.has(warning.markerKey)) {
            // The program may be edited while it runs: the wavy line goes on the line of the code now.
            const line = this._lineInEditor(run, event.blockId);
            if (line) {
                this._markers.set(warning.markerKey, { line, message: warning.text });
                this._setMarkers();
            }
        }
        if (!this._timer) this._timer = setTimeout(() => this.flush(), FLUSH_MS);
    }

    /**
     * Put a violation of a block in words, on the line of the editor it comes from.
     * @param {object} run - The run.
     * @param {object} event - The violation.
     * @returns {?string} The key of its row, or null when it is not told.
     */
    _newWarning(run, event) {
        const described = this._describe(run, event);
        if (!described) return null;
        const current = this._editorText(run);
        const line = this._lineInEditor(run, event.blockId, current);
        const markerKey = runtimeWarningKey({ checkId: described.checkId, line, blockId: event.blockId });
        const key = event.stopped ? `${markerKey}${STOPPED_KEY}` : markerKey;
        if (!run.warnings.has(key)) {
            run.warnings.set(key, {
                key,
                markerKey,
                text: runtimeWarningText(described, this.getIntl(), { stopped: Boolean(event.stopped) }),
                // The console tells the row it stopped at (Issue #4432).
                ...(event.stopped ? { stopped: true } : {}),
                line,
                label: line ? problemFormLabel(line, numberedLineCount(current)) : null,
            });
        }
        return key;
    }

    _describe(run, event) {
        const runtime = this.vm.runtime;
        const target =
            (event.targetId &&
                typeof runtime.getTargetById === 'function' &&
                runtime.getTargetById(event.targetId)) ||
            this.vm.editingTarget;
        return describeViolation(event, {
            indexBase: run.indexBase,
            blocks: target ? target.blocks : null,
            // A clone shares the blocks of its sprite, but the comments are on the sprite only.
            comments: target ? originalTargetOf(target).comments : null,
        });
    }

    _editorText(run) {
        const editor = this.getEditor();
        const model = editor && editor.getModel();
        return model ? model.getValue() : run.runLines.join('\n');
    }

    /**
     * The line of the editor now of a block of the run.
     * @param {object} run - The run.
     * @param {?string} blockId - The block.
     * @param {string} [current] - The text of the editor now.
     * @returns {?number} The 1-based line, or null when it is not found.
     */
    _lineInEditor(run, blockId, current = this._editorText(run)) {
        return relocateLine(run.lineOfBlock(blockId), run.runLines, current.split('\n'));
    }

    _setMarkers() {
        const editor = this.getEditor();
        const monaco = this.getMonaco();
        const model = editor && editor.getModel();
        if (!model || !monaco) return;
        const lineCount = model.getLineCount();
        const markers = [...this._markers.values()]
            .filter(({ line }) => line <= lineCount)
            .map(({ line, message }) => ({
                startLineNumber: line,
                startColumn: model.getLineFirstNonWhitespaceColumn(line) || 1,
                endLineNumber: line,
                endColumn: model.getLineMaxColumn(line),
                message,
                severity: monaco.MarkerSeverity.Warning,
            }));
        monaco.editor.setModelMarkers(model, DNCL_RUNTIME_WARNING_OWNER, markers);
    }

    _handleGoToLine(line) {
        const editor = this.getEditor();
        if (!editor || !line) return;
        editor.revealLineInCenter(line);
        editor.setPosition({ lineNumber: line, column: 1 });
        editor.focus();
    }
}

export { DnclRuntimeWarnings, FLUSH_MS };
