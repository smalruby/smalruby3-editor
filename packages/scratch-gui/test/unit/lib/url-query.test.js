import queryString, { parseQueryString, stringifyQueryString } from '../../../src/lib/url-query';

describe('parseQueryString', () => {
    test('returns an empty object for an empty or missing query', () => {
        expect(parseQueryString('')).toEqual({});
        expect(parseQueryString('?')).toEqual({});
        expect(parseQueryString()).toEqual({});
    });

    test('strips the leading ?, # or &', () => {
        expect(parseQueryString('?a=1')).toEqual({ a: '1' });
        expect(parseQueryString('#a=1')).toEqual({ a: '1' });
        expect(parseQueryString('&a=1')).toEqual({ a: '1' });
        expect(parseQueryString('a=1&b=2')).toEqual({ a: '1', b: '2' });
    });

    test('decodes percent escapes and plus signs', () => {
        expect(parseQueryString('?title=a%20b+c&lang=ja-Hira')).toEqual({ title: 'a b c', lang: 'ja-Hira' });
        expect(parseQueryString('?only_blocks=motion_movesteps%2Clooks_say')).toEqual({
            only_blocks: 'motion_movesteps,looks_say',
        });
    });

    test('keeps everything after the first = in the value', () => {
        expect(parseQueryString('?a=b=c')).toEqual({ a: 'b=c' });
    });

    test('returns null for a key without = and an empty string for a key with =', () => {
        expect(parseQueryString('?tutorial')).toEqual({ tutorial: null });
        expect(parseQueryString('?tutorial=')).toEqual({ tutorial: '' });
    });

    test('collects repeated keys into an array in order', () => {
        expect(parseQueryString('?tutorial=one&tutorial=two&tutorial=three')).toEqual({
            tutorial: ['one', 'two', 'three'],
        });
    });

    test('does not throw on malformed percent escapes', () => {
        expect(() => parseQueryString('?a=%E0%A4%A&b=%')).not.toThrow();
        expect(parseQueryString('?a=%&b=1').b).toBe('1');
    });

    test('decodes a long run of malformed escapes quickly', () => {
        const query = `?a=${'%E0%A4%A'.repeat(20000)}`;
        const start = Date.now();
        parseQueryString(query);
        expect(Date.now() - start).toBeLessThan(1000);
    });

    test('does not let a __proto__ key change the prototype', () => {
        const params = parseQueryString('?__proto__=x&constructor=y');
        expect(params.__proto__).toBe('x'); // eslint-disable-line no-proto
        expect(params.constructor).toBe('y');
        expect(Object.getPrototypeOf(params)).toBe(null);
    });
});

describe('stringifyQueryString', () => {
    test('returns an empty string for an empty object', () => {
        expect(stringifyQueryString({})).toBe('');
    });

    test('sorts keys and stringifies values', () => {
        expect(stringifyQueryString({ title: 'x', is_copy: true, original_id: 12 })).toBe(
            'is_copy=true&original_id=12&title=x',
        );
    });

    test('encodes strictly', () => {
        expect(stringifyQueryString({ title: "a b&c=d!'()*" })).toBe('title=a%20b%26c%3Dd%21%27%28%29%2A');
    });

    test('skips undefined values and writes the key alone for null', () => {
        expect(stringifyQueryString({ a: undefined, b: null, c: 'x' })).toBe('b&c=x');
    });

    test('repeats the key for array values', () => {
        expect(stringifyQueryString({ a: ['1', '2'] })).toBe('a=1&a=2');
    });

    test('round-trips through parseQueryString', () => {
        const params = { title: 'すもうるびー & co', tags: ['a', 'b'] };
        expect(parseQueryString(stringifyQueryString(params))).toEqual(params);
    });
});

describe('default export', () => {
    test('has the same parse and stringify as the query-string package', () => {
        expect(queryString.parse).toBe(parseQueryString);
        expect(queryString.stringify).toBe(stringifyQueryString);
    });
});
