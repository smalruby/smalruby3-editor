// === Smalruby: This file is Smalruby-specific (Ruby code generator for List blocks) ===
/**
 * Define Ruby code generator for List Blocks
 * @param {RubyGenerator} Generator The RubyGenerator
 * @returns {RubyGenerator} same as param.
 */
export default function (Generator) {
    const getListName = function (block) {
        const comment = Generator.getRubyMarkerText(block);
        if (comment) {
            const lvarMatch = comment.match(/@ruby:lvar:([^:,\s]+)/);
            if (lvarMatch) {
                return lvarMatch[1];
            }
        }
        return Generator.listName(Generator.getFieldId(block, 'LIST'));
    };

    /**
     * Convert Scratch 1-indexed list index to Ruby 0-indexed array index.
     * For literal numbers, subtracts 1 directly.
     * For expressions, generates "(expr - 1)".
     * Detects operator_add(x, 1) with `@ruby`:array:index_offset comment for round-trip.
     * @param {object} block - The Scratch block containing the index input.
     * @returns {string} The Ruby array index expression.
     */
    const getListIndex = function (block) {
        // Check for operator_add(x, 1) round-trip pattern
        const indexBlockId = block.inputs && block.inputs.INDEX && block.inputs.INDEX.block;
        if (indexBlockId) {
            const indexBlock = Generator.getBlock(indexBlockId);
            if (indexBlock && indexBlock.opcode === 'operator_add') {
                const comment = Generator.getRubyMarkerText(indexBlock);
                if (comment && comment.includes('@ruby:array:index')) {
                    // Use NUM1 directly (the original 0-indexed value)
                    return Generator.valueToCode(indexBlock, 'NUM1', Generator.ORDER_NONE) || 0;
                }
            }
        }

        const index = Generator.valueToCode(block, 'INDEX', Generator.ORDER_NONE) || 1;
        const numIndex = Number(index);
        if (!isNaN(numIndex) && String(numIndex) === String(index)) {
            // Literal number: convert 1-indexed to 0-indexed
            return Math.max(0, numIndex - 1);
        }
        if (Generator.isInfinityCode(index)) return index;
        // Expression: wrap with "- 1"
        return `${index} - 1`;
    };

    const isV2 = () => String(Generator.version) === '2';

    /**
     * Render a list reference respecting the Ruby version.
     * - v1: `list("$name")` (Smalruby3::List wrapper). The v1 converter rejects
     *   plain array syntax `$name[...]`, so list ops must use this wrapper form.
     * - v2: `$name` (plain global/instance array variable; current behavior).
     * @param {string} list - The resolved list name (e.g. "$名前").
     * @returns {string} The list expression as written in source.
     */
    const renderList = function (list) {
        return isV2() ? list : `list(${Generator.quote_(list)})`;
    };

    /**
     * Get the element index respecting the Ruby version.
     * - v1: keep the raw 1-indexed Scratch value (`list("$a")[1]` style).
     * - v2: convert to 0-indexed Ruby array index via getListIndex (`$a[0]`).
     * @param {object} block - The block containing the INDEX input.
     * @returns {(string|number)} The index expression.
     */
    const getVersionedIndex = function (block) {
        if (isV2()) {
            return getListIndex(block);
        }
        return Generator.valueToCode(block, 'INDEX', Generator.ORDER_NONE) || 1;
    };

    /**
     * Get the raw text value from a block's text input.
     * @param {object} block - The block containing the input.
     * @param {string} inputName - The name of the input (e.g. 'ITEM').
     * @returns {string} The raw text value.
     */
    const getTextInputValue = function (block, inputName) {
        const input = block.inputs && block.inputs[inputName];
        if (!input) return '';
        const textBlock = Generator.getBlock(input.block);
        if (!textBlock || !textBlock.fields || !textBlock.fields.TEXT) return '';
        return textBlock.fields.TEXT.value;
    };

    /**
     * Derive the Ruby hash variable name from a keys list name.
     * E.g. '$_hash_a_keys_' -> '$a', '@_hash_a_keys_' -> '@a', '_hash_a_keys_' -> 'a'
     * @param {string} keysListName - The keys list name.
     * @returns {string} The Ruby variable name.
     */
    const getHashVarName = function (keysListName) {
        let prefix = '';
        let name = keysListName;
        if (name[0] === '$') {
            prefix = '$';
            name = name.slice(1);
        } else if (name[0] === '@') {
            prefix = '@';
            name = name.slice(1);
        }
        // Remove _hash_ prefix and _keys_ suffix
        const match = name.match(/^_hash_(.+)_keys_$/);
        if (match) {
            return `${prefix}${match[1]}`;
        }
        return keysListName;
    };

    /**
     * The Ruby name of the hash that a list belongs to, or null when the list is not one of the
     * two lists of a hash. `@h = {a: 1}` is held in `@_hash_h_keys_` and `@_hash_h_values_`, and
     * `@h.keys` / `@h.length` read them: those names must not come back into the Ruby code
     * (`say(@_hash_h_keys_.keys)`, issue #1652). A local hash names itself in the
     * `@ruby:lvar` comment, which `getListName` already reads.
     * @param {string} listName - The list name as `getListName` returns it.
     * @returns {?string} The Ruby name of the hash (`@h`, `$h`, `h`), or null.
     */
    Generator.hashVariableOfList = function (listName) {
        const match = String(listName).match(/^([$@]?)_hash_(.+)_(?:keys|values)_$/);
        return match ? `${match[1]}${match[2]}` : null;
    };

    /**
     * The receiver of a hash method on a list block: the hash for one of the lists of a hash
     * (local or not), or null.
     * @param {object} block - A block with a LIST field.
     * @returns {?string} The Ruby name of the hash, or null.
     */
    Generator.hashVariableOfListBlock = function (block) {
        const comment = Generator.getRubyMarkerText(block);
        const lvarMatch = comment && comment.match(/@ruby:lvar:([^:,\s]+)/);
        const listName = Generator.listName(Generator.getFieldId(block, 'LIST'));
        const hash = Generator.hashVariableOfList(listName);
        if (lvarMatch) {
            // A local hash: its lists have the local's transformed name, not the `_hash_` one.
            return /_hash_.+_(?:keys|values)_/.test(listName) ? lvarMatch[1] : null;
        }
        if (!comment) {
            // A saved project keeps the list read of `h.keys` as a primitive, which loses its
            // `@ruby:lvar`: the lists of a local hash `h` are `__hash_h_keys__<N>_` (issue #2592).
            const localMatch = String(Generator.getFieldValue(block, 'LIST')).match(
                /^__hash_(.+)_(?:keys|values)__(\d+)_$/,
            );
            if (localMatch && Generator.hasLocalVariableComment(localMatch[1], localMatch[2])) {
                return localMatch[1];
            }
        }
        return hash;
    };

    /**
     * The Ruby code of `@h[:a] = value` from its first block (`@ruby:hash:set:sym` / `set:str`).
     * @param {object} block - The first block: it has the values list, and `@ruby:lvar` for a local hash.
     * @param {string} rawKey - The key in the keys list (`:a` for a symbol).
     * @param {object} pushValueBlock - The block that adds the value.
     * @returns {string} The code.
     */
    const hashSetToCode = function (block, rawKey, pushValueBlock) {
        const comment = Generator.getRubyMarkerText(block);
        // Extract variable name: use @ruby:lvar if present, else derive from list name
        const lvarMatch = comment.match(/@ruby:lvar:([^:,\s]+)/);
        const hashVarName = lvarMatch
            ? lvarMatch[1]
            : getHashVarName(getListName(block).replace(/_values_$/, '_keys_'));
        const value = Generator.valueToCode(pushValueBlock, 'ITEM', Generator.ORDER_NONE) || '0';
        const key = comment.includes('@ruby:hash:set:sym')
            ? Generator.symbolToCode(rawKey.slice(1)) // remove leading ":"
            : Generator.quote_(rawKey);
        return `${hashVarName}[${key}] = ${Generator.nosToCode(value)}\n`;
    };

    /**
     * The key that a block of `@h[:a] = value` looks up in the keys list to delete the old pair.
     * @param {object} deleteBlock - The block that deletes the old value.
     * @returns {string} The key, or '' when the block does not look one up.
     */
    const keyOfHashDelete = function (deleteBlock) {
        const index = deleteBlock.inputs && deleteBlock.inputs.INDEX;
        const numBlock = index && Generator.getBlock(index.block);
        return numBlock && numBlock.opcode === 'data_itemnumoflist' ? getTextInputValue(numBlock, 'ITEM') : '';
    };

    Generator.data_addtolist = function (block) {
        // === Smalruby: Start of bare literal suppression ===
        if (block._suppressOutput) {
            return '';
        }
        // === Smalruby: End of bare literal suppression ===
        const comment = Generator.getRubyMarkerText(block);
        if (comment && comment.includes('@ruby:array:literal:element')) {
            // Suppressed: handled by data_deletealloflist array literal pattern
            return '';
        }
        if (
            comment &&
            (comment.includes('@ruby:hash:literal:key:') || comment.includes('@ruby:hash:literal:value'))
        ) {
            // Suppressed: handled by data_deletealloflist hash literal pattern
            return '';
        }
        if (comment && (comment === '@ruby:hash:set:push:key' || comment === '@ruby:hash:set:push:value')) {
            // Suppressed: handled by the first block of the hash set pattern
            return '';
        }
        if (comment && /@ruby:hash:set:(?:sym|str)/.test(comment)) {
            // `@h[:a] = value`: add the value, delete the old value and its key, add the key
            const deleteValueBlock = Generator.getBlock(block.next);
            // Without the blocks after it (taken apart in the block editor), it only adds an item
            if (
                deleteValueBlock &&
                String(Generator.getRubyMarkerText(deleteValueBlock)).includes('@ruby:hash:set:delete:value')
            ) {
                return hashSetToCode(block, keyOfHashDelete(deleteValueBlock), block);
            }
        }

        const item = Generator.valueToCode(block, 'ITEM', Generator.ORDER_NONE) || '0';
        const list = getListName(block);
        return `${renderList(list)}.push(${Generator.nosToCode(item)})\n`;
    };

    Generator.data_deleteoflist = function (block) {
        const comment = Generator.getRubyMarkerText(block);

        // Hash set: `@h[:a] = value`
        if (comment && comment.includes('@ruby:hash:set:')) {
            if (comment.includes('@ruby:hash:set:delete:')) {
                // Suppressed: handled by the first block of the hash set pattern
                return '';
            }

            // The first block in the projects saved before issue #4930: delete the old value and its key,
            // add the key, add the value (3 blocks ahead)
            const deleteKeyBlock = Generator.getBlock(block.next);
            const pushKeyBlock = Generator.getBlock(deleteKeyBlock.next);
            const pushValueBlock = Generator.getBlock(pushKeyBlock.next);
            return hashSetToCode(block, keyOfHashDelete(block), pushValueBlock);
        }

        const list = getListName(block);
        const listExpr = renderList(list);

        // "delete (length of the list) of the list" deletes the last item: `delete_at(-1)` (issue #1840).
        // With `@ruby`:array:delete_at:last, an index of 1 is the old form of the converter: the
        // index is kept only when the user put another one.
        const indexInput = block.inputs && block.inputs.INDEX;
        const indexBlock = indexInput && Generator.getBlock(indexInput.block);
        const isLengthOfTheList =
            !!indexBlock &&
            indexBlock.opcode === 'data_lengthoflist' &&
            Generator.getFieldId(indexBlock, 'LIST') === Generator.getFieldId(block, 'LIST');
        const isOldLast =
            !!comment &&
            comment.includes('@ruby:array:delete_at:last') &&
            !!indexBlock &&
            indexBlock.opcode === 'math_integer' &&
            indexBlock.fields &&
            indexBlock.fields.NUM &&
            String(indexBlock.fields.NUM.value) === '1';
        if (isLengthOfTheList || isOldLast) {
            return `${listExpr}.delete_at(-1)\n`;
        }
        if (comment && comment.includes('@ruby:array:delete_at:random')) {
            return `${listExpr}.delete_at(rand(0...${listExpr}.length))\n`;
        }

        const rawIndex = Generator.valueToCode(block, 'INDEX', Generator.ORDER_NONE) || 1;
        if (rawIndex === 'last') {
            return `${listExpr}.delete_at(-1)\n`;
        }
        if (rawIndex === 'random') {
            return `${listExpr}.delete_at(rand(0...${listExpr}.length))\n`;
        }
        const index = getVersionedIndex(block);
        return `${listExpr}.delete_at(${Generator.nosToCode(index)})\n`;
    };

    Generator.data_deletealloflist = function (block) {
        // === Smalruby: Start of list argument copy ===
        // The copy of an array into the list of a parameter before a call (issue #2665) is the argument of the call
        if (Generator.findRubyMarker(block, '@ruby:list_arg:')) return '';
        // === Smalruby: End of list argument copy ===
        const list = getListName(block);

        const comment = Generator.getRubyMarkerText(block);

        // === Smalruby: Start of bare array literal ===
        if (comment && comment === '@ruby:literal:array') {
            const values = [];
            let nextId = block.next;
            while (nextId) {
                const pushBlock = Generator.getBlock(nextId);
                if (!pushBlock || pushBlock.opcode !== 'data_addtolist') break;
                const value = Generator.valueToCode(pushBlock, 'ITEM', Generator.ORDER_NONE) || '0';
                values.push(Generator.nosToCode(value));
                pushBlock._suppressOutput = true;
                nextId = pushBlock.next;
            }
            return `[${values.join(', ')}]\n`;
        }
        // === Smalruby: End of bare array literal ===

        const arrayLiteralMatch = comment ? comment.match(/@ruby:array:literal:(\d+)/) : null;
        if (arrayLiteralMatch) {
            const count = parseInt(arrayLiteralMatch[1], 10);
            const values = [];
            let nextId = block.next;
            for (let i = 0; i < count; i++) {
                const pushBlock = Generator.getBlock(nextId);
                const value = Generator.valueToCode(pushBlock, 'ITEM', Generator.ORDER_NONE) || '0';
                values.push(Generator.nosToCode(value));
                nextId = pushBlock.next;
            }
            return `${list} = [${values.join(', ')}]\n`;
        }

        if (comment && comment === '@ruby:hash:literal:values') {
            // Suppressed: handled by the keys clear block above
            return '';
        }

        const hashLiteralMatch = comment ? comment.match(/@ruby:hash:literal:(\d+)/) : null;
        if (hashLiteralMatch) {
            const count = parseInt(hashLiteralMatch[1], 10);
            // Skip the next block (clear values list)
            let nextId = block.next;
            const clearValuesBlock = Generator.getBlock(nextId);
            nextId = clearValuesBlock.next;

            // Derive the variable name from the keys list name
            const hashVarName = getHashVarName(list);

            const entries = [];
            for (let i = 0; i < count; i++) {
                // Read key block - get raw text value from ITEM input
                const keyBlock = Generator.getBlock(nextId);
                const keyComment = Generator.getRubyMarkerText(keyBlock);
                const rawKey = getTextInputValue(keyBlock, 'ITEM');
                nextId = keyBlock.next;

                // Read value block
                const valueBlock = Generator.getBlock(nextId);
                const value = Generator.valueToCode(valueBlock, 'ITEM', Generator.ORDER_NONE) || '0';
                nextId = valueBlock.next;

                if (keyComment && keyComment.includes('@ruby:hash:literal:key:sym')) {
                    // Symbol key: ":name" -> generate {name: value} syntax
                    const symName = rawKey.slice(1); // remove leading ":"
                    entries.push(`${Generator.symbolKeyToCode(symName)} ${Generator.nosToCode(value)}`);
                } else {
                    // String key: generate {"name" => value} syntax
                    entries.push(`${Generator.quote_(rawKey)} => ${Generator.nosToCode(value)}`);
                }
            }

            if (entries.length === 0) {
                return `${hashVarName} = {}\n`;
            }
            return `${hashVarName} = {${entries.join(', ')}}\n`;
        }

        return `${renderList(list)}.clear\n`;
    };

    Generator.data_insertatlist = function (block) {
        const list = getListName(block);
        const listExpr = renderList(list);
        const comment = Generator.getRubyMarkerText(block);

        // Check for round-trip comments (stored as block comments, not inline)
        if (comment && comment.includes('@ruby:array:insert:last')) {
            const item = Generator.valueToCode(block, 'ITEM', Generator.ORDER_NONE) || '0';
            return `${listExpr}.push(${Generator.nosToCode(item)})\n`;
        }
        if (comment && comment.includes('@ruby:array:insert:random')) {
            const item = Generator.valueToCode(block, 'ITEM', Generator.ORDER_NONE) || '0';
            const randExpr = `rand(0..${listExpr}.length)`;
            return `${listExpr}.insert(${randExpr}, ${Generator.nosToCode(item)})\n`;
        }

        const rawIndex = Generator.valueToCode(block, 'INDEX', Generator.ORDER_NONE) || 1;
        const item = Generator.valueToCode(block, 'ITEM', Generator.ORDER_NONE) || '0';
        if (rawIndex === 'last') {
            return `${listExpr}.push(${Generator.nosToCode(item)})\n`;
        }
        if (rawIndex === 'random') {
            const randExpr = `rand(0..${listExpr}.length)`;
            return `${listExpr}.insert(${randExpr}, ${Generator.nosToCode(item)})\n`;
        }
        const index = getVersionedIndex(block);
        return `${listExpr}.insert(${index}, ${Generator.nosToCode(item)})\n`;
    };

    Generator.data_replaceitemoflist = function (block) {
        const index = getVersionedIndex(block);
        const item = Generator.valueToCode(block, 'ITEM', Generator.ORDER_NONE) || '0';
        const list = getListName(block);
        return `${renderList(list)}[${index}] = ${Generator.nosToCode(item)}\n`;
    };

    Generator.data_itemoflist = function (block) {
        const comment = Generator.getRubyMarkerText(block);
        if (comment === '@ruby:symbol:var') {
            const index = Generator.valueToCode(block, 'INDEX', Generator.ORDER_NONE);
            return [index, Generator.ORDER_ATOMIC];
        }

        // Hash get: data_itemoflist with @ruby:hash:get:sym or @ruby:hash:get:str comment
        if (comment && comment.includes('@ruby:hash:get:')) {
            // Extract variable name: use @ruby:lvar if present, else derive from list name
            const lvarMatch = comment.match(/@ruby:lvar:([^:,\s]+)/);
            let hashVarName;
            if (lvarMatch) {
                hashVarName = lvarMatch[1];
            } else {
                const valuesListName = getListName(block);
                hashVarName = getHashVarName(valuesListName.replace(/_values_$/, '_keys_'));
            }

            // Get the key from the nested data_itemnumoflist block
            const indexBlockId = block.inputs && block.inputs.INDEX && block.inputs.INDEX.block;
            if (indexBlockId) {
                const numBlock = Generator.getBlock(indexBlockId);
                if (numBlock && numBlock.opcode === 'data_itemnumoflist') {
                    const rawKey = getTextInputValue(numBlock, 'ITEM');
                    if (comment.includes('@ruby:hash:get:sym')) {
                        // Symbol key: ":name" -> $a[:name]
                        const symName = rawKey.slice(1); // remove leading ":"
                        return [`${hashVarName}[${Generator.symbolToCode(symName)}]`, Generator.ORDER_FUNCTION_CALL];
                    }
                    // String key: "foo" -> $a["foo"]
                    return [`${hashVarName}[${Generator.quote_(rawKey)}]`, Generator.ORDER_FUNCTION_CALL];
                }
            }
        }

        const index = getVersionedIndex(block);
        const list = getListName(block);
        return [`${renderList(list)}[${index}]`, Generator.ORDER_FUNCTION_CALL];
    };

    Generator.data_itemnumoflist = function (block) {
        const comment = Generator.getRubyMarkerText(block);
        if (comment && comment.startsWith('@ruby:symbol:')) {
            const symbolName = comment.slice('@ruby:symbol:'.length);
            return [Generator.symbolToCode(symbolName), Generator.ORDER_ATOMIC];
        }
        const code = Generator.listIndexCode(block);
        if (!isV2()) return [code, Generator.ORDER_FUNCTION_CALL];
        // The block counts from 1 and gives 0 when the item is not there; Ruby's `index` counts
        // from 0 and gives nil. `|| -1` and `+ 1` give the value of the block (issue #2125).
        return [`(${code} || -1) + 1`, Generator.ORDER_ADDITIVE];
    };

    /**
     * Ruby's `index` call of "item # of (x) in list", counting from 0 like Ruby. The blocks made
     * from `@a.index(x)` ("(item # of x) - 1" with `@ruby:array:index`) are written with it.
     * @param {object} block - The data_itemnumoflist block.
     * @returns {string} The code, such as `@a.index("x")`.
     */
    Generator.listIndexCode = function (block) {
        const item = Generator.valueToCode(block, 'ITEM', Generator.ORDER_NONE) || '0';
        const list = getListName(block);
        return `${renderList(list)}.index(${Generator.nosToCode(item)})`;
    };

    Generator.data_lengthoflist = function (block) {
        const list = getListName(block);
        const comment = Generator.getRubyMarkerText(block);
        // `@h.length` / `@h.empty?` read the keys list of the hash. Only the blocks that the
        // converter marked: a list that the user named `@_hash_x_keys_` keeps its own name.
        const isHashLength = Boolean(comment) && comment.includes('@ruby:hash:length');
        const receiver = (isHashLength && Generator.hashVariableOfListBlock(block)) || renderList(list);
        // The marker may follow the `@ruby:lvar` of a local (`@ruby:lvar:a:1,@ruby:method:empty?:1`).
        const emptyMatch = comment && comment.match(/@ruby:method:empty\?:(\d+)/);
        if (emptyMatch) {
            const index = emptyMatch[1];
            // Store the version-aware list expression so operator_equals renders
            // list("$a").empty? in v1 and $a.empty? in v2.
            Generator.emptyCallCache_[index] = receiver;
            return [`@ruby:method:empty?:${index}`, Generator.ORDER_FUNCTION_CALL];
        }
        return [`${receiver}.length`, Generator.ORDER_FUNCTION_CALL];
    };

    Generator.data_listcontainsitem = function (block) {
        const order = Generator.ORDER_FUNCTION_CALL;
        const comment = Generator.getRubyMarkerText(block);
        const keyMatch = comment && comment.match(/@ruby:hash:key\?(?::(sym|str))?/);
        const hash = keyMatch && Generator.hashVariableOfListBlock(block);
        if (hash) {
            let key;
            if (keyMatch[1] === 'sym') {
                key = Generator.symbolToCode(getTextInputValue(block, 'ITEM').slice(1)); // remove leading ":"
            } else if (keyMatch[1] === 'str') {
                key = Generator.quote_(getTextInputValue(block, 'ITEM'));
            } else {
                key = Generator.valueToCode(block, 'ITEM', Generator.ORDER_NONE) || Generator.quote_('');
            }
            return [`${hash}.key?(${key})`, order];
        }
        // ITEM is an argument, which needs no parentheses: `@a.include?(1 + 2)`.
        const item = Generator.valueToCode(block, 'ITEM', Generator.ORDER_NONE) || '0';
        const list = getListName(block);
        return [`${renderList(list)}.include?(${Generator.nosToCode(item)})`, order];
    };

    Generator.data_showlist = function (block) {
        const list = Generator.listName(Generator.getFieldId(block, 'LIST'));
        return `show_list(${Generator.quote_(list)})\n`;
    };

    Generator.data_hidelist = function (block) {
        const list = Generator.listName(Generator.getFieldId(block, 'LIST'));
        return `hide_list(${Generator.quote_(list)})\n`;
    };

    return Generator;
}
