/* eslint-env jest */
import { cleanup, render } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { DnclProjectModeSync } from '../../../src/containers/dncl-project-mode-sync.jsx';
import { hasJapaneseModeMark, JAPANESE_MODE_STORAGE_KEY } from '../../../src/lib/dncl/dncl-project-mark';

afterEach(cleanup);

const makeVm = (extensionStorage = {}) => {
    const runtime = new EventEmitter();
    runtime.extensionStorage = extensionStorage;
    return { runtime };
};

const marked = () => ({ [JAPANESE_MODE_STORAGE_KEY]: { written: true } });

const props = (overrides = {}) => ({
    dnclMode: false,
    japaneseAvailable: true,
    japaneseLocked: false,
    japaneseTabActive: false,
    onOpenJapanese: jest.fn(),
    ...overrides,
});

// 日本語モードで作った作品を開くと、日本語モードになり日本語のタブに移る（#4397）
describe('DnclProjectModeSync', () => {
    test('印のある作品を読みこむと、日本語のタブを開く', () => {
        const vm = makeVm();
        const p = props();
        render(<DnclProjectModeSync vm={vm} {...p} />);
        vm.runtime.extensionStorage = marked();
        vm.runtime.emit('PROJECT_LOADED');
        expect(p.onOpenJapanese).toHaveBeenCalledTimes(1);
    });

    test('印のない作品は、いまのまま開く', () => {
        const vm = makeVm();
        const p = props();
        render(<DnclProjectModeSync vm={vm} {...p} />);
        vm.runtime.extensionStorage = {};
        vm.runtime.emit('PROJECT_LOADED');
        expect(p.onOpenJapanese).not.toHaveBeenCalled();
    });

    test('日本語の表示でないときは開かない（印は残す）', () => {
        const vm = makeVm();
        const p = props({ japaneseAvailable: false });
        render(<DnclProjectModeSync vm={vm} {...p} />);
        vm.runtime.extensionStorage = marked();
        vm.runtime.emit('PROJECT_LOADED');
        expect(p.onOpenJapanese).not.toHaveBeenCalled();
        expect(hasJapaneseModeMark(vm.runtime)).toBe(true);
    });

    test('日本語を使わないレッスンの途中では開かない（印は残す）', () => {
        const vm = makeVm();
        const p = props({ japaneseLocked: true });
        render(<DnclProjectModeSync vm={vm} {...p} />);
        vm.runtime.extensionStorage = marked();
        vm.runtime.emit('PROJECT_LOADED');
        expect(p.onOpenJapanese).not.toHaveBeenCalled();
        expect(hasJapaneseModeMark(vm.runtime)).toBe(true);
    });

    test('Studuino モードの作品では開かない', () => {
        const vm = makeVm();
        const p = props();
        render(<DnclProjectModeSync vm={vm} {...p} />);
        vm.runtime.extensionStorage = { ...marked(), smalrubotS1: { version: 1, mode: 'studuino' } };
        vm.runtime.emit('PROJECT_LOADED');
        expect(p.onOpenJapanese).not.toHaveBeenCalled();
    });

    test('日本語で書いているあいだは、作品に印を書く', () => {
        const vm = makeVm();
        const { rerender } = render(<DnclProjectModeSync vm={vm} {...props()} />);
        expect(hasJapaneseModeMark(vm.runtime)).toBe(false);
        rerender(<DnclProjectModeSync vm={vm} {...props({ dnclMode: true })} />);
        expect(hasJapaneseModeMark(vm.runtime)).toBe(true);
    });

    test('日本語モードを出ると（すべてのブロックを使う・日本語にできなかった）、印を消す', () => {
        const vm = makeVm(marked());
        const { rerender } = render(<DnclProjectModeSync vm={vm} {...props({ dnclMode: true })} />);
        rerender(<DnclProjectModeSync vm={vm} {...props({ dnclMode: false })} />);
        expect(hasJapaneseModeMark(vm.runtime)).toBe(false);
    });

    test('はじめに日本語で書いていなくても、印のある作品の印はすぐには消さない', () => {
        const vm = makeVm(marked());
        render(<DnclProjectModeSync vm={vm} {...props({ dnclMode: false })} />);
        expect(hasJapaneseModeMark(vm.runtime)).toBe(true);
    });

    test('日本語で書いているときに印のない作品を読みこむと、その作品にも印を書く', async () => {
        const vm = makeVm();
        const p = props({ dnclMode: true });
        render(<DnclProjectModeSync vm={vm} {...p} />);
        vm.runtime.extensionStorage = {};
        vm.runtime.emit('PROJECT_LOADED');
        await Promise.resolve();
        expect(hasJapaneseModeMark(vm.runtime)).toBe(true);
        expect(p.onOpenJapanese).not.toHaveBeenCalled();
    });

    // ruby-tab も同じ読みこみで印を読み、日本語で作った作品なら日本語モードを保つ（#4521）。先に書くと取り違える
    test('印のない作品に印を書くのは、同じ読みこみを見ているほかの処理のあと', async () => {
        const vm = makeVm();
        render(<DnclProjectModeSync vm={vm} {...props({ dnclMode: true })} />);
        const seen = [];
        vm.runtime.on('PROJECT_LOADED', () => seen.push(hasJapaneseModeMark(vm.runtime)));
        vm.runtime.extensionStorage = {};
        vm.runtime.emit('PROJECT_LOADED');
        expect(seen).toEqual([false]);
        await Promise.resolve();
        expect(hasJapaneseModeMark(vm.runtime)).toBe(true);
    });

    test('印を書く前に日本語モードを出たら、印を書かない', async () => {
        const vm = makeVm();
        const { rerender } = render(<DnclProjectModeSync vm={vm} {...props({ dnclMode: true })} />);
        vm.runtime.extensionStorage = {};
        vm.runtime.emit('PROJECT_LOADED');
        rerender(<DnclProjectModeSync vm={vm} {...props({ dnclMode: false })} />);
        await Promise.resolve();
        expect(hasJapaneseModeMark(vm.runtime)).toBe(false);
    });

    test('印のある作品を開こうとして日本語にできなかったら（日本語で書いていない）、印を消す', () => {
        const vm = makeVm();
        const p = props();
        const { rerender } = render(<DnclProjectModeSync vm={vm} {...p} />);
        vm.runtime.extensionStorage = marked();
        vm.runtime.emit('PROJECT_LOADED');
        expect(p.onOpenJapanese).toHaveBeenCalledTimes(1);
        // 日本語のタブへ移り、日本語にできずにコードタブ（またはルビータブ）へ戻る
        rerender(<DnclProjectModeSync vm={vm} {...p} japaneseTabActive />);
        expect(hasJapaneseModeMark(vm.runtime)).toBe(true);
        rerender(<DnclProjectModeSync vm={vm} {...p} japaneseTabActive={false} />);
        expect(hasJapaneseModeMark(vm.runtime)).toBe(false);
    });

    test('印のある作品を日本語で開けたら、あとで日本語のタブを離れても印は残す', () => {
        const vm = makeVm();
        const p = props();
        const { rerender } = render(<DnclProjectModeSync vm={vm} {...p} />);
        vm.runtime.extensionStorage = marked();
        vm.runtime.emit('PROJECT_LOADED');
        rerender(<DnclProjectModeSync vm={vm} {...p} japaneseTabActive />);
        rerender(<DnclProjectModeSync vm={vm} {...p} japaneseTabActive dnclMode />);
        // コードタブへ移っても、日本語で書いているあいだは印を残す
        rerender(<DnclProjectModeSync vm={vm} {...p} japaneseTabActive={false} dnclMode />);
        expect(hasJapaneseModeMark(vm.runtime)).toBe(true);
    });

    test('日本語で書いたまま開こうとして日本語にできなかったら、日本語のままなので印は残す', () => {
        const vm = makeVm();
        const p = props({ dnclMode: true });
        const { rerender } = render(<DnclProjectModeSync vm={vm} {...p} />);
        vm.runtime.extensionStorage = marked();
        vm.runtime.emit('PROJECT_LOADED');
        rerender(<DnclProjectModeSync vm={vm} {...p} japaneseTabActive />);
        rerender(<DnclProjectModeSync vm={vm} {...p} japaneseTabActive={false} />);
        expect(hasJapaneseModeMark(vm.runtime)).toBe(true);
    });

    test('外したあとは、読みこみに反応しない', () => {
        const vm = makeVm();
        const p = props();
        const { unmount } = render(<DnclProjectModeSync vm={vm} {...p} />);
        unmount();
        vm.runtime.extensionStorage = marked();
        vm.runtime.emit('PROJECT_LOADED');
        expect(p.onOpenJapanese).not.toHaveBeenCalled();
    });
});
