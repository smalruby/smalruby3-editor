// ルビータブ・日本語タブのエディタの文とカーソルを、プログラムが直接書きかえる所を増やさない見張り。
// 直接 setValue・executeEdits・setPosition を呼ぶたびに、カーソルが飛ぶ・元に戻せない・打った字が消える不具合が出た。
// 文を入れかえるときは editorTextOf(editor).show(...) を使う（docs/ruby-editor/README.md の「エディタの文を入れかえるとき」）。
import fs from 'fs';
import path from 'path';

const CONTAINERS = path.resolve(__dirname, '../../../../src/containers');

// 人が自分で押した・打ったことの結果で、その場所を直す・その場所へ行くもの（件数も決める）
const ALLOWED = {
    'ruby-tab.jsx': 3, // 誤りの行へ行く（2 つ）・レッスンの［元に戻す］
    'ruby-tab/auto-correct-apply.js': 3, // 打った字の自動置換
    'ruby-tab/command-list-monaco.js': 1, // 命令一覧から入れる
    'ruby-tab/dncl-auto-outdent.js': 1, // 打った「そうでなければ」の字下げ
    'ruby-tab/dncl-runtime-warnings.js': 1, // 知らせを押して、その行へ行く
    'ruby-tab/editor-text.js': 3,
};

test('the texts and the cursor of the editor are changed only through editor-text.js', () => {
    const files = [
        'ruby-tab.jsx',
        '../lib/genai-ruby-adapter.js',
        ...fs
            .readdirSync(path.join(CONTAINERS, 'ruby-tab'))
            .filter((name) => /\.jsx?$/.test(name))
            .map((name) => `ruby-tab/${name}`),
    ];
    const found = {};
    files.forEach((file) => {
        const code = fs
            .readFileSync(path.join(CONTAINERS, file), 'utf8')
            .split('\n')
            .filter((line) => !/^\s*(?:\/\/|\*|\/\*)/.test(line))
            .join('\n');
        const calls = code.match(/\.(?:setValue|executeEdits|setPosition|pushEditOperations)\(/g);
        if (calls) found[file] = calls.length;
    });
    expect(found).toEqual(ALLOWED);
});

test('the editor of @monaco-editor/react is used only by synced-editor.jsx', () => {
    const names = fs.readdirSync(path.join(CONTAINERS, 'ruby-tab')).filter((name) => /\.jsx?$/.test(name));
    const users = ['ruby-tab.jsx', ...names.map((name) => `ruby-tab/${name}`)].filter((file) =>
        /from '@monaco-editor\/react'/.test(fs.readFileSync(path.join(CONTAINERS, file), 'utf8')),
    );
    expect(users).toEqual(['ruby-tab/synced-editor.jsx']);
});
