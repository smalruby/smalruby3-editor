import { CATEGORY_MESSAGES } from '../../../../src/components/command-list/messages';
import {
    defineCommandLanguage,
    filterCommands,
    insertCommand,
    narrowCommandLanguage,
} from '../../../../src/lib/command-list/command-list';
import {
    RUBY_COMMAND_CATEGORIES,
    RUBY_COMMAND_LANGUAGE,
    rubyLessonCommandLanguage,
    rubyOpensBlock,
} from '../../../../src/lib/command-list/ruby-commands';
import { allowedBlocksToIds } from '../../../../src/lib/lesson-dynamic-categories';
import { COURSES, courseLessons, findChallenge, LANGUAGES } from '../../../../src/lib/lessons/courses';
import { rubyToBlocksXml } from '../../../../src/lib/lessons/hint-blocks';

const byId = (id) => RUBY_COMMAND_LANGUAGE.commands.find((c) => c.id === id);
const ids = (language, query = '') => filterCommands(language, query).flatMap((g) => g.commands.map((c) => c.id));

/**
 * A program that has the command as the converter can read it: a value goes in
 * `say(...)`, and a block gets a body (an empty one is not converted).
 * @param {object} command - The command.
 * @returns {string} The Ruby.
 */
const programOf = (command) => {
    if (command.kind === 'value') return `say(${command.text})\n`;
    const lines = command.text.split('\n');
    if (lines.length === 1) return `${command.text}\n`;
    return `${lines
        .map((line, i) => (i < lines.length - 1 && rubyOpensBlock(line) ? `${line}\n  sleep(1)` : line))
        .join('\n')}\n`;
};

describe('command-list: the Ruby commands', () => {
    test('are in the categories of the block palette, in its order', () => {
        expect(RUBY_COMMAND_LANGUAGE.categories.map((c) => c.id)).toEqual([
            'motion',
            'looks',
            'sound',
            'events',
            'control',
            'sensing',
            'operators',
            'variables',
            'lists',
            'music',
            'pen',
        ]);
        expect(RUBY_COMMAND_CATEGORIES.find((c) => c.id === 'events').color).toBe('#FFBF00');
    });

    test('every command says which blocks it is', () => {
        for (const command of RUBY_COMMAND_LANGUAGE.commands) {
            expect(command.opcodes.length).toBeGreaterThan(0);
        }
    });

    test('are written in Ruby version 2, without a blank', () => {
        expect(byId('when-flag-clicked').text).toBe('when_flag_clicked do\nend');
        expect(byId('say-for-secs').text).toBe('say("こんにちは！", 2)');
        for (const command of RUBY_COMMAND_LANGUAGE.commands) {
            expect(command.text).not.toContain('□');
            expect(command.text).not.toMatch(/self\.when/);
        }
    });

    test.each(RUBY_COMMAND_LANGUAGE.commands.map((c) => [c.id, c]))(
        '%s becomes the block it says',
        async (_id, command) => {
            const { xml, errors } = await rubyToBlocksXml(null, null, programOf(command));
            expect(errors).toEqual([]);
            for (const opcode of command.opcodes) {
                expect(xml).toContain(`type="${opcode}"`);
            }
        },
    );

    test('finds a command by its reading', () => {
        expect(ids(RUBY_COMMAND_LANGUAGE, 'いう')).toEqual(['say-for-secs', 'say']);
        expect(ids(RUBY_COMMAND_LANGUAGE, 'move')).toEqual(['move']);
    });

    test('has the arithmetic and the item of a list', () => {
        expect(byId('add').text).toBe('x + 1');
        expect(byId('subtract').text).toBe('x - 1');
        expect(byId('multiply').text).toBe('x * 2');
        expect(byId('divide').text).toBe('360 / 4');
        expect(byId('list-item').text).toBe('$list[0]');
        expect(ids(RUBY_COMMAND_LANGUAGE, 'けいさん')).toEqual(['add', 'subtract', 'multiply', 'divide']);
        expect(ids(RUBY_COMMAND_LANGUAGE, 'ひく')).toEqual(['subtract']);
        expect(ids(RUBY_COMMAND_LANGUAGE, 'わりざん')).toEqual(['divide']);
        expect(ids(RUBY_COMMAND_LANGUAGE, 'ばんめ')).toEqual(['list-item']);
    });
});

describe('command-list: the Ruby commands of the extensions and the clones', () => {
    test('puts the pen and the music in categories of their own, after the blocks', () => {
        expect(byId('pen-down')).toMatchObject({ category: 'pen', text: 'pen.down' });
        expect(byId('rest')).toMatchObject({ category: 'music', text: 'music.rest(1)' });
        expect(RUBY_COMMAND_CATEGORIES.find((c) => c.id === 'pen').color).toBe('#0FBD8C');
    });

    test('every category has its heading', () => {
        for (const category of RUBY_COMMAND_CATEGORIES) {
            expect(CATEGORY_MESSAGES[category.id]).toBeDefined();
        }
    });

    test('finds them by their reading', () => {
        expect(ids(RUBY_COMMAND_LANGUAGE, 'くろーん')).toEqual([
            'when-start-as-a-clone',
            'create-clone',
            'delete-this-clone',
        ]);
        expect(ids(RUBY_COMMAND_LANGUAGE, 'ぺん')).toEqual(['pen-clear', 'pen-down']);
        expect(ids(RUBY_COMMAND_LANGUAGE, 'はく')).toEqual(['play-drum', 'rest', 'play-note']);
    });

    test('lists the clones in the writing challenge of R5', () => {
        const { allowedBlocks } = findChallenge('ruby5-l2-write').challenge;
        const listed = ids(rubyLessonCommandLanguage({ inLesson: true, allowedBlocks }));
        expect(listed).toEqual(expect.arrayContaining(['create-clone', 'delete-this-clone', 'show', 'hide']));
    });
});

describe('command-list: rubyOpensBlock', () => {
    test('opens after do, a block parameter, if, else and until', () => {
        expect(rubyOpensBlock('when_flag_clicked do')).toBe(true);
        expect(rubyOpensBlock('  3.times do |i|')).toBe(true);
        expect(rubyOpensBlock('  if x > 0')).toBe(true);
        expect(rubyOpensBlock('  else')).toBe(true);
        expect(rubyOpensBlock('until x > 0')).toBe(true);
    });

    test('does not open after a statement or end', () => {
        expect(rubyOpensBlock('  move(10)')).toBe(false);
        expect(rubyOpensBlock('end')).toBe(false);
        expect(rubyOpensBlock('  say("do")')).toBe(false);
        expect(rubyOpensBlock('  ifx = 1')).toBe(false);
    });
});

describe('command-list: a Ruby command goes into the text', () => {
    test('a statement after a hat goes one level deeper', () => {
        const text = 'when_flag_clicked do\nend\n';
        const { text: after } = insertCommand(
            { text, selectionStart: 20, selectionEnd: 20 },
            byId('move'),
            RUBY_COMMAND_LANGUAGE,
        );
        expect(after).toBe('when_flag_clicked do\n  move(10)\nend\n');
    });

    test('a block keeps its end at the indent where it goes', () => {
        const text = 'when_flag_clicked do\nend\n';
        const { text: after } = insertCommand(
            { text, selectionStart: 20, selectionEnd: 20 },
            byId('loop'),
            RUBY_COMMAND_LANGUAGE,
        );
        expect(after).toBe('when_flag_clicked do\n  loop do\n  end\nend\n');
    });
});

describe('command-list: narrowCommandLanguage', () => {
    test('keeps only the commands of the allowed blocks', () => {
        const narrowed = narrowCommandLanguage(RUBY_COMMAND_LANGUAGE, [
            'event_whenthisspriteclicked',
            'looks_sayforsecs',
            'looks_nextcostume',
        ]);
        expect(ids(narrowed)).toEqual(['say-for-secs', 'next-costume', 'when-clicked']);
        expect(narrowed.narrowed).toBe(true);
        expect(narrowed.categories).toBe(RUBY_COMMAND_LANGUAGE.categories);
    });

    test('keeps the language as it is when nothing is narrowed', () => {
        expect(narrowCommandLanguage(RUBY_COMMAND_LANGUAGE, null)).toBe(RUBY_COMMAND_LANGUAGE);
    });

    test('leaves no command when no allowed block has one', () => {
        expect(narrowCommandLanguage(RUBY_COMMAND_LANGUAGE, ['pen_stamp']).commands).toEqual([]);
    });

    test('drops a command that has no blocks', () => {
        const language = defineCommandLanguage({
            id: 't',
            indentUnit: '  ',
            opensBlock: () => false,
            commands: [{ id: 'a', name: 'a', category: 'control', kind: 'statement', text: 'a', reading: '' }],
        });
        expect(narrowCommandLanguage(language, ['control_wait']).commands).toEqual([]);
    });
});

describe('command-list: defineCommandLanguage with its own categories', () => {
    test('checks the categories of the language', () => {
        expect(() =>
            defineCommandLanguage({
                id: 't',
                indentUnit: '  ',
                opensBlock: () => false,
                categories: [{ id: 'motion', color: '#4C97FF' }],
                commands: [{ id: 'a', name: 'a', category: 'control', kind: 'statement', text: 'a', reading: '' }],
            }),
        ).toThrow('unknown category control');
    });
});

describe('command-list: rubyLessonCommandLanguage', () => {
    test('has no list out of a lesson', () => {
        expect(rubyLessonCommandLanguage({ inLesson: false, allowedBlocks: null })).toBe(null);
    });

    test('lists the commands of the allowedBlocks of the challenge, strings and objects alike', () => {
        const language = rubyLessonCommandLanguage({
            inLesson: true,
            allowedBlocks: {
                event: [{ opcode: 'event_whenkeypressed', fields: { KEY_OPTION: 'space' } }],
                looks: ['looks_sayforsecs'],
            },
        });
        expect(ids(language)).toEqual(['say-for-secs', 'when-key-pressed']);
        expect(language.narrowed).toBe(true);
    });

    test('lists every command when the challenge does not narrow the palette', () => {
        expect(rubyLessonCommandLanguage({ inLesson: true, allowedBlocks: null })).toBe(RUBY_COMMAND_LANGUAGE);
        expect(rubyLessonCommandLanguage({ inLesson: true, allowedBlocks: { motion: [] } })).toBe(
            RUBY_COMMAND_LANGUAGE,
        );
    });

    test('lists the division in the writing challenges of R2', () => {
        for (const id of ['ruby2-l2-write', 'ruby2-l3-write']) {
            const { allowedBlocks } = findChallenge(id).challenge;
            expect(ids(rubyLessonCommandLanguage({ inLesson: true, allowedBlocks }))).toContain('divide');
        }
    });

    test('lists the item of a list and the subtraction in the writing challenge of R3', () => {
        const { allowedBlocks } = findChallenge('ruby3-l2-write').challenge;
        const listed = ids(rubyLessonCommandLanguage({ inLesson: true, allowedBlocks }));
        expect(listed).toContain('list-item');
        expect(listed).toContain('subtract');
        expect(listed).not.toContain('add');
    });

    test('has no list when no command is of the blocks of the challenge', () => {
        expect(rubyLessonCommandLanguage({ inLesson: true, allowedBlocks: { pen: ['pen_stamp'] } })).toBe(null);
    });

    test('has a command for every block of the challenges of the Ruby courses', () => {
        const opcodes = new Set(RUBY_COMMAND_LANGUAGE.commands.flatMap((c) => c.opcodes));
        const missing = [];
        let checked = 0;
        for (const course of COURSES.filter((c) => c.language === LANGUAGES.RUBY)) {
            for (const lesson of courseLessons(course)) {
                for (const challenge of lesson.challenges) {
                    for (const opcode of allowedBlocksToIds(challenge.allowedBlocks) || []) {
                        checked += 1;
                        if (!opcodes.has(opcode)) missing.push(`${challenge.id}: ${opcode}`);
                    }
                }
            }
        }
        // Not passing for nothing, when no course or no block is found
        expect(checked).toBeGreaterThan(0);
        expect(missing).toEqual([]);
    });
});
