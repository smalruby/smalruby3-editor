import { PLAY_SIZE_LIMIT, firstLoadFiles, sizeError } from '../../../scripts/play-size-limit.cjs';

describe('play size limit', () => {
    test('is 3 MB', () => {
        expect(PLAY_SIZE_LIMIT).toBe(3000000);
    });

    test('counts the page, the player and the largest language, but not the extensions', () => {
        const files = firstLoadFiles(
            {
                play: ['play.js', 'play.js.map'],
                'play-player': ['chunks/a.js', 'chunks/b.js'],
                'play-ja': ['chunks/ja.js'],
                'play-en': ['chunks/en.js'],
                'play-ext-pen': ['chunks/pen.js', 'chunks/a.js'],
            },
            { 'play.js': 1, 'chunks/a.js': 2, 'chunks/b.js': 3, 'chunks/ja.js': 5, 'chunks/en.js': 4 },
        );
        expect(files.sort()).toEqual(['chunks/a.js', 'chunks/b.js', 'chunks/ja.js', 'play.js']);
    });

    test('fails when a chunk the page needs is not found, not to pass by counting nothing', () => {
        expect(() => firstLoadFiles({ play: ['play.js'] }, { 'play.js': 1 })).toThrow('play-player');
    });

    test('gives an error with the largest files only over the limit', () => {
        expect(sizeError({ 'a.js': PLAY_SIZE_LIMIT })).toBeNull();
        expect(sizeError({ 'a.js': PLAY_SIZE_LIMIT, 'b.js': 1 })).toMatch(/3\.00 MB[\s\S]*a\.js/);
    });
});
