// Issue #2640: in the Japanese mode, the menu of "数学の関数" (operator_mathop) has only the
// choices the Japanese writes (絶対値 / 切り捨て / 切り上げ / 平方根).
import {
    DNCL_MATHOP_OPERATORS,
    installDnclMathopMenu,
    narrowMathopOptions,
    setDnclMathopMenuNarrowed,
} from '../../../../src/lib/dncl/dncl-mathop-menu';

const OPTIONS = [
    ['abs', 'abs'],
    ['floor', 'floor'],
    ['ceiling', 'ceiling'],
    ['sqrt', 'sqrt'],
    ['sin', 'sin'],
    ['cos', 'cos'],
    ['tan', 'tan'],
    ['asin', 'asin'],
    ['acos', 'acos'],
    ['atan', 'atan'],
    ['ln', 'ln'],
    ['log', 'log'],
    ['e ^', 'e ^'],
    ['10 ^', '10 ^'],
];

/**
 * A stand-in for `ScratchBlocks` with the parts the menu uses: a dropdown whose options are
 * static (as scratch-blocks defines operator_mathop) and the block definition.
 * @returns {{ScratchBlocks: object, makeBlock: function(): object}} The stand-in.
 */
const makeScratchBlocks = () => {
    class FieldDropdown {
        constructor(options) {
            this.menuGenerator_ = options;
            this.value_ = options[0][1];
        }
        getOptions() {
            return this.menuGenerator_;
        }
        getValue() {
            return this.value_;
        }
    }
    const ScratchBlocks = {
        FieldDropdown,
        Blocks: {
            operator_mathop: {
                init() {
                    this.field = new FieldDropdown(OPTIONS);
                },
            },
        },
    };
    const makeBlock = () => {
        const block = Object.create(ScratchBlocks.Blocks.operator_mathop);
        block.getField = function (name) {
            return name === 'OPERATOR' ? this.field : null;
        };
        block.init();
        return block;
    };
    return { ScratchBlocks, makeBlock };
};

afterEach(() => setDnclMathopMenuNarrowed(false));

describe('narrowMathopOptions (#2640)', () => {
    test('keeps only 絶対値, 切り捨て, 切り上げ and 平方根', () => {
        expect(narrowMathopOptions(OPTIONS).map((option) => option[1])).toEqual(['abs', 'floor', 'ceiling', 'sqrt']);
    });

    test('keeps the order and the labels of the menu', () => {
        expect(narrowMathopOptions(OPTIONS)).toEqual(OPTIONS.slice(0, 4));
    });

    test('the choices are the ones the Japanese writes', () => {
        expect(DNCL_MATHOP_OPERATORS).toEqual(['abs', 'floor', 'ceiling', 'sqrt']);
    });
});

describe('installDnclMathopMenu (#2640)', () => {
    test('the menu that opens has every choice outside the Japanese mode', () => {
        const { ScratchBlocks, makeBlock } = makeScratchBlocks();
        installDnclMathopMenu(ScratchBlocks);
        const field = makeBlock().getField('OPERATOR');
        expect(field.getOptions(false)).toEqual(OPTIONS);
    });

    test('the menu that opens has only the Japanese choices in the Japanese mode', () => {
        const { ScratchBlocks, makeBlock } = makeScratchBlocks();
        installDnclMathopMenu(ScratchBlocks);
        const field = makeBlock().getField('OPERATOR');
        setDnclMathopMenuNarrowed(true);
        expect(field.getOptions(false).map((option) => option[1])).toEqual(DNCL_MATHOP_OPERATORS);
    });

    test('follows the mode when it changes after the block is made', () => {
        const { ScratchBlocks, makeBlock } = makeScratchBlocks();
        installDnclMathopMenu(ScratchBlocks);
        const field = makeBlock().getField('OPERATOR');
        setDnclMathopMenuNarrowed(true);
        expect(field.getOptions(false)).toHaveLength(4);
        setDnclMathopMenuNarrowed(false);
        expect(field.getOptions(false)).toEqual(OPTIONS);
    });

    // The value check and the label of the block use the cached options (`getOptions(true)`):
    // a project with "sin" loads as "sin" in the Japanese mode too, and is not changed silently
    // into "abs" (docs/dncl/policy.md, "人が作ったブロックのプログラムを、黙って変えない").
    test('keeps every choice for the value check and the label of the block', () => {
        const { ScratchBlocks, makeBlock } = makeScratchBlocks();
        installDnclMathopMenu(ScratchBlocks);
        const field = makeBlock().getField('OPERATOR');
        setDnclMathopMenuNarrowed(true);
        expect(field.getOptions(true)).toEqual(OPTIONS);
    });

    test('installing twice does not wrap the block twice', () => {
        const { ScratchBlocks, makeBlock } = makeScratchBlocks();
        installDnclMathopMenu(ScratchBlocks);
        const init = ScratchBlocks.Blocks.operator_mathop.init;
        installDnclMathopMenu(ScratchBlocks);
        expect(ScratchBlocks.Blocks.operator_mathop.init).toBe(init);
        setDnclMathopMenuNarrowed(true);
        expect(makeBlock().getField('OPERATOR').getOptions(false)).toHaveLength(4);
    });

    // genai-block-diff.js reads the JSON of a definition by calling its init with a stand-in.
    test('the init works with a stand-in that has no fields', () => {
        const { ScratchBlocks } = makeScratchBlocks();
        installDnclMathopMenu(ScratchBlocks);
        const probe = {};
        expect(() => ScratchBlocks.Blocks.operator_mathop.init.call(probe)).not.toThrow();
        expect(probe.field.getOptions()).toEqual(OPTIONS);
    });

    test('does nothing when the block is not defined', () => {
        expect(() => installDnclMathopMenu({ Blocks: {} })).not.toThrow();
    });
});

describe('the menu of operator_mathop of scratch-blocks (#2640)', () => {
    const ScratchBlocks = require('scratch-blocks');
    ScratchBlocks.ScratchMsgs.setLocale('en');
    installDnclMathopMenu(ScratchBlocks);
    const makeField = () => new ScratchBlocks.Workspace().newBlock('operator_mathop').getField('OPERATOR');

    test('opens with the Japanese choices only in the Japanese mode', () => {
        const field = makeField();
        setDnclMathopMenuNarrowed(true);
        expect(field.getOptions(false).map((option) => option[1])).toEqual(DNCL_MATHOP_OPERATORS);
        setDnclMathopMenuNarrowed(false);
        expect(field.getOptions(false)).toHaveLength(14);
    });

    test('keeps "sin" of a project in the Japanese mode, not changed into "abs"', () => {
        const field = makeField();
        setDnclMathopMenuNarrowed(true);
        field.setValue('sin');
        expect(field.getValue()).toBe('sin');
        expect(field.getText()).toBe('sin');
    });
});
