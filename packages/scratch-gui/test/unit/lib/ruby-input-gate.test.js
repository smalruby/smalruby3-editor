import { installRubyInputGate, rubyNeedsConversion } from '../../../src/lib/ruby-input-gate';

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

const makeVm = () => {
    const posted = [];
    const vm = {
        posted,
        postIOData(device, data) {
            posted.push([device, data]);
        },
    };
    return vm;
};

const deferred = () => {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

describe('installRubyInputGate', () => {
    test('passes the input through while the Ruby has no change to convert', () => {
        const vm = makeVm();
        const convert = jest.fn();
        installRubyInputGate(vm, { needsConversion: () => false, convert });

        vm.postIOData('keyboard', { key: 'ArrowRight', isDown: true });
        vm.postIOData('mouse', { isDown: true, x: 1, y: 2 });

        expect(convert).not.toHaveBeenCalled();
        expect(vm.posted).toEqual([
            ['keyboard', { key: 'ArrowRight', isDown: true }],
            ['mouse', { isDown: true, x: 1, y: 2 }],
        ]);
    });

    test('converts the Ruby before a key press reaches the VM', async () => {
        const vm = makeVm();
        const conversion = deferred();
        const convert = jest.fn(() => conversion.promise);
        installRubyInputGate(vm, { needsConversion: () => true, convert });

        vm.postIOData('keyboard', { key: ' ', isDown: true });
        expect(convert).toHaveBeenCalledTimes(1);
        expect(vm.posted).toEqual([]);

        conversion.resolve(true);
        await flushPromises();
        expect(vm.posted).toEqual([['keyboard', { key: ' ', isDown: true }]]);
    });

    test('converts the Ruby before a click on the stage reaches the VM', async () => {
        const vm = makeVm();
        const convert = jest.fn(() => Promise.resolve(true));
        installRubyInputGate(vm, { needsConversion: () => true, convert });

        vm.postIOData('mouse', { isDown: true, x: 10, y: 20 });
        expect(vm.posted).toEqual([]);

        await flushPromises();
        expect(convert).toHaveBeenCalledTimes(1);
        expect(vm.posted).toEqual([['mouse', { isDown: true, x: 10, y: 20 }]]);
    });

    test('keeps the order of the input that comes while converting, and converts once', async () => {
        const vm = makeVm();
        const conversion = deferred();
        const convert = jest.fn(() => conversion.promise);
        installRubyInputGate(vm, { needsConversion: () => true, convert });

        vm.postIOData('mouse', { isDown: true, x: 1, y: 1 });
        vm.postIOData('mouse', { x: 2, y: 2 });
        vm.postIOData('mouse', { isDown: false, x: 2, y: 2 });
        vm.postIOData('keyboard', { key: 'a', isDown: true });
        vm.postIOData('keyboard', { key: 'a', isDown: false });
        expect(vm.posted).toEqual([]);

        conversion.resolve(true);
        await flushPromises();
        expect(convert).toHaveBeenCalledTimes(1);
        expect(vm.posted).toEqual([
            ['mouse', { isDown: true, x: 1, y: 1 }],
            ['mouse', { x: 2, y: 2 }],
            ['mouse', { isDown: false, x: 2, y: 2 }],
            ['keyboard', { key: 'a', isDown: true }],
            ['keyboard', { key: 'a', isDown: false }],
        ]);
    });

    test('does not hold the other devices while converting', () => {
        const vm = makeVm();
        installRubyInputGate(vm, { needsConversion: () => true, convert: () => new Promise(() => {}) });

        vm.postIOData('keyboard', { key: 'a', isDown: true });
        vm.postIOData('userData', { username: 'x' });

        expect(vm.posted).toEqual([['userData', { username: 'x' }]]);
    });

    test('does not convert on a release or a move', () => {
        const vm = makeVm();
        const convert = jest.fn();
        installRubyInputGate(vm, { needsConversion: () => true, convert });

        vm.postIOData('keyboard', { key: 'a', isDown: false });
        vm.postIOData('mouse', { x: 3, y: 4 });
        vm.postIOData('mouse', { isDown: false, x: 3, y: 4 });

        expect(convert).not.toHaveBeenCalled();
        expect(vm.posted).toHaveLength(3);
    });

    test('drops the presses but passes the releases when the Ruby cannot become blocks', async () => {
        const vm = makeVm();
        installRubyInputGate(vm, { needsConversion: () => true, convert: () => Promise.resolve(false) });

        vm.postIOData('keyboard', { key: 'a', isDown: true });
        vm.postIOData('keyboard', { key: 'a', isDown: false });
        await flushPromises();

        expect(vm.posted).toEqual([['keyboard', { key: 'a', isDown: false }]]);
    });

    test('drops the presses when the conversion throws', async () => {
        const vm = makeVm();
        const error = jest.spyOn(console, 'error').mockImplementation(() => {});
        installRubyInputGate(vm, {
            needsConversion: () => true,
            convert: () => Promise.reject(new Error('apply failed')),
        });

        vm.postIOData('mouse', { isDown: true, x: 1, y: 1 });
        vm.postIOData('mouse', { isDown: false, x: 1, y: 1 });
        await flushPromises();

        expect(vm.posted).toEqual([['mouse', { isDown: false, x: 1, y: 1 }]]);
        expect(error).toHaveBeenCalled();
        error.mockRestore();
    });

    test('the uninstall gives the VM its own postIOData back', () => {
        const vm = makeVm();
        const original = vm.postIOData;
        const uninstall = installRubyInputGate(vm, { needsConversion: () => true, convert: jest.fn() });
        expect(vm.postIOData).not.toBe(original);

        uninstall();
        expect(vm.postIOData).toBe(original);
    });
});

describe('rubyNeedsConversion', () => {
    const target = { id: 'sprite' };
    const base = { modified: false, target, dnclMode: false, japaneseEditError: false };

    test('waits while the Ruby has a change for a target', () => {
        expect(rubyNeedsConversion({ ...base, modified: true })).toBe(true);
        expect(rubyNeedsConversion({ ...base, modified: true, target: null })).toBe(false);
        expect(rubyNeedsConversion(base)).toBe(false);
    });

    test('waits while the Japanese text makes no Ruby, as the green flag stops then (Issue #2560)', () => {
        expect(rubyNeedsConversion({ ...base, dnclMode: true, japaneseEditError: true })).toBe(true);
        expect(rubyNeedsConversion({ ...base, dnclMode: false, japaneseEditError: true })).toBe(false);
        expect(rubyNeedsConversion({ ...base, dnclMode: true })).toBe(false);
    });
});
