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

    // スマホのサイドレール（幅 56px）の右に、全体が収まる（#4943）
    test.each([320, 375, 414, 568, 667, 844])('fits right of the side rail on a %ipx wide phone', (width) => {
        const { left, maxWidth } = toastPlacement(width, null, 56);
        expect(left - maxWidth / 2).toBeGreaterThanOrEqual(56 + 8);
        expect(left + maxWidth / 2).toBeLessThanOrEqual(width - 8);
        expect(maxWidth).toBe(Math.min(560, width - 56 - 16));
        // レールの右の範囲の真ん中
        expect(left).toBe((56 + width) / 2);
    });

    test('avoids the panel also right of the side rail, and ignores it when the room is too narrow', () => {
        const { left, maxWidth } = toastPlacement(844, 500, 56);
        expect(left - maxWidth / 2).toBeGreaterThanOrEqual(56 + 8);
        expect(left + maxWidth / 2).toBeLessThanOrEqual(500 - 8);
        expect(toastPlacement(667, 300, 56)).toEqual(toastPlacement(667, null, 56));
    });
});

describe('measureToastPlacement', () => {
    afterEach(() => {
        document.body.innerHTML = '';
    });

    test('returns null when the practice board is not shown', () => {
        expect(measureToastPlacement()).toBeNull();
    });

    test('measures the side rail of the phone screen (#4943)', () => {
        document.body.innerHTML = '<nav data-testid="mobile-side-rail"></nav>';
        document.querySelector('nav').getBoundingClientRect = () => ({ left: 0, right: 56, top: 0, bottom: 667 });
        const width = window.innerWidth;
        window.innerWidth = 375;
        try {
            expect(measureToastPlacement()).toEqual({ left: 215.5, maxWidth: 303 });
        } finally {
            window.innerWidth = width;
        }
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

    // 点と［もう一度解く］・問題文と答えが、「課題クリア！」の下に隠れない（通し練習を、1 回分だけの課題で解き終えたとき）
    test.each([
        ['the result', 'data-testid="lesson-practice-result"'],
        ['the last question, solved with its answers', 'data-testid="lesson-answer-panel" data-scored="true"'],
    ])('keeps clear of %s of the full practice', (_name, attributes) => {
        document.body.innerHTML = `<section ${attributes}></section>`;
        const result = document.querySelector('section');
        result.getBoundingClientRect = () => ({ left: 810, right: 1292, top: 116, bottom: 592 });
        const width = window.innerWidth;
        window.innerWidth = 1300;
        try {
            const { left, maxWidth } = measureToastPlacement();
            expect(left + maxWidth / 2).toBeLessThanOrEqual(802);
            expect(maxWidth).toBe(560);
        } finally {
            window.innerWidth = width;
        }
    });

    // 公開したコースの、答えを書く問題では、前のまま（画面の真ん中）
    test('stays in the middle for the problems without points', () => {
        document.body.innerHTML = '<section data-testid="lesson-answer-panel" data-scored="false"></section>';
        document.querySelector('section').getBoundingClientRect = () => ({ left: 810, right: 1292 });
        expect(measureToastPlacement()).toBeNull();
    });
});
