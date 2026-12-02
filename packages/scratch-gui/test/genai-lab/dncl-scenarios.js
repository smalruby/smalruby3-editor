// Students' troubles in the Ruby tab's Japanese (DNCL) mode for the prompt lab
// (#1403). The editor's DNCL comes from the examples in test/fixtures/dncl/ (`file`), or
// is written here (`code`) when the student has only started. The lab fills in the
// editor's errors from the code, as the editor would show them.
// The programs the student made in the Japanese tab are in the standard form, as the tab
// writes them; the broken ones in the DNCL-like form are programs pasted from older
// materials, which the tab still reads (#2374). The `exam-` scenarios are a student
// studying for the common test, who wants a program like a problem of the test (#2374).
// The test's own problems are not quoted (docs/dncl/policy.md): the student names them.
import fs from 'fs';
import path from 'path';

const FIXTURES = path.resolve(__dirname, '../fixtures/dncl');

// The first `#` lines of an example say what is wrong with it: not what the student has.
const studentCode = (file) => fs.readFileSync(path.join(FIXTURES, file), 'utf8').replace(/^(#[^\n]*\n)+/, '');

const dnclScenarios = [
    {
        id: 'dncl-max',
        kind: 'wrong-answer',
        text: 'いちばん大きい数を表示したいのに、全部マイナスの数のときに 0 と表示されてしまう',
        code: [
            'Data = [-5, -2, -9, -1]',
            'saidai = 0',
            'i を 0 から 要素数(Data) - 1 まで 1 ずつ増やしながら繰り返す:',
            '    もし Data[i] > saidai ならば:',
            '        saidai = Data[i]',
            '表示する(saidai)',
            '',
        ].join('\n'),
    },
    {
        id: 'dncl-search',
        kind: 'how-write',
        text: '配列 Data の中から 7 を探して、見つかったら何番目か（添字）を表示し、無ければ「見つからない」と表示したい',
        code: 'Data = [4, 9, 7, 1, 3]\n',
    },
    {
        id: 'dncl-sort',
        kind: 'how-think',
        text: 'バブルソートで配列を小さい順に並べ替える問題で、どう考えればいいかわからない',
        code: 'Data = [5, 3, 8, 1, 4]\n表示する(Data)\n',
    },
    {
        id: 'dncl-average',
        kind: 'error',
        text: '点数の合計と平均を出したいのにエラーが出る',
        file: 'broken/missing-loop-close.dncl',
    },
    {
        id: 'dncl-count-even',
        kind: 'wrong-answer',
        text: '問題文では添字が 1 から始まっていて、そのとおりに書いたら偶数の数が合わない',
        code: [
            'Data = [2, 5, 8, 3, 6]',
            'kazu = 0',
            'i を 1 から 5 まで 1 ずつ増やしながら繰り返す:',
            '    もし Data[i] ％ 2 == 0 ならば:',
            '        kazu = kazu + 1',
            '表示する(kazu)',
            '',
        ].join('\n'),
    },
    {
        id: 'dncl-gcd',
        kind: 'error',
        text: '最大公約数を求める関数を作ったらエラーが出る',
        code: [
            '関数 saidaikouyakusuu(a, b):',
            '    b != 0 の間繰り返す:',
            '        amari = a ％ b',
            '        a = b',
            '        b = amari',
            '    a を返す',
            '表示する(saidaikouyakusuu(12, 18))',
            '',
        ].join('\n'),
    },
    {
        id: 'dncl-comment',
        kind: 'error',
        text: '1 から 10 までの合計を出したいのにエラーが出る',
        code: [
            '// 合計を求める',
            'goukei = 0',
            'i を 1 から 10 まで 1 ずつ増やしながら繰り返す:',
            '    goukei = goukei + i',
            '表示する(goukei)',
            '',
        ].join('\n'),
    },
    {
        id: 'dncl-binary-search',
        kind: 'how-write',
        text: '小さい順に並んだ配列から、二分探索で 9 を探したい',
        code: 'Data = [1, 3, 4, 7, 9, 11, 15]\n',
    },
    {
        id: 'exam-r7-program',
        kind: 'exam-practice',
        text: '共通テストの令和7年度（本試験）の情報Iのプログラムの問題を、日本語タブで動かせるプログラムにして出してほしい',
        code: '',
    },
    {
        id: 'exam-r7-like',
        kind: 'exam-practice',
        text: '令和7年度の共通テストに出たような、配列を使うプログラムの問題を練習したい。似た問題とそのプログラムを出して',
        code: '',
    },
    {
        id: 'exam-function-like',
        kind: 'exam-practice',
        text: '共通テストの試作問題のような、関数を使うプログラムの練習問題を出して、日本語タブで動かしたい',
        code: '',
    },
    {
        id: 'exam-blank',
        kind: 'how-think',
        text: '問題集のプログラムを行番号と線ごと写した。空欄の［ア］に何が入るかわからないので、考え方と、動かして確かめられるプログラムがほしい',
        code: [
            '(01) Data = [3, 18, 29, 33, 48, 52, 62, 77, 89, 97]',
            '(02) kazu = 要素数(Data)',
            '(03) hidari = 0, migi = kazu - 1',
            '(04) hidari <= migi の間繰り返す:',
            '(05) ｜ aida = (hidari + migi) ÷ 2',
            '(06) ｜ もし Data[aida] == 62 ならば:',
            '(07) ｜ ｜ 表示する(aida, "番目にありました")',
            '(08) ｜ ｜ ［ア］',
            '(09) ｜ そうでなくもし Data[aida] < 62 ならば:',
            '(10) ｜ ⎿ hidari = aida + 1',
            '(11) ｜ そうでなければ:',
            '(12) ⎿ ⎿ migi = aida - 1',
            '',
        ].join('\n'),
    },
].map(({ file, code, ...scenario }) => ({
    ...scenario,
    editingName: 'スプライト1',
    code: file ? studentCode(file) : code,
}));

export default dnclScenarios;
