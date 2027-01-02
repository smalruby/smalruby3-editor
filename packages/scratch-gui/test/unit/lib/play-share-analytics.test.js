/* eslint-env jest */
// 作品をスマホで見せる数の計測（EPIC #5707 A9: クラスや人が分かる値を入れない）
import { trackPlayShare } from '../../../src/lib/play-share-analytics.js';

describe('trackPlayShare', () => {
    test.each(['issued', 'opened', 'not_opened'])('%s は、数えるための名前だけを送る', (action) => {
        const send = jest.fn();
        trackPlayShare(action, send);
        expect(send.mock.calls).toEqual([[{ category: 'play_share', action }]]);
    });

    test('決めた 3 つのほかは送らない', () => {
        const send = jest.fn();
        ['7hkm3wpx', 'toString', '', null].forEach((action) => trackPlayShare(action, send));
        expect(send).not.toHaveBeenCalled();
    });

    test('計測の失敗で、動きを止めない', () => {
        const send = () => {
            throw new Error('blocked');
        };
        expect(() => trackPlayShare('issued', send)).not.toThrow();
    });
});
