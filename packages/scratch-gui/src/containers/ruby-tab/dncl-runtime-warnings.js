// === Smalruby: This file is Smalruby-specific (runtime warnings of the Japanese tab) ===
//
// While the Japanese tab runs its program, the VM watches the blocks that silently give a
// wrong result (scratch-vm/src/smalruby/runtime-checks/). Each violation is told on the
// console, one row for the same check on the same line with a count (D3), and the line
// gets a wavy line in the editor until it is edited or the program is run again (D5).
// docs/dncl/README.md has the whole flow.
import { settingsOfSource } from '@smalruby/ja-notation';
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { GO_TO_LINE_EVENT, WARNING_EVENT } from '../../components/smalruby-console/smalruby-console.jsx';
import { problemFormLabel, problemLineNumbers } from '../../lib/dncl/dncl-problem-form';
import {
    blockLineResolver,
    describeViolation,
    relocateLine,
    runtimeWarningKey,
    runtimeWarningText,
} from '../../lib/dncl/dncl-runtime-warnings';
import { DNCL_RUNTIME_WARNING_OWNER } from './constants';

/** How long the warnings wait to be told together: a loop can break a check many times a frame. */
const FLUSH_MS = 50;

class DnclRuntimeWarnings {
    /**
     * @param {object} options - The options.
     * @param {object} options.vm - The VM.
     * @param {function(): ?object} options.getEditor - The Monaco editor.
     * @param {function(): ?object} options.getMonaco - The Monaco namespace.
     * @param {function(): object} options.getIntl - The intl object of react-intl.
     * @param {function(): boolean} options.isActive - Whether the Japanese tab shows the program.
     * @param {function(): number} [options.getUnnumberedLineCount] - How many lines on the top the editor gives no
     *     number now (the rules over the program of a lesson).
     */
    constructor({ vm, getEditor, getMonaco, getIntl, isActive, getUnnumberedLineCount = () => 0 }) {
        this.vm = vm;
        this.getEditor = getEditor;
        this.getMonaco = getMonaco;
        this.getIntl = getIntl;
        this.isActive = isActive;
        this.getUnnumberedLineCount = getUnnumberedLineCount;
        this._run = null;
        // key -> {line, message}: the wavy lines in the editor.
        this._markers = new Map();
        // key -> {warning, count}: the warnings waiting to be told.
        this._pending = new Map();
        this._timer = null;
        this._handleViolation = this._handleViolation.bind(this);
        this._handleGoToLine = this._handleGoToLine.bind(this);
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
     * @param {Array<string>} [run.stopOn] - The ids of the checks that stop the program instead of
     *     letting it go on (a lesson with answers to write).
     * @param {?string} [run.shown] - The text the editor shows, when it is not the Japanese that runs (a lesson: its
     *     blanks are not filled, and the rules of the course are not on its top).
     */
    startRun({ converter, code, sourceMap, japanese, stopOn = [], shown = null }) {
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
            shown,
            indexBase: settingsOfSource(japanese).indexBase === 1 ? 1 : 0,
            lineOfBlock: (id) => {
                if (!cache.has(id)) cache.set(id, lineOfBlock(id));
                return cache.get(id);
            },
            // key of a block and a check -> the key of its row (null when not told).
            keys: new Map(),
            // key of a row -> {key, text, line, label}.
            warnings: new Map(),
        };
        const checks = RuntimeChecks.of(this.vm.runtime);
        checks.enable();
        checks.setStopOn(stopOn);
    }

    /**
     * Let the program go on again at the checks of `stopOn` (the lesson ended). The blocks also run without
     * `startRun`, such as a script pressed in the code tab. What was told in the lesson says that the program
     * stopped, so the next violation is put in words again.
     */
    goOn() {
        if (!this._run) return;
        RuntimeChecks.of(this.vm.runtime).setStopOn([]);
        this._dropPending();
        this.clearMarkers();
        this._run.keys.clear();
        this._run.warnings.clear();
    }

    /**
     * Stop watching: the Ruby tab runs its program, or the Japanese mode is left.
     */
    stopChecks() {
        this._run = null;
        this._dropPending();
        RuntimeChecks.of(this.vm.runtime).disable();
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
            this.vm.runtime.emit(WARNING_EVENT, { ...warning, count });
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
        const blockKey = `${event.checkId}:${event.blockId}`;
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
        if (warning.line && !this._markers.has(key)) {
            // The program may be edited while it runs: the wavy line goes on the line of the code now.
            const line = this._lineInEditor(run, event.blockId);
            if (line) {
                this._markers.set(key, { line, message: warning.text });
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
        const runtime = this.vm.runtime;
        const target =
            (event.targetId &&
                typeof runtime.getTargetById === 'function' &&
                runtime.getTargetById(event.targetId)) ||
            this.vm.editingTarget;
        const described = describeViolation(event, {
            indexBase: run.indexBase,
            blocks: target ? target.blocks : null,
            comments: target ? target.comments : null,
        });
        if (!described) return null;
        const current = this._editorText(run);
        const line = this._lineInEditor(run, event.blockId, current);
        const key = runtimeWarningKey({ checkId: described.checkId, line, blockId: event.blockId });
        if (!run.warnings.has(key)) {
            run.warnings.set(key, {
                key,
                text: runtimeWarningText(described, this.getIntl()),
                line,
                label: line ? this._labelOf(line, current) : null,
            });
        }
        return key;
    }

    /**
     * The number the editor shows for a line (of the first line of the statement).
     * @param {number} line - The 1-based line of the text.
     * @param {string} text - The text in the editor.
     * @returns {string} The label.
     */
    _labelOf(line, text) {
        const { numbers, count } = problemLineNumbers(text);
        const number = numbers
            .slice(0, line)
            .filter((n) => n !== null)
            .pop();
        return problemFormLabel(number - this.getUnnumberedLineCount(), count);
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
        const line = run.lineOfBlock(blockId);
        const currentLines = current.split('\n');
        if (line && current === run.shown) {
            // A line with a blank has another code than it runs. Only the rules on the top move the lines.
            const shownLine = line - (run.runLines.length - currentLines.length);
            return shownLine > 0 ? shownLine : null;
        }
        return relocateLine(line, run.runLines, currentLines);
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
