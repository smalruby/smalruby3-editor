// === Smalruby: This file is Smalruby-specific (error messages and constants for Ruby-to-blocks converter) ===
import { defineMessages } from 'react-intl';
import backdropsLibrary from '../libraries/backdrops.json';
import costumesLibrary from '../libraries/costumes.json';
import soundsLibrary from '../libraries/sounds.json';
import spritesLibrary from '../libraries/sprites.json';

const spriteLibraryNames = new Set(spritesLibrary.map((s) => s.name));
const costumeLibraryNames = new Set(costumesLibrary.map((c) => c.name));
const soundLibraryNames = new Set(soundsLibrary.map((s) => s.name));
const backdropLibraryNames = new Set(backdropsLibrary.map((b) => b.name));

const messages = defineMessages({
    couldNotConvertPrimitive: {
        defaultMessage:
            '"{ SOURCE }" could not be converted to a block.\nCheck the spelling or use a supported value.',
        description: 'Error message for converting ruby to block when find the primitive',
        id: 'gui.smalruby3.rubyToBlocksConverter.couldNotConvertPrimitive',
    },
    wrongInstruction: {
        defaultMessage: '"{ SOURCE }" is the wrong instruction.\nCheck the spelling or use a supported block.',
        description: 'Error message for converting ruby to block when find the wrong instruction',
        id: 'gui.smalruby3.rubyToBlocksConverter.wrongInstruction',
    },
    methodWithoutValue: {
        defaultMessage:
            '"{ NAME }" is a method that does not return a value.' +
            '\nTo use its value, write return with a value in "{ NAME }" (e.g. return 1).',
        description: 'Error message when the value of a method that returns no value is used (e.g. x = foo)',
        id: 'gui.smalruby3.rubyToBlocksConverter.methodWithoutValue',
    },
    invalidMyBlockArgumentType: {
        defaultMessage:
            'invalid type of My Block "{NAME}" argument #{INDEX}.\nUse a number, string, or boolean value.',
        description: 'Error message when My Block argument has invalid type',
        id: 'gui.smalruby3.rubyToBlocksConverter.invalidMyBlockArgumentType',
    },
    invalidMyBlockBooleanArgument: {
        defaultMessage:
            'My Block "{NAME}" argument #{INDEX} must be an expression that is true or false (e.g. x > 3).',
        description: 'Error message when a boolean argument of My Block gets a value that is not a boolean',
        id: 'gui.smalruby3.rubyToBlocksConverter.invalidMyBlockBooleanArgument',
    },
    arraySyntaxNotAvailableInV1: {
        defaultMessage:
            'Array syntax is only available in Ruby version 2.' +
            '\nPlease switch to Ruby version 2 from the settings menu,' +
            '\nor use list() syntax instead.',
        description: 'Error message when array syntax ($a.push, $a[0], etc.) is used in Ruby version 1',
        id: 'gui.smalruby3.rubyToBlocksConverter.arraySyntaxNotAvailableInV1',
    },
    arrayLiteralReceiver: {
        defaultMessage:
            '"{ METHOD }" cannot be used directly on an array literal ([...]).' +
            '\nPut the array in a variable first (e.g. a = [1, 2]), then use a.{ METHOD }.',
        description: 'Error message when an array method is called on an array literal such as [1, 2].each',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayLiteralReceiver',
    },
    bangMethodReceiver: {
        defaultMessage:
            '"{ METHOD }" changes a variable or a list, so it can only be used on one (e.g. @a.{ METHOD }).' +
            '\nIn the block, type the name of the variable or the list (e.g. a) instead of putting a block in it.',
        description:
            'Error message when a method that changes its receiver is called on a value (e.g. "ab".reverse!). ' +
            'A block with another block in its receiver is written so in Ruby.',
        id: 'gui.smalruby3.rubyToBlocksConverter.bangMethodReceiver',
    },
    withScreenRefreshOutsideLoop: {
        defaultMessage:
            'with_screen_refresh do ... end can only be the only command in the body of until or while.' +
            '\nPut it in a loop (until ... / while ...) with nothing else, ' +
            'or use 10.times.with_screen_refresh do / loop.with_screen_refresh do.',
        description:
            'Error message when with_screen_refresh do ... end is not the only statement of the body of until / while',
        id: 'gui.smalruby3.rubyToBlocksConverter.withScreenRefreshOutsideLoop',
    },
    hashLiteralReceiver: {
        defaultMessage:
            '"{ METHOD }" cannot be used directly on a hash literal.' +
            '\nPut the hash in a variable first (e.g. @h), then use @h.{ METHOD }.',
        description: 'Error message when a hash method is called on a hash literal such as {a: 1}.keys',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashLiteralReceiver',
    },
    cannotChangeVariableScope: {
        defaultMessage:
            '"{ VARIABLE }", can\'t change variable scope.' +
            '\nDelete the variable first, then recreate it with the correct scope.',
        description: 'Error message when trying to change variable scope from global to instance or vice versa',
        id: 'gui.smalruby3.rubyToBlocksConverter.cannotChangeVariableScope',
    },
    wrongInstructionInClass: {
        defaultMessage:
            '"{ SOURCE }" cannot be placed directly inside a class definition.' +
            '\nUse it inside an event block (e.g. when_flag_clicked) or a method definition (def).',
        description: 'Error message when a non-hat/non-def block is placed directly in a class body',
        id: 'gui.smalruby3.rubyToBlocksConverter.wrongInstructionInClass',
    },
    spriteAndCostumesSoundsExclusive: {
        defaultMessage:
            'set_sprite and set_costumes/set_sounds cannot be used together.' +
            '\nUse either set_sprite or set_costumes/set_sounds.',
        description: 'Error message when set_sprite is used with set_costumes or set_sounds',
        id: 'gui.smalruby3.rubyToBlocksConverter.spriteAndCostumesSoundsExclusive',
    },
    invalidSpriteName: {
        defaultMessage:
            'sprite "{ NAME }" does not exist in the sprite library.' +
            '\nCheck the name or use a valid sprite name.',
        description: 'Error message when set_sprite references an invalid sprite library name',
        id: 'gui.smalruby3.rubyToBlocksConverter.invalidSpriteName',
    },
    invalidCostumeName: {
        defaultMessage:
            'costume "{ NAME }" does not exist in the costume library.' +
            '\nCheck the name or use a valid costume name.',
        description: 'Error message when set_costumes references an invalid costume library name',
        id: 'gui.smalruby3.rubyToBlocksConverter.invalidCostumeName',
    },
    invalidSoundName: {
        defaultMessage:
            'sound "{ NAME }" does not exist in the sound library.\nCheck the name or use a valid sound name.',
        description: 'Error message when set_sounds references an invalid sound library name',
        id: 'gui.smalruby3.rubyToBlocksConverter.invalidSoundName',
    },
    invalidBackdropName: {
        defaultMessage:
            'backdrop "{ NAME }" does not exist in the backdrop library.' +
            '\nCheck the name or use a valid backdrop name.',
        description: 'Error message when set_backdrops references an invalid backdrop library name',
        id: 'gui.smalruby3.rubyToBlocksConverter.invalidBackdropName',
    },
    spriteMethodInStageClass: {
        defaultMessage: '"{ METHOD }" cannot be used in class Stage.\nThis method is only available for sprites.',
        description: 'Error message when a sprite-only set_xxx method is used in class Stage',
        id: 'gui.smalruby3.rubyToBlocksConverter.spriteMethodInStageClass',
    },
    stageMethodInSpriteClass: {
        defaultMessage:
            '"{ METHOD }" cannot be used in a sprite class.\nThis method is only available for class Stage.',
        description: 'Error message when a stage-only set_xxx method is used in a sprite class',
        id: 'gui.smalruby3.rubyToBlocksConverter.stageMethodInSpriteClass',
    },
    classNotSupportedInV1: {
        defaultMessage:
            'class definitions are not supported in Ruby version 1.' +
            '\nPlease switch to Ruby version 2 from the settings menu.',
        description: 'Error message when class syntax is used in Ruby version 1',
        id: 'gui.smalruby3.rubyToBlocksConverter.classNotSupportedInV1',
    },
    invalidStageSuperclass: {
        defaultMessage: 'Stage class can only inherit from ::Smalruby3::Stage or Smalruby3::Stage.',
        description: 'Error message when Stage class has invalid superclass',
        id: 'gui.smalruby3.rubyToBlocksConverter.invalidStageSuperclass',
    },
    setVariablesListsNotSupported: {
        defaultMessage:
            '"{ METHOD }" is not supported in Ruby version 2.' +
            '\nUse def initialize to set variable and list values instead.',
        description: 'Error message when set_variables/set_lists is used in V2 class',
        id: 'gui.smalruby3.rubyToBlocksConverter.setVariablesListsNotSupported',
    },
    invalidInitializeBody: {
        defaultMessage:
            '"{ SOURCE }" cannot be placed inside def initialize.' +
            '\nOnly variable and list assignments are allowed.',
        description: 'Error message when invalid code is in def initialize',
        id: 'gui.smalruby3.rubyToBlocksConverter.invalidInitializeBody',
    },
    wrongVariableScopeInInitialize: {
        defaultMessage:
            '"{ SOURCE }" uses the wrong variable scope for this class.' +
            '\nUse { PREFIX } variables in { CLASS_TYPE } classes.',
        description: 'Error message when wrong variable scope is used in initialize',
        id: 'gui.smalruby3.rubyToBlocksConverter.wrongVariableScopeInInitialize',
    },
    moduleNotSupportedInV1: {
        defaultMessage:
            'module is only available in Ruby version 2.' +
            '\nPlease switch to Ruby version 2 from the settings menu.',
        description: 'Error message when module syntax is used in Ruby version 1',
        id: 'gui.smalruby3.rubyToBlocksConverter.moduleNotSupportedInV1',
    },
    nestedModuleNotSupported: {
        defaultMessage: 'Nested modules are not supported in Smalruby.',
        description: 'Error message when a module is nested inside another module',
        id: 'gui.smalruby3.rubyToBlocksConverter.nestedModuleNotSupported',
    },
    onlyMethodsInModule: {
        defaultMessage: 'Only method definitions (def) can be placed inside a module in Smalruby.',
        description: 'Error message when non-def statement is inside a module',
        id: 'gui.smalruby3.rubyToBlocksConverter.onlyMethodsInModule',
    },
    undefinedModule: {
        defaultMessage: 'Module "{ NAME }" is not defined.',
        description: 'Error message when include references an undefined module',
        id: 'gui.smalruby3.rubyToBlocksConverter.undefinedModule',
    },
    moduleFunctionNotSupported: {
        defaultMessage: 'module_function is not supported in Smalruby.',
        description: 'Error message when module_function is used',
        id: 'gui.smalruby3.rubyToBlocksConverter.moduleFunctionNotSupported',
    },
    extendNotSupported: {
        defaultMessage: 'extend is not supported in Smalruby.',
        description: 'Error message when extend is used',
        id: 'gui.smalruby3.rubyToBlocksConverter.extendNotSupported',
    },
    moduleNotSupportedInStage: {
        defaultMessage: 'module is not supported in Stage.\nModules can only be used in sprite classes.',
        description: 'Error message when module syntax is used in Stage',
        id: 'gui.smalruby3.rubyToBlocksConverter.moduleNotSupportedInStage',
    },
    includeNotSupportedInStage: {
        defaultMessage: 'include is not supported in class Stage.\nModules can only be included in sprite classes.',
        description: 'Error message when include is used in class Stage',
        id: 'gui.smalruby3.rubyToBlocksConverter.includeNotSupportedInStage',
    },
    moduleImportFailed: {
        defaultMessage: 'Failed to import module "{ NAME }" from other sprites.',
        description: 'Error message when module auto-import from other sprites fails',
        id: 'gui.smalruby3.rubyToBlocksConverter.moduleImportFailed',
    },
    symbolNeedsToS: {
        defaultMessage: '"{ SOURCE }" — symbols need .to_s to be used as a string.\nWrite { SUGGESTION } instead.',
        description: 'Error message when a symbol is used where a string is expected without .to_s',
        id: 'gui.smalruby3.rubyToBlocksConverter.symbolNeedsToS',
    },
    symbolCannotArithmetic: {
        defaultMessage:
            '"{ SOURCE }" — symbols cannot be used in arithmetic (+, -, *, /).' +
            '\nUse .to_s to convert first, e.g. { SUGGESTION }.',
        description: 'Error message when a symbol is used in arithmetic operation',
        id: 'gui.smalruby3.rubyToBlocksConverter.symbolCannotArithmetic',
    },
    symbolCannotCompare: {
        defaultMessage:
            '"{ SOURCE }" — symbols can only be compared with other symbols using >, <, >=, <=.' +
            '\nUse == instead, or convert with .to_s.',
        description: 'Error message when a symbol is compared with non-symbol using >, <, >=, <=',
        id: 'gui.smalruby3.rubyToBlocksConverter.symbolCannotCompare',
    },
    studuinoDeclarationOnlyInStage: {
        defaultMessage:
            'studuino do ... end (the port settings of Studuino) can only be written in the Stage.\n' +
            'Move it to the top of the Stage script.',
        description: 'Error message of Studuino mode in Ruby (#3155)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoDeclarationOnlyInStage',
    },
    studuinoDeclarationDuplicated: {
        defaultMessage:
            'studuino do ... end can be written only once.\nPut all the parts in one studuino do ... end.',
        description: 'Error message of Studuino mode in Ruby (#3155)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoDeclarationDuplicated',
    },
    studuinoDeclarationNotAtTop: {
        defaultMessage:
            'studuino do ... end must be written at the top of the Stage script, not inside a class, a method or a block.',
        description: 'Error message of Studuino mode in Ruby (#3155)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoDeclarationNotAtTop',
    },
    studuinoWrongDeclaration: {
        defaultMessage:
            '"{ SOURCE }" is not a declaration of a part.\nWrite a part and its port (e.g. light_sensor :A6).',
        description: 'Error message of Studuino mode in Ruby (#2218)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoWrongDeclaration',
    },
    studuinoUnknownPart: {
        defaultMessage: '"{ SOURCE }": this part is not a part of Studuino.\nUse one of: { PARTS }.',
        description: 'Error message of Studuino mode in Ruby (#2218)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoUnknownPart',
    },
    studuinoUnknownPort: {
        defaultMessage: '"{ PORT }" is not a port of Studuino.\nUse D2, D4, D7-D12, M1, M2 or A0-A7.',
        description: 'Error message of Studuino mode in Ruby (#2218)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoUnknownPort',
    },
    studuinoPartNotForPort: {
        defaultMessage:
            '{ PART } cannot be connected to port { PORT }.\nChoose a port that the part can be connected to.',
        description: 'Error message of Studuino mode in Ruby (#2218)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoPartNotForPort',
    },
    studuinoPortDuplicated: {
        defaultMessage: 'Port { PORT } is declared twice.\nOne port can have only one part.',
        description: 'Error message of Studuino mode in Ruby (#2218)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoPortDuplicated',
    },
    studuinoNoCalibration: {
        defaultMessage: '{ PART } has no calibration.\nOnly dc_motor and servo_motor take calibration:.',
        description: 'Error message of Studuino mode in Ruby (#2218)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoNoCalibration',
    },
    studuinoBadCalibration: {
        defaultMessage: 'The calibration of { PART } must be an integer from { MIN } to { MAX }.',
        description: 'Error message of Studuino mode in Ruby (#2218)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoBadCalibration',
    },
    studuinoPartNotDeclared: {
        defaultMessage:
            '"{ SOURCE }": { PART } is not connected to port { PORT }.\n' +
            'Write { DECLARATION } in studuino do ... end, or set the port in the port settings.',
        description: 'Error message of Studuino mode in Ruby (#2218)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoPartNotDeclared',
    },
    studuinoPartNotConnected: {
        defaultMessage:
            '"{ SOURCE }": no { PART } is connected.\n' +
            'Write { RUBY_PART } and its port in studuino do ... end, or set the port in the port settings.',
        description: 'Error message of Studuino mode in Ruby: a part without its port is not connected (#3155)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoPartNotConnected',
    },
    studuinoNormalPartPorts: {
        defaultMessage:
            '"{ SOURCE }": in "Run while connected" (normal mode), { PART } is connected only to { PORTS }.\n' +
            'Write it like { EXAMPLE }.',
        description:
            'Error message of normal mode in Ruby: a part at a port that is not one of the fixed ports (#3160)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoNormalPartPorts',
    },
    studuinoNormalPartUnavailable: {
        defaultMessage:
            '"{ SOURCE }": { PART } cannot be used in "Run while connected" (normal mode).\n' +
            'To use it, change to "Write and run" (Studuino mode).',
        description: 'Error message of normal mode in Ruby: a part that is not on the fixed ports (#3160)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoNormalPartUnavailable',
    },
    studuinoPortNeeded: {
        defaultMessage: '"{ SOURCE }": { PART } is connected to { PORTS }.\nWrite the port, like { EXAMPLE }.',
        description: 'Error message of Studuino mode in Ruby: two or more parts of a kind need the port (#3155)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoPortNeeded',
    },
    studuinoPortNotSymbol: {
        defaultMessage: '"{ SOURCE }": write the port as a symbol, like { EXAMPLE }.',
        description: 'Error message of Studuino mode in Ruby: the port is not a symbol (#3155)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoPortNotSymbol',
    },
    studuinoNormalModeCall: {
        defaultMessage:
            '"{ SOURCE }" is a block for running while connected, so it cannot be used in Studuino mode.\n' +
            'Use the parts declared in studuino do ... end (e.g. studuino.dc_motor(:M1).forward).',
        description: 'Error message of Studuino mode in Ruby (#2218)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoNormalModeCall',
    },
    studuinoRecursiveCall: {
        defaultMessage:
            '"{ SOURCE }": "{ NAME }" calls itself (directly, or through another block definition).\n' +
            'In Studuino mode, a block definition cannot call itself, because the memory of the board would run out.',
        description: 'Error message of Studuino mode in Ruby: a recursive call of a block definition (#3162)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoRecursiveCall',
    },
    studuinoStringArgument: {
        defaultMessage:
            '"{ SOURCE }": a string is given to an argument of "{ NAME }".\n' +
            'In Studuino mode, give only numbers and true / false to the arguments of a block definition.',
        description: 'Error message of Studuino mode in Ruby: a string to an argument of a block definition (#3162)',
        id: 'gui.smalruby3.rubyToBlocksConverter.studuinoStringArgument',
    },
});

// from scratch-vm/src/serialization/sb3.js
const CORE_EXTENSIONS = [
    'argument',
    'colour',
    'control',
    'data',
    'event',
    'looks',
    'math',
    'motion',
    'operator',
    'procedures',
    'ruby', // Ruby blocks are built-in (registered by scratch-vm's smalruby_ruby extension), not a loadable extension
    'sensing',
    'sound',
];

// from scratch-vm/src/serialization/sb3.js
const getExtensionIdForOpcode = function (opcode) {
    const index = opcode.indexOf('_');
    const prefix = opcode.substring(0, index);
    if (CORE_EXTENSIONS.indexOf(prefix) === -1) {
        if (prefix !== '') return prefix;
    }
    return null;
};

export {
    messages,
    spriteLibraryNames,
    costumeLibraryNames,
    soundLibraryNames,
    backdropLibraryNames,
    CORE_EXTENSIONS,
    getExtensionIdForOpcode,
};
