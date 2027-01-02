import { fitStageScale } from '../../../src/play/stage-size.js';

describe('play stage size', () => {
    test.each([
        [667, 320],
        [844, 390],
    ])('uses the full height on a phone of %i x %i', (width, height) => {
        expect(fitStageScale(width, height) * 360).toBeCloseTo(height);
    });

    test('leaves the columns of the buttons on a tablet of 1024 x 768', () => {
        const scale = fitStageScale(1024, 768);
        expect(scale * 480).toBeCloseTo(1024 - 240);
        expect(scale * 360).toBeLessThanOrEqual(768);
    });

    test('does not become zero or negative in a very small window', () => {
        expect(fitStageScale(200, 100)).toBeGreaterThan(0);
    });
});
