// === Smalruby: This file is Smalruby-specific (run counts of the Japanese tab) ===
//
// How many times each line of the Japanese program ran, as a badge right of its line number
// (docs/dncl/design.md, "8. トレースと実行回数" の「実行回数」). While the switch
// 「実行回数とトレース」 is on, a run of the Japanese program turns on the execution trace of the
// VM (scratch-vm/src/smalruby/execution-trace/), and the counts of its blocks are told by the
// lines of the program. The badges are decorations of the lines, so an edit moves them with
// their lines; they are drawn by the style sheet of this view (one rule for each number).
import ExecutionTrace from '@smalruby/scratch-vm/src/smalruby/execution-trace';
import {
    executionTraceLines,
    runCountBadges,
    runCountsByLine,
    traceRowsWithLines,
} from '../../lib/dncl/dncl-execution-trace';
import { isKeepingTrace } from '../../lib/dncl/dncl-keep-trace';
import { dnclTraceTable } from '../../lib/dncl/dncl-trace-table';
import { isThreadRunning } from './dncl-run-in-order';

/** The class of the line decoration of a badge (see ruby-tab.css). */
const RUN_COUNT_CLASS = 'dncl-run-count';
/** The class of the badge of a line of the program that did not run. */
const RUN_COUNT_ZERO_CLASS = 'dncl-run-count-zero';
/**
 * The class of the badges in the write mode: they are not shown there, but stay as decorations so
 * that they move with the lines the learner edits.
 */
const RUN_COUNT_HIDDEN_CLASS = 'dncl-run-count-hidden';
/** The class of the badges after the program was changed, until the next run. */
const RUN_COUNT_STALE_CLASS = 'dncl-run-count-stale';
/** The class of the line of the editor picked from a row of the trace table (see ruby-tab.css). */
const TRACE_PICK_CLASS = 'dncl-trace-pick';
/**
 * The class of the line the program stopped after, stepped one line at a time (see ruby-tab.css;
 * docs/dncl/design.md, "1 行ずつ進める").
 */
const STEP_CURRENT_CLASS = 'dncl-step-current';
/** The width right of the line numbers the badges take (a badge of 30px and its margins). */
const RUN_COUNTS_DECORATIONS_WIDTH = 40;
/** How often the badges follow the counts while the program runs. */
const REFRESH_MS = 100;
/** Where the browser remembers whether the switch is on. */
const STORAGE_KEY = 'smalruby:dnclTraceShown';

/**
 * Whether the switch 「実行回数とトレース」 is on. It is off the first time: recording slows the
 * program a little, and the counts are for reading a program.
 * @returns {boolean} Whether it is on.
 */
const loadRunCountsShown = () => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return false;
        return window.localStorage.getItem(STORAGE_KEY) === 'true';
    } catch (_e) {
        return false;
    }
};

/**
 * Remember whether the switch 「実行回数とトレース」 is on.
 * @param {boolean} shown - Whether it is on.
 */
const saveRunCountsShown = (shown) => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(STORAGE_KEY, String(!!shown));
    } catch (_e) {
        // A browser that keeps nothing starts with the switch off.
    }
};

/**
 * The style sheet that writes the numbers of the badges: a decoration has a class, not a text.
 * @param {Iterable<number>} counts - The numbers of the badges.
 * @returns {string} The rules.
 */
const runCountStyles = (counts) =>
    [...new Set(counts)]
        .sort((a, b) => a - b)
        .map((count) => `.${RUN_COUNT_CLASS}-${count}::before { content: "${count}"; }`)
        .join('\n');

const classNameOf = (count, stale, hidden) =>
    [
        RUN_COUNT_CLASS,
        `${RUN_COUNT_CLASS}-${count}`,
        count === 0 ? RUN_COUNT_ZERO_CLASS : null,
        stale ? RUN_COUNT_STALE_CLASS : null,
        hidden ? RUN_COUNT_HIDDEN_CLASS : null,
    ]
        .filter(Boolean)
        .join(' ');

class DnclRunCounts {
    /**
     * @param {object} options - The options.
     * @param {object} options.vm - The VM.
     * @param {function(): ?object} options.getEditor - The Monaco editor.
     * @param {function(): boolean} options.isActive - Whether the Japanese tab shows the program.
     * @param {function(?object)} [options.onTraceChange] - Told the trace table of the run
     *     (`{table, stale, truncated, running, interrupted, withoutLines}`, see `dnclTraceTable`;
     *     `running` while the program goes on or waits after a line; `interrupted` when the table was
     *     cut before the program ended; `withoutLines` when no block of the program has a Japanese
     *     line, so there is no badge), or null when there is none.
     * @param {function(?object)} [options.onStepChange] - Told where a run stepped one line at a
     *     time stopped (`{line, count}`: the line that ran and the number of the step), or null
     *     when it does not wait.
     * @param {function(): boolean} [options.hasScriptsLeft] - Whether scripts of the program are still
     *     to be started (they run one by one: between two of them no thread runs).
     */
    constructor({ vm, getEditor, isActive, onTraceChange, onStepChange, hasScriptsLeft }) {
        this.vm = vm;
        this.getEditor = getEditor;
        this.isActive = isActive;
        this.onTraceChange = onTraceChange || null;
        this.onStepChange = onStepChange || null;
        this.hasScriptsLeft = hasScriptsLeft || (() => false);
        // Stepping one line at a time: whether the run steps, where it stopped, and the light of
        // the line that ran.
        this._stepping = false;
        this._stepState = null;
        this._stepCount = 0;
        this._current = null;
        this._currentEditor = null;
        // The trace table told last, the number of records it was made from, and its shape.
        this._trace = null;
        this._traceRecords = -1;
        this._traceShape = null;
        // Whether the program of the run goes on (it runs, or waits after a line): the table then
        // tells of the run so far, not of the run that ended.
        this._running = false;
        // Whether the run was cut before it ended: its table has only the values up to there.
        this._interrupted = false;
        this._pick = null;
        this._pickEditor = null;
        this._shown = false;
        this._readMode = false;
        // The lines of the run: {lineOf, programLines}.
        this._run = null;
        // The badges drawn: [{line, count}], in the order of the decorations.
        this._badges = [];
        this._stale = false;
        // Outside the Japanese tab the badges and the table of the last run are kept as they are,
        // and only the run going on when it was left is recorded, to its end (`suspend`); the
        // Japanese written when it was left.
        this._suspended = false;
        this._suspendedText = null;
        // The run is over outside the Japanese tab: the counts are not read again, also after coming back.
        this._frozen = false;
        this._collection = null;
        this._collectionEditor = null;
        this._style = null;
        this._lastRefresh = 0;
        this._handleStep = this._handleStep.bind(this);
        this._handleRunStart = this._handleRunStart.bind(this);
        this._handleRunStop = this._handleRunStop.bind(this);
        this._handleStopAll = this._handleStopAll.bind(this);
        vm.runtime.on('BEFORE_STEP', this._handleStep);
        vm.runtime.on('PROJECT_RUN_START', this._handleRunStart);
        vm.runtime.on('PROJECT_RUN_STOP', this._handleRunStop);
        vm.runtime.on('PROJECT_STOP_ALL', this._handleStopAll);
    }

    dispose() {
        this.vm.runtime.removeListener('BEFORE_STEP', this._handleStep);
        this.vm.runtime.removeListener('PROJECT_RUN_START', this._handleRunStart);
        this.vm.runtime.removeListener('PROJECT_RUN_STOP', this._handleRunStop);
        this.vm.runtime.removeListener('PROJECT_STOP_ALL', this._handleStopAll);
        this.stopRecording();
        if (this._style) this._style.remove();
        this._style = null;
    }

    /**
     * Whether the badges are of a program that was changed after it ran.
     * @returns {boolean} True until the next run.
     */
    get stale() {
        return this._stale;
    }

    /**
     * Whether the badges and the table are kept while the Japanese tab is not shown.
     * @returns {boolean} True from `suspend` until `resume` or `stopRecording`.
     */
    get suspended() {
        return this._suspended;
    }

    /**
     * The sprite whose program the badges and the table are of.
     * @returns {?string} Its id, or null when there is no run.
     */
    get runTargetId() {
        return this._run ? this._run.targetId : null;
    }

    /**
     * The Japanese tab was left for another tab of the sprite (the Code, Costumes or Sounds tab):
     * keep the badges and the table of the last run, to come back to them (docs/dncl/README.md).
     * A run that has not ended is recorded on to its end (Issue #5028). Nothing started outside the
     * Japanese tab is counted; its green flag and stop take nothing away.
     * A run stepped one line at a time stops stepping (the caller stops its scripts): its table is
     * told to be cut midway.
     * @param {string} text - The Japanese in the editor when the tab was left.
     */
    suspend(text) {
        if (!this._run || this._suspended) return;
        const wasStepping = this._stepping;
        // The scripts of a stepped run are stopped already: it did not end by itself.
        if (!wasStepping) this._followProgram();
        this.refresh();
        this._stopStepping();
        this._suspended = true;
        this._suspendedText = text;
        // A table kept from before is not cut again: what runs now was started outside.
        if (!this._frozen && (wasStepping || !this._running)) this._freeze({ isCut: this._running });
        this.highlightLine(null);
        this._draw();
    }

    // Keep the badges and the table as they are now, and record nothing more.
    _freeze({ isCut }) {
        ExecutionTrace.of(this.vm.runtime).disable();
        this._frozen = true;
        if (isCut) this._interrupted = true;
        if (this._interrupted && this._trace && !this._trace.interrupted) {
            this._tellTrace({ ...this._trace, interrupted: true });
        }
    }

    /**
     * The Japanese tab is shown again, with the program written in Japanese again: show the
     * badges and the table kept. A program changed meanwhile (in the Code tab) keeps them faint.
     * @param {string} text - The Japanese in the editor now.
     */
    resume(text) {
        if (!this._suspended) return;
        this._suspended = false;
        const changed = text !== this._suspendedText;
        this._suspendedText = null;
        if (changed && !this._stale) {
            this._stale = true;
            if (this._trace) this._tellTrace({ ...this._trace, stale: true });
        }
        this._draw();
    }

    /**
     * Turn the switch 「実行回数とトレース」 on or off. Off, nothing is recorded.
     * @param {boolean} shown - Whether it is on.
     */
    setShown(shown) {
        this._shown = !!shown;
        if (!this._shown) this.stopRecording();
    }

    /**
     * The badges are right of the line numbers, so they are shown in the read mode only.
     * @param {boolean} readMode - Whether the read mode is shown.
     */
    setReadMode(readMode) {
        this._readMode = !!readMode;
        this._draw();
    }

    /**
     * Start counting a run of the Japanese program. Call it after the blocks are made from the
     * program, before its scripts start.
     * @param {object} run - The run.
     * @param {object} run.converter - The converter the blocks were made with.
     * @param {string} run.code - The Ruby the blocks were made from.
     * @param {?object} run.sourceMap - The `DnclSourceMap` of the Japanese of the editor.
     * @param {boolean} [run.stepping] - Whether the run stops after each line (「1 行進める」).
     */
    startRun({ converter, code, sourceMap, stepping = false }) {
        if (!this._shown || !this.isActive()) {
            this.stopRecording();
            return;
        }
        // The lines of another Ruby (the function definitions put in the written order) do not
        // match: the counts are then not shown.
        const map = sourceMap && sourceMap.isOfRuby(code) ? sourceMap : null;
        const target = this.vm.editingTarget;
        const blocks = target ? target.blocks : null;
        const { jaLineOf } = executionTraceLines({
            rubyLineOfBlock: (id) => converter.getLineForBlockId(id),
            sourceMap: map,
            blocks,
        });
        this._run = {
            lineOf: jaLineOf,
            programLines: this._programLines(blocks, jaLineOf),
            loopBlockIds: this._loopBlockIds(blocks),
            blocks,
            blockIds: blocks && blocks._blocks ? Object.keys(blocks._blocks) : [],
            targetId: target ? target.id : null,
        };
        this._stale = false;
        this._suspended = false;
        this._suspendedText = null;
        this._frozen = false;
        this._running = true;
        this._interrupted = false;
        this._traceRecords = -1;
        this._traceShape = null;
        this.highlightLine(null);
        const trace = ExecutionTrace.of(this.vm.runtime);
        trace.enable();
        this._stepCount = 0;
        this._setStepState(null);
        this._stepping = false;
        trace.stopStepping();
        if (stepping) this.stepFromNow();
        this.refresh();
    }

    /**
     * Stop the run going on after the line it runs now, and after each line from then on.
     */
    stepFromNow() {
        if (!this._run || this._stepping) return;
        this._stepping = true;
        ExecutionTrace.of(this.vm.runtime).startStepping({
            shouldPause: (record, next) => this._shouldPause(record, next),
            onPause: (record) => this._handlePause(record),
        });
    }

    /**
     * Whether the run stops after each line.
     * @returns {boolean} True while it steps.
     */
    get stepping() {
        return this._stepping;
    }

    /**
     * Where the run stepped one line at a time stopped.
     * @returns {?{line: number, count: number}} The line that ran and the number of the step, or
     *     null when it does not wait.
     */
    get stepState() {
        return this._stepState;
    }

    /**
     * Run the next line of the program stopped after a line (「1 行進める」).
     */
    step() {
        if (!this._stepping) return;
        ExecutionTrace.of(this.vm.runtime).step();
    }

    /**
     * Run the rest of the program without stopping (「最後まで」).
     */
    runToEnd() {
        if (!this._stepping) return;
        this._stopStepping();
        ExecutionTrace.of(this.vm.runtime).stopStepping();
        // The table is told again, as of a run that does not step (it goes on to comparing it).
        this._traceRecords = -1;
        this._traceShape = null;
    }

    /**
     * Stop recording and take the badges away: the switch is off, the Ruby tab runs its program,
     * or the Japanese mode is left.
     */
    stopRecording() {
        this._stopStepping();
        ExecutionTrace.of(this.vm.runtime).disable();
        this._run = null;
        this._stale = false;
        this._suspended = false;
        this._suspendedText = null;
        this._frozen = false;
        this._running = false;
        this._interrupted = false;
        this._badges = [];
        this._draw();
        this.highlightLine(null);
        this._traceRecords = -1;
        this._traceShape = null;
        this._tellTrace(null);
    }

    /**
     * Light up a line of the editor, picked from a row of the trace table.
     * @param {?number} line - The 1-based Japanese line, or null to take the light away.
     */
    highlightLine(line) {
        const editor = this.getEditor();
        if (!editor) return;
        if (this._pickEditor !== editor) {
            if (this._pick) this._pick.clear();
            this._pick = editor.createDecorationsCollection([]);
            this._pickEditor = editor;
        }
        if (!line) {
            this._pick.clear();
            return;
        }
        this._pick.set([
            {
                range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 },
                options: { isWholeLine: true, className: TRACE_PICK_CLASS },
            },
        ]);
        if (typeof editor.revealLineInCenterIfOutsideViewport === 'function') {
            editor.revealLineInCenterIfOutsideViewport(line);
        }
    }

    /**
     * The program in the editor was changed.
     * @param {object} change - The change.
     * @param {boolean} change.isFlush - Whether the whole text was put in (another sprite, the
     *     program written again from the blocks): the badges then lost their lines.
     */
    textChanged({ isFlush }) {
        // Outside the Japanese tab the editor is written in Ruby and in Japanese again: `resume`
        // compares the program.
        if (!this._run || this._suspended) return;
        if (isFlush) {
            this.stopRecording();
            return;
        }
        const wasStale = this._stale;
        this._stale = true;
        // The lines of the table are of the last run: the picked line no longer matches.
        if (!wasStale) {
            this.highlightLine(null);
            if (this._trace) this._tellTrace({ ...this._trace, stale: true });
        }
        if (this._badges.length === 0) return;
        // The badges stay where the editor moved them, faint, until the next run. Every edit
        // takes the lines again: a later draw (the read mode shown again) puts them there.
        const ranges = this._collection ? this._collection.getRanges() : [];
        this._badges = this._badges.map((badge, i) =>
            ranges[i] ? { ...badge, line: ranges[i].startLineNumber } : badge,
        );
        // The editor has moved the decorations already: only the first edit makes them faint.
        if (!wasStale) this._draw();
    }

    /**
     * Read the counts again and draw them.
     */
    refresh() {
        if (!this._run || this._stale || this._frozen) return;
        this._lastRefresh = Date.now();
        const trace = ExecutionTrace.of(this.vm.runtime);
        const byLine = runCountsByLine(trace.counts, this._run.lineOf, this._run.loopBlockIds);
        const badges = runCountBadges(byLine, this._run.programLines);
        this._refreshTrace(trace);
        if (
            badges.length === this._badges.length &&
            badges.every((b, i) => b.line === this._badges[i].line && b.count === this._badges[i].count)
        ) {
            return;
        }
        this._badges = badges;
        this._draw();
    }

    // The table is made again only when the VM recorded more.
    _refreshTrace(trace) {
        if (!this.onTraceChange || trace.records.length === this._traceRecords) return;
        this._traceRecords = trace.records.length;
        const editor = this.getEditor();
        const model = editor && typeof editor.getModel === 'function' ? editor.getModel() : null;
        const lineCount = model && typeof model.getLineCount === 'function' ? model.getLineCount() : Infinity;
        // Outside the Japanese tab the editor may be written in Ruby.
        const keptLines = this._suspended ? (this._suspendedText || '').split('\n') : null;
        const lineText = (line) => {
            if (keptLines) return keptLines[line - 1] || '';
            return model && line >= 1 && line <= lineCount ? model.getLineContent(line) : '';
        };
        const lineOf = this._run.lineOf;
        const records = traceRowsWithLines(trace.records, { rubyLineOf: () => null, jaLineOf: lineOf });
        const table = dnclTraceTable(records, { lineText, targetId: this._run.targetId });
        const truncated = trace.truncated || table.truncated;
        // Most records do not change the table (a block that changed nothing, the rows after the
        // table was cut): telling it again would draw all its rows every REFRESH_MS. Only the last
        // row (the time round going on now) changes; the rows before it stay as they were.
        const rows = table.rows;
        const running = this._running;
        const interrupted = this._interrupted;
        const withoutLines =
            this._run.programLines.size === 0 && records.some((r) => r.targetId === this._run.targetId);
        const shape = JSON.stringify([
            rows.length,
            table.columns.length,
            truncated,
            running,
            interrupted,
            withoutLines,
            rows[rows.length - 1] || null,
        ]);
        if (shape === this._traceShape) return;
        this._traceShape = shape;
        // Told only when it was cut, or has no line: most runs are not.
        this._tellTrace({
            table,
            stale: false,
            truncated,
            running,
            ...(interrupted ? { interrupted } : {}),
            ...(withoutLines ? { withoutLines } : {}),
        });
    }

    _tellTrace(value) {
        if (value === null && this._trace === null) return;
        this._trace = value;
        if (this.onTraceChange) this.onTraceChange(value);
    }

    _handleStep() {
        if (!this._run) return;
        this._followProgram();
        if (!this._stale && Date.now() - this._lastRefresh >= REFRESH_MS) this.refresh();
    }

    _handleRunStart() {
        // A later script of the program runs on.
        if (this._isProgramRunning() !== false) this._setRunning(true);
        if (this._suspended) return;
        this.refresh();
    }

    _handleRunStop() {
        this._handleProgramEnd();
    }

    // The start and the end of the project do not tell those of the program: another sprite may go on.
    _followProgram() {
        const running = this._isProgramRunning();
        if (running === null) return;
        // A script clicked in the Code tab stops there. The thread stays until the step begins.
        if (this._suspended && !this._frozen && this._programThreads().some((thread) => thread.isKilled)) {
            this._interrupted = true;
        }
        if (running === this._running) return;
        if (running) this._setRunning(true);
        else this._handleProgramEnd();
    }

    _handleProgramEnd() {
        this._setRunning(false);
        // The program ended: it no longer steps (a later script of the program runs on).
        if (this._stepping) this.runToEnd();
        this.refresh();
        // Outside the Japanese tab, what runs from now on was started there.
        if (this._run && this._suspended && !this._frozen) this._freeze({ isCut: false });
    }

    // The threads of the scripts of the run, also when their blocks were made again since.
    _programThreads() {
        const { blocks, blockIds } = this._run;
        return this.vm.runtime.threads.filter(
            (thread) =>
                !thread.updateMonitor &&
                thread.target &&
                thread.target.blocks === blocks &&
                blockIds.includes(thread.topBlock),
        );
    }

    // Whether the program of the run goes on, or null when the runtime does not tell its threads.
    _isProgramRunning() {
        if (!this._run || !this.vm.runtime.threads) return null;
        return this.hasScriptsLeft() || this._programThreads().some(isThreadRunning);
    }

    // The records may not grow when the program starts or ends: the table is made again, and
    // told when it is of another shape (whether the run goes on is a part of the shape).
    _setRunning(running) {
        // A later run is not of a table that was kept.
        if (!this._run || this._running === running || (running && this._frozen)) return;
        this._running = running;
        if (!running && !this._frozen && this._blocksAreGone()) this._interrupted = true;
        this._traceRecords = -1;
        // The table of a program changed since, or kept outside the Japanese tab, is not made again:
        // only whether its run goes on is told.
        if (!this._trace || !(this._stale || this._frozen)) return;
        if (this._trace.running !== running) this._tellTrace({ ...this._trace, running });
    }

    // Leaving the Japanese tab with a changed program makes the blocks again (new ids) before the tab
    // is left (`suspend`): the scripts of the run lose their blocks and end there.
    _blocksAreGone() {
        const { blocks, blockIds } = this._run;
        return blockIds.length > 0 && !blockIds.some((id) => blocks.getBlock(id));
    }

    // A line is all the blocks on it (`a ← 1, b ← 2`, `もし … ならば … を実行する`): wait when the
    // next block is on another line, or after a loop checked its condition. A block without a line
    // (the definition of a function) does not wait. The step of a counting loop is on the header
    // line: it and the check after it are one run of that line, so it waits once, after the check.
    _shouldPause(record, next) {
        if (!this._run) return false;
        const line = this._run.lineOf(record.blockId);
        if (!line) return false;
        if (record.loop) return true;
        return this._run.lineOf(next.blockId) !== line;
    }

    _handlePause(record) {
        if (!this._run) return;
        const line = this._run.lineOf(record.blockId);
        if (!line) return;
        this._stepCount += 1;
        this._setStepState({ line, count: this._stepCount });
        // The table and the badges show the run up to the line at once.
        this.refresh();
    }

    _stopStepping() {
        this._stepping = false;
        this._setStepState(null);
    }

    _setStepState(state) {
        const was = this._stepState;
        if (was === null && state === null) return;
        this._stepState = state;
        this._lightCurrentLine(state ? state.line : null);
        if (this.onStepChange) this.onStepChange(state);
    }

    _lightCurrentLine(line) {
        const editor = this.getEditor();
        if (!editor) return;
        if (this._currentEditor !== editor) {
            if (this._current) this._current.clear();
            this._current = editor.createDecorationsCollection([]);
            this._currentEditor = editor;
        }
        if (!line) {
            this._current.clear();
            return;
        }
        this._current.set([
            {
                range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 },
                // The whole running program glows (executing-line, a light purple on top of the
                // lines): the line that ran is put in front of it, in its own colour.
                options: { isWholeLine: true, className: STEP_CURRENT_CLASS, zIndex: 1 },
            },
        ]);
        if (typeof editor.revealLineInCenterIfOutsideViewport === 'function') {
            editor.revealLineInCenterIfOutsideViewport(line);
        }
    }

    // The stop button (and the green flag, which stops everything before it starts the program
    // again) starts the counts over. The ■ of the small screen pressed after the run ended goes back
    // from the full-screen stage: it keeps them (`stopKeepingTrace`).
    _handleStopAll() {
        if (!this._run) return;
        // The green flag and the stop outside the Japanese tab keep the last run (docs/dncl/README.md):
        // a run still recorded is cut here, and what the green flag starts is not of it.
        if (this._suspended) {
            if (this._frozen) return;
            this._followProgram();
            this.refresh();
            if (!this._frozen) this._freeze({ isCut: this._running });
            this._setRunning(false);
            return;
        }
        if (!isKeepingTrace(this.vm.runtime)) {
            this.stopRecording();
            return;
        }
        this._setRunning(false);
        this.refresh();
    }

    // The lines that have a statement of the program: they get a badge, 0 when they did not run.
    // A hat (the definition of a function) is not a statement that runs.
    _programLines(blocks, lineOf) {
        const lines = new Set();
        const all = blocks && blocks._blocks ? Object.values(blocks._blocks) : [];
        const runtime = this.vm.runtime;
        for (const block of all) {
            if (!block || block.shadow) continue;
            if (runtime.getIsHat && runtime.getIsHat(block.opcode)) continue;
            if (block.opcode === 'procedures_definition' || block.opcode === 'procedures_prototype') continue;
            const line = lineOf(block.id);
            if (line) lines.add(line);
        }
        return lines;
    }

    // The loops of the program: their line counts the times they repeated (0 when they did not).
    _loopBlockIds(blocks) {
        const all = blocks && blocks._blocks ? Object.values(blocks._blocks) : [];
        return all.filter((block) => block && ExecutionTrace.LOOP_OPCODES.has(block.opcode)).map((block) => block.id);
    }

    _collectionOf(editor) {
        if (this._collectionEditor !== editor) {
            if (this._collection) this._collection.clear();
            this._collection = editor.createDecorationsCollection([]);
            this._collectionEditor = editor;
        }
        return this._collection;
    }

    _draw() {
        const editor = this.getEditor();
        if (!editor) return;
        const collection = this._collectionOf(editor);
        const visible = this._shown && this.isActive() && !this._suspended && this._badges.length > 0;
        if (!visible) {
            collection.clear();
            return;
        }
        this._writeStyles();
        collection.set(
            this._badges.map(({ line, count }) => ({
                range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 },
                options: { linesDecorationsClassName: classNameOf(count, this._stale, !this._readMode) },
            })),
        );
    }

    _writeStyles() {
        if (typeof document === 'undefined') return;
        if (!this._style) {
            this._style = document.createElement('style');
            this._style.setAttribute('data-dncl-run-counts', '');
            document.head.appendChild(this._style);
        }
        const css = runCountStyles(this._badges.map((b) => b.count));
        if (this._style.textContent !== css) this._style.textContent = css;
    }
}

export {
    DnclRunCounts,
    REFRESH_MS,
    RUN_COUNTS_DECORATIONS_WIDTH,
    RUN_COUNT_CLASS,
    RUN_COUNT_HIDDEN_CLASS,
    RUN_COUNT_STALE_CLASS,
    RUN_COUNT_ZERO_CLASS,
    STEP_CURRENT_CLASS,
    TRACE_PICK_CLASS,
    loadRunCountsShown,
    runCountStyles,
    saveRunCountsShown,
};
