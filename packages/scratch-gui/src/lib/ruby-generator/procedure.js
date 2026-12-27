import { rubyMethodNameOfProccode } from '../ruby-method-name';

/**
 * Whether a custom block runs without screen refresh. A project made in the block editor keeps
 * the `warp` of the prototype as a string (`"true"`); a loaded project may keep a boolean.
 * @param {object} customBlock - The procedures_prototype block.
 * @returns {boolean} true when it runs without screen refresh.
 */
const isWarp = (customBlock) => {
    const warp = customBlock && customBlock.mutation && customBlock.mutation.warp;
    return warp === true || warp === 'true';
};

/**
 * Define Ruby code generator for Procedures Blocks
 * @param {RubyGenerator} Generator The RubyGenerator
 * @returns {RubyGenerator} same as param.
 */
export default function (Generator) {
    // Helper function to convert argument names to snake_case lowercase. A name that starts with
    // `_` and a capital letter keeps its case: it is how the Japanese mode writes a parameter in
    // capitals (`関数 goukei(Data):` is `def goukei(_Data)`, ja-notation), and it comes back (issue #2663).
    const toSnakeCaseLowercase = function (name) {
        // Replace any sequence of characters that are neither letters, digits nor underscores
        // with underscore. Letters include non-ASCII ones such as Japanese (issue #2611).
        const escaped = name.replace(/[^\p{L}\p{N}_]+/gu, '_');
        if (/^_[A-Z]/.test(escaped)) return escaped;
        return (
            escaped
                // Convert camelCase to snake_case: insert underscore before uppercase letters
                .replace(/([a-z])([A-Z])/g, '$1_$2')
                // Convert to lowercase
                .toLowerCase()
        );
    };

    // `@ruby:super` / `@ruby:super:forwarding`, and the return key when its value is used (issue #1568).
    const SUPER_COMMENT_PATTERN = /^(@ruby:super(?::forwarding)?)(?:,@ruby:return:(\S+))?$/;

    /**
     * Generate super call code from a procedures_call block with super comment.
     * @param {object} block - The procedures_call block
     * @param {string} superComment - `@ruby`:super or `@ruby`:super:forwarding
     * @returns {string} The super call code (without trailing newline)
     */
    const generateSuperCall = function (block, superComment) {
        if (superComment === '@ruby:super:forwarding') {
            return 'super';
        }
        // SuperNode: output 'super(args)'
        const args = [];
        const paramNamesIdsAndDefaults = Generator.currentTarget.blocks.getProcedureParamNamesIdsAndDefaults(
            block.mutation.proccode,
        );
        const ids = paramNamesIdsAndDefaults[1];
        const defaults = paramNamesIdsAndDefaults[2];
        for (let i = 0; i < ids.length; i++) {
            let value;
            if (block.inputs[ids[i]]) {
                value = Generator.valueToCode(block, ids[i], Generator.ORDER_NONE);
            } else {
                value = defaults[i];
            }
            args.push(Generator.nosToCode(value));
        }
        const argsString = args.length > 0 ? `(${args.join(', ')})` : '';
        return `super${argsString}`;
    };

    /**
     * Generate method header with a specific name (for renamed module methods with super_of).
     * @param {object} defBlock - The procedures_definition block
     * @param {object} customBlock - The procedures_prototype block
     * @param {string} originalName - The original method name to use
     * @returns {string} The method header code
     */
    const blockToMethodWithName = function (defBlock, customBlock, originalName) {
        const args = [];
        const paramNamesIdsAndDefaults = Generator.currentTarget.blocks.getProcedureParamNamesIdsAndDefaults(
            customBlock.mutation.proccode,
        );
        for (let i = 0; i < paramNamesIdsAndDefaults[0].length; i++) {
            let paramName = Generator.escapeVariableName(paramNamesIdsAndDefaults[0][i]);
            paramName = toSnakeCaseLowercase(paramName);
            args.push(paramName);
        }
        const argsString = args.length > 0 ? `(${args.join(', ')})` : '';
        if (Generator.version.toString() === '2') {
            return `def ${originalName}${argsString}\n`;
        }
        return `def self.${originalName}${argsString}\n`;
    };

    Generator.procedures_definition = function (block) {
        // Check for @ruby:module_source:ModuleName comment
        // Extended format: @ruby:module_source:Mod:super_of:originalName
        const moduleSource = Generator.rubyMarkerValue(block, '@ruby:module_source:');

        // Check for super_of: extract original method name for renamed module methods
        let superOfOriginalName = null;
        if (moduleSource !== null) {
            const superOfMatch = moduleSource.match(/^(.+):super_of:(.+)$/);
            if (superOfMatch) {
                superOfOriginalName = superOfMatch[2];
            }
        }

        const customBlock = Generator.getInputTargetBlock(block, 'custom_block');

        // Save and temporarily clear block.next to prevent scrub_ from processing it
        const savedNext = block.next;
        block.next = null;

        // Generate method header (def self.method_name(args))
        // If this is a renamed module method (super_of), use the original name
        let code;
        if (superOfOriginalName) {
            code = blockToMethodWithName(block, customBlock, superOfOriginalName);
        } else {
            code = Generator.blockToCode(customBlock);
        }
        // "Run without screen refresh" (issue #2114): `without_screen_refresh def foo`, as `private def foo`.
        if (isWarp(customBlock)) {
            code = `without_screen_refresh ${code}`;
        }

        // Generate method body from the saved next block
        const bodyBlock = Generator.getBlock(savedNext);
        if (bodyBlock) {
            // Find the last block in the chain and mark it
            let lastBlock = bodyBlock;
            while (lastBlock.next) {
                const nextBlock = Generator.getBlock(lastBlock.next);
                if (!nextBlock) break;
                lastBlock = nextBlock;
            }

            // Mark the last block so data_setvariableto knows it's the final expression
            if (Generator.isRubyReturnAssignment(lastBlock)) {
                lastBlock._isLastReturnInProcedure = true;

                // Check if the block before the return assignment is a super call.
                // If so, store the super call in returnCallCache_ so the return
                // assignment's data_variable can retrieve it as the implicit return value.
                let prevBlock = bodyBlock;
                while (prevBlock.next && Generator.getBlock(prevBlock.next) !== lastBlock) {
                    prevBlock = Generator.getBlock(prevBlock.next);
                }
                if (prevBlock !== lastBlock) {
                    const prevComment = Generator.getRubyMarkerText(prevBlock);
                    if (
                        (prevComment === '@ruby:super' || prevComment === '@ruby:super:forwarding') &&
                        Generator.readsCall(lastBlock, rubyMethodNameOfProccode(prevBlock.mutation.proccode))
                    ) {
                        const superCode = generateSuperCall(prevBlock, prevComment);
                        // Set up cache so the return block outputs the super call
                        // The return comment contains the method name
                        const returnComment = Generator.getRubyMarkerText(lastBlock);
                        if (returnComment) {
                            const returnMatch = returnComment.match(/@ruby:return:([^:,\s]+)/);
                            if (returnMatch) {
                                if (!Generator.returnCallCache_) {
                                    Generator.returnCallCache_ = {};
                                }
                                Generator.returnCallCache_[returnMatch[1]] = superCode;
                            }
                        }
                    }
                }
            }

            const bodyCode = Generator.blockToCode(bodyBlock);
            code += Generator.prefixLines(bodyCode, Generator.INDENT);

            // Clean up the flag
            if (lastBlock._isLastReturnInProcedure) {
                delete lastBlock._isLastReturnInProcedure;
            }
        }

        code += 'end\n';

        // Restore block.next to prevent permanent modification of the block object
        // This is critical for subsequent calls to targetToCode
        // Note: We set it to null temporarily to prevent scrub_ from processing it,
        // but we must restore it here to avoid breaking future code generation
        block.next = savedNext;

        // Mark this block so scrub_ knows not to process block.next
        // (we've already manually processed it above)
        block._skipNextInScrub = true;

        // A module method is written in the module, not in the main output: scrub_ puts it there after
        // it adds the comments of the block, so the comments go to the module too
        if (moduleSource !== null) {
            // Extract module name (handle super_of: suffix)
            let moduleName = moduleSource;
            const superOfIdx = moduleName.indexOf(':super_of:');
            if (superOfIdx !== -1) {
                moduleName = moduleName.substring(0, superOfIdx);
            }
            block._moduleNameInScrub = moduleName;
        }

        return code;
    };

    Generator.isRubyReturnAssignment = function (block) {
        if (!block || block.opcode !== 'data_setvariableto') return false;
        const comment = Generator.getRubyMarkerText(block);
        if (comment && comment.startsWith('@ruby:return:')) return true;

        const hasValueInput = block.inputs && block.inputs.VALUE && block.inputs.VALUE.block;
        if (!hasValueInput) {
            const variable = Generator.variableName(Generator.getFieldId(block, 'VARIABLE'));
            let varName = variable;
            if (varName && varName[0] === '@') {
                varName = varName.substring(1);
            }
            if (varName && varName.startsWith('_return_')) {
                return true;
            }
        }
        return false;
    };

    const blockToMethod = function (block, isCall) {
        // A name that starts with a digit or is a reserved word gets `_` in front (issue #2116).
        let methodName = rubyMethodNameOfProccode(block.mutation.proccode);
        if (methodName.length === 0) {
            methodName = 'procedure';
        }
        const args = [];
        const paramNamesIdsAndDefaults = Generator.currentTarget.blocks.getProcedureParamNamesIdsAndDefaults(
            block.mutation.proccode,
        );
        if (isCall) {
            const ids = paramNamesIdsAndDefaults[1];
            const defaults = paramNamesIdsAndDefaults[2];
            for (let i = 0; i < ids.length; i++) {
                let value;
                if (block.inputs[ids[i]]) {
                    value = Generator.valueToCode(block, ids[i], Generator.ORDER_NONE);
                } else {
                    value = defaults[i];
                }
                args.push(Generator.nosToCode(value));
            }
        } else {
            for (let i = 0; i < paramNamesIdsAndDefaults[0].length; i++) {
                // Convert argument name to snake_case lowercase
                let paramName = Generator.escapeVariableName(paramNamesIdsAndDefaults[0][i]);
                paramName = toSnakeCaseLowercase(paramName);
                args.push(paramName);
            }
        }
        const argsString = args.length > 0 ? `(${args.join(', ')})` : '';
        if (isCall) {
            return `${methodName}${argsString}\n`;
        }
        if (Generator.version.toString() === '2') {
            return `def ${methodName}${argsString}\n`;
        }
        return `def self.${methodName}${argsString}\n`;
    };

    Generator.procedures_call = function (block) {
        const comment = Generator.callMarkerTextOf(block);

        // Check if this is a super call AND next block is a return assignment
        // (i.e., super is the last expression in a method with return value)
        const superMatch = comment && comment.match(SUPER_COMMENT_PATTERN);
        if (superMatch && superMatch[2]) {
            // The value of super is used (e.g. `return super + 1`): the read of the return variable
            // takes the call from the cache, as for `return bar + 1` (issue #1568).
            return Generator.keepOrCacheCall(block, superMatch[2], generateSuperCall(block, superMatch[1]));
        }
        if (comment === '@ruby:super' || comment === '@ruby:super:forwarding') {
            const nextBlock = Generator.getBlock(block.next);
            // `super(n)` before another value (`1`) is a line of its own (issue #5363)
            if (
                Generator.isRubyReturnAssignment(nextBlock) &&
                Generator.readsCall(nextBlock, rubyMethodNameOfProccode(block.mutation.proccode))
            ) {
                // Super is the implicit return value — suppress this block's output.
                // The data_setvariableto handler will output the value.
                // Store the super call so data_setvariableto can use it.
                const superCode = generateSuperCall(block, comment);
                if (!Generator.returnCallCache_) {
                    Generator.returnCallCache_ = {};
                }
                // Extract method name from the return assignment comment
                const nextComment = Generator.getRubyMarkerText(nextBlock);
                if (nextComment) {
                    const match = nextComment.match(/@ruby:return:([^:,\s]+)/);
                    if (match) {
                        Generator.returnCallCache_[match[1]] = superCode;
                    }
                }
                return '';
            }
            // Super call as a standalone statement
            return `${generateSuperCall(block, comment)}\n`;
        }

        // Check if this procedures_call has @ruby:return:methodName comment
        if (comment && comment.startsWith('@ruby:return:')) {
            const methodName = comment.replace('@ruby:return:', '');

            const code = blockToMethod(block, true).trim();
            // This call will be integrated by data_variable later, unless a line is between them (issue #5353)
            const line = Generator.keepOrCacheCall(block, methodName, code);
            if (block.isExpression) {
                delete block.isExpression;
                return [code, Generator.ORDER_FUNCTION_CALL];
            }
            return line;
        }

        const nextBlock = Generator.getBlock(block.next);
        if (Generator.isRubyReturnAssignment(nextBlock)) {
            if (block.isExpression) {
                delete block.isExpression;
                return [blockToMethod(block, true).trim(), Generator.ORDER_FUNCTION_CALL];
            }
            // The call whose value the method returns has no marker (issue #5363): the next block writes it. When that
            // block does not read its value (`1`, or changed on the code tab), the call is a line of its own.
            const methodName = rubyMethodNameOfProccode(block.mutation.proccode);
            if (Generator.readsCall(nextBlock, methodName)) {
                return Generator.keepOrCacheCall(block, methodName, blockToMethod(block, true).trim());
            }
        }
        return blockToMethod(block, true);
    };

    Generator.procedures_prototype = function (block) {
        return blockToMethod(block, false);
    };

    Generator.argument_reporter_boolean = function (block) {
        const paramName = toSnakeCaseLowercase(Generator.escapeVariableName(Generator.getFieldValue(block, 'VALUE')));
        return [paramName, Generator.ORDER_ATOMIC];
    };

    Generator.argument_reporter_string_number = function (block) {
        const paramName = toSnakeCaseLowercase(Generator.escapeVariableName(Generator.getFieldValue(block, 'VALUE')));
        return [paramName, Generator.ORDER_ATOMIC];
    };

    return Generator;
}
