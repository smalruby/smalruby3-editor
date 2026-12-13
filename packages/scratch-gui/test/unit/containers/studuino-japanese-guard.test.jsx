/* eslint-env jest */
import { cleanup, render } from '@testing-library/react';
import React from 'react';
import { StuduinoJapaneseGuard } from '../../../src/containers/studuino-japanese-guard.jsx';

afterEach(cleanup);

// 日本語モードと Studuino モードが重なったら 1 回だけ知らせて日本語モードをやめる（#3084）
describe('StuduinoJapaneseGuard', () => {
    test('重なっていなければ何もしない', () => {
        const onConflict = jest.fn();
        render(<StuduinoJapaneseGuard conflict={false} onConflict={onConflict} />);
        expect(onConflict).not.toHaveBeenCalled();
    });

    test('はじめから重なっていれば（日本語タブで Studuino モードの作品を開いた）知らせる', () => {
        const onConflict = jest.fn();
        render(<StuduinoJapaneseGuard conflict onConflict={onConflict} />);
        expect(onConflict).toHaveBeenCalledTimes(1);
    });

    test('重なったときに 1 回だけ知らせ、重なったままなら繰り返さない', () => {
        const onConflict = jest.fn();
        const { rerender } = render(<StuduinoJapaneseGuard conflict={false} onConflict={onConflict} />);
        rerender(<StuduinoJapaneseGuard conflict onConflict={onConflict} />);
        rerender(<StuduinoJapaneseGuard conflict onConflict={onConflict} />);
        expect(onConflict).toHaveBeenCalledTimes(1);
    });

    test('いったん解けて、また重なったらもう一度知らせる', () => {
        const onConflict = jest.fn();
        const { rerender } = render(<StuduinoJapaneseGuard conflict onConflict={onConflict} />);
        rerender(<StuduinoJapaneseGuard conflict={false} onConflict={onConflict} />);
        rerender(<StuduinoJapaneseGuard conflict onConflict={onConflict} />);
        expect(onConflict).toHaveBeenCalledTimes(2);
    });
});
