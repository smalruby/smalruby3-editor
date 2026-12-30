/* eslint-env jest */
/**
 * 作品を変えていないのに、別の課題へ移るとき確かめない (#5301)。
 * 変更の数え方は本物の保存先のコントローラー（save-target.js）を使う。
 */
import EventEmitter from 'events';
import { combineReducers, createStore } from 'redux';
import {
    isUnchangedSinceSubmit,
    markLoadedProjectUnchanged,
    submittedWorkMarkOf,
} from '../../../src/lib/classroom-unsent-changes.js';
import { attachSaveTarget, detachSaveTarget } from '../../../src/lib/save-target.js';
import googleDriveFile from '../../../src/reducers/google-drive-file';
import projectChanged, { setProjectChanged } from '../../../src/reducers/project-changed.js';
import saveTarget from '../../../src/reducers/save-target';

const SETTLE_MS = 2000;

let vm;
let store;
const isChanged = () => store.getState().scratchGui.projectChanged;
const redraw = () => vm.emit('PROJECT_CHANGED');
const personEdits = () => {
    window.dispatchEvent(new Event('pointerdown'));
    vm.emit('PROJECT_CHANGED');
};

beforeEach(() => {
    jest.useFakeTimers();
    vm = new EventEmitter();
    vm.runtime = new EventEmitter();
    store = createStore(
        combineReducers({
            scratchGui: combineReducers({ projectChanged, saveTarget, googleDriveFile }),
        }),
    );
    // vm-listener-hoc と同じ: まだ「変更あり」でなければ「変更あり」にする
    vm.on('PROJECT_CHANGED', () => {
        if (!isChanged()) store.dispatch(setProjectChanged());
    });
});
afterEach(() => {
    detachSaveTarget(vm);
    jest.useRealTimers();
});

describe('markLoadedProjectUnchanged', () => {
    const load = () => {
        redraw();
        vm.runtime.emit('PROJECT_LOADED');
        markLoadedProjectUnchanged(vm, store.dispatch);
        jest.advanceTimersByTime(0);
    };

    test('a project just loaded is unchanged', () => {
        attachSaveTarget(vm, store);
        load();
        expect(isChanged()).toBe(false);
    });

    test('works without the save target controller', () => {
        load();
        expect(isChanged()).toBe(false);
    });

    test('a late redraw after the load does not make it changed again', () => {
        attachSaveTarget(vm, store);
        load();
        jest.advanceTimersByTime(200);
        redraw();
        jest.advanceTimersByTime(0);
        expect(isChanged()).toBe(false);
        redraw();
        jest.advanceTimersByTime(0);
        expect(isChanged()).toBe(false);
    });

    test('an edit by the student right after the load stays changed', () => {
        attachSaveTarget(vm, store);
        load();
        personEdits();
        jest.advanceTimersByTime(SETTLE_MS);
        expect(isChanged()).toBe(true);
    });

    test('an edit made just after a late redraw stays changed', () => {
        attachSaveTarget(vm, store);
        load();
        redraw();
        personEdits();
        jest.advanceTimersByTime(SETTLE_MS);
        expect(isChanged()).toBe(true);
    });

    test('stops listening once the load has settled', () => {
        attachSaveTarget(vm, store);
        const before = vm.listenerCount('PROJECT_CHANGED');
        load();
        jest.advanceTimersByTime(SETTLE_MS);
        redraw();
        jest.advanceTimersByTime(0);
        expect(isChanged()).toBe(true);
        expect(vm.listenerCount('PROJECT_CHANGED')).toBe(before);
    });
});

describe('isUnchangedSinceSubmit', () => {
    test('is true until the work changes', () => {
        attachSaveTarget(vm, store);
        personEdits();
        const mark = submittedWorkMarkOf(vm);
        expect(isUnchangedSinceSubmit(vm, mark)).toBe(true);
        personEdits();
        expect(isUnchangedSinceSubmit(vm, mark)).toBe(false);
    });

    test('is false once another project is loaded', () => {
        attachSaveTarget(vm, store);
        const mark = submittedWorkMarkOf(vm);
        vm.runtime.emit('PROJECT_LOADED');
        expect(isUnchangedSinceSubmit(vm, mark)).toBe(false);
    });

    test('is false (ask) without a submission or when changes are not counted', () => {
        expect(submittedWorkMarkOf(vm)).toBeNull();
        expect(isUnchangedSinceSubmit(vm, { generation: 0, changeCount: 0 })).toBe(false);
        attachSaveTarget(vm, store);
        expect(isUnchangedSinceSubmit(vm, null)).toBe(false);
    });
});
