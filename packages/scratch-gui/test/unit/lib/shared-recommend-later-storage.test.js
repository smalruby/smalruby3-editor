/* eslint-env jest */
import {
    RECOMMEND_LATER_LIMIT,
    RECOMMEND_LATER_STORAGE_KEY,
    isRecommendLater,
    rememberRecommendLater,
} from '../../../src/lib/shared-recommend-later-storage.js';

describe('shared recommend "later" storage (#3020)', () => {
    beforeEach(() => window.localStorage.clear());

    test('uses a smalruby: key', () => {
        expect(RECOMMEND_LATER_STORAGE_KEY).toBe('smalruby:classroom:sharedRecommendLater');
    });

    test('remembers per post', () => {
        expect(isRecommendLater('s1')).toBe(false);
        rememberRecommendLater('s1');
        expect(isRecommendLater('s1')).toBe(true);
        expect(isRecommendLater('s2')).toBe(false);
        expect(JSON.parse(window.localStorage.getItem(RECOMMEND_LATER_STORAGE_KEY))).toEqual(['s1']);
    });

    test('does not store the same post twice', () => {
        rememberRecommendLater('s1');
        rememberRecommendLater('s1');
        expect(JSON.parse(window.localStorage.getItem(RECOMMEND_LATER_STORAGE_KEY))).toEqual(['s1']);
    });

    test('a broken value reads as nothing remembered', () => {
        window.localStorage.setItem(RECOMMEND_LATER_STORAGE_KEY, '{oops');
        expect(isRecommendLater('s1')).toBe(false);
        rememberRecommendLater('s1');
        expect(isRecommendLater('s1')).toBe(true);
    });

    test('keeps only the newest posts', () => {
        for (let i = 0; i < RECOMMEND_LATER_LIMIT + 5; i++) rememberRecommendLater(`s${i}`);
        const stored = JSON.parse(window.localStorage.getItem(RECOMMEND_LATER_STORAGE_KEY));
        expect(stored).toHaveLength(RECOMMEND_LATER_LIMIT);
        expect(isRecommendLater('s0')).toBe(false);
        expect(isRecommendLater(`s${RECOMMEND_LATER_LIMIT + 4}`)).toBe(true);
    });

    test('ignores an empty id', () => {
        rememberRecommendLater('');
        expect(isRecommendLater('')).toBe(false);
        expect(window.localStorage.getItem(RECOMMEND_LATER_STORAGE_KEY)).toBeNull();
    });
});
