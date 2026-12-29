// Dummy value only — never put a real DEV_BYPASS_TOKEN in tests.
const DUMMY_TOKEN = 'dummy-devlogin-token';

const loadFresh = () => {
    let mod;
    jest.isolateModules(() => {
        mod = require('../../../src/lib/url-params.js');
    });
    return mod;
};

describe('url-params devlogin', () => {
    afterEach(() => {
        window.history.replaceState(null, '', '/');
    });

    test('keeps the devlogin value in memory after it is read', () => {
        window.history.replaceState(null, '', `/?devlogin=${DUMMY_TOKEN}`);
        const { getUrlParams } = loadFresh();
        expect(getUrlParams().devlogin).toBe(DUMMY_TOKEN);
        expect(getUrlParams().devlogin).toBe(DUMMY_TOKEN);
    });

    test('removes only devlogin from the URL and keeps the other params and the hash', () => {
        window.history.replaceState(null, '', `/editor?tab=ruby&devlogin=${DUMMY_TOKEN}&no_beforeunload=1#123`);
        const { getUrlParams } = loadFresh();
        getUrlParams();
        expect(window.location.pathname).toBe('/editor');
        expect(window.location.search).toBe('?tab=ruby&no_beforeunload=1');
        expect(window.location.hash).toBe('#123');
        expect(window.location.href).not.toContain(DUMMY_TOKEN);
    });

    test('drops the question mark when devlogin was the only param', () => {
        window.history.replaceState(null, '', `/?devlogin=${DUMMY_TOKEN}`);
        const { getUrlParams } = loadFresh();
        getUrlParams();
        expect(window.location.search).toBe('');
        expect(window.location.href).not.toContain('devlogin');
    });

    test('leaves the URL alone when there is no devlogin', () => {
        window.history.replaceState(null, '', '/?tab=ruby#7');
        const spy = jest.spyOn(window.history, 'replaceState');
        const { getUrlParams } = loadFresh();
        expect(getUrlParams().devlogin).toBeNull();
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
        expect(window.location.search).toBe('?tab=ruby');
    });
});

describe('removeUrlParam', () => {
    test('removes the named param and keeps the rest', () => {
        const { removeUrlParam } = loadFresh();
        expect(removeUrlParam('https://example.test/a?x=1&devlogin=v&y=2#h', 'devlogin')).toBe(
            'https://example.test/a?x=1&y=2#h',
        );
    });

    test('returns null when the param is not present', () => {
        const { removeUrlParam } = loadFresh();
        expect(removeUrlParam('https://example.test/a?x=1', 'devlogin')).toBeNull();
    });
});

describe('url-params lesson', () => {
    afterEach(() => {
        window.history.replaceState(null, '', '/');
    });

    test('reads the ids of the lesson with the slashes', () => {
        window.history.replaceState(null, '', '/?lesson=kyou-kara-programmer/blocks-l1/blocks-l1-repeat');
        const { getUrlParams } = loadFresh();
        expect(getUrlParams().lesson).toBe('kyou-kara-programmer/blocks-l1/blocks-l1-repeat');
    });

    test('reads the encoded slashes too', () => {
        window.history.replaceState(null, '', '/?lesson=kyou-kara-programmer%2Fblocks-l1');
        const { getUrlParams } = loadFresh();
        expect(getUrlParams().lesson).toBe('kyou-kara-programmer/blocks-l1');
    });

    test('is null without the parameter or with an empty value', () => {
        window.history.replaceState(null, '', '/?tab=ruby');
        expect(loadFresh().getUrlParams().lesson).toBeNull();
        window.history.replaceState(null, '', '/?lesson=');
        expect(loadFresh().getUrlParams().lesson).toBeNull();
    });
});

describe('url-params handy features', () => {
    afterEach(() => {
        window.history.replaceState(null, '', '/');
    });

    test('is off without the features param', () => {
        const { parseUrlParams } = loadFresh();
        expect(parseUrlParams().handyFeatures).toBe(false);
    });

    test('turns on with ?features=handy, next to other features', () => {
        window.history.replaceState(null, '', '/?features=classroom,Handy');
        const { parseUrlParams } = loadFresh();
        const params = parseUrlParams();
        expect(params.handyFeatures).toBe(true);
        expect(params.features).toEqual(['classroom', 'handy']);
    });

    test('stays off with other features only', () => {
        window.history.replaceState(null, '', '/?features=classroom');
        const { parseUrlParams } = loadFresh();
        expect(parseUrlParams().handyFeatures).toBe(false);
    });
});

describe('url-params class hours', () => {
    afterEach(() => {
        window.history.replaceState(null, '', '/');
    });

    test('is null without the class_hours param', () => {
        const { parseUrlParams } = loadFresh();
        expect(parseUrlParams().classHours).toBeNull();
    });

    test('reads the class hours as written, like smalruby:classHours', () => {
        window.history.replaceState(null, '', '/?class_hours=sat%2009:00-12:00');
        const { parseUrlParams } = loadFresh();
        expect(parseUrlParams().classHours).toBe('sat 09:00-12:00');
    });

    test('reads off', () => {
        window.history.replaceState(null, '', '/?class_hours=off');
        const { parseUrlParams } = loadFresh();
        expect(parseUrlParams().classHours).toBe('off');
    });

    test('is null with an empty value', () => {
        window.history.replaceState(null, '', '/?class_hours=');
        const { parseUrlParams } = loadFresh();
        expect(parseUrlParams().classHours).toBeNull();
    });
});

describe('url-params assignments date', () => {
    beforeEach(() => {
        jest.resetModules();
        window.history.replaceState(null, '', '/');
    });

    test('is null without the assignments_date param or with a day it cannot read', () => {
        expect(loadFresh().parseUrlParams().assignmentsDate).toBeNull();
        window.history.replaceState(null, '', '/?assignments_date=2027-02-30');
        expect(loadFresh().parseUrlParams().assignmentsDate).toBeNull();
    });

    test('reads the day', () => {
        window.history.replaceState(null, '', '/?assignments_date=2027-04-01');
        expect(loadFresh().parseUrlParams().assignmentsDate).toBe('2027-04-01');
    });
});
