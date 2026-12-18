import {
    chromeWebglArgs,
    isWebglModalBlocking,
    WEBGL_PROBE_SCRIPT,
    webglUnavailableMessage,
} from '../../helpers/browser-webgl-args';

describe('chromeWebglArgs', () => {
    test('allows the SwiftShader fallback so WebGL works without a GPU (CI)', () => {
        expect(chromeWebglArgs()).toContain('--enable-unsafe-swiftshader');
    });

    test('does not force ANGLE to SwiftShader, which slows down the whole page compositing', () => {
        // --use-angle=swiftshader は WebGL だけでなく画面の合成も SwiftShader に回し、描画が 60 fps から 14 fps に落ちる。
        // レッスンのテスト（時間切れ・配置の読み取り）や blocks のテストが落ちた
        expect(chromeWebglArgs().some((arg) => arg.startsWith('--use-angle'))).toBe(false);
        expect(chromeWebglArgs().some((arg) => arg.startsWith('--use-gl'))).toBe(false);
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
