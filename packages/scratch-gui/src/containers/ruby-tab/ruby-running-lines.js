// === Smalruby: This file is Smalruby-specific (the lines running now in the Ruby tab) ===
//
// While a program started from the Ruby tab runs (the run button and the green flag on the Ruby
// tab: the same runs the runtime warnings watch), the lines of the blocks the threads of the sprite
// the editor shows run now are lit: the background of the line, a bar left of the line number and
// the bold line number (docs/design-system/components/runtime-warnings.md, 動いている行).
//
// The lines are looked at once a frame (the BEFORE_STEP of the runtime): the lines of the blocks
// the threads ran in the last frame (the sequencer tells each block it runs to
// runtime._smalrubyRanBlock), and the lines the threads wait on now. A loop without a wait runs its
// inner blocks within a frame and waits on the loop between the frames: its inner lines are lit as
// the lines running now too. The decorations are set only when the lit lines change, and a
// line stays lit for HOLD_MS after its thread moves on: a fast loop keeps its lines lit instead of
// making them flicker. A clone is lit on the lines of its sprite.
import { blockLineFinder, originalTargetOf, relocateRubyLine } from '../../lib/ruby-runtime-warning-lines';
import { lineResolverFromBlocks } from './ruby-runtime-warnings';

/** How long a line stays lit after its thread moves on, so a fast loop does not flicker. */
const HOLD_MS = 150;
/** What the runtime emits once a frame, before it runs the threads. */
const BEFORE_STEP = 'BEFORE_STEP';
/** What the runtime emits when a project is loaded. */
const PROJECT_LOADED = 'PROJECT_LOADED';

const LINE_OPTIONS = {
    isWholeLine: true,
    className: 'ruby-running-line',
    lineNumberClassName: 'ruby-running-line-number',
};

/**
 * Whether two lists of lines are the same.
 * @param {Array<number>} a - The lines.
 * @param {Array<number>} b - The other lines.
 * @returns {boolean} true when they are the same.
 */
const sameLines = (a, b) => a.length === b.length && a.every((line, i) => line === b[i]);

class RubyRunningLines {
    /**
     * @param {object} options - The options.
     * @param {object} options.vm - The VM.
     * @param {function(): ?object} options.getEditor - The Monaco editor.
     * @param {function(): ?object} options.getMonaco - The Monaco namespace.
     * @param {function(): string} options.getVersion - The Ruby version.
     * @param {function(): ?object} [options.getEditorTarget] - The target whose Ruby the editor
     *     shows. Just after the sprite is switched, the editor still shows the Ruby of the last one.
     * @param {function(object, object, string): Promise<object>} [options.resolveLines] - The
     *     lines of a target (`lineResolverFromBlocks`).
     * @param {function(): number} [options.now] - The time now, in milliseconds.
     */
    constructor({ vm, getEditor, getMonaco, getVersion, getEditorTarget, resolveLines, now }) {
        this.vm = vm;
        this.getEditor = getEditor;
        this.getMonaco = getMonaco;
        this.getVersion = getVersion;
        this.getEditorTarget = getEditorTarget || (() => vm.editingTarget);
        this.resolveLines = resolveLines || lineResolverFromBlocks;
        this.now = now || (() => Date.now());
        this._run = null;
        // line -> the time it was last seen running, for the target the editor shows.
        this._seen = new Map();
        this._seenTargetId = null;
        this._lit = [];
        this._litVersion = null;
        this._decorations = null;
        this._editorLines = null;
        this._editorVersion = null;
        // block id -> the line in the editor, while the target and the text of the editor stay.
        this._lineCache = new Map();
        this._lineCacheKey = null;
        // The blocks the threads of the sprite the editor shows ran since the last frame.
        this._ran = new Set();
        this._ranTargetId = null;
        this._handleStep = this._handleStep.bind(this);
        this._handleRanBlock = this._handleRanBlock.bind(this);
        this._handleProjectLoaded = this._handleProjectLoaded.bind(this);
        vm.runtime.on(PROJECT_LOADED, this._handleProjectLoaded);
    }

    dispose() {
        this.stop();
        this.vm.runtime.removeListener(PROJECT_LOADED, this._handleProjectLoaded);
    }

    /**
     * Whether the lines of a run are lit now.
     * @returns {boolean} true while a run is watched.
     */
    get running() {
        return this._run !== null;
    }

    /**
     * Start lighting the lines of a run of the Ruby tab. Call it before the scripts start.
     * @param {object} [run] - The run.
     * @param {?object} [run.converter] - The converter the blocks of the editing target were just
     *     made with (the run button), or null when the blocks run as they are.
     * @param {?string} [run.code] - The Ruby the converter was given.
     */
    start({ converter = null, code = null } = {}) {
        this.stop();
        const resolvers = new Map();
        const editing = this.vm.editingTarget;
        if (converter && editing && code !== null) {
            resolvers.set(editing.id, {
                runLines: code.split('\n'),
                lineOf: blockLineFinder({
                    lineOf: (id) => converter.getLineForBlockId(id),
                    getBlock: (id) => editing.blocks.getBlock(id),
                }),
            });
        }
        this._run = { resolvers };
        this.vm.runtime.on(BEFORE_STEP, this._handleStep);
        this.vm.runtime._smalrubyRanBlock = this._handleRanBlock;
        if (editing) this._resolverOf(editing);
    }

    /**
     * Stop lighting the lines: the run is left (another tab, the Japanese mode, another project).
     */
    stop() {
        if (this._run) this.vm.runtime.removeListener(BEFORE_STEP, this._handleStep);
        if (this.vm.runtime._smalrubyRanBlock === this._handleRanBlock) delete this.vm.runtime._smalrubyRanBlock;
        this._run = null;
        this._ran = new Set();
        this._ranTargetId = null;
        this._seen = new Map();
        this._seenTargetId = null;
        this._lit = [];
        this._litVersion = null;
        if (this._decorations) this._decorations.clear();
        this._decorations = null;
        this._editorLines = null;
        this._editorVersion = null;
        this._lineCache = new Map();
        this._lineCacheKey = null;
    }

    /**
     * A block a thread runs now (told by the sequencer, for every block: kept cheap).
     * @param {object} thread - The thread.
     * @param {string} blockId - The block.
     */
    _handleRanBlock(thread, blockId) {
        const editing = this.vm.editingTarget;
        const target = thread.target;
        if (!editing || !target || thread.updateMonitor) return;
        // A clone shares the sprite of the target the editor shows.
        if (target !== editing && !(target.sprite && target.sprite === editing.sprite)) return;
        if (this._ranTargetId !== editing.id) {
            this._ran = new Set();
            this._ranTargetId = editing.id;
        }
        this._ran.add(blockId);
    }

    /**
     * Whether a block is a hat (an edge-activated hat runs every frame while it waits).
     * @param {object} target - The target of the block.
     * @param {string} blockId - The block.
     * @returns {boolean} true when it is.
     */
    _isHat(target, blockId) {
        const runtime = this.vm.runtime;
        const block = target.blocks.getBlock(blockId);
        return !!(block && runtime.getIsHat && runtime.getIsHat(block.opcode));
    }

    _handleProjectLoaded() {
        this.stop();
    }

    /**
     * The lines of a target, found once a run (null while they are being found).
     * @param {object} target - The target (not a clone).
     * @returns {?object} `{runLines, lineOf}`, or null.
     */
    _resolverOf(target) {
        const resolvers = this._run.resolvers;
        if (resolvers.has(target.id)) return resolvers.get(target.id);
        resolvers.set(target.id, null);
        const run = this._run;
        Promise.resolve(this.resolveLines(this.vm, target, this.getVersion()))
            .then((resolver) => {
                if (this._run === run) resolvers.set(target.id, resolver);
            })
            .catch((error) => {
                // eslint-disable-next-line no-console
                console.error('[RubyRunningLines] cannot find the lines of a sprite:', error);
            });
        return null;
    }

    /**
     * The lines of the editor, read again only when it is edited.
     * @param {object} model - The model of the editor.
     * @returns {Array<string>} The lines.
     */
    _currentLines(model) {
        const version = typeof model.getVersionId === 'function' ? model.getVersionId() : null;
        if (!this._editorLines || version === null || version !== this._editorVersion) {
            this._editorLines = model.getValue().split('\n');
            this._editorVersion = version;
        }
        return this._editorLines;
    }

    /**
     * The line in the editor of a block. Many threads (clones) run the same blocks, so the line of
     * a block is found once while the target and the text of the editor stay.
     * @param {string} blockId - The block.
     * @param {object} resolver - The lines of the target (`{runLines, lineOf}`).
     * @param {object} editing - The target the editor shows.
     * @param {object} model - The model of the editor.
     * @returns {?number} The line in the editor, or null.
     */
    _lineOf(blockId, resolver, editing, model) {
        const version = typeof model.getVersionId === 'function' ? model.getVersionId() : null;
        if (version === null)
            return relocateRubyLine(resolver.lineOf(blockId), resolver.runLines, this._currentLines(model));
        if (
            !this._lineCacheKey ||
            this._lineCacheKey.target !== editing.id ||
            this._lineCacheKey.version !== version ||
            this._lineCacheKey.resolver !== resolver
        ) {
            this._lineCache = new Map();
            this._lineCacheKey = { target: editing.id, version, resolver };
        }
        if (!this._lineCache.has(blockId)) {
            this._lineCache.set(
                blockId,
                relocateRubyLine(resolver.lineOf(blockId), resolver.runLines, this._currentLines(model)),
            );
        }
        return this._lineCache.get(blockId);
    }

    /**
     * The lines the threads of the sprite the editor shows run now.
     * @param {object} editing - The target the editor shows.
     * @param {object} model - The model of the editor.
     * @param {Set<string>} ran - The blocks the threads of the sprite ran in the last frame.
     * @returns {Array<number>} The lines in the editor.
     */
    _runningLines(editing, model, ran) {
        const resolver = this._resolverOf(editing);
        if (!resolver) return [];
        const runtime = this.vm.runtime;
        const lines = [];
        for (const blockId of ran) {
            if (this._isHat(editing, blockId)) continue;
            const line = this._lineOf(blockId, resolver, editing, model);
            if (line) lines.push(line);
        }
        for (const thread of runtime.threads || []) {
            if (thread.isKilled || originalTargetOf(thread.target) !== editing) continue;
            const blockId = thread.peekStack();
            if (!blockId) continue;
            // A hat that waits for its event (an edge-activated hat is looked at every frame).
            if (blockId === thread.topBlock && this._isHat(editing, blockId)) continue;
            const line = this._lineOf(blockId, resolver, editing, model);
            if (line) lines.push(line);
        }
        return lines;
    }

    _handleStep() {
        if (!this._run) return;
        // The blocks that ran since the last frame are looked at in this frame only, also when
        // nothing is lit in it (the editor is not ready, another sprite is shown).
        const ran = this._ran;
        const ranTargetId = this._ranTargetId;
        this._ran = new Set();
        const editor = this.getEditor();
        const monaco = this.getMonaco();
        const model = editor && editor.getModel();
        const editing = this.vm.editingTarget;
        if (!model || !monaco || !editing) return;
        // Another sprite shown: the lines of the last one are not its lines.
        if (this._seenTargetId !== editing.id) {
            this._seen = new Map();
            this._seenTargetId = editing.id;
        }
        const now = this.now();
        // Until the editor shows the Ruby of this sprite, its lines would be looked for in the Ruby
        // of the last one: nothing is lit then (its lines are found meanwhile).
        const shown = this.getEditorTarget();
        let running = [];
        if (shown && shown.id === editing.id) {
            running = this._runningLines(editing, model, ranTargetId === editing.id ? ran : new Set());
        } else {
            this._resolverOf(editing);
        }
        for (const line of running) this._seen.set(line, now);
        for (const [line, seen] of this._seen) {
            if (now - seen >= HOLD_MS) this._seen.delete(line);
        }
        const lit = [...this._seen.keys()].sort((a, b) => a - b);
        // Setting the text of the editor (another sprite, the Ruby written again) may drop the
        // decorations: they are set again then.
        const version = typeof model.getVersionId === 'function' ? model.getVersionId() : null;
        if (sameLines(lit, this._lit) && (version === this._litVersion || !this._decorations)) return;
        this._lit = lit;
        this._litVersion = version;
        if (!this._decorations) this._decorations = editor.createDecorationsCollection([]);
        this._decorations.set(
            lit.map((line) => ({ range: new monaco.Range(line, 1, line, 1), options: LINE_OPTIONS })),
        );
    }
}

export { HOLD_MS, RubyRunningLines };
