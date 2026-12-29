// 答えを書く問題の文言が、3 つの locale にそろっているか。
import { en, ja, jaHira } from '../../../../../src/lib/lessons/answer-problems/answer.locale';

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
