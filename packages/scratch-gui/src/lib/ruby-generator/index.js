import * as Blockly from 'scratch-blocks';
import Generator from '../generator';
import { isSmalrubyConsoleLoaded } from '../smalruby-console-loaded.js';
import BlockParams from './block-params.js';
import BoostBlocks from './boost.js';
import ClassWrapper from './class-wrapper.js';
import CodeFinisher from './code-finisher.js';
import ColourBlocks from './colour.js';
import ControlBlocks from './control.js';
import CurrentMarkers from './current-markers.js';
import DataBlocks from './data.js';
import EncodingHelpers from './encoding.js';
import EV3Blocks from './ev3.js';
import EventBlocks from './event.js';
import FaceSensingBlocks from './face_sensing.js';
// === Smalruby: End of TM2Scratch extension ===
// === Smalruby: Start of AkaDako extension ===
import G2SBlocks from './g2s.js';
import GdxForBlocks from './gdx_for.js';
import KeptCallValues from './kept-call-values.js';
import KeptReturnValues from './kept-return-values.js';
import KoshienBlocks from './koshien.js';
import LooksBlocks from './looks.js';
import MakeyMakeyBlocks from './makeymakey.js';
import MathBlocks from './math.js';
import MeshV2Blocks from './mesh_v2.js';
import MicrobitBlocks from './microbit.js';
import MicrobitMoreBlocks from './microbit_more.js';
import MotionBlocks from './motion.js';
import MusicBlocks from './music.js';
import OperatorsBlocks from './operators.js';
import PenBlocks from './pen.js';
import ProcedureBlocks from './procedure.js';
import RubyBlocks from './ruby.js';
import ScrubHandler from './scrub.js';
import SensingBlocks from './sensing.js';
import SmalrubotS1Blocks from './smalrubot_s1.js';
// === Smalruby: Start of Console extension ===
import SmalrubyConsoleBlocks from './smalruby-console.js';
// === Smalruby: End of AkaDako extension ===
// === Smalruby: Start of Ruby String extension ===
import SmalrubyRubyBlocks from './smalruby-ruby.js';
// === Smalruby: End of Console extension ===
import SoundBlocks from './sound.js';
import SpriteNewGenerator from './sprite-new.js';
import Text2SpeechBlocks from './text2speech.js';
import TextBlocks from './text.js';
// === Smalruby: Start of TM2Scratch extension ===
import TM2ScratchBlocks from './tm2scratch.js';
import TranslateBlocks from './translate.js';
import VariableHelpers from './variables.js';
import VideoBlocks from './video.js';
import WeDo2Blocks from './wedo2.js';

// === Smalruby: End of Ruby String extension ===

const RubyGenerator = new Generator('Ruby');

RubyGenerator.addReservedWords(
    `BEGIN
     class
     ensure
     nil
     self
     when
     END
     def
     false
     not
     super
     while
     alias
     defined?
     for
     or
     then
     yield
     and
     do
     if
     redo
     true
     __LINE__
     begin
     else
     in
     rescue
     undef
     __FILE__
     break
     elsif
     module
     retry
     unless
     __ENCODING__
     case
     end
     next
     return
     until`.split(/\s+/),
);

RubyGenerator.ORDER_ATOMIC = 0; // 0 "" ...
RubyGenerator.ORDER_COLLECTION = 1; // tuples, lists, dictionaries
RubyGenerator.ORDER_STRING_CONVERSION = 1; // `expression...`
RubyGenerator.ORDER_MEMBER = 2; // ::
RubyGenerator.ORDER_INDEX = 3; // []
RubyGenerator.ORDER_FUNCTION_CALL = 4; // ()
RubyGenerator.ORDER_UNARY_SIGN = 5; // +(単項)  !  ~
RubyGenerator.ORDER_EXPONENTIATION = 6; // **
RubyGenerator.ORDER_UNARY_MINUS_SIGN = 7; // -(単項)
RubyGenerator.ORDER_MULTIPLICATIVE = 8; // *  /  %
RubyGenerator.ORDER_ADDITIVE = 9; // +  -
RubyGenerator.ORDER_BITWISE_SHIFT = 10; // << >>
RubyGenerator.ORDER_BITWISE_AND = 11; // &
RubyGenerator.ORDER_BITWISE_XOR = 12; // ^
RubyGenerator.ORDER_BITWISE_OR = 12; // |
RubyGenerator.ORDER_RELATIONAL = 13; // > >=  < <=
RubyGenerator.ORDER_EQUALS = 14; // <=> ==  === !=  =~  !~
RubyGenerator.ORDER_LOGICAL_AND = 15; // &&
RubyGenerator.ORDER_LOGICAL_OR = 16; // ||
RubyGenerator.ORDER_RANGE = 17; // ..  ...
RubyGenerator.ORDER_CONDITIONAL = 18; // ?:(条件演算子)
RubyGenerator.ORDER_ASSIGNMENT = 19; // =(+=, -= ... )
RubyGenerator.ORDER_NOT = 20; // not
RubyGenerator.ORDER_AND_OR = 21; // and or
RubyGenerator.ORDER_NONE = 99; // (...)

/**
 * The order to ask the receiver of a method call, `[]` or `.` with. A call on the result of a
 * call is left-associative (`@a.length.round` is `(@a.length).round`), so a receiver of
 * ORDER_FUNCTION_CALL gets no parentheses; an operator expression as the receiver
 * (`(a + 1).to_s`) still gets them (issue #1675).
 */
RubyGenerator.ORDER_RECEIVER = RubyGenerator.ORDER_FUNCTION_CALL + 0.5;
RubyGenerator.ORDER_OVERRIDES.push([RubyGenerator.ORDER_RECEIVER, RubyGenerator.ORDER_FUNCTION_CALL]);

RubyGenerator.init = function (options) {
    this.definitions_ = {};
    this.returnCallCache_ = {}; // Clear return value call cache
    // A `case` written as an `if` calls its methods in the lines before (control.js, issue #5219): by the id of
    // the `if`, the names of the variables (by the id of the block of the call) and the lines; and the calls
    // that a condition reads while it is looked at.
    this.savedCaseCalls_ = new Map();
    this.codeBeforeBlock_ = new Map();
    this.caseSubjectReads_ = null;
    this.emptyCallCache_ = {};
    this.notEqualsCallCache_ = {};
    this.greaterThanOrEqualCallCache_ = {};
    this.lessThanOrEqualCallCache_ = {};
    // === Smalruby: regex match operator caches ===
    this.regexNotMatchCallCache_ = {};
    this._moduleMethodCodes = {};
    this.version = options && options.version ? String(options.version) : '1';
    // The Japanese tab keeps the scripts in the order they were written: a function may be
    // defined after the main program that calls it (issue #2550).
    this.keepScriptOrder_ = Boolean(options && options.keepScriptOrder);
    // In a work with the console extension, `puts` / `gets` are the console (issue #2378).
    // `consoleLoaded` overrides what the work has; `explicitConsole` writes `console.puts` /
    // `console.gets`, the Ruby the Japanese tab makes.
    this.consoleLoaded_ =
        options && typeof options.consoleLoaded === 'boolean'
            ? options.consoleLoaded
            : isSmalrubyConsoleLoaded(this.currentTarget_ && this.currentTarget_.runtime);
    this.explicitConsole_ = !this.consoleLoaded_ || Boolean(options && options.explicitConsole);
    if (this.variableDB_) {
        this.variableDB_.reset();
    } else {
        this.variableDB_ = new Blockly.Names(RubyGenerator.RESERVED_WORDS_);
    }

    // === Smalruby: Start of attr_accessor early detection ===
    // Parse attr_accessor names from @ruby:class comment before code generation
    // so that data_variable and data_setvariableto can output accessor syntax.
    this._attrAccessorNames = new Set();
    this._attrReaderNames = new Set();
    this._attrWriterNames = new Set();
    if (this.currentTarget_) {
        const commentTexts = this.cache_.targetCommentTexts || [];
        for (const text of commentTexts) {
            if (text && text.startsWith('@ruby:class:')) {
                const parts = text.slice('@ruby:class:'.length).split(',');
                for (const part of parts) {
                    const match = part.match(/^attr_(accessor|reader|writer)=(.+)$/);
                    if (match) {
                        match[2].split('+').forEach((name) => {
                            this._attrAccessorNames.add(name);
                            // What the attribute can do: `w` reads it, `self.w = 1` sets it (issue #5368)
                            if (match[1] !== 'writer') this._attrReaderNames.add(name);
                            if (match[1] !== 'reader') this._attrWriterNames.add(name);
                        });
                    }
                }
            }
        }
    }
    // === Smalruby: End of attr_accessor early detection ===

    this.findUnsetLocals();
    this.nameBlockParams();
    this.keepReturnValues();
    this.keepCallValues();
};

RubyGenerator.spriteName = function () {
    return 'self';
};

RubyGenerator.getScripts = function () {
    const scripts = Generator.prototype.getScripts.call(this);
    if (this.keepScriptOrder_) return scripts;
    // Ruby calls a method only after it is defined, so the definitions come first.
    return scripts.sort((a, b) => {
        const aValue = this.getBlock(a).opcode === 'procedures_definition' ? 1 : -1;
        const bValue = this.getBlock(b).opcode === 'procedures_definition' ? 1 : -1;
        return bValue - aValue;
    });
};

EncodingHelpers(RubyGenerator);
VariableHelpers(RubyGenerator);
CurrentMarkers(RubyGenerator);
BlockParams(RubyGenerator);
KeptReturnValues(RubyGenerator);
KeptCallValues(RubyGenerator);
ScrubHandler(RubyGenerator);
SpriteNewGenerator(RubyGenerator);
ClassWrapper(RubyGenerator);
CodeFinisher(RubyGenerator);
MathBlocks(RubyGenerator);
TextBlocks(RubyGenerator);
ColourBlocks(RubyGenerator);
MotionBlocks(RubyGenerator);
LooksBlocks(RubyGenerator);
SoundBlocks(RubyGenerator);
EventBlocks(RubyGenerator);
ControlBlocks(RubyGenerator);
SensingBlocks(RubyGenerator);
OperatorsBlocks(RubyGenerator);
DataBlocks(RubyGenerator);
ProcedureBlocks(RubyGenerator);
RubyBlocks(RubyGenerator);
MusicBlocks(RubyGenerator);
PenBlocks(RubyGenerator);
VideoBlocks(RubyGenerator);
Text2SpeechBlocks(RubyGenerator);
TranslateBlocks(RubyGenerator);
MakeyMakeyBlocks(RubyGenerator);
MicrobitBlocks(RubyGenerator);
MicrobitMoreBlocks(RubyGenerator);
BoostBlocks(RubyGenerator);
EV3Blocks(RubyGenerator);
WeDo2Blocks(RubyGenerator);
GdxForBlocks(RubyGenerator);
MeshV2Blocks(RubyGenerator);
SmalrubotS1Blocks(RubyGenerator);
KoshienBlocks(RubyGenerator);
FaceSensingBlocks(RubyGenerator);
// === Smalruby: Start of TM2Scratch extension ===
TM2ScratchBlocks(RubyGenerator);
// === Smalruby: End of TM2Scratch extension ===
// === Smalruby: Start of AkaDako extension ===
G2SBlocks(RubyGenerator);
// === Smalruby: End of AkaDako extension ===
// === Smalruby: Start of Ruby String extension ===
SmalrubyRubyBlocks(RubyGenerator);
// === Smalruby: End of Ruby String extension ===
// === Smalruby: Start of Console extension ===
SmalrubyConsoleBlocks(RubyGenerator);
// === Smalruby: End of Console extension ===

export default RubyGenerator;
