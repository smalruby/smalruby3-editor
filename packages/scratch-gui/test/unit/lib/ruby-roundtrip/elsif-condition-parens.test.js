// === Smalruby: This file is Smalruby-specific (a calculation in parentheses in `elsif`, issue #5285) ===
/**
 * `elsif @a < (2 + 1)` was the error of a value written as a line by itself, though `if @a < (2 + 1)` was
 * converted: the statements in the parentheses were checked as the body of the `else`, where the `if` of
 * `elsif` is placed. The other conditions and arguments are tested too, so that all of them stay the same.
 */
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    expectRoundTrip,
} from '../../helpers/ruby-roundtrip-helper';

const lines = (...parts) => parts.join('\n');
const G = lines('def g(n)', '  return n * 10', 'end', '', '');

// name, the condition, and how it is written back (the parentheses that are not needed are not kept)
const CONDITIONS = [
    ['a calculation on the right', '@a < (2 + 1)', '@a < 2 + 1'],
    ['a calculation on the left', '(@a + 1) < 3', '@a + 1 < 3'],
    ['a calculation in a calculation', '@a < 1 + (@a + 1)', '@a < 1 + (@a + 1)'],
    ['the whole condition', '(@a < 3)', '@a < 3'],
    ['conditions in parentheses', '(@a < 3) && (@a > 1)', '@a < 3 && @a > 1'],
    ['not', '!(@a < 3)', '!(@a < 3)'],
    ['a variable', '(@a) < 3', '@a < 3'],
];

const PLACES = [
    ['if', (cond) => lines(`if ${cond}`, '  move(1)', 'end')],
    ['elsif', (cond) => lines('if @b == 1', '  move(2)', `elsif ${cond}`, '  move(1)', 'end')],
    [
        'the second elsif',
        (cond) => lines('if @b == 1', '  move(2)', 'elsif @b == 2', '  move(3)', `elsif ${cond}`, '  move(1)', 'end'),
    ],
    [
        'elsif with else',
        (cond) => lines('if @b == 1', '  move(2)', `elsif ${cond}`, '  move(1)', 'else', '  move(3)', 'end'),
    ],
    ['unless', (cond) => lines(`unless ${cond}`, '  move(1)', 'end')],
    ['until', (cond) => lines(`until ${cond}`, '  move(1)', 'end')],
    ['while', (cond) => lines(`while ${cond}`, '  move(1)', 'end')],
];

describe('Ruby Roundtrip: a calculation in parentheses in a condition (issue #5285)', () => {
    let target, converter;

    beforeEach(() => {
        const made = makeSpriteTarget();
        target = made.target;
        setupRubyGenerator();
        converter = makeConverter(target, made.runtime, { version: '2' });
    });

    const roundTrip = (code, expected = null) => expectRoundTrip(converter, target, code, expected, { version: '2' });

    describe.each(PLACES)('%s', (_place, write) => {
        test.each(CONDITIONS)('%s', async (_name, cond, written) => {
            await roundTrip(write(cond), write(written));
        });
    });

    test('a call of a method in the parentheses of elsif', async () => {
        const write = (cond) => `${G}${PLACES[1][1](cond)}`;
        await roundTrip(write('@a < (g(1) + 1)'), write('@a < g(1) + 1'));
    });

    // `elsif` has no place for the command before the condition, so it is written back as an `if` in `else`
    test('a command before the condition in the parentheses of elsif', async () => {
        const code = PLACES[1][1]('(@c = 5; @a < 3)');
        const written = lines(
            'if @b == 1',
            '  move(2)',
            'else',
            '  @c = 5',
            '  if @a < 3',
            '    move(1)',
            '  end',
            'end',
        );
        await roundTrip(code, written);
        await roundTrip(written);
    });

    // The value of `case` is kept as written in a comment, so it keeps the parentheses
    test('case / when', async () => {
        const write = (subject, value) => lines(`case ${subject}`, `when ${value}`, '  move(1)', 'end');
        await roundTrip(write('(@a + 1)', '(2 + 1)'), write('(@a + 1)', '2 + 1'));
    });

    test('an argument in the body of elsif', async () => {
        const write = (value) => lines('if @b == 1', '  move(2)', 'elsif @a < 3', `  move(${value})`, 'end');
        await roundTrip(write('1 + (@a + 1)'));
    });

    // The bodies are still checked
    test.each([
        ['elsif', lines('if @b == 1', '  move(2)', 'elsif @a < (2 + 1)', '  2 + 1', 'end')],
        ['else after elsif', lines('if @b == 1', '  move(2)', 'elsif @a < 3', 'else', '  2 + 1', 'end')],
    ])('a value written as a line by itself in the body of %s is still an error', async (_name, code) => {
        const row = code.split('\n').indexOf('  2 + 1');
        expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].row).toBe(row);
        expect(converter.errors[0].text).toContain('"2 + 1" is a value');
    });
});
