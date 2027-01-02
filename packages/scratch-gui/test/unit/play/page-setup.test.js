import fs from 'fs';
import path from 'path';

const SOURCE = fs.readFileSync(path.resolve(__dirname, '../../../src/play/page-setup.js'), 'utf8');

/**
 * ページの頭のスクリプトを、本物に似せた window で動かす。
 * @param {string} hash - URL の `#` から後ろ。
 * @param {object} [state] - いまの history.state。
 * @returns {object} 動かしたあとの window。
 */
const run = (hash, state = null) => {
    const listeners = {};
    const real = { 'smalruby:classroom': 'x' };
    const win = {
        localStorage: real,
        location: { hash, pathname: '/slug/play/', search: '?locale=ja', reload: jest.fn() },
        history: {
            state,
            replaceState: jest.fn((next) => {
                win.history.state = next;
            }),
        },
        addEventListener: (name, listener) => {
            listeners[name] = listener;
        },
    };
    new Function('window', SOURCE)(win); // eslint-disable-line no-new-func
    return { win, real, listeners };
};

describe('play page setup', () => {
    test('moves the value of the QR code from the URL to history.state', () => {
        const { win } = run('#abc123');
        expect(win.history.replaceState).toHaveBeenCalledWith(
            { playShare: { id: 'abc123' } },
            '',
            '/slug/play/?locale=ja',
        );
    });

    test('keeps the value of history.state when the page is reloaded without #', () => {
        const { win } = run('', { playShare: { id: 'abc123' } });
        expect(win.history.replaceState).not.toHaveBeenCalled();
        expect(win.history.state).toEqual({ playShare: { id: 'abc123' } });
    });

    test('opens the new work when another QR code is read in the same tab', () => {
        const { win, listeners } = run('#first');
        win.location.hash = '#second';
        listeners.hashchange();
        expect(win.history.state).toEqual({ playShare: { id: 'second' } });
        expect(win.location.reload).toHaveBeenCalled();
    });

    // ブラウザは popstate を hashchange より先に送る。GTM も popstate で URL を読む
    test('takes the value of another QR code before GTM can read it on popstate', () => {
        const { win, listeners } = run('#first');
        win.location.hash = '#second';
        listeners.popstate();
        expect(win.history.state).toEqual({ playShare: { id: 'second' } });
        expect(win.location.reload).toHaveBeenCalledTimes(1);
    });

    test('takes the value of the QR code before GTM is read', () => {
        const page = fs.readFileSync(path.resolve(__dirname, '../../../src/play/index.ejs'), 'utf8');
        const scripts = page.match(/<script|htmlWebpackPlugin\.options\.\w+/g);
        expect(scripts).toEqual(['<script', 'htmlWebpackPlugin.options.pageSetup', 'htmlWebpackPlugin.options.gtm']);
    });

    test('never lets the page touch the localStorage of the editor', () => {
        const { win, real } = run('');
        win.localStorage.minilogSettings = 'true';
        win.localStorage.setItem('mesh', '1');
        expect(win.localStorage.getItem('mesh')).toBe('1');
        expect(win.localStorage.getItem('smalruby:classroom')).toBeNull();
        win.localStorage.removeItem('mesh');
        expect(win.localStorage.getItem('mesh')).toBeNull();
        win.localStorage.clear();
        expect(real).toEqual({ 'smalruby:classroom': 'x' });
    });
});
