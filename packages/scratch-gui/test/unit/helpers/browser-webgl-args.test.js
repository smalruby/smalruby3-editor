import {
    chromeWebglArgs,
    isWebglModalBlocking,
    WEBGL_PROBE_SCRIPT,
    webglUnavailableMessage,
} from '../../helpers/browser-webgl-args';

describe('chromeWebglArgs', () => {
    test('forces SwiftShader for headless Chrome so WebGL works without a GPU (CI)', () => {
        expect(chromeWebglArgs({ headless: true })).toEqual([
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
        ]);
    });

    test('keeps the real GPU for headful Chrome and only allows the SwiftShader fallback', () => {
        expect(chromeWebglArgs({ headless: false })).toEqual(['--enable-unsafe-swiftshader']);
    });
});

describe('webglUnavailableMessage', () => {
    test('names the cause and the WebGL state of the browser', () => {
        const message = webglUnavailableMessage(
            { webgl: false, webgl2: false, renderer: null },
            'file:///x/index.html',
        );
        expect(message).toContain('WebGL');
        expect(message).toContain('webgl-modal');
        expect(message).toContain('file:///x/index.html');
        expect(message).toContain('"webgl":false');
    });

    test('works without a probe result', () => {
        expect(webglUnavailableMessage(null, 'file:///x')).toContain('null');
    });
});

describe('isWebglModalBlocking', () => {
    test('detects a click intercepted by the WebGL notice overlay', () => {
        const message =
            'ElementClickInterceptedError: element click intercepted: Other element would receive the click: ' +
            '<div class="ReactModal__Overlay ReactModal__Overlay--after-open webgl-modal_modal-overlay_abc12">';
        expect(isWebglModalBlocking(message)).toBe(true);
    });

    test('ignores other errors and missing messages', () => {
        expect(isWebglModalBlocking('ElementClickInterceptedError: ... <div class="loader_background_x">')).toBe(
            false,
        );
        expect(isWebglModalBlocking(undefined)).toBe(false);
    });
});

describe('WEBGL_PROBE_SCRIPT', () => {
    test('looks for the same overlay class that isWebglModalBlocking detects', () => {
        expect(WEBGL_PROBE_SCRIPT).toContain('[class*="webgl-modal_modal-overlay"]');
    });
});
