import EventEmitter from 'events';
import { AUTO_SAVE_DELAY_MS, ComputerFileAutoSaver } from '../../../src/lib/computer-file-autosave';

/**
 * 保存先のコントローラーのまね。
 * @returns {object} まね。
 */
const makeController = () => {
    const listeners = new Set();
    const controller = {
        generation: 1,
        connected: true,
        currentProblem: null,
        dirty: 0,
        loading: false,
        isLoadingProject: () => controller.loading,
        hasComputerFile: () => controller.connected,
        problem: () => controller.currentProblem,
        dirtyCount: () => controller.dirty,
        addChangeListener: (fn) => {
            listeners.add(fn);
            return () => listeners.delete(fn);
        },
        change: () => {
            controller.dirty += 1;
            listeners.forEach((fn) => fn());
        },
        listenerCount: () => listeners.size,
    };
    return controller;
};

/**
 * document のまね（visibilitychange だけ）。
 * @returns {object} まね。
 */
const makeDoc = () => {
    const doc = new EventEmitter();
    doc.visibilityState = 'visible';
    doc.addEventListener = (type, fn) => doc.on(type, fn);
    doc.removeEventListener = (type, fn) => doc.removeListener(type, fn);
    doc.hide = () => {
        doc.visibilityState = 'hidden';
        doc.emit('visibilitychange');
    };
    return doc;
};

describe('computer file autosave (#3512)', () => {
    let controller;
    let doc;
    let save;
    let notify;
    let saver;

    beforeEach(() => {
        jest.useFakeTimers();
        controller = makeController();
        doc = makeDoc();
        save = jest.fn(async () => {
            controller.dirty = 0;
            return { written: true, clean: true };
        });
        notify = jest.fn();
        saver = new ComputerFileAutoSaver({ controller, save, notify, doc });
        saver.start();
    });

    afterEach(() => {
        saver.stop();
        jest.useRealTimers();
    });

    test('saves 30 seconds after the changes stop', async () => {
        expect(AUTO_SAVE_DELAY_MS).toBe(30000);
        controller.change();
        jest.advanceTimersByTime(20000);
        controller.change(); // 変更が続くあいだは待ちなおす
        jest.advanceTimersByTime(20000);
        expect(save).not.toHaveBeenCalled();
        jest.advanceTimersByTime(10000);
        await Promise.resolve();
        expect(save).toHaveBeenCalledTimes(1);
        expect(save).toHaveBeenCalledWith({ generation: 1 });
    });

    test('B1: the wait is dropped when the project is replaced (old generation)', async () => {
        controller.change();
        controller.generation = 2;
        jest.advanceTimersByTime(AUTO_SAVE_DELAY_MS);
        await Promise.resolve();
        expect(save).not.toHaveBeenCalled();
    });

    test('does nothing when not connected to a computer file', async () => {
        controller.connected = false;
        controller.change();
        jest.advanceTimersByTime(AUTO_SAVE_DELAY_MS);
        doc.hide();
        await Promise.resolve();
        expect(save).not.toHaveBeenCalled();
    });

    test('B8: saves at once when the tab is hidden', async () => {
        controller.change();
        doc.hide();
        await Promise.resolve();
        expect(save).toHaveBeenCalledTimes(1);
        // 待ちは捨てたので、30 秒後にもう一度は書かない
        jest.advanceTimersByTime(AUTO_SAVE_DELAY_MS);
        await Promise.resolve();
        expect(save).toHaveBeenCalledTimes(1);
    });

    test('B8: hiding the tab with no changes does not write', async () => {
        doc.hide();
        await Promise.resolve();
        expect(save).not.toHaveBeenCalled();
    });

    test('B9/C2: does not save while autosave is stopped', async () => {
        controller.currentProblem = 'permission';
        controller.change();
        jest.advanceTimersByTime(AUTO_SAVE_DELAY_MS);
        doc.hide();
        await Promise.resolve();
        expect(save).not.toHaveBeenCalled();
    });

    test.each([
        ['B5', 'conflict'],
        ['B6', 'missing'],
        ['C7', 'error'],
    ])('%s: tells once when autosave stops (%s)', async (_id, reason) => {
        save.mockImplementation(async () => {
            controller.currentProblem = reason === 'error' ? 'failed' : reason;
            return { written: false, reason };
        });
        controller.change();
        jest.advanceTimersByTime(AUTO_SAVE_DELAY_MS);
        await Promise.resolve();
        await Promise.resolve();
        expect(notify).toHaveBeenCalledWith(reason);
        controller.change();
        jest.advanceTimersByTime(AUTO_SAVE_DELAY_MS);
        doc.hide();
        await Promise.resolve();
        expect(save).toHaveBeenCalledTimes(1);
        expect(notify).toHaveBeenCalledTimes(1);
    });

    test.each(['permission', 'ruby-error', 'stale', 'loading'])(
        'C1/F2: says nothing when the save is skipped (%s)',
        async (reason) => {
            save.mockImplementation(async () => ({ written: false, reason }));
            controller.change();
            jest.advanceTimersByTime(AUTO_SAVE_DELAY_MS);
            await Promise.resolve();
            await Promise.resolve();
            expect(save).toHaveBeenCalledTimes(1);
            expect(notify).not.toHaveBeenCalled();
        },
    );

    test('a failing save function does not throw out of the timer', async () => {
        save.mockImplementation(async () => {
            throw new Error('boom');
        });
        controller.change();
        jest.advanceTimersByTime(AUTO_SAVE_DELAY_MS);
        await Promise.resolve();
        await Promise.resolve();
        expect(notify).toHaveBeenCalledWith('error');
    });

    test('stop removes the listeners and the wait', async () => {
        controller.change();
        saver.stop();
        expect(controller.listenerCount()).toBe(0);
        jest.advanceTimersByTime(AUTO_SAVE_DELAY_MS);
        doc.hide();
        await Promise.resolve();
        expect(save).not.toHaveBeenCalled();
    });

    test('#5854: nothing is written while another project is loading', async () => {
        controller.change();
        controller.loading = true;
        jest.advanceTimersByTime(AUTO_SAVE_DELAY_MS);
        doc.hide();
        await Promise.resolve();
        expect(save).not.toHaveBeenCalled();
    });
});
