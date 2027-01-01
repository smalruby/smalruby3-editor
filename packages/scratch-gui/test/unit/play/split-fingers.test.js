import { createEvent, fireEvent } from '@testing-library/react';
import { getEventXY } from '../../../src/lib/touch-utils.js';
import splitFingers from '../../../src/play/split-fingers.js';

describe('splitFingers', () => {
    let stage;
    let button;
    let seen;
    let stop;
    const listen = (event) => seen.push([event.type, getEventXY(event).x]);
    const TYPES = ['touchmove', 'touchend', 'mousemove', 'mouseup'];
    const touch = (target, x) => ({ target, identifier: x, clientX: x, clientY: 0 });
    beforeEach(() => {
        document.body.innerHTML = '<div id="stage"><canvas></canvas></div><button></button>';
        stage = document.querySelector('canvas');
        button = document.querySelector('button');
        seen = [];
        // containers/stage.jsx と同じく、document で見る
        TYPES.forEach((type) => document.addEventListener(type, listen));
        stop = splitFingers(document.querySelector('#stage'));
    });
    afterEach(() => {
        TYPES.forEach((type) => document.removeEventListener(type, listen));
        stop();
    });

    test('gives the stage its own finger, even when a button was touched first', () => {
        const touches = [touch(button, 10), touch(stage, 200)];
        fireEvent.touchMove(stage, { touches, targetTouches: [touches[1]], changedTouches: [touches[1]] });
        expect(seen).toEqual([['touchmove', 200]]);
        fireEvent.touchEnd(stage, { touches: [touches[0]], targetTouches: [], changedTouches: [touches[1]] });
        expect(seen.at(-1)).toEqual(['touchend', 200]);
    });

    test('does not give the stage the finger on a button', () => {
        const touches = [touch(button, 10)];
        fireEvent.touchMove(button, { touches, targetTouches: touches, changedTouches: touches });
        fireEvent.touchEnd(button, { touches: [], targetTouches: [], changedTouches: touches });
        // ボタンを押したあとに、ブラウザが作るマウスのイベント
        fireEvent.mouseMove(button, { buttons: 0 });
        fireEvent.mouseDown(button);
        fireEvent.mouseUp(button);
        expect(seen).toEqual([]);
    });

    test('lets a mouse that dragged from the stage end over a button', () => {
        fireEvent.mouseDown(stage);
        fireEvent.mouseMove(button, { buttons: 1, clientX: 20 });
        fireEvent.mouseUp(button, { clientX: 30 });
        expect(seen).toEqual([
            ['mousemove', 20],
            ['mouseup', 30],
        ]);
    });

    // 速く動かすと、ステージの端で止まらずに外へ出る。端まで動いたことにするのは VM（マウスで動かすラケットなど）
    test('gives the stage a real mouse that went out of it, but not the mouse made from a finger', () => {
        const point = (type, pointerType) => {
            const event = createEvent[type](button);
            Object.defineProperty(event, 'pointerType', { value: pointerType });
            fireEvent(button, event);
        };
        point('pointerMove', 'mouse');
        fireEvent.mouseMove(button, { buttons: 0, clientX: 500 });
        expect(seen).toEqual([['mousemove', 500]]);
        point('pointerDown', 'touch');
        fireEvent.mouseMove(button, { buttons: 0, clientX: 510 });
        expect(seen).toHaveLength(1);
    });

    test('lifts the finger of the stage when the phone cancels the touch', () => {
        const cancelled = [touch(stage, 200)];
        fireEvent.touchCancel(stage, { touches: [], targetTouches: [], changedTouches: cancelled });
        expect(seen).toEqual([['mouseup', 200]]);
    });
});
