import { chromeWebglArgs, webglUnavailableMessage } from '../../helpers/browser-webgl-args';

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
