// 前の問から持ってくる値（問 1 の表・引き継いだ空欄）。正しい答えを出してよいのは「答えを見ながら」だけ。
import { earlierAnswers } from '../../../../../src/lib/lessons/answer-problems/earlier-answers';

const STEP = {
    id: 'c',
    showTable: 'a',
    carried: { from: 'b', names: ['ク', 'ケ'] },
    blanks: { ク: ['1', '2'], ケ: ['3', '4'], サ: ['5', '6'] },
    key: { ク: '2', ケ: '4', サ: '6' },
};
const answers = {
    a: { values: { '0-1': '9' }, answered: true },
    b: { values: { ク: '1' }, answered: true },
    c: { values: { サ: '5' }, answered: false },
};

describe('with the answers in sight', () => {
    test('the carried blanks have the right answers, whatever was chosen before', () => {
        expect(earlierAnswers(STEP, answers, false)).toMatchObject({
            tableValues: null,
            values: { ク: '2', ケ: '4', サ: '5' },
        });
    });

    test('they can be chosen again and emptied, here only', () => {
        const chosen = { ...answers, c: { values: { ク: '1', ケ: '' }, answered: true } };
        const { ownerOf, values } = earlierAnswers(STEP, chosen, false);
        expect(values).toEqual({ ク: '1', ケ: '' });
        expect(['ク', 'サ'].map(ownerOf)).toEqual(['c', 'c']);
    });
});

describe('with the answers of the student', () => {
    test('the carried blanks and the table have what was written, and a blank not chosen stays empty', () => {
        const { ownerOf, tableValues, values } = earlierAnswers(STEP, answers, true);
        expect(values).toEqual({ ク: '1', ケ: '', サ: '5' });
        expect(tableValues).toEqual({ '0-1': '9' });
        // 選び直すと、問 2 の答えが変わる
        expect(['ク', 'ケ', 'サ'].map(ownerOf)).toEqual(['b', 'b', 'c']);
    });

    test('nothing written yet', () => {
        expect(earlierAnswers(STEP, {}, true)).toMatchObject({ tableValues: {}, values: { ク: '', ケ: '' } });
    });
});

test('a problem which carries nothing has only its own answers', () => {
    const plain = { id: 'b', blanks: STEP.blanks, key: STEP.key };
    [true, false].forEach((isOwn) =>
        expect(earlierAnswers(plain, answers, isOwn)).toMatchObject({ tableValues: null, values: { ク: '1' } }),
    );
});
