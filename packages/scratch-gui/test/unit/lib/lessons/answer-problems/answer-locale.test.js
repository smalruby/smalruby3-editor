// 答えを書く問題の文言が、3 つの locale にそろっているか。
import { en, ja, jaHira } from '../../../../../src/lib/lessons/answer-problems/answer.locale';
import { ARRAY_INDEX } from '../../../../../src/lib/lessons/answer-problems/array-index';
import { FULL_PRACTICE } from '../../../../../src/lib/lessons/answer-problems/full-practice';
import { NESTED_LOOPS } from '../../../../../src/lib/lessons/answer-problems/nested-loops';
import { TIME_MODEL } from '../../../../../src/lib/lessons/answer-problems/time-model';
import { TRACE_TABLE } from '../../../../../src/lib/lessons/answer-problems/trace-table';

// 「{count}」と、複数形で書き分ける「{count, plural, …}」のどちらも、引数の名前だけにする
const placeholders = (text) => [...text.matchAll(/\{(\w+)[,}]/g)].map(([, name]) => name).sort();

test('the three locales have the same keys and the same placeholders', () => {
    expect(Object.keys(jaHira).sort()).toEqual(Object.keys(ja).sort());
    expect(Object.keys(en).sort()).toEqual(Object.keys(ja).sort());
    Object.keys(ja).forEach((id) => {
        expect({ id, all: [en, jaHira].map((l) => placeholders(l[id])) }).toEqual({
            id,
            all: [placeholders(ja[id]), placeholders(ja[id])],
        });
    });
});

test('ja-Hira has no kanji and en has no Japanese', () => {
    Object.entries(jaHira).forEach(([id, text]) =>
        expect({ id, text }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) }),
    );
    Object.entries(en).forEach(([id, text]) =>
        expect({ id, text }).toEqual({ id, text: expect.not.stringMatching(/[\p{Script=Han}ぁ-ヶ]/u) }),
    );
});

// 1024×600 では、ボタンの右の 1 行に収める。次の行に落ちると、ヒントの吹き出しが上がって、書きかえる行を隠す
test('the place to follow line by line is not longer in ja-Hira than in ja', () => {
    ['position', 'finished']
        .map((name) => `gui.lessons.answer.${name}`)
        .forEach((id) => expect(jaHira[id].length).toBeLessThanOrEqual(ja[id].length));
});

// 「(03) が「次に動く」になる回数を数えましょう」のように、画面の言葉を「」で指す。いまの場所の文を変えたら、いっしょに直す
// （英語の文は、画面の言葉を引いていない）
test.each([
    ['ja', ja, '次に動く'],
    ['ja-Hira', jaHira, 'つぎは {line}'],
])('the advice to count in %s quotes the words of the place to follow', (_, messages, words) => {
    expect(messages['gui.lessons.answer.position']).toContain(words);
    expect(messages['gui.lessons.answer.followCount']).toContain(`「${words}」`);
});

describe('the names of the challenges', () => {
    const ids = [TRACE_TABLE, ARRAY_INDEX, NESTED_LOOPS, TIME_MODEL, FULL_PRACTICE].flatMap((course) =>
        course.lessons.flatMap((lesson) => lesson.steps.map((step) => step.id)),
    );
    const nameOf = (locale, id) => locale[`gui.lessons.challenge.${id}.name`];

    // 先生が「『直す』をやりましょう」と名前で言っても、ほかの表示の生徒が見つけられるように。
    test.each([
        ['ja-Hira', jaHira],
        ['en', en],
    ])('are the same in %s exactly when they are the same in ja', (_, locale) => {
        expect(ids).toHaveLength(52);
        ids.forEach((id) => {
            const sameAs = (strings) => ids.filter((other) => nameOf(strings, other) === nameOf(strings, id));
            expect({ id, sameNames: sameAs(locale) }).toEqual({ id, sameNames: sameAs(ja) });
        });
    });

    // 「途中の値」も答える問題は、課題の 1 行でもそう言う
    test('a challenge which asks for a value on the way says so in its name and its task', () => {
        const wordsOf = (id) =>
            [ja, jaHira, en].map((locale) => [nameOf(locale, id), locale[`gui.lessons.challenge.${id}.task`]]);
        ['nested-loops-l1-count', 'time-model-l3-count'].forEach((id) =>
            expect(wordsOf(id)).toEqual([
                ['回数と途中の値', '表を見ながら、回数と途中の値を答えましょう'],
                ['かいすうととちゅうのあたい', 'ひょうをみながら、かいすうととちゅうのあたいをこたえましょう'],
                [
                    'Count the runs and read a value',
                    'Look at the table and answer how many times a line runs and a value on the way',
                ],
            ]),
        );
    });

    test.each([
        ['l1', '書きかえる', 'かきかえる', 'Change the program'],
        ['l2', '直す', 'なおす', 'Fix the program'],
        ['l3', '書き足す', 'かきたす', 'Add to the program'],
    ])('of the edit challenge in %s', (lesson, ...names) => {
        ['trace-table', 'array-index'].forEach((course) =>
            expect([ja, jaHira, en].map((locale) => nameOf(locale, `${course}-${lesson}-edit`))).toEqual(names),
        );
    });
});
