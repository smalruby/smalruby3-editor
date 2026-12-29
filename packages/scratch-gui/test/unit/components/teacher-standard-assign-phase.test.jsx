/* eslint-env jest */
/** クラスごとに標準課題を選ぶ画面・途中で止まった・準備の終わり（EPIC #5413 の P5・P7・P8・P9・P12・P13）。 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherStandardAssignPhase from '../../../src/components/classroom-teacher-modal/teacher-standard-assign-phase.jsx';
import ja from '../../../src/locales/ja.js';

const unit = (name, schoolType, title) => ({
    name,
    title,
    schoolType,
    version: '1.0.0',
    times: [1, 2].map((n) => ({ id: `${name}-${n}`, name: `t${n}`, number: n })),
});
const INDEX = {
    units: [unit('first', 'es', 'はじめ'), unit('chat', 'jhs', '双方向'), unit('sensor', 'jhs', '計測と制御')],
    moved: [],
};
const item = (groupId, section, over = {}) => ({
    group: { groupId, name: '技術', section },
    seats: null,
    units: [],
    done: 0,
    total: 0,
    ...over,
});
const renderPhase = (assign = {}, over = {}) => {
    const props = {
        classrooms: [],
        standardAssign: {
            status: 'choosing',
            imported: true,
            asked: false,
            message: null,
            items: [item('g1', '1年1組'), item('g2', '2年1組')],
            ...assign,
        },
        standardIndex: { status: 'ready', index: INDEX },
        onAddUnit: jest.fn(),
        onAssign: jest.fn(),
        onChooseUnit: jest.fn(),
        onLeave: jest.fn(),
        onLoadIndex: jest.fn(),
        ...over,
    };
    render(
        <IntlProvider locale="ja" messages={ja}>
            <TeacherStandardAssignPhase {...props} />
        </IntlProvider>,
    );
    return props;
};
const select = (id, slot = 1) => screen.getByTestId(`classroom-standard-assign-select-${id}-${slot}`);
const submit = () => screen.getByTestId('classroom-standard-assign-submit');

describe('TeacherStandardAssignPhase', () => {
    test('asks for each class, with nothing chosen, and says it can wait (P5・P9)', () => {
        const { onChooseUnit, onLeave } = renderPhase();
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
            '2 クラスを取り込みました。標準課題を割り当てますか？',
        );
        expect(screen.getByTestId('classroom-standard-assign-later-note')).toHaveTextContent(
            'いま全部を決めなくても大丈夫です。あとからでも、クラスの画面で割り当てられます。',
        );
        expect(screen.getByLabelText('技術 1年1組')).toBe(select('g1'));
        expect(select('g1')).toHaveDisplayValue('なにもしない');
        expect([...select('g1').querySelectorAll('optgroup')].map((g) => g.label)).toEqual(['小学校', '中学校']);
        expect(submit()).toBeDisabled();
        expect(screen.queryByTestId('classroom-standard-assign-add-g1')).toBeNull();
        fireEvent.change(select('g2'), { target: { value: 'chat' } });
        expect(onChooseUnit).toHaveBeenCalledWith('g2', 0, 'chat');
        fireEvent.click(screen.getByTestId('classroom-standard-assign-later'));
        expect(onLeave).toHaveBeenCalled();
    });

    test('counts the classes to make for, and offers a second one (P12)', () => {
        const { onAddUnit, onAssign } = renderPhase({
            items: [item('g1', '1年1組'), item('g2', '2年1組', { units: ['chat'] })],
        });
        expect(submit()).toHaveTextContent('1 クラスに課題を作成');
        fireEvent.click(submit());
        expect(onAssign).toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('classroom-standard-assign-add-g2'));
        expect(onAddUnit).toHaveBeenCalledWith('g2');
    });

    test('the same one cannot be chosen twice; an added one left open is told (P12)', () => {
        renderPhase({ asked: true, items: [item('g2', '2年1組', { units: ['chat', null] })] });
        const option = (slot, name) => within(select('g2', slot)).getByRole('option', { name });
        expect(option(2, '双方向')).toBeDisabled();
        expect(option(2, '計測と制御')).toBeEnabled();
        expect(screen.getByRole('alert')).toHaveTextContent('2 つ目の標準課題を選んでください。');
        expect(select('g2', 2)).toHaveAttribute('aria-invalid', 'true');
        expect(document.activeElement).toBe(select('g2', 2));
    });

    test('goes to the first one left open, and again when pressed again (P12)', () => {
        const left = { units: ['chat', null] };
        renderPhase({ asked: true, items: [item('g1', '1年1組', left), item('g2', '2年1組', left)] });
        expect(document.activeElement).toBe(select('g1', 2));
        submit().focus();
        fireEvent.click(submit());
        expect(document.activeElement).toBe(select('g1', 2));
    });

    test('one already there in full cannot be chosen (P7)', () => {
        const made = (id) => ({ groupId: 'g1', standardSource: { id }, hasAssignment: true });
        renderPhase({}, { classrooms: [made('chat-1'), made('chat-2'), made('sensor-1')] });
        const option = (id, name) => within(select(id)).getByRole('option', { name });
        expect(option('g1', '双方向（作成済み）')).toBeDisabled();
        expect(option('g1', '計測と制御')).toBeEnabled();
        expect(option('g2', '双方向')).toBeEnabled();
    });

    test('opened for a class that is not just imported: names the class', () => {
        renderPhase({ imported: false, items: [item('g1', '1年1組')] });
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('技術 1年1組 に標準課題を割り当てる');
    });

    test('the list of standard assignments could not be read: read it again, or later', () => {
        const { onLoadIndex } = renderPhase({}, { standardIndex: { status: 'failed', index: null } });
        expect(screen.getByTestId('classroom-error')).toHaveTextContent('標準課題を読み込めませんでした');
        fireEvent.click(screen.getByTestId('classroom-standard-assign-reload'));
        expect(onLoadIndex).toHaveBeenCalled();
        expect(screen.getByTestId('classroom-standard-assign-later')).toBeEnabled();
    });

    test('stopped: what is made and what is left, for each class, and not "ready" (P7・P8)', () => {
        const { onAssign, onLeave } = renderPhase({
            status: 'stopped',
            message: '通信できませんでした。',
            items: [
                item('g1', '1年1組'),
                item('g2', '2年1組', { units: ['chat'], done: 8, total: 8 }),
                item('g3', '3年1組', { units: ['chat'], done: 3, total: 8 }),
            ],
        });
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('課題の作成が途中で止まりました');
        expect(screen.queryByTestId('classroom-standard-assign-item-g1')).toBeNull();
        expect(screen.getByTestId('classroom-standard-assign-item-g2')).toHaveTextContent('✓ 8 件できました');
        expect(screen.getByTestId('classroom-standard-assign-item-g3')).toHaveTextContent('あと 5 件（8 件のうち）');
        expect(screen.queryByText(/授業の準備ができました/)).toBeNull();
        fireEvent.click(screen.getByTestId('classroom-standard-assign-retry'));
        expect(onAssign).toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('classroom-standard-assign-leave'));
        expect(onLeave).toHaveBeenCalled();
    });

    test('another tab is making: says so without counting what is left, and can try again or leave (P7)', () => {
        const { onAssign, onLeave } = renderPhase({
            status: 'busy',
            message: ja['gui.classroom.tabLock.busy'],
            items: [item('g2', '2年1組', { units: ['chat'], done: 0, total: 8 })],
        });
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('技術 2年1組 に標準課題を割り当てる');
        expect(screen.getByRole('status')).toHaveTextContent('ほかのタブで作っているところです。');
        expect(screen.queryByText(/あと 8 件/)).toBeNull();
        fireEvent.click(screen.getByTestId('classroom-standard-assign-retry'));
        expect(onAssign).toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('classroom-standard-assign-leave'));
        expect(onLeave).toHaveBeenCalled();
    });

    test('making: how far it is, and no way out in the middle', () => {
        renderPhase({ status: 'running', items: [item('g2', '2年1組', { units: ['chat'], done: 3, total: 8 })] });
        expect(screen.getByTestId('classroom-standard-assign-running')).toHaveTextContent('3 / 8');
    });

    test('making, after the import: the title does not ask any more', () => {
        const units = { units: ['chat'], done: 3, total: 8 };
        renderPhase({ status: 'running', items: [item('g1', '1年1組'), item('g2', '2年1組', units)] });
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('標準課題を割り当てる');
    });

    test('making for one class just imported: the title names the class, and does not ask', () => {
        renderPhase({ status: 'running', items: [item('g2', '2年1組', { units: ['chat'], done: 3, total: 8 })] });
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('技術 2年1組 に標準課題を割り当てる');
    });

    test('ready: what each class got, the seats, and what to do next (P8・P13)', () => {
        const { onLeave } = renderPhase({
            status: 'done',
            items: [
                item('g1', '1年1組', { seats: 'unknown' }),
                item('g2', '2年1組', { units: ['chat', 'sensor'], done: 4, total: 4, seats: 'over' }),
            ],
        });
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('✓ 授業の準備ができました');
        expect(screen.getByTestId('classroom-standard-assign-item-g1')).toHaveTextContent(
            '人数が取れないので、40 席にしました。',
        );
        const row = screen.getByTestId('classroom-standard-assign-item-g2');
        expect(row).toHaveTextContent('双方向（2 件）');
        expect(row).toHaveTextContent('計測と制御（2 件）');
        expect(row).toHaveTextContent('50 人を超えているので、50 席にしました。');
        expect(screen.getByTestId('classroom-standard-assign-next')).toHaveTextContent(
            '授業の日に、クラスを開いてください。',
        );
        fireEvent.click(screen.getByTestId('classroom-standard-assign-finish'));
        expect(onLeave).toHaveBeenCalled();
    });
});

describe('StandardAssignPicker — the editions of a unit (#5550)', () => {
    const year = (u, schoolYear, over = {}) => ({ ...u, schoolYear, ...over });
    const EDITIONS = {
        units: [
            year(unit('first', 'es', 'はじめ'), 2026),
            year(unit('chat', 'jhs', '双方向（チャット）'), 2026),
            year(unit('sensor', 'jhs', '計測と制御'), 2026),
            year(unit('chat-2027', 'jhs', '双方向（だれかのため・2027年度版）'), 2027, {
                replaces: { unit: 'chat', from: '2027-04-01' },
            }),
        ],
        moved: [],
    };
    const standardIndex = { status: 'ready', index: EDITIONS };
    const groupsOf = (el) =>
        [...el.querySelectorAll('optgroup')].map((g) => [g.label, [...g.children].map((o) => o.textContent)]);
    const at = (iso) => jest.spyOn(Date, 'now').mockReturnValue(Date.parse(iso));

    afterEach(() => {
        jest.restoreAllMocks();
        window.history.replaceState(null, '', '/');
    });

    test('until 31 March in Japan the new edition is right under the present one, with the years (A2・A3)', () => {
        at('2027-03-31T14:59:59Z');
        renderPhase({}, { standardIndex });
        expect(groupsOf(select('g1'))).toEqual([
            ['小学校', ['はじめ（2026年度版）']],
            // 題に年度が入っている単元には、もう 1 度は付けない
            [
                '中学校',
                [
                    '双方向（チャット）（2026年度版）',
                    '双方向（だれかのため・2027年度版）',
                    '計測と制御（2026年度版）',
                ],
            ],
        ]);
    });

    test('from 1 April in Japan the present one is under "previous editions" at the end (A4)', () => {
        at('2027-03-31T15:00:00Z');
        const { onChooseUnit } = renderPhase({}, { standardIndex });
        expect(groupsOf(select('g1'))).toEqual([
            ['小学校', ['はじめ（2026年度版）']],
            ['中学校', ['双方向（だれかのため・2027年度版）', '計測と制御（2026年度版）']],
            ['前の年度版', ['双方向（チャット）（2026年度版）']],
        ]);
        fireEvent.change(select('g1'), { target: { value: 'chat' } });
        expect(onChooseUnit).toHaveBeenCalledWith('g1', 0, 'chat');
    });

    test('the day can be moved forward by the URL (A11)', () => {
        at('2026-12-29T00:00:00Z');
        window.history.replaceState(null, '', '/?assignments_date=2027-04-01');
        renderPhase({}, { standardIndex });
        expect(groupsOf(select('g1')).map(([label]) => label)).toEqual(['小学校', '中学校', '前の年度版']);
    });

    test('a class with one edition made in full can still take the other (A6)', () => {
        at('2027-04-05T00:00:00Z');
        const made = (id) => ({ groupId: 'g1', standardSource: { id }, hasAssignment: true });
        renderPhase({}, { standardIndex, classrooms: [made('chat-1'), made('chat-2')] });
        const option = (name) => within(select('g1')).getByRole('option', { name });
        expect(option('双方向（チャット）（2026年度版）（作成済み）')).toBeDisabled();
        expect(option('双方向（だれかのため・2027年度版）')).toBeEnabled();
    });
});
