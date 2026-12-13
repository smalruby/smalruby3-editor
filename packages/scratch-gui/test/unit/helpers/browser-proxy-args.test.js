import { chromeProxyArgs } from '../../helpers/browser-proxy-args';

describe('chromeProxyArgs', () => {
    test('returns no arguments when no proxy is set (CI)', () => {
        expect(chromeProxyArgs({})).toEqual([]);
    });

    test('passes HTTPS_PROXY and keeps NO_PROXY direct (devcontainer)', () => {
        expect(chromeProxyArgs({ HTTPS_PROXY: 'http://proxy:3128', NO_PROXY: 'localhost,127.0.0.1' })).toEqual([
            '--proxy-server=http://proxy:3128',
            '--proxy-bypass-list=localhost,127.0.0.1',
        ]);
    });

    test('reads the lowercase names and defaults the bypass to loopback', () => {
        expect(chromeProxyArgs({ https_proxy: 'http://proxy:3128' })).toEqual([
            '--proxy-server=http://proxy:3128',
            '--proxy-bypass-list=localhost,127.0.0.1',
        ]);
    });
});
