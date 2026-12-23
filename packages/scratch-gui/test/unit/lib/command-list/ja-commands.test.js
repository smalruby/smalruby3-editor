import { filterCommands, insertCommand } from '../../../../src/lib/command-list/command-list';
import {
    JA_COMMAND_LANGUAGE,
    japaneseCommandLanguage,
    snippetToCommandText,
} from '../../../../src/lib/command-list/ja-commands';
import { DNCL_BUILTIN_NAMES } from '../../../../src/lib/dncl/ja-notation-table';
import { KOSHIEN_FUNCTIONS } from '../../../../src/lib/dncl/koshien-ja-notation';

const byId = (id) => JA_COMMAND_LANGUAGE.commands.find((c) => c.id === id);
const ids = (query) => filterCommands(JA_COMMAND_LANGUAGE, query).flatMap((g) => g.commands.map((c) => c.id));

describe('command-list: snippetToCommandText', () => {
    test('makes the placeholders of words blanks and keeps the values', () => {
        expect(snippetToCommandText('もし ${1:条件} ならば:\n    ${2}')).toBe('もし □ ならば:\n    □');
        expect(snippetToCommandText('${1:i} を ${2:1} から ${3:10} まで')).toBe('i を 1 から 10 まで');
        expect(snippetToCommandText('表示する(${1})')).toBe('表示する(□)');
        expect(snippetToCommandText('表示する($1)$0')).toBe('表示する(□)□');
    });
});

describe('command-list: the Japanese commands', () => {
    test('has every built-in function of the Japanese mode', () => {
        for (const name of DNCL_BUILTIN_NAMES) {
            expect(JA_COMMAND_LANGUAGE.commands.some((c) => c.text.startsWith(`${name}(`))).toBe(true);
        }
    });

    test('writes the blocks in the standard form, from the snippets', () => {
        expect(byId('if').text).toBe('もし □ ならば:\n    □');
        expect(byId('if').kind).toBe('statement');
        expect(byId('for-up').text).toBe('i を 1 から 10 まで 1 ずつ増やしながら繰り返す:\n    □');
        expect(byId('function').text).toBe('関数 □(□):\n    □');
    });

    test('tells values from statements', () => {
        expect(byId('add').kind).toBe('value');
        expect(byId('random').kind).toBe('value');
        expect(byId('input-integer').kind).toBe('value');
        expect(byId('display').kind).toBe('statement');
        expect(byId('assign').kind).toBe('statement');
    });

    test('writes the logic as the standard form writes it', () => {
        expect(byId('and').text).toBe('□ and □');
        expect(byId('or').text).toBe('□ or □');
        expect(byId('not').text).toBe('not □');
    });

    test('has the commands of a table in the console (issue #3676)', () => {
        const commands = ['make-table', 'table-element', 'assign-table-element'].map(byId);
        expect(commands.map((c) => [c.name, c.category, c.kind, c.text])).toEqual([
            ['表を作る', 'console', 'statement', '□ = [[0, 0, 0]]'],
            ['表の要素', 'console', 'value', '□[□,□]'],
            ['表の要素を変える', 'console', 'statement', '□[□,□] = □'],
        ]);
        expect(ids('にじげん')).toEqual(['make-table', 'table-element', 'assign-table-element']);
    });

    test('finds by the reading in hiragana', () => {
        expect(ids('ひょうじ')).toEqual(['display']);
        expect(ids('くりかえ')).toEqual(['for-up', 'for-down', 'while']);
        expect(ids('ランダム')).toEqual(['random']);
    });

    test('does not find by the category name', () => {
        expect(ids('制御')).toEqual([]);
        expect(ids('表示と入力')).toEqual([]);
    });

    test('goes one level deeper after a line ending with a colon', () => {
        const text = 'もし x > 0 ならば:';
        const r = insertCommand({ text, selectionStart: 3, selectionEnd: 3 }, byId('display'), JA_COMMAND_LANGUAGE);
        expect(r.text).toBe('もし x > 0 ならば:\n    表示する(□)');
    });

    test('takes a full-width colon too', () => {
        expect(JA_COMMAND_LANGUAGE.opensBlock('そうでなければ：')).toBe(true);
        expect(JA_COMMAND_LANGUAGE.opensBlock('表示する(":")')).toBe(false);
        expect(JA_COMMAND_LANGUAGE.opensBlock('もし x > 0 ならば:  # 正のとき')).toBe(true);
        expect(JA_COMMAND_LANGUAGE.opensBlock('表示する(x)  # 例:')).toBe(false);
    });
});

describe('command-list: the koshien commands of the Japanese mode', () => {
    const withKoshien = japaneseCommandLanguage({ koshien: true });
    const koshienIds = (language) => language.commands.filter((c) => c.category === 'koshien').map((c) => c.id);

    test('are listed only when the koshien extension is loaded', () => {
        expect(koshienIds(japaneseCommandLanguage({ koshien: false }))).toEqual([]);
        expect(koshienIds(JA_COMMAND_LANGUAGE)).toEqual([]);
        expect(koshienIds(withKoshien).length).toBeGreaterThan(10);
    });

    test('has every koshien command of the Japanese mode', () => {
        for (const name of Object.keys(KOSHIEN_FUNCTIONS)) {
            expect(withKoshien.commands.some((c) => c.category === 'koshien' && c.text.includes(`${name}(`))).toBe(
                true,
            );
        }
    });

    test('writes the commands that put their result into a list as an assignment', () => {
        const command = (id) => withKoshien.commands.find((c) => c.id === id);
        expect(command('koshien-connect-game').text).toBe('ゲームに接続する("player1")');
        expect(command('koshien-calc-goal-route').text).toBe('経路 = ゴールまでの最短経路()');
        expect(command('koshien-calc-goal-route').kind).toBe('statement');
        expect(command('koshien-move-to').text).toBe('移動する(□)');
        expect(command('koshien-player').text).toBe('自分の座標()');
        expect(command('koshien-player').kind).toBe('value');
    });

    test('finds by the reading in hiragana', () => {
        const found = filterCommands(withKoshien, 'いどう').flatMap((g) => g.commands.map((c) => c.id));
        expect(found).toEqual(['koshien-move-to']);
    });
});
