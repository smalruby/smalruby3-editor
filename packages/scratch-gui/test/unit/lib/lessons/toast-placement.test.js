/* eslint-env jest */
import {
    AVOID_SELECTOR,
    measureToastPlacement,
    toastPlacement,
} from '../../../../src/lib/lessons/toast-placement.js';

describe('toastPlacement', () => {
    test('keeps the default place when nothing is to avoid', () => {
        expect(toastPlacement(1300, null)).toBeNull();
    });

    test('keeps the default place when the panel is right of the centered toast', () => {
        // 中央の toast（最大 560px）は 370〜930px。パネルがその右なら動かさない
        expect(toastPlacement(1300, 1000)).toBeNull();
    });

    test('moves the toast to the left of the panel when they would overlap', () => {
        // 1300×600 で練習用の基板がステージの列の左（580px あたり）にあるとき
        const placement = toastPlacement(1300, 580);
        expect(placement).not.toBeNull();
        expect(placement.left + placement.maxWidth / 2).toBeLessThanOrEqual(580 - 8);
        expect(placement.left - placement.maxWidth / 2).toBeGreaterThanOrEqual(0);
        expect(placement.maxWidth).toBeLessThanOrEqual(560);
    });

    test('keeps the default place when the room on the left is too narrow', () => {
        expect(toastPlacement(600, 200)).toBeNull();
    });
});

describe('measureToastPlacement', () => {
    afterEach(() => {
        document.body.innerHTML = '';
    });

    test('returns null when the practice board is not shown', () => {
        expect(measureToastPlacement()).toBeNull();
    });

    test('measures the practice board panel', () => {
        document.body.innerHTML = '<div data-testid="studuino-practice-board"></div>';
        const panel = document.querySelector(AVOID_SELECTOR);
        panel.getBoundingClientRect = () => ({ left: 580, right: 804, top: 100, bottom: 400 });
        const width = window.innerWidth;
        window.innerWidth = 1300;
        try {
            expect(measureToastPlacement()).toEqual(toastPlacement(1300, 580));
        } finally {
            window.innerWidth = width;
        }
    });

    test('measures the practice board panel of the Studuino mode (#2801)', () => {
        document.body.innerHTML = '<div data-testid="studuino-mode-practice-board"></div>';
        const panel = document.querySelector(AVOID_SELECTOR);
        panel.getBoundingClientRect = () => ({ left: 600, right: 804, top: 100, bottom: 400 });
        const width = window.innerWidth;
        window.innerWidth = 1300;
        try {
            expect(measureToastPlacement()).toEqual(toastPlacement(1300, 600));
        } finally {
            window.innerWidth = width;
        }
    });
});
