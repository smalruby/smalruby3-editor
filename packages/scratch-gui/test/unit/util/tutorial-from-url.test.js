jest.mock('../../../src/lib/analytics.js', () => ({
    event: () => {}
}));

jest.mock('../../../src/lib/libraries/decks/index.jsx', () => ({
    noUrlId: {},
    foo: {urlId: 'one'},
    noUrlIdSandwich: {}
}));

// === Smalruby: Start of replace query-string with URLSearchParams ===
import {parseQueryString} from '../../../src/lib/url-query';
// === Smalruby: End of replace query-string with URLSearchParams ===
import {detectTutorialId} from '../../../src/lib/tutorial-from-url.js';

test('returns the tutorial ID if the urlId matches', () => {
    const queryParams = parseQueryString('?tutorial=one');
    expect(detectTutorialId(queryParams)).toBe('foo');
});

test('returns null if no matching urlId', () => {
    const queryParams = parseQueryString('?tutorial=10');
    expect(detectTutorialId(queryParams)).toBe(null);
});

test('returns null if empty template', () => {
    const queryParams = parseQueryString('?tutorial=');
    expect(detectTutorialId(queryParams)).toBe(null);
});

test('returns null if no query param', () => {
    const queryParams = parseQueryString('');
    expect(detectTutorialId(queryParams)).toBe(null);
});

test('returns null if unrecognized template', () => {
    const queryParams = parseQueryString('?tutorial=asdf');
    expect(detectTutorialId(queryParams)).toBe(null);
});

test('takes the first of multiple', () => {
    const queryParams = parseQueryString('?tutorial=one&tutorial=two');
    expect(detectTutorialId(queryParams)).toBe('foo');
});

test('returns all for the tutorial library shortcut', () => {
    const queryParams = parseQueryString('?tutorial=all');
    expect(detectTutorialId(queryParams)).toBe('all');
});
