// 画面の VM に触らない、別の VM。画面（webpack）と同じく、VM と、拡張機能の登録先（central-dispatch）は src の 1 つのもの。
import VM from '@smalruby/scratch-vm';
import dispatch from '@smalruby/scratch-vm/src/dispatch/central-dispatch';
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { runProgram } from '../../../../src/lib/lessons/answer-problems/run-program';
import { createIsolatedVm } from '../../../../src/lib/lessons/isolated-vm';
import '../../../helpers/performance-marks';

// jest は、ESM だけの uuid（scratch-vm の依存）を読めない
jest.mock('../../../../../scratch-vm/node_modules/uuid/dist/index.js', () => ({ v4: () => `id-${Math.random()}` }));
jest.mock('@smalruby/scratch-vm', () => jest.requireActual('@smalruby/scratch-vm/src/index.js'));

let page;
beforeEach(async () => {
    page = new VM();
    await page.extensionManager.loadExtensionURL('smalrubyConsole');
});
afterEach(() => page.quit());

test('running a program leaves the VM of the page as it was, and its extensions can still be loaded', async () => {
    const before = { ...dispatch.services };
    const printed = jest.fn();
    page.runtime.on('SMALRUBY_CONSOLE_PRINT', printed);
    // 別の VM が拡張機能を読み直すと、画面のブロックの定義まで書き直される
    const refreshed = jest.fn();
    page.runtime.on('BLOCKSINFO_UPDATE', refreshed);
    expect(await runProgram('a = 1\n表示する(a)')).toMatchObject({ out: ['1'], error: null });
    expect(refreshed).not.toHaveBeenCalled();
    expect(dispatch.services).toEqual(before);
    expect(dispatch.services.runtime).toBe(page.runtime);
    expect(dispatch.services.extensions).toBe(page.extensionManager);
    expect(printed).not.toHaveBeenCalled();
    // 見張りも、画面の VM では入れない
    expect(RuntimeChecks.of(page.runtime).enabled).toBe(false);
    // 画面で足した拡張機能は、画面の VM に入る
    await page.extensionManager.loadExtensionURL('pen');
    expect(page.runtime._blockInfo.map(({ id }) => id)).toContain('pen');
});

test('an extension is never loaded from the isolated VM', async () => {
    const vm = createIsolatedVm(['smalrubyConsole']);
    expect(vm.extensionManager.isExtensionLoaded('smalrubyConsole')).toBe(true);
    await expect(vm.extensionManager.loadExtensionURL('pen')).rejects.toThrow('pen');
    expect(page.runtime._blockInfo.map(({ id }) => id)).not.toContain('pen');
    vm.quit();
});
