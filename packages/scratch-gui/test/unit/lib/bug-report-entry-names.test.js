import en from '../../../src/locales/en.js';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';

// 不具合の報告の入り口は 3 つある（「?」のメニュー・ルビーと日本語のタブのコードの上・スマホのドロワーの「ヘルプ」）。
// 「?」のメニューは gui.menuBar.reportBug、コードの上とドロワーは gui.smalruby3.gui.bugReport を使う。
// 「不具合を報告を押して」と言われた生徒がどの入り口でも探せるよう、名前をそろえる（docs/menu-bar/README.md の「「?」メニュー（ヘルプ）」）。
describe('bug report entry names', () => {
    test.each([
        ['en', en],
        ['ja', ja],
        ['ja-Hira', jaHira],
    ])('the help menu item has the same name as the link above the code in %s', (_name, messages) => {
        expect(messages['gui.menuBar.reportBug']).toBe(messages['gui.smalruby3.gui.bugReport']);
    });

    test('the Japanese name is 不具合を報告', () => {
        expect(ja['gui.menuBar.reportBug']).toBe('不具合を報告');
        expect(jaHira['gui.menuBar.reportBug']).toBe('ふぐあいをほうこく');
    });
});
