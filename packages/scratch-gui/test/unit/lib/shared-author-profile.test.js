import {
    detectSharedAuthorProfile,
    persistSharedAuthorProfile,
    pickAuthorProfileFromPosts,
} from '../../../src/lib/shared-author-profile.js';

const KEY = 'smalruby:sharedAuthorProfile';

describe('shared author profile persistence (D6)', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    test('round-trips the profile through localStorage', () => {
        persistSharedAuthorProfile({ authorName: 'すもう るびお', authorAffiliation: '島根県' });
        expect(detectSharedAuthorProfile()).toEqual({
            authorName: 'すもう るびお',
            authorAffiliation: '島根県',
        });
        expect(JSON.parse(window.localStorage.getItem(KEY)).authorName).toBe('すもう るびお');
    });

    test('returns empty strings when nothing is stored', () => {
        expect(detectSharedAuthorProfile()).toEqual({ authorName: '', authorAffiliation: '' });
    });

    test('survives corrupted storage', () => {
        window.localStorage.setItem(KEY, '{broken json');
        expect(detectSharedAuthorProfile()).toEqual({ authorName: '', authorAffiliation: '' });
    });

    test('normalizes missing affiliation to an empty string', () => {
        persistSharedAuthorProfile({ authorName: 'A' });
        expect(detectSharedAuthorProfile()).toEqual({ authorName: 'A', authorAffiliation: '' });
    });
});

describe('pickAuthorProfileFromPosts (#3013)', () => {
    test('takes the display name and affiliation of the newest own post that has one', () => {
        const items = [
            { sharedId: 'a', authorName: '', authorAffiliation: null, updatedAt: '2026-12-04T00:00:00Z' },
            { sharedId: 'b', authorName: '古い名前', authorAffiliation: null, updatedAt: '2026-11-01T00:00:00Z' },
            { sharedId: 'c', authorName: 'るびお', authorAffiliation: '島根県', updatedAt: '2026-12-01T00:00:00Z' },
        ];
        expect(pickAuthorProfileFromPosts(items)).toEqual({ authorName: 'るびお', authorAffiliation: '島根県' });
    });

    test('returns empty strings when no own post has a display name', () => {
        expect(pickAuthorProfileFromPosts([{ authorName: '  ' }, {}])).toEqual({
            authorName: '',
            authorAffiliation: '',
        });
        expect(pickAuthorProfileFromPosts(null)).toEqual({ authorName: '', authorAffiliation: '' });
    });
});
