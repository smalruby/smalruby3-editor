/**
 * Define Ruby code generator for Looks Blocks
 * @param {RubyGenerator} Generator The RubyGenerator
 * @returns {RubyGenerator} same as param.
 */
export default function (Generator) {
    Generator.looks_sayforsecs = function (block) {
        const message = Generator.valueToCode(block, 'MESSAGE', Generator.ORDER_NONE) || Generator.quote_('');
        const secs = Generator.valueToCode(block, 'SECS', Generator.ORDER_NONE) || '0';
        const methodName = Generator.rubyMarkerValue(block, '@ruby:method:');
        const argumentType = Generator.rubyMarkerValue(block, '@ruby:argument:1:type:');
        // `puts` is the console in a work with the console extension (issue #2378): this block is
        // written as `say` there, or it would come back as the console block.
        const isConsolePuts = methodName === 'puts' && Generator.consoleLoaded_;
        if (methodName && ['print', 'puts', 'p'].includes(methodName) && secs === '1' && !isConsolePuts) {
            let argument = message;
            if (argumentType && (argumentType === 'Integer' || argumentType === 'Float')) {
                if (argument.startsWith('"') && argument.endsWith('"')) {
                    argument = argument.slice(1, -1);
                } else if (argument.startsWith("'") && argument.endsWith("'")) {
                    argument = argument.slice(1, -1);
                }
                argument = Generator.infinityToCode(argument) || argument;
            }
            return `${methodName}(${argument})\n`;
        }
        return `say(${message}, ${secs})\n`;
    };

    Generator.looks_say = function (block) {
        const symbolName = Generator.rubyMarkerValue(block, '@ruby:symbol:');
        if (symbolName !== null) {
            return `say(${Generator.symbolToCode(symbolName)})\n`;
        }
        const message = Generator.valueToCode(block, 'MESSAGE', Generator.ORDER_NONE) || Generator.quote_('');
        return `say(${message})\n`;
    };

    Generator.looks_thinkforsecs = function (block) {
        const message = Generator.valueToCode(block, 'MESSAGE', Generator.ORDER_NONE) || Generator.quote_('');
        const secs = Generator.valueToCode(block, 'SECS', Generator.ORDER_NONE) || '0';
        return `think(${message}, ${secs})\n`;
    };

    Generator.looks_think = function (block) {
        const symbolName = Generator.rubyMarkerValue(block, '@ruby:symbol:');
        if (symbolName !== null) {
            return `think(${Generator.symbolToCode(symbolName)})\n`;
        }
        const message = Generator.valueToCode(block, 'MESSAGE', Generator.ORDER_NONE) || Generator.quote_('');
        return `think(${message})\n`;
    };

    Generator.looks_switchcostumeto = function (block) {
        const costume = Generator.valueToCode(block, 'COSTUME', Generator.ORDER_NONE) || null;
        return `switch_costume(${costume})\n`;
    };

    Generator.looks_costume = function (block) {
        const costume = Generator.quote_(Generator.getFieldValue(block, 'COSTUME') || null);
        return [costume, Generator.ORDER_ATOMIC];
    };

    Generator.looks_nextcostume = function () {
        return 'next_costume\n';
    };

    Generator.looks_switchbackdropto = function (block) {
        const backdrop = Generator.valueToCode(block, 'BACKDROP', Generator.ORDER_NONE) || null;
        return `switch_backdrop(${backdrop})\n`;
    };

    Generator.looks_backdrops = function (block) {
        const backdrop = Generator.quote_(Generator.getFieldValue(block, 'BACKDROP') || null);
        return [backdrop, Generator.ORDER_ATOMIC];
    };

    Generator.looks_nextbackdrop = function () {
        return 'next_backdrop\n';
    };

    Generator.looks_changesizeby = function (block) {
        const change = Generator.valueToCode(block, 'CHANGE', Generator.ORDER_NONE) || '0';
        const changeNum = parseFloat(change);
        if (!isNaN(changeNum) && changeNum < 0) {
            return `self.size -= ${-changeNum}\n`;
        }
        return `self.size += ${change}\n`;
    };

    Generator.looks_setsizeto = function (block) {
        const size = Generator.valueToCode(block, 'SIZE', Generator.ORDER_NONE) || '0';
        return `self.size = ${size}\n`;
    };

    Generator.looks_changeeffectby = function (block) {
        const effect = Generator.quote_(Generator.getFieldValue(block, 'EFFECT').toLowerCase() || '');
        const change = Generator.valueToCode(block, 'CHANGE', Generator.ORDER_NONE) || '0';
        return `change_effect_by(${effect}, ${change})\n`;
    };

    Generator.looks_seteffectto = function (block) {
        const effect = Generator.quote_(Generator.getFieldValue(block, 'EFFECT').toLowerCase() || '');
        const value = Generator.valueToCode(block, 'VALUE', Generator.ORDER_NONE) || '0';
        return `set_effect(${effect}, ${value})\n`;
    };

    Generator.looks_cleargraphiceffects = function () {
        return 'clear_graphic_effects\n';
    };

    Generator.looks_show = function () {
        return 'show\n';
    };

    Generator.looks_hide = function () {
        return 'hide\n';
    };

    Generator.looks_gotofrontback = function (block) {
        const frontBack = Generator.quote_(Generator.getFieldValue(block, 'FRONT_BACK') || 'front');
        return `go_to_layer(${frontBack})\n`;
    };

    Generator.looks_goforwardbackwardlayers = function (block) {
        const layer = Generator.valueToCode(block, 'NUM', Generator.ORDER_NONE) || 0;
        const forwardBackward = Generator.quote_(Generator.getFieldValue(block, 'FORWARD_BACKWARD') || 'forward');
        return `go_layers(${layer}, ${forwardBackward})\n`;
    };

    Generator.looks_costumenumbername = function (block) {
        const numberName = Generator.getFieldValue(block, 'NUMBER_NAME') || 'number';
        return [`costume_${numberName}`, Generator.ORDER_ATOMIC];
    };

    Generator.looks_backdropnumbername = function (block) {
        const numberName = Generator.getFieldValue(block, 'NUMBER_NAME') || 'number';
        return [`backdrop_${numberName}`, Generator.ORDER_ATOMIC];
    };

    Generator.looks_size = function () {
        return ['size', Generator.ORDER_ATOMIC];
    };

    Generator.looks_switchbackdroptoandwait = function (block) {
        const backdrop = Generator.valueToCode(block, 'BACKDROP', Generator.ORDER_NONE) || null;
        return `switch_backdrop_and_wait(${backdrop})\n`;
    };

    return Generator;
}
