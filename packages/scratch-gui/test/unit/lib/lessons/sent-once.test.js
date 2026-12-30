import { SENT_ONCE_STORAGE_KEY, claimOnce } from '../../../../src/lib/lessons/sent-once';

beforeEach(() => window.localStorage.clear());

test('only the first claim of a key is true, and it is remembered on the device', () => {
    expect(claimOnce('a')).toBe(true);
    expect(claimOnce('a')).toBe(false);
    expect(claimOnce('b')).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(SENT_ONCE_STORAGE_KEY))).toEqual(['a', 'b']);
});

test('a broken value is the same as nothing', () => {
    window.localStorage.setItem(SENT_ONCE_STORAGE_KEY, '{"a":');
    expect(claimOnce('broken')).toBe(true);
    expect(claimOnce('broken')).toBe(false);
});

test('without localStorage, it is remembered while the page is open', () => {
    const storage = {
        getItem: () => {
            throw new Error('blocked');
        },
        setItem: () => {
            throw new Error('blocked');
        },
    };
    expect(claimOnce('blocked', storage)).toBe(true);
    expect(claimOnce('blocked', storage)).toBe(false);
});

test('when the device can be read but not written (full), it is remembered while the page is open', () => {
    const storage = {
        getItem: () => '["old"]',
        setItem: () => {
            throw new Error('QuotaExceededError');
        },
    };
    expect(claimOnce('old', storage)).toBe(false);
    expect(claimOnce('full', storage)).toBe(true);
    expect(claimOnce('full', storage)).toBe(false);
});

test('what was written is forgotten when the device is cleared', () => {
    expect(claimOnce('cleared')).toBe(true);
    window.localStorage.clear();
    expect(claimOnce('cleared')).toBe(true);
});
