/* eslint-env jest */
/**
 * ふりかえりから出す・取り戻す（EPIC #5514）の判断。いま開いている作品が、その回の提出とどういう関係か・
 * その回で何ができるか。変更の数え方は本物の保存先のコントローラー（save-target.js）を使う。
 */
import EventEmitter from 'events';
import { combineReducers, createStore } from 'redux';
import {
    isPendingSubmission,
    madeForOf,
    openWorkOf,
    reflectionActionOf,
    submitViewOf,
    workMarkOf,
} from '../../../src/lib/classroom-open-work.js';
import { attachSaveTarget, detachSaveTarget } from '../../../src/lib/save-target.js';
import googleDriveFile from '../../../src/reducers/google-drive-file';
import saveTarget from '../../../src/reducers/save-target';

const STAGE_COSTUME = 'cd21514d0531fdffb22204e0ec5ed84a';
const CAT_COSTUME = '7499cf6ec438d0c7af6f896bc6adc294';
const target = (assetId, blocks = {}) => ({
    isOriginal: true,
    blocks: { _blocks: blocks },
    sprite: { costumes: [{ assetId }] },
});
const blank = () => [target(STAGE_COSTUME), target(CAT_COSTUME)];
const made = () => [target(STAGE_COSTUME), target(CAT_COSTUME, { b: {} })];

let vm;
const edit = () => {
    window.dispatchEvent(new Event('pointerdown'));
    vm.emit('PROJECT_CHANGED');
};
const load = (targets) => {
    vm.runtime.targets = targets;
    vm.runtime.emit('PROJECT_LOADED');
};
beforeEach(() => {
    vm = new EventEmitter();
    vm.runtime = new EventEmitter();
    vm.runtime.targets = made();
    attachSaveTarget(
        vm,
        createStore(
            combineReducers({
                scratchGui: combineReducers({ saveTarget, googleDriveFile }),
            }),
        ),
    );
});
afterEach(() => detachSaveTarget(vm));

const SUBMITTED_AT = '2026-12-24T01:00:00.000Z';
const submission = { submittedAt: SUBMITTED_AT };
const marked = (over = {}) => ({ mark: workMarkOf(vm), touched: false, ...over });
const originOf = (over = {}) => marked({ classroomId: 'l5', submittedAt: SUBMITTED_AT, ...over });
const workOf = (over = {}) => openWorkOf({ vm, classroomId: 'l5', submission: null, ...over });

describe('openWorkOf: nothing submitted yet', () => {
    test('T01: a work with blocks is new', () => {
        expect(workOf()).toBe('new');
    });

    test('a work saved to the computer (no unsaved change) or opened from a file is new too', () => {
        const base = marked();
        load(made());
        expect(workOf({ base })).toBe('new');
    });

    test('O2a: the blank project is no work, also after the cat was moved', () => {
        vm.runtime.targets = blank();
        expect(workOf()).toBe('none');
        edit();
        expect(workOf()).toBe('none');
    });

    test('Ruby typed but not converted, a drawn costume and an added sprite are work', () => {
        vm.runtime.targets = blank();
        expect(workOf({ rubyModified: true })).toBe('new');
        vm.runtime.targets = [target(STAGE_COSTUME), target('drawn')];
        expect(workOf()).toBe('new');
        vm.runtime.targets = [...blank(), target(CAT_COSTUME)];
        expect(workOf()).toBe('new');
    });

    test('O2b H10: a starter or the last work only loaded is no work; changed, it is', () => {
        load(made());
        const base = marked();
        expect(workOf({ base })).toBe('none');
        edit();
        expect(workOf({ base })).toBe('new');
    });

    test('a work brought to another assignment is new only in the one it was made for', () => {
        const madeFor = madeForOf({ vm, base: null, classroomId: 'l5' });
        const base = marked({ madeFor });
        expect(workOf({ base })).toBe('new');
        expect(workOf({ base, classroomId: 'l3' })).toBe('none');
        // 変えずに持ったまま、もう 1 つ移った
        expect(madeForOf({ vm, base, classroomId: 'l3' })).toBe('l5');
        // 移った先で変えたら、そこで作ったもの
        edit();
        expect(madeForOf({ vm, base, classroomId: 'l3' })).toBe('l3');
        // 読み込んだだけの作品は、だれのためのものでもない
        expect(madeForOf({ vm, base: marked(), classroomId: 'l3' })).toBeNull();
    });

    test('a change told only to Redux counts', () => {
        expect(workOf({ base: marked({ touched: true }) })).toBe('new');
    });

    test('nothing is offered while the project cannot be read', () => {
        expect(workOf({ vm: null })).toBe('none');
        vm.runtime.targets = [];
        expect(workOf()).toBe('none');
    });
});

describe('openWorkOf: submitted', () => {
    const submitted = (over = {}) => workOf({ submission, ...over });

    test('O3a: changed after submitting here', () => {
        const base = marked();
        const origin = originOf();
        expect(submitted({ base, origin })).toBe('unchanged');
        edit();
        expect(submitted({ base, origin })).toBe('changed');
    });

    test('X4: the blank project after reading the page again is not a change', () => {
        vm.runtime.targets = blank();
        expect(submitted()).toBe('none');
    });

    test('a work emptied after submitting is not offered', () => {
        const origin = originOf();
        edit();
        vm.runtime.targets = blank();
        expect(submitted({ base: origin, origin })).toBe('unchanged');
    });

    test('H16a: a work made on this device while another device submitted', () => {
        expect(submitted()).toBe('other');
        const origin = originOf({ submittedAt: '2026-12-24T00:00:00.000Z' });
        expect(submitted({ base: origin, origin })).toBe('none');
        edit();
        expect(submitted({ base: origin, origin })).toBe('other');
    });

    test('O3c: the submission of another assignment tells nothing', () => {
        const origin = originOf({ classroomId: 'l4' });
        expect(submitted({ base: origin, origin })).toBe('none');
    });

    test('another project opened after submitting is another work', () => {
        const origin = originOf();
        load(made());
        expect(submitted({ base: origin, origin })).toBe('other');
    });

    test('back in the assignment with the same project: still the continuation of the submission (H16b)', () => {
        const origin = originOf();
        edit();
        expect(submitted({ base: marked(), origin })).toBe('changed');
    });
});

describe('a submission whose answer did not arrive (T13)', () => {
    const at = (iso) => Date.parse(iso);
    const pendingOf = (over = {}) =>
        marked({ classroomId: 'l5', from: at('2026-12-24T00:59:58Z'), to: at('2026-12-24T01:00:05Z'), ...over });

    test('X5: is known by its time, and is not called changed', () => {
        const pending = pendingOf();
        expect(isPendingSubmission(pending, 'l5', submission)).toBe(true);
        expect(workOf({ submission, pending })).toBe('unchanged');
        edit();
        expect(workOf({ submission, pending })).toBe('changed');
    });

    test('T11: when it did not arrive, the submission before stays the origin', () => {
        const pending = pendingOf({ from: at('2026-12-24T02:00:00Z'), to: at('2026-12-24T02:00:09Z') });
        const origin = originOf();
        edit();
        expect(isPendingSubmission(pending, 'l5', submission)).toBe(false);
        expect(workOf({ submission, pending, origin })).toBe('changed');
    });

    test('not of another assignment, nor without a submission', () => {
        expect(isPendingSubmission(pendingOf(), 'l4', submission)).toBe(false);
        expect(isPendingSubmission(pendingOf(), 'l5', null)).toBe(false);
        expect(isPendingSubmission(null, 'l5', submission)).toBe(false);
    });
});

describe('reflectionActionOf', () => {
    const lesson = { submitWork: true };
    const left = { cleared: false, remaining: 2, unknownCount: 0 };
    const cleared = { cleared: true, remaining: 0, unknownCount: 0 };
    const action = (slide, over = {}) =>
        reflectionActionOf(
            { kind: 'notYet', submission: null, submitWork: true, hasLesson: false, closed: false, ...slide },
            { isOpen: true, work: 'none', ...over },
        );
    const done = { kind: 'submitted', submission };
    const again = { kind: 'again', submission };

    test.each([
        ['T01', {}, { work: 'new' }, 'submit'],
        ['O2a', {}, {}, 'notMade'],
        ['O1a T17 T60', {}, { isOpen: false, work: 'new' }, 'start'],
        ['O4a H11', { kind: 'noWork', submitWork: false }, { isOpen: false }, 'startNoWork'],
        ['no work, open', { kind: 'noWork', submitWork: false }, { work: 'new' }, null],
        ['O3a', done, { work: 'changed' }, 'resubmit'],
        ['T23', done, { work: 'unchanged' }, null],
        ['H16a', done, { work: 'other' }, 'replace'],
        ['X4', done, {}, null],
        ['O3c H1c', done, { isOpen: false, work: 'other' }, null],
        ['O3b H15', again, { work: 'changed' }, 'resubmit'],
        ['H15', again, { work: 'unchanged' }, 'fixHint'],
        ['the work to fix is not open', again, {}, 'fix'],
        ['the work to fix is not open, another is', again, { work: 'other' }, 'fix'],
        ['H1a', again, { isOpen: false }, 'fix'],
        ['archived', { closed: true }, { work: 'new' }, null],
        ['archived, to submit again', { ...again, closed: true }, { work: 'changed' }, null],
    ])('%s', (_name, slide, state, kind) => {
        expect(action(slide, state)?.kind ?? null).toBe(kind);
    });

    test('O4b: a lesson says how many are left until its condition is met', () => {
        const slide = { hasLesson: true };
        expect(action(slide, { work: 'new', lesson, lessonStatus: left })).toEqual({ kind: 'locked', remaining: 2 });
        expect(action(slide, { work: 'new', lesson, lessonStatus: cleared }).kind).toBe('submit');
        expect(action(slide, { work: 'new' })).toBeNull();
    });

    test('H14: a lesson submitted once can be submitted again whatever is left', () => {
        const slide = { ...done, hasLesson: true };
        expect(action(slide, { work: 'changed', lesson, lessonStatus: left }).kind).toBe('resubmit');
    });
});

describe('submitViewOf: what the submit confirmation shows (#6019)', () => {
    const viewOf = (over = {}) => submitViewOf({ vm, classroomId: 'l5', submission, hasOtherToday: false, ...over });

    test('A3 D1: the blank project cannot be submitted, whatever was submitted', () => {
        vm.runtime.targets = blank();
        edit();
        expect(viewOf()).toBe('empty');
        expect(viewOf({ submission: null })).toBe('empty');
        expect(viewOf({ hasOtherToday: true })).toBe('empty');
        expect(viewOf({ origin: originOf() })).toBe('empty');
        expect(viewOf({ submission: null, rubyModified: true })).toBe('submit');
    });

    test('A4: the first submission, also of a starter only loaded or a work that came along', () => {
        expect(viewOf({ submission: null, hasOtherToday: true })).toBe('submit');
        expect(viewOf({ submission: null, base: marked() })).toBe('submit');
    });

    test('A4: the submitted work, as it is or changed', () => {
        const origin = originOf();
        expect(viewOf({ origin, hasOtherToday: true })).toBe('resubmit');
        edit();
        expect(viewOf({ origin, hasOtherToday: true })).toBe('resubmit');
    });

    test('A1 A2: another work than the submitted one', () => {
        expect(viewOf({ hasOtherToday: true })).toBe('today');
        expect(viewOf()).toBe('replace');
        const origin = originOf();
        load(made());
        expect(viewOf({ origin })).toBe('replace');
    });

    test('A2: a work only loaded, or brought from another assignment, replaces the submission too', () => {
        expect(viewOf({ base: marked({ madeFor: 'l4' }) })).toBe('replace');
    });
});
