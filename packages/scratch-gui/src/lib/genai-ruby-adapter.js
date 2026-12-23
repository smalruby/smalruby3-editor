// The Ruby tab's adapter of "生成AI に相談" (#1398), for its Ruby and furigana modes.
// The points of an adapter are described in genai-code-adapter.js. Here only the sprite
// in the editor is fixed (#1396 決定 1): the question carries the Ruby in the editor now
// (also edits not yet in the blocks) and the other sprites as reference, an answer that
// changes another sprite is ✗, and the answer goes into the editor with executeEdits (so
// Ctrl+Z takes it back). What the answer changes is shown in lines (#1399): Monaco's
// inline diff before it goes in, and marks on the lines added or changed once it is in.
// In the Japanese (DNCL) mode (#1402) the question, the answer and the lines are DNCL; the
// answer is judged after it is turned into Ruby, and errors are shown on DNCL lines.
import { dnclToRuby } from './dncl/dncl-to-ruby';
import { rubyToDncl } from './dncl/ruby-to-dncl';
import { checkAnswer, liveSnapshots, switchSnapshots } from './genai-answer.js';
import { nameOf, takeoverStateOf } from './genai-code-adapter.js';
import { checkDnclAnswer } from './genai-dncl-answer.js';
import { DNCL_TAB_KINDS, buildDnclRewritePrompt, buildDnclTabPrompt } from './genai-dncl-prompt.js';
import { carriedLines, countLineChanges, diffLines, markedLines } from './genai-line-diff.js';
import { RUBY_TAB_KINDS, buildRewritePrompt, buildRubyTabPrompt } from './genai-prompt.js';
import { buildRubyTabTakeoverMessage } from './genai-takeover.js';
import RubyGenerator from './ruby-generator';
import { targetCodeToBlocks } from './ruby-to-blocks-converter';

// monaco.MarkerSeverity.Error: warnings and hints are not errors the student sees.
const ERROR_SEVERITY = 8;

/**
 * The errors shown in the editor, as lines for the question and the trouble.
 * @param {?object} editor - the Monaco editor
 * @param {?object} monaco - Monaco
 * @returns {Array<string>} 「N 行目: message」 per error (one line each), in line order
 */
export const editorErrors = (editor, monaco) => {
    const model = editor && editor.getModel && editor.getModel();
    if (!model || !monaco) return [];
    return monaco.editor
        .getModelMarkers({ resource: model.uri })
        .filter((marker) => marker.severity === ERROR_SEVERITY)
        .sort((a, b) => a.startLineNumber - b.startLineNumber)
        .map((marker) => `${marker.startLineNumber} 行目: ${marker.message.replace(/\s*\n\s*/g, ' ')}`);
};

/** The classes of the marked lines in the editor (styled in genai-concierge.css). */
export const LINE_MARK_CLASSES = { added: 'genaiLineAdded', changed: 'genaiLineChanged' };

/**
 * The decorations marking lines in the editor: the whole line, and a bar by the line numbers.
 * @param {Array<{line: number, kind: string}>} lines - from markedLines
 * @returns {Array<object>} Monaco's model decorations
 */
export const lineDecorations = (lines) =>
    lines.map(({ line, kind }) => ({
        range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 },
        options: {
            isWholeLine: true,
            className: LINE_MARK_CLASSES[kind],
            linesDecorationsClassName: `${LINE_MARK_CLASSES[kind]}Bar`,
        },
    }));

/**
 * The lines one version adds, changes and removes from the other, counted.
 * @param {string} before - the code before
 * @param {string} after - the code after
 * @returns {{added: number, changed: number, removed: number}} the counts
 */
export const countChanges = (before, after) => countLineChanges(diffLines(before, after));

// Whether a change of the editor's content replaces all of it (@monaco-editor/react puts a
// new value in as one edit of the whole range, ruby-tab.jsx sometimes with setValue, as for
// the auto-correction): the marks go away with the old content then.
const replacesAll = (event, lengthBefore) =>
    event.isFlush ||
    (event.changes.length === 1 &&
        event.changes[0].rangeOffset === 0 &&
        event.changes[0].rangeLength === lengthBefore);

// The face goes at the bottom left of the editor, over the line numbers: the bottom right
// has the zoom buttons. The panel opens at the right of the editor.
const measureEditorArea = (root) => {
    const parent = root && root.offsetParent;
    if (!parent) return { left: 12, width: 0, height: 0 };
    return { left: 12, width: parent.clientWidth, height: parent.clientHeight };
};

/**
 * Makes the Ruby tab's createAdapter. The editor and the mode are read when they are
 * needed (the editor mounts after the panel, and the mode changes while it is open), so
 * the function made stays the same between renders.
 * @param {object} params - parameters
 * @param {function(): ?object} params.getEditor - the Monaco editor
 * @param {function(): ?object} params.getMonaco - Monaco
 * @param {function(): string} params.getMode - 'ruby', 'furigana' or 'dncl'
 * @param {function(): ?object} params.getEditorTarget - the sprite whose code is in the
 *     editor (the Ruby tab's rubyCode.target)
 * @param {function(function()): function()} params.onEditorTargetChange - listens to the
 *     editor showing another sprite, told once the editor has its code; returns the unlisten
 * @param {object} [params.deps] - replacements for tests: toCode(target, options), toBlocks(target, code)
 * @returns {function(object): object} createAdapter({vm, intl, rubyVersion, scratchBlocks})
 */
export const makeRubyTabAdapterFactory =
    ({ getEditor, getMonaco, getMode, getEditorTarget, onEditorTargetChange, deps = {} }) =>
    ({ vm, intl, rubyVersion }) => {
        const toCode =
            deps.toCode ||
            ((target, options) => RubyGenerator.targetToCode(target, { version: rubyVersion, ...options }));
        const toBlocks =
            deps.toBlocks || ((target, code) => targetCodeToBlocks(vm, target, code, intl, { version: rubyVersion }));
        const originals = () => vm.runtime.targets.filter((t) => t.isOriginal);
        const isDncl = () => getMode() === 'dncl';
        // The sprite in the editor is the Ruby tab's, not the VM's (#1435): when the code in
        // the editor cannot become blocks, the editor keeps it (and its sprite) while the VM
        // switches to another sprite. Before the editor shows a sprite, it is the VM's.
        const editing = () => {
            const target = getEditorTarget();
            return target && vm.runtime.targets.includes(target) ? target : vm.editingTarget;
        };
        const editorCode = () => {
            const editor = getEditor();
            return editor ? editor.getValue() || '' : '';
        };
        const assetsOf = (t) => ({
            sounds: t.getSounds().map((sound) => sound.name),
            costumes: t.getCostumes().map((costume) => costume.name),
        });

        // The sprite in the editor is read from the editor, the others from their blocks.
        const programs = () =>
            originals().map((t) => ({
                name: nameOf(t),
                code: t === editing() ? editorCode() : toCode(t),
                ...assetsOf(t),
            }));

        const editingName = () => (editing() ? nameOf(editing()) : null);

        // The sprite in the editor (to fix) and the others (as reference), as the question
        // and Rubytee read them.
        const editingProgram = () => {
            const target = editing();
            return {
                mode: getMode(),
                editingName: nameOf(target),
                code: editorCode(),
                ...assetsOf(target),
                others: originals()
                    .filter((t) => t !== target)
                    .map((t) => ({ name: nameOf(t), code: toCode(t), ...assetsOf(t) })),
            };
        };

        const buildPrompt = ({ kindId, kindLabel, text, assignmentName }) => {
            // DNCL: the code in the editor as it is; DNCL has no sounds, costumes or events.
            if (isDncl()) {
                return buildDnclTabPrompt({
                    kindId,
                    kindLabel,
                    text,
                    code: editorCode(),
                    errors: editorErrors(getEditor(), getMonaco()),
                    assignmentName,
                });
            }
            return buildRubyTabPrompt({
                ...editingProgram(),
                kindLabel,
                text,
                errors: editorErrors(getEditor(), getMonaco()),
                assignmentName,
            });
        };

        // Rubytee too fixes only the sprite in the editor (#1400); check fails another sprite.
        const takeoverMessage = ({ kindLabel, text, exchanges }) =>
            buildRubyTabTakeoverMessage({ ...editingProgram(), kindLabel, text, exchanges });

        // An error in the editor starts the trouble as 「エラーが出る」 with the errors in it.
        const initialTrouble = () => {
            const errors = editorErrors(getEditor(), getMonaco());
            return errors.length > 0 ? { kindId: 'error', text: errors.join('\n') } : null;
        };

        // 「ルビティーにまかせる」 fixes the sprite in the editor when it starts (#1426): its
        // answers come minutes later, when the student may be on another sprite.
        const takeoverScope = () => ({ target: editing() });

        // The code of a sprite as the student sees it: the editor's, or its blocks' if the
        // editor shows another sprite.
        const codeOf = (target) => (target === editing() ? editorCode() : blocksCode({ target, dncl: isDncl() }));

        // The answer may change only the sprite of the scope (takeoverScope), or else the
        // sprite in the editor (also when the sprite of the scope was deleted meanwhile).
        const check = async (text, scope = null) => {
            const targets = {};
            originals().forEach((t) => {
                targets[nameOf(t)] = t;
            });
            const pinned = scope && scope.target;
            const target = pinned && originals().includes(pinned) ? pinned : editing();
            const name = nameOf(target);
            const before = codeOf(target);
            const result = isDncl()
                ? await checkDnclAnswer({
                      answer: text,
                      editingName: name,
                      convert: (n, ruby) => toBlocks(targets[n], ruby),
                      intl,
                  })
                : await checkAnswer({
                      answer: text,
                      sprites: Object.keys(targets).map((n) => ({ name: n, ...assetsOf(targets[n]) })),
                      editingName: name,
                      onlyName: name,
                      convert: (n, code) => toBlocks(targets[n], code),
                  });
            // What changes is shown in lines (mountDiff and lines), not in the words of blocks.
            result.parts.forEach((part) => {
                part.target = targets[part.name];
                part.changes = [];
                part.before = before;
                part.lines = countChanges(before, part.code);
            });
            return result;
        };

        // Replace the whole code in the editor as one edit, so Ctrl+Z takes it back.
        const replaceEditorCode = (code) => {
            const editor = getEditor();
            if (!editor) return;
            const model = editor.getModel();
            editor.pushUndoStop();
            editor.executeEdits('genai', [{ range: model.getFullModelRange(), text: code, forceMoveMarkers: true }]);
            editor.pushUndoStop();
        };

        // The marks of a version: the lines are found again from `before` when the editor
        // shows the sprite (watchMarks), so the student's edits meanwhile move them along.
        const markOf = (snap) => ({
            target: snap.target,
            name: snap.name,
            changes: [],
            before: snap.before,
            lines: countChanges(snap.before, snap.after),
        });

        // Only the sprite check let through is put in (check leaves the others out). In the
        // editor the blocks follow it as for the student's own typing; a sprite the student
        // moved away from meanwhile (#1426) gets it in its blocks, as switchSides does.
        const apply = async (parts) => {
            const part = parts.find((p) => p.target && vm.runtime.targets.includes(p.target));
            if (!part) return { snapshots: [], marks: [] };
            const snap = {
                target: part.target,
                name: part.name,
                before: codeOf(part.target),
                after: part.code,
                ...(isDncl() ? { dncl: true } : {}),
            };
            if (part.target === editing()) {
                replaceEditorCode(part.code);
            } else {
                const converter = await toBlocksFrom(snap, part.code);
                if (!converter.result) return { snapshots: [], marks: [] };
                await converter.apply();
            }
            const snapshots = [snap];
            return { snapshots, marks: snapshots.map(markOf) };
        };

        // A sprite not in the editor is read from and put into its blocks, in the language of
        // its versions (DNCL ones go through Ruby).
        // The Japanese tab keeps the scripts in the written order (issue #2550), as the editor does.
        const blocksCode = (snap) =>
            snap.dncl
                ? rubyToDncl(toCode(snap.target, { keepScriptOrder: true }), snap.target).dncl
                : toCode(snap.target);
        const toBlocksFrom = (snap, code) => {
            if (!snap.dncl) return toBlocks(snap.target, code);
            const { ruby } = dnclToRuby(code);
            return ruby === null ? Promise.resolve({ result: false }) : toBlocks(snap.target, ruby);
        };

        // The sprite in the editor switches in the editor (Ctrl+Z takes it back). One the
        // student moved away from meanwhile switches in its blocks, so its two versions are
        // not lost; one that cannot become blocks stays as it is. A deleted sprite drops out.
        const switchSides = async (snapshots, toAfter) => {
            const live = liveSnapshots(snapshots, vm.runtime.targets);
            const inEditor = (snap) => snap.target === editing();
            const next = switchSnapshots(
                live,
                toAfter,
                live.map((snap) => (inEditor(snap) ? editorCode() : blocksCode(snap))),
            );
            for (const snap of next) {
                const code = toAfter ? snap.after : snap.before;
                if (inEditor(snap)) {
                    replaceEditorCode(code);
                } else {
                    const converter = await toBlocksFrom(snap, code || '');
                    if (converter.result) await converter.apply();
                }
            }
            return { snapshots: next, marks: next.map(markOf) };
        };

        // Mark the lines added or changed while the editor shows the sprite of a mark, again
        // each time it shows another sprite (the lines are found again then). The student's
        // own typing moves the marks along with the lines. When the same sprite's code is
        // replaced as a whole (the auto-correction, Ctrl+Z), only the lines marked just
        // before keep their marks, so what the student typed meanwhile stays unmarked.
        // The switch to another sprite is also told by the Ruby tab (onEditorTargetChange): the
        // editor gets no new value for a sprite with the same code (a duplicate, #1410), so no
        // edit tells it. A sprite with marks is marked then only when the editor already shows
        // its code; else the marks wait for the new value (the edit above), and the sprite
        // waited for is not compared again until it is painted.
        const watchMarks = (marks) => {
            const editor = getEditor();
            if (!editor || !editor.createDecorationsCollection) return () => {};
            const collection = editor.createDecorationsCollection([]);
            let painted = null;
            let waited = null;
            let length = 0;
            let text = '';
            let marked = [];
            const paint = (keep) => {
                painted = editing();
                waited = null;
                const mark = marks.find((m) => m.target === painted);
                const lines = mark ? markedLines(diffLines(mark.before, editorCode())) : [];
                collection.set(lineDecorations(keep ? lines.filter(({ line }) => keep.has(line)) : lines));
            };
            const lengthNow = () => {
                const model = editor.getModel();
                return model && model.getValueLength ? model.getValueLength() : editorCode().length;
            };
            // What a replacement as a whole is compared with: the editor drops the marks then.
            const remember = () => {
                length = lengthNow();
                text = editorCode();
                marked = collection.getRanges ? collection.getRanges().map((range) => range.startLineNumber) : [];
            };
            paint();
            remember();
            const listener = editor.onDidChangeModelContent((event) => {
                if (editing() !== painted) paint();
                else if (replacesAll(event, length)) paint(carriedLines(text, editorCode(), marked));
                remember();
            });
            const onSwitch = () => {
                const target = editing();
                if (target === painted || target === waited) return;
                const mark = marks.find((m) => m.target === target);
                if (!mark || editorCode() === blocksCode({ target, dncl: isDncl() })) {
                    paint();
                } else {
                    collection.set([]);
                    waited = target;
                }
                remember();
            };
            const unlisten = onEditorTargetChange(onSwitch);
            return () => {
                listener.dispose();
                unlisten();
                collection.clear();
            };
        };

        // Monaco's inline diff of the code in the editor and the answer, before it goes in.
        const mountDiff = (element, part) => {
            const monaco = getMonaco();
            if (!monaco || !element) return () => {};
            const language = isDncl() ? 'dncl' : 'smalruby';
            const original = monaco.editor.createModel(part.before || '', language);
            const modified = monaco.editor.createModel(part.code || '', language);
            const diff = monaco.editor.createDiffEditor(element, {
                renderSideBySide: false,
                readOnly: true,
                originalEditable: false,
                automaticLayout: true,
                scrollBeyondLastLine: false,
                minimap: { enabled: false },
                renderOverviewRuler: false,
                lineNumbersMinChars: 2,
                folding: false,
                fontSize: 12,
                renderIndicators: true,
                // Same lines as the counts (genai-line-diff.js): a line indented anew is changed.
                ignoreTrimWhitespace: false,
            });
            diff.setModel({ original, modified });
            return () => {
                diff.dispose();
                original.dispose();
                modified.dispose();
            };
        };

        return {
            // Read when the panel renders: the mode may change while the panel is mounted.
            get problemKinds() {
                return isDncl() ? DNCL_TAB_KINDS : RUBY_TAB_KINDS;
            },
            get language() {
                return isDncl() ? 'dncl' : 'ruby';
            },
            rewritePrompt: (params) => (isDncl() ? buildDnclRewritePrompt(params) : buildRewritePrompt(params)),
            puts: 'code',
            programs,
            editingName,
            buildPrompt,
            initialTrouble,
            takeoverState: () => takeoverStateOf(vm),
            takeoverMessage,
            takeoverScope,
            check,
            apply,
            switchSides,
            watchMarks,
            mountDiff,
            showBlocks: () => Promise.resolve(),
            measureArea: measureEditorArea,
        };
    };
