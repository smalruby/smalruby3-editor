// === Smalruby: This file is Smalruby-specific (return values kept before they change, issue #5344) ===
import {
    beginLoopBodyOf,
    caseInfoOf,
    caseSubjectStatementOf,
    isCaseSubjectCall,
    isLoopConditionCall,
    KEPT_NAME_PATTERN,
    nextWhenOf,
    statementsBefore,
} from './scrub.js';

/**
 * The value of a method block (`@x.upcase`) that is read away from it is written as the call again. When what the
 * call reads can change between them, the call would give another value: the value is kept in a variable in the line
 * of the method block (`@_ret1 = ...`), and read from it. Which ones are kept is decided before the
 * code of a target is made, as the line of the method block is written before the blocks that read its value.
 */

export const METHOD_OPCODES = ['smalrubyRuby_stringMethod', 'smalrubyRuby_arrayMethod', 'smalrubyRuby_hashMethod'];
const SET_LIST_OPCODE = 'smalrubyRuby_setListToReturnValue';
const READER_OPCODES = ['smalrubyRuby_returnValue', 'smalrubyRuby_returnValueTruthy', SET_LIST_OPCODE];
const SCALAR_TYPE = '';
const LIST_TYPE = 'list';

// The blocks that run their body more than one time
const LOOP_PATTERN = /^(?:control_(?:forever|repeat|repeat_until|while|for_each)|smalrubyRuby_\w+MethodWithBlock)$/;
const LOOP_WITH_PARAMS_PATTERN = /^smalrubyRuby_\w+MethodWithBlock$/;
// The blocks that end in the same step: no other script runs in them. The blocks of the extensions are not here.
const INSTANT_PATTERN =
    /^(?:(?:data|motion|looks|sound|sensing|pen|procedures|operator|argument)_|event_broadcast$|control_(?:if|if_else|stop|create_clone_of|delete_this_clone)$|smalrubyRuby_(?:(?:string|array|hash)Method|setListToReturnValue|returnValue|returnValueTruthy|blockParam)$)/;
const WAITING_PATTERN =
    /^(?:motion_glide\w*|looks_(?:say|think)forsecs|looks_switchbackdroptoandwait|sound_playuntildone|sensing_askandwait)$/;
const SET_VARIABLE_PATTERN = /^data_(?:setvariableto|changevariableby)$/;
const SET_LIST_PATTERN = /^data_(?:addtolist|deleteoflist|deletealloflist|insertatlist|replaceitemoflist)$/;
// The reporters that only the blocks of the same category (or another script) change
const CATEGORY_PATTERN = /^(motion|looks|sound)_/;
const CONSTANT_PATTERN = /^(?:text$|note$|math_|colour_|matrix$|argument_reporter_)|_menu$/;

// What a call reads, besides the variables and the lists (by their ids)
const CHANGES_BY_ITSELF = '(itself)';
const BLOCK_PARAM = '(block parameter)';
const ANSWER = '(answer)';

const fieldValueOf = (block, name) => String((block.fields && block.fields[name] && block.fields[name].value) || '');
const isBang = (methodBlock) => fieldValueOf(methodBlock, 'METHOD').endsWith('!');

/**
 * The method block whose value a block reads: the nearest one of the statements that run before it. A
 * method block in a C block before it, or after it in a loop, is not looked at.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - A block that reads the return value.
 * @returns {?object} The method block, or null when there is none: there is no value yet.
 */
export const methodBlockBefore = (Generator, block) => {
    for (const statement of statementsBefore(Generator, block)) {
        if (METHOD_OPCODES.includes(statement.opcode)) return statement;
    }
    return null;
};

/**
 * The name of the variable or the list that `reverse!` and others change. The converter puts it in a field.
 * A block put from the palette has it in a text, as it had the receiver of `reverse` (issue #5343).
 * @param {function(string): ?object} getBlock - Gives a block by its id.
 * @param {object} methodBlock - The method block.
 * @returns {?string} The name, or null when a block is in the receiver: the VM takes its value as the name.
 */
export const changedNameOf = (getBlock, methodBlock) => {
    const input = methodBlock.inputs && methodBlock.inputs.RECEIVER;
    if (!input) return fieldValueOf(methodBlock, 'RECEIVER');
    const receiver = getBlock(input.block);
    if (!receiver) return '';
    if (!receiver.shadow && receiver.opcode !== 'text') return null;
    const [field] = Object.values(receiver.fields || {});
    return field ? String(field.value) : '';
};

/**
 * Register the methods about the kept return values on the RubyGenerator.
 * @param {object} Generator - The RubyGenerator.
 * @returns {object} same as param.
 */
export default function (Generator) {
    const stageOf = (target) => target.runtime?.getTargetForStage?.() || null;
    const targetsOf = (target) => [
        ...new Set([target, stageOf(target), ...(target.runtime?.targets || [])].filter(Boolean)),
    ];
    const getterOf = (target) => (id) => (id && target.blocks._blocks[id]) || null;

    // The VM looks for a name in the sprite, then in the stage
    const idOfName = (target, name, type) => {
        for (const owner of [target, stageOf(target)]) {
            const found = Object.values(owner?.variables || {}).find((v) => v.name === name && v.type === type);
            if (found) return found.id;
        }
        return null;
    };
    const idOfField = (target, block, name) => {
        const field = block.fields && block.fields[name];
        if (!field) return null;
        const type = name === 'LIST' ? LIST_TYPE : SCALAR_TYPE;
        return field.id || idOfName(target, String(field.value), type);
    };
    const idOfBang = (target, methodBlock) => {
        const name = changedNameOf(getterOf(target), methodBlock);
        const type = methodBlock.opcode === 'smalrubyRuby_arrayMethod' ? LIST_TYPE : SCALAR_TYPE;
        return name === null ? null : idOfName(target, name, type);
    };

    /**
     * What some statements can change when they run, with their bodies and the methods of the program they call.
     * @param {object} target - The target that has the blocks.
     * @param {Array<object>} statements - The statements, without those after them.
     * @returns {object} `ids` of the variables and the lists, `categories` of the blocks, `all` when any variable
     *     can be changed, `asks` and `runsLoop`, and `waits` when another script can run.
     */
    const effectsOf = (target, statements) => {
        const getBlock = getterOf(target);
        const effects = { ids: new Set(), categories: new Set(), all: false, asks: false, runsLoop: false };
        effects.waits = false;
        const called = new Set();
        const visitChain = (id) => {
            for (let block = getBlock(id); block; block = getBlock(block.next)) visit(block);
        };
        const addId = (id) => id && effects.ids.add(id);
        const visit = (block) => {
            const { opcode } = block;
            if (SET_VARIABLE_PATTERN.test(opcode)) {
                addId(idOfField(target, block, 'VARIABLE'));
            } else if (SET_LIST_PATTERN.test(opcode)) {
                addId(idOfField(target, block, 'LIST'));
            } else if (opcode === SET_LIST_OPCODE) {
                addId(idOfName(target, fieldValueOf(block, 'LIST_NAME'), LIST_TYPE));
            } else if (METHOD_OPCODES.includes(opcode) && isBang(block)) {
                if (changedNameOf(getBlock, block) === null) effects.all = true;
                addId(idOfBang(target, block));
            } else if (opcode === 'procedures_call') {
                const proccode = block.mutation && block.mutation.proccode;
                if (!called.has(proccode)) {
                    called.add(proccode);
                    const definition = Object.values(target.blocks._blocks).find((b) => {
                        if (b.opcode !== 'procedures_definition') return false;
                        const prototype = getBlock(b.inputs.custom_block && b.inputs.custom_block.block);
                        return Boolean(prototype && prototype.mutation && prototype.mutation.proccode === proccode);
                    });
                    if (definition) visitChain(definition.next);
                }
            }
            if (opcode === 'sensing_askandwait') effects.asks = true;
            if (LOOP_WITH_PARAMS_PATTERN.test(opcode)) effects.runsLoop = true;
            const category = opcode.match(CATEGORY_PATTERN);
            if (category && !/^looks_(?:say|think)/.test(opcode)) effects.categories.add(category[1]);
            if (!INSTANT_PATTERN.test(opcode) || WAITING_PATTERN.test(opcode)) effects.waits = true;
            if (!INSTANT_PATTERN.test(opcode) && !/^(?:control|event|smalrubyRuby)_/.test(opcode)) {
                // A block of an extension can have the name of a variable or a list to put its result in
                const parts = [block, ...Object.values(block.inputs || {}).map((input) => getBlock(input.block))];
                parts.filter(Boolean).forEach((part) => {
                    Object.values(part.fields || {}).forEach((field) => {
                        addId(field.id);
                        [SCALAR_TYPE, LIST_TYPE].forEach((type) =>
                            addId(idOfName(target, String(field.value), type)),
                        );
                    });
                });
            }
            Object.entries(block.inputs || {}).forEach(([name, input]) => {
                if (name.startsWith('SUBSTACK')) visitChain(input.block);
            });
        };
        statements.forEach(visit);
        return effects;
    };

    const topOf = (block) => {
        let top = block;
        while (top.parent && Generator.getBlock(top.parent)) top = Generator.getBlock(top.parent);
        return top;
    };

    /**
     * Whether a script that can run at the same time as the script of a block changes a variable or a list. The
     * script itself does not, unless it can run two times at once: a method, or that of a clone.
     * @param {object} block - The block.
     * @param {string} id - The id of the variable or the list.
     * @returns {boolean} True if one does.
     */
    const isChangedByOthers = (block, id) => {
        const target = Generator.currentTarget;
        const ownTop = topOf(block);
        const isForAll = !Object.prototype.hasOwnProperty.call(target.variables, id) || target.isStage;
        const seen = new Set();
        const targets = (isForAll ? targetsOf(target) : [target]).filter((one) => {
            // The clones have the blocks of their sprite, and so does a target with only some of its scripts
            // (dncl-code-tab-problems.js)
            const blocks = one.blocks && one.blocks._blocks;
            if (!blocks || seen.has(blocks)) return false;
            seen.add(blocks);
            return true;
        });
        const hasClones = targets.some((one) =>
            Object.values(one.blocks._blocks).some((b) => b.opcode === 'control_create_clone_of'),
        );
        const runsTwice = ownTop.opcode === 'procedures_definition' || (isForAll && hasClones);
        return targets.some((one) =>
            Object.values(one.blocks._blocks).some((top) => {
                if (!top.topLevel || (top === ownTop && !runsTwice)) return false;
                const statements = [];
                for (let b = top; b; b = getterOf(one)(b.next)) statements.push(b);
                const effects = effectsOf(one, statements);
                return effects.all || effects.ids.has(id);
            }),
        );
    };

    /**
     * What the call of a method block reads, through the return values in it that are not kept.
     * @param {object} methodBlock - The method block.
     * @returns {Set<string>} The ids of the variables and the lists, the categories and the other things.
     */
    const readsOf = (methodBlock) => {
        const target = Generator.currentTarget;
        const reads = new Set();
        const readInputs = (block) => Object.values(block.inputs || {}).forEach((input) => read(input.block));
        const readMethod = (block) => {
            // The value of `reverse!` is written as the variable that it changes
            if (isBang(block)) {
                const id = idOfBang(target, block);
                if (id) reads.add(id);
            } else {
                readInputs(block);
            }
        };
        const read = (id) => {
            const block = Generator.getBlock(id);
            if (!block || block.shadow || CONSTANT_PATTERN.test(block.opcode)) return;
            const { opcode } = block;
            const category = opcode.match(CATEGORY_PATTERN);
            if (READER_OPCODES.includes(opcode)) {
                const source = methodBlockBefore(Generator, block);
                if (source && !Generator.keptReturnNames_.has(source.id)) readMethod(source);
            } else if (opcode === 'data_variable') {
                // The value of a method of the program is written as the call of the method, and so is a value of
                // the subject of a `case` that the converter saves in a variable
                const isCall = Generator.findRubyMarker(block, '@ruby:return:') !== null;
                const saved = isCall ? null : caseSubjectStatementOf(Generator, block);
                if (saved) readInputs(saved);
                else reads.add(isCall ? CHANGES_BY_ITSELF : idOfField(target, block, 'VARIABLE'));
            } else if (opcode.startsWith('data_')) {
                reads.add(idOfField(target, block, 'LIST'));
                readInputs(block);
            } else if (opcode.startsWith('operator_') && opcode !== 'operator_random') {
                readInputs(block);
            } else if (opcode === 'smalrubyRuby_blockParam') {
                reads.add(BLOCK_PARAM);
            } else if (opcode === 'sensing_answer') {
                reads.add(ANSWER);
            } else {
                reads.add(category ? category[1] : CHANGES_BY_ITSELF);
            }
        };
        readMethod(methodBlock);
        return reads;
    };

    /**
     * Whether a statement is before another one in the same line of Ruby (`@a = [1, "ab".reverse]`).
     * @param {object} statement - The statement.
     * @param {object} block - The other one.
     * @returns {boolean} True if it is.
     */
    const isInLineOf = (statement, block) => {
        for (let head = statement; head; ) {
            const markers = Generator.getRubyMarkers(head);
            if (markers.includes('@ruby:literal:array')) return true;
            if (
                markers.some((marker) => /^@ruby:(?:(?:array|hash):literal:\d+|hash:set:(?:sym|str))$/.test(marker))
            ) {
                const blocks = Generator.blocksOfListLiteral(head, markers);
                return Boolean(blocks) && blocks.some((one) => one.id === block.id);
            }
            if (!/^data_(?:addtolist|deleteoflist|deletealloflist)$/.test(head.opcode)) return false;
            const parent = Generator.getBlock(head.parent);
            head = parent && parent.next === head.id ? parent : null;
        }
        return false;
    };

    Generator.isInLineOf = isInLineOf;

    const bodyOf = (loop) => {
        const statements = [];
        const input = loop.inputs && loop.inputs.SUBSTACK;
        for (let b = input && Generator.getBlock(input.block); b; b = Generator.getBlock(b.next)) statements.push(b);
        return statements;
    };

    const readsVariable = (block, id) =>
        Boolean(block) &&
        ((block.opcode === 'data_variable' && Generator.getFieldId(block, 'VARIABLE') === id) ||
            Object.values(block.inputs || {}).some((input) => readsVariable(Generator.getBlock(input.block), id)));

    // The method blocks of the condition are put again at the end of the body: those in the line of the condition
    // are marked, and those kept in a variable that the condition reads are lines of the body (issue #5351)
    const callsConditionAgain = (block) => {
        if (!/^control_(?:repeat_until|while)$/.test(block.opcode)) return false;
        const condition = block.inputs.CONDITION && Generator.getBlock(block.inputs.CONDITION.block);
        return bodyOf(block).some((b, i, body) => {
            if (!METHOD_OPCODES.includes(b.opcode)) return false;
            if (isLoopConditionCall(Generator.getCommentText(b))) return true;
            const next = body[i + 1];
            return (
                Boolean(next) &&
                next.opcode === 'data_setvariableto' &&
                KEPT_NAME_PATTERN.test(Generator.getFieldValue(next, 'VARIABLE') || '') &&
                readsVariable(condition, Generator.getFieldId(next, 'VARIABLE'))
            );
        });
    };

    /**
     * Whether a block reads the value of a method of the subject of a `case` as a part of that subject. The subject is
     * written one time, in the line of the `case`, but the blocks read it in each `when`.
     * @param {object} reader - The block that reads the value.
     * @param {object} methodBlock - The method block (see `isCaseSubjectCall`).
     * @returns {boolean} True if it does.
     */
    const isInSubjectOfCase = (reader, methodBlock) => {
        // The statement that has the block, and the block in its input
        let statement = reader;
        const path = [];
        while (Generator.isConnectedValue(statement)) {
            path.push(statement.id);
            statement = Generator.getBlock(statement.parent);
        }
        if (isCaseSubjectCall(Generator, statement)) return true;
        const id = Generator.rubyMarkerValue(methodBlock, '@ruby:case_subject_call:');
        let block = Generator.getBlock(methodBlock.next);
        while (block && caseInfoOf(Generator, block)?.id !== id) block = Generator.getBlock(block.next);
        const caseInfo = block && caseInfoOf(Generator, block);
        for (let when = caseInfo && { block, info: caseInfo }; when; ) {
            if (when.block.id === statement.id) {
                return path.includes(when.info.condBlock.inputs.OPERAND1?.block);
            }
            when = nextWhenOf(Generator, when.block, caseInfo);
        }
        return false;
    };

    /**
     * What runs after a method block until a block reads its value.
     * @param {object} reader - The block that reads the value.
     * @param {object} methodBlock - The method block.
     * @returns {?object} `statements`, `inLoop` when the reader is in a loop that the method block is not in, and
     *     `isNext` when the line that reads the value is the next one. Null when the value is that of a call at
     *     the end of the body of a loop: the block is in the condition of the loop, or after it.
     */
    const pathTo = (reader, methodBlock) => {
        const statements = [];
        let inLoop = false;
        let isNext = true;
        let holder = null;
        for (let child = reader; ; ) {
            const parent = Generator.getBlock(child.parent);
            if (!parent) return null;
            if (parent.next === child.id) {
                holder = holder || child;
                if (parent.id === methodBlock.id) return { statements, inLoop, isNext };
                if (callsConditionAgain(parent)) return null;
                if (!isInLineOf(parent, holder)) {
                    statements.push(parent);
                    isNext = false;
                }
            } else {
                const isInBody = Object.entries(parent.inputs || {}).some(
                    ([name, input]) => name.startsWith('SUBSTACK') && input.block === child.id,
                );
                // The condition is read again after the body
                const isInCondition = !isInBody && /^control_(?:repeat_until|while)$/.test(parent.opcode);
                if (isInCondition && callsConditionAgain(parent)) return null;
                if (isInBody) isNext = false;
                if (isInBody) holder = holder || child;
                if ((isInBody && LOOP_PATTERN.test(parent.opcode)) || isInCondition) {
                    statements.push(...bodyOf(parent));
                    inLoop = true;
                }
            }
            child = parent;
        }
    };

    const canChange = (reader, methodBlock, path, isReadAgain) => {
        const reads = readsOf(methodBlock);
        if (reads.size === 0) return false;
        // Two calls in one line would give two random numbers
        if (reads.has(CHANGES_BY_ITSELF) && (!path.isNext || isReadAgain)) return true;
        const effects = effectsOf(Generator.currentTarget, path.statements);
        const waits = effects.waits || path.inLoop;
        return [...reads].some((one) => {
            switch (one) {
                case CHANGES_BY_ITSELF:
                    return waits;
                case BLOCK_PARAM:
                    return effects.runsLoop || path.inLoop;
                case ANSWER:
                    return effects.asks || waits;
                case 'motion':
                case 'looks':
                case 'sound':
                    return effects.categories.has(one) || waits;
                default:
                    return effects.all || effects.ids.has(one) || (waits && isChangedByOthers(reader, one));
            }
        });
    };

    /**
     * A name `@_ret<number>` that no variable has, as the converter makes for a value to keep. A variable of the
     * stage is for all sprites, so the names of the variables of the sprites are not used for it either.
     * @returns {string} The name in Ruby.
     */
    Generator.unusedReturnName = function () {
        const target = this.currentTarget;
        const owners = target.isStage ? targetsOf(target) : [target, stageOf(target)];
        const names = new Set(
            owners.filter(Boolean).flatMap((one) => Object.values(one.variables || {}).map((v) => v.name)),
        );
        const given = new Set(this.keptReturnNames_?.values());
        for (let number = 1; ; number++) {
            const name = this.makeVariableName(target.isStage, `_ret${number}`);
            if (!names.has(`_ret${number}`) && !given.has(name)) return name;
        }
    };

    /**
     * The method blocks of the body of `begin ... end while cond`, which is there two times: before the loop, and in
     * it. Only the one in the loop is written, but a block after the loop reads the value of the one before it.
     * @param {Array<object>} blocks - The blocks of the target.
     * @returns {Map<string, Array<string>>} The ids of the same method blocks, by the id of each of them.
     */
    const sameMethodBlocksOf = (blocks) => {
        const same = new Map();
        const add = (id, other) => same.set(id, [...(same.get(id) || []), other]);
        blocks.forEach((loop) => {
            const { copy, body } = beginLoopBodyOf(Generator, loop) || { copy: [] };
            copy.forEach((block, i) => {
                if (!METHOD_OPCODES.includes(block.opcode)) return;
                add(block.id, body[i].id);
                add(body[i].id, block.id);
            });
        });
        return same;
    };

    /**
     * Decide which return values of the current target are kept, before its code is made.
     */
    Generator.keepReturnValues = function () {
        // By the id of the method block. `keepCallValues` puts those of the calls here too
        this.keptReturnNames_ = new Map();
        // The blocks of the subjects of the `case`s in lines of their own (see `isSubjectCallInLine`)
        this.subjectCallsInLines_ = new Set();
        const target = this.currentTarget;
        const blocks = target?.blocks?._blocks || {};
        if (!Object.values(blocks).some((block) => READER_OPCODES.includes(block.opcode))) return;

        const readers = [];
        const calledAgain = new Set();
        const alreadyRead = new Set();
        const sameMethodBlocks = sameMethodBlocksOf(Object.values(blocks));
        const keep = (id, name, isSubject) => {
            if (this.keptReturnNames_.has(id)) return;
            this.keptReturnNames_.set(id, name);
            if (isSubject) this.subjectCallsInLines_.add(id);
            (sameMethodBlocks.get(id) || []).forEach((other) => keep(other, name, isSubject));
        };
        const decide = (reader) => {
            const methodBlock = methodBlockBefore(this, reader);
            if (!methodBlock || this.keptReturnNames_.has(methodBlock.id)) return;
            // A loop reads its value in the condition: a value kept before the loop would never change
            if (calledAgain.has(methodBlock.id)) return;
            // The subject of a `case` is written in the line of the `case`. Only a value that is read in another
            // place too is kept (issue #5358)
            const isSubject = isCaseSubjectCall(this, methodBlock);
            if (isSubject && isInSubjectOfCase(reader, methodBlock)) {
                alreadyRead.add(methodBlock.id);
                return;
            }
            // The calls of the condition of a loop at the end of its body are not written
            if (isLoopConditionCall(this.getCommentText(methodBlock))) return;
            // The block does nothing when its list or its variable is not there
            if (
                reader.opcode === SET_LIST_OPCODE &&
                !idOfName(target, fieldValueOf(reader, 'LIST_NAME'), LIST_TYPE)
            ) {
                return;
            }
            if (isBang(methodBlock) && !idOfBang(target, methodBlock)) return;
            const isReadAgain = alreadyRead.has(methodBlock.id);
            alreadyRead.add(methodBlock.id);
            if (canChange(reader, methodBlock, pathTo(reader, methodBlock), isReadAgain)) {
                keep(methodBlock.id, this.unusedReturnName(), isSubject);
            }
        };
        // In the order of the lines
        const visit = (id) => {
            for (let block = this.getBlock(id); block; block = this.getBlock(block.next)) {
                const inputs = Object.entries(block.inputs || {});
                inputs.filter(([name]) => !name.startsWith('SUBSTACK')).forEach(([, input]) => visit(input.block));
                if (READER_OPCODES.includes(block.opcode)) readers.push(block);
                inputs.filter(([name]) => name.startsWith('SUBSTACK')).forEach(([, input]) => visit(input.block));
            }
        };
        target.blocks.getScripts().forEach(visit);
        readers.forEach((reader) => {
            const methodBlock = methodBlockBefore(this, reader);
            if (methodBlock && !pathTo(reader, methodBlock)) calledAgain.add(methodBlock.id);
        });
        readers.forEach(decide);
    };

    /**
     * The variable that keeps the value of a method block, or of a call of a method of the program (kept-call-values.js).
     * @param {object} methodBlock - The method block, or the procedures_call block.
     * @returns {?string} Its name in Ruby, or null when the value is not kept.
     */
    Generator.keptReturnNameOf = function (methodBlock) {
        return this.keptReturnNames_?.get(methodBlock.id) || null;
    };

    return Generator;
}
