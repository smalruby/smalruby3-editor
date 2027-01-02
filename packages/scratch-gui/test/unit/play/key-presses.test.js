import createKeyPresses, { REPEAT_DELAY_MS, REPEAT_INTERVAL_MS } from '../../../src/play/key-presses.js';

describe('createKeyPresses', () => {
    let posts;
    let presses;
    beforeEach(() => {
        jest.useFakeTimers();
        posts = [];
        presses = createKeyPresses((data) => posts.push(`${data.key}:${data.isDown}`));
    });
    afterEach(() => jest.useRealTimers());

    test('presses and releases with the name of the key of the browser', () => {
        presses.press(1, 'left arrow');
        presses.release(1);
        presses.press(1, 'space');
        presses.release(1);
        presses.press(1, 'A');
        presses.release(1);
        expect(posts).toEqual(['ArrowLeft:true', 'ArrowLeft:false', ' :true', ' :false', 'A:true', 'A:false']);
    });

    test('repeats while it is held, as a keyboard does', () => {
        presses.press(1, 'enter');
        jest.advanceTimersByTime(REPEAT_DELAY_MS + REPEAT_INTERVAL_MS * 2);
        // 押したとき・くり返しの 1 回目・そのあとの 2 回
        expect(posts).toEqual(['Enter:true', 'Enter:true', 'Enter:true', 'Enter:true']);
        presses.release(1);
        jest.advanceTimersByTime(5000);
        expect(posts).toHaveLength(5);
    });

    test('keeps the key down until the last finger leaves it', () => {
        presses.press(1, 'space');
        presses.press(2, 'space');
        presses.release(1);
        expect(posts).toEqual([' :true']);
        presses.release(2);
        expect(posts).toEqual([' :true', ' :false']);
    });

    test('ignores a finger that is not on a key, and the same finger twice', () => {
        presses.release(3);
        presses.press(1, 'space');
        presses.press(1, 'space');
        expect(posts).toEqual([' :true']);
    });

    test('releases all the keys', () => {
        presses.press(1, 'space');
        presses.press(2, 'A');
        presses.releaseAll();
        jest.advanceTimersByTime(5000);
        expect(posts).toEqual([' :true', 'A:true', ' :false', 'A:false']);
    });
});
