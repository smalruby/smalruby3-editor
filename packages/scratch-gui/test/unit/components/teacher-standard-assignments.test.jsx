/* eslint-env jest */
/**
 * 標準課題を選ぶ画面の「学校の種類」は、前に選んだものから始める（#3431）。
 * 覚えた値が目録に無い種類なら「すべて」に戻す。
 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import publishedIndex from '../../../../../assignments/index.json';
import TeacherStandardAssignments from '../../../src/components/classroom-modal/teacher-standard-assignments.jsx';
import { STANDARD_SCHOOL_STORAGE_KEY } from '../../../src/lib/classroom-standard-school-storage.js';
import en from '../../../src/locales/en.js';
import ja from '../../../src/locales/ja.js';

const BASE = 'http://localhost/assignments/';
const INDEX = {
    units: [
        {
            name: 'es-a',
            version: '1.0.0',
            title: 'Elementary',
            schoolType: 'es',
            times: [{ id: 'es-a-one', name: 'one', number: 1, title: 'ES one' }],
        },
        {
            name: 'jhs-b',
            version: '1.0.0',
            title: 'Junior high',
            schoolType: 'jhs',
            times: [{ id: 'jhs-b-one', name: 'one', number: 1, title: 'JHS one' }],
        },
    ],
};

const fetchFn = (url) =>
    Promise.resolve({
        ok: true,
        json: () => Promise.resolve(url.endsWith('index.json') ? INDEX : { title: 'x', files: [] }),
    });

const renderScreen = () =>
    render(
        <IntlProvider locale="en">
            <TeacherStandardAssignments baseUrl={BASE} fetchFn={fetchFn} onCancel={jest.fn()} onCreate={jest.fn()} />
        </IntlProvider>,
    );

const schoolSelect = () => screen.getByTestId('classroom-standard-school');

describe('TeacherStandardAssignments — the school type chosen last time (#3431)', () => {
    beforeEach(() => window.localStorage.clear());

    test('starts with all when nothing is remembered', async () => {
        renderScreen();
        await waitFor(() => expect(schoolSelect()).not.toBeDisabled());
        expect(schoolSelect()).toHaveValue('all');
    });

    test('starts with the remembered school type', async () => {
        window.localStorage.setItem(STANDARD_SCHOOL_STORAGE_KEY, 'jhs');
        renderScreen();
        await waitFor(() => expect(schoolSelect()).not.toBeDisabled());
        expect(schoolSelect()).toHaveValue('jhs');
        expect(screen.queryByText('ES one')).not.toBeInTheDocument();
        expect(screen.getAllByText('JHS one').length).toBeGreaterThan(0);
    });

    test('back to all when the remembered type is not in the catalog', async () => {
        window.localStorage.setItem(STANDARD_SCHOOL_STORAGE_KEY, 'hs');
        renderScreen();
        await waitFor(() => expect(schoolSelect()).not.toBeDisabled());
        expect(schoolSelect()).toHaveValue('all');
    });

    test('remembers the school type the teacher chose', async () => {
        renderScreen();
        await waitFor(() => expect(schoolSelect()).not.toBeDisabled());
        fireEvent.change(schoolSelect(), { target: { value: 'es' } });
        expect(window.localStorage.getItem(STANDARD_SCHOOL_STORAGE_KEY)).toBe('es');
    });
});

describe('TeacherStandardAssignments — the high school units (#5050)', () => {
    beforeEach(() => window.localStorage.clear());

    const HS_INDEX = {
        units: [
            ...INDEX.units,
            {
                name: 'koshien',
                version: '1.0.0',
                title: 'High school',
                schoolType: 'hs',
                times: [{ id: 'koshien-one', name: 'one', number: 1, title: 'HS one' }],
            },
        ],
    };
    const hsFetch = (url) =>
        Promise.resolve({
            ok: true,
            json: () => Promise.resolve(url.endsWith('index.json') ? HS_INDEX : { title: 'x', files: [] }),
        });
    const renderHs = async () => {
        const result = render(
            <IntlProvider locale="ja" messages={ja}>
                <TeacherStandardAssignments
                    baseUrl={BASE}
                    fetchFn={hsFetch}
                    onCancel={jest.fn()}
                    onCreate={jest.fn()}
                />
            </IntlProvider>,
        );
        await waitFor(() => expect(schoolSelect()).not.toBeDisabled());
        return result;
    };
    const shownUnits = () =>
        HS_INDEX.units.map((u) => u.name).filter((name) => screen.queryByTestId(`classroom-standard-series-${name}`));

    test('offers the high school after the junior high school', async () => {
        await renderHs();
        expect([...schoolSelect().options].map((o) => [o.value, o.textContent])).toEqual([
            ['all', 'すべて'],
            ['es', '小学校'],
            ['jhs', '中学校'],
            ['hs', '高校'],
        ]);
    });

    // 新しい学校の種類の単元を公開したのに、この画面に足し忘れると「hs」のように出るのを見張る。
    test('offers every school type of the published catalog', async () => {
        await renderHs();
        const offered = [...schoolSelect().options].map((o) => o.value);
        const published = [...new Set(publishedIndex.units.map((u) => u.schoolType))];
        expect(published).toContain('hs');
        expect(offered).toEqual(expect.arrayContaining(published));
    });

    test('the row of a high school unit names the school, not "hs"', async () => {
        await renderHs();
        expect(screen.getByTestId('classroom-standard-series-koshien')).toHaveTextContent('高校・版 1.0.0');
    });

    test('each school type shows only its own units', async () => {
        await renderHs();
        expect(shownUnits()).toEqual(['es-a', 'jhs-b', 'koshien']);
        for (const [value, units] of [
            ['hs', ['koshien']],
            ['jhs', ['jhs-b']],
            ['es', ['es-a']],
            ['all', ['es-a', 'jhs-b', 'koshien']],
        ]) {
            fireEvent.change(schoolSelect(), { target: { value } });
            expect(shownUnits()).toEqual(units);
        }
    });

    test('starts with the high school again after the teacher chose it', async () => {
        const { unmount } = await renderHs();
        fireEvent.change(schoolSelect(), { target: { value: 'hs' } });
        unmount();
        await renderHs();
        expect(schoolSelect()).toHaveValue('hs');
        expect(shownUnits()).toEqual(['koshien']);
    });
});

describe('TeacherStandardAssignments — the new catalog (#3442)', () => {
    beforeEach(() => window.localStorage.clear());

    test('reads assignment.json of the fixed version: <unit>/v<version>/<time>/', async () => {
        const spy = jest.fn(fetchFn);
        render(
            <IntlProvider locale="en">
                <TeacherStandardAssignments baseUrl={BASE} fetchFn={spy} onCancel={jest.fn()} onCreate={jest.fn()} />
            </IntlProvider>,
        );
        await waitFor(() => expect(spy).toHaveBeenCalledWith(`${BASE}es-a/v1.0.0/one/assignment.json`));
    });

    test('a teacher-only material says it is public, only not shown to students', async () => {
        const detail = {
            id: 'es-a-one',
            unit: 'es-a',
            name: 'one',
            version: '1.0.0',
            title: 'ES one',
            files: [
                { file: 'student/map.pdf', kind: 'map', audience: 'student' },
                { file: 'teacher/script.pdf', kind: 'script', audience: 'teacher' },
            ],
        };
        const fetchDetail = (url) =>
            Promise.resolve({ ok: true, json: () => Promise.resolve(url.endsWith('index.json') ? INDEX : detail) });
        render(
            <IntlProvider locale="en">
                <TeacherStandardAssignments
                    baseUrl={BASE}
                    fetchFn={fetchDetail}
                    onCancel={jest.fn()}
                    onCreate={jest.fn()}
                />
            </IntlProvider>,
        );
        await waitFor(() => expect(screen.getByTestId('classroom-standard-detail-files')).toBeInTheDocument());
        const links = screen.getByTestId('classroom-standard-detail-files').querySelectorAll('a');
        expect([...links].map((a) => a.getAttribute('href'))).toEqual([
            `${BASE}es-a/v1.0.0/one/student/map.pdf`,
            `${BASE}es-a/v1.0.0/one/teacher/script.pdf`,
        ]);
        expect(screen.getAllByTestId('classroom-standard-teacher-note')).toHaveLength(1);
        expect(screen.getByTestId('classroom-standard-teacher-note')).toHaveTextContent(
            "Not shown on the students' screen, but a public material",
        );
    });
});

describe('TeacherStandardAssignments — the times already created in this class (#3432)', () => {
    beforeEach(() => window.localStorage.clear());

    const UNIT_INDEX = {
        units: [
            {
                name: 'chat',
                version: '1.0.0',
                title: 'Chat',
                schoolType: 'jhs',
                times: [
                    { id: 'chat-intro', name: 'intro', number: 1, title: 'Intro' },
                    { id: 'chat-io', name: 'io', number: 2, title: 'Input and output' },
                    { id: 'chat-message', name: 'message', number: 3, title: 'Message' },
                ],
            },
        ],
    };
    const unitFetch = (url) =>
        Promise.resolve({
            ok: true,
            json: () => Promise.resolve(url.endsWith('index.json') ? UNIT_INDEX : { title: 'x', files: [] }),
        });
    const renderWith = (classrooms, onCreate = jest.fn()) =>
        render(
            <IntlProvider locale="en">
                <TeacherStandardAssignments
                    baseUrl={BASE}
                    classrooms={classrooms}
                    fetchFn={unitFetch}
                    onCancel={jest.fn()}
                    onCreate={onCreate}
                />
            </IntlProvider>,
        );
    const made = [{ classroomId: 'a', standardSource: { id: 'chat-intro', version: '1.0.0' } }];
    const itemCheck = (id) => screen.getByTestId(`classroom-standard-item-check-${id}`);
    const seriesCheck = () => screen.getByTestId('classroom-standard-series-check-chat');

    test('marks the created time in the list, and not the others', async () => {
        renderWith(made);
        await waitFor(() => expect(screen.getByTestId('classroom-standard-created-chat-intro')).toBeInTheDocument());
        expect(screen.getByTestId('classroom-standard-created-chat-intro')).toHaveTextContent('✓ Created');
        expect(screen.queryByTestId('classroom-standard-created-chat-io')).not.toBeInTheDocument();
    });

    test('shows the number when created twice or more', async () => {
        renderWith([...made, { classroomId: 'b', standardSource: { id: 'chat-intro', version: '0.9.0' } }]);
        await waitFor(() =>
            expect(screen.getByTestId('classroom-standard-created-chat-intro')).toHaveTextContent('✓ Created 2'),
        );
    });

    test('the detail of a created time says another one can be made', async () => {
        renderWith(made);
        await waitFor(() => expect(screen.getByTestId('classroom-standard-detail-created')).toBeInTheDocument());
    });

    test('checking the unit leaves out the created time, and the teacher can check it again', async () => {
        renderWith(made);
        await waitFor(() => expect(seriesCheck()).toBeInTheDocument());
        fireEvent.click(seriesCheck());
        expect(itemCheck('chat-intro')).not.toBeChecked();
        expect(itemCheck('chat-io')).toBeChecked();
        expect(itemCheck('chat-message')).toBeChecked();
        expect(seriesCheck()).toBeChecked();
        expect(screen.getByTestId('classroom-standard-summary')).toHaveTextContent(
            '2 chosen (1 already created was left out).',
        );
        expect(screen.getByTestId('classroom-standard-create')).toHaveTextContent('Create 2');
        fireEvent.click(itemCheck('chat-intro'));
        expect(itemCheck('chat-intro')).toBeChecked();
        expect(screen.getByTestId('classroom-standard-summary')).toHaveTextContent('3 chosen.');
        expect(screen.getByTestId('classroom-standard-summary')).not.toHaveTextContent('left out');
    });

    test('checking the unit keeps a created time the teacher has already checked', async () => {
        renderWith(made);
        await waitFor(() => expect(seriesCheck()).toBeInTheDocument());
        fireEvent.click(itemCheck('chat-intro'));
        fireEvent.click(seriesCheck());
        expect(itemCheck('chat-intro')).toBeChecked();
        expect(itemCheck('chat-io')).toBeChecked();
        expect(itemCheck('chat-message')).toBeChecked();
        expect(screen.getByTestId('classroom-standard-summary')).toHaveTextContent('3 chosen.');
        expect(screen.getByTestId('classroom-standard-summary')).not.toHaveTextContent('left out');
    });

    test('does not count the left out time while no time of the unit is checked', async () => {
        const onCreate = jest.fn();
        renderWith(made, onCreate);
        await waitFor(() => expect(seriesCheck()).toBeInTheDocument());
        fireEvent.click(seriesCheck());
        fireEvent.click(itemCheck('chat-io'));
        fireEvent.click(itemCheck('chat-message'));
        expect(screen.getByTestId('classroom-standard-summary')).not.toHaveTextContent('left out');
        fireEvent.click(itemCheck('chat-io'));
        expect(screen.getByTestId('classroom-standard-summary')).toHaveTextContent(
            '1 chosen (1 already created was left out).',
        );
        fireEvent.click(screen.getByTestId('classroom-standard-create'));
        await waitFor(() => expect(onCreate).toHaveBeenCalled());
        expect(onCreate.mock.calls[0][1]).toMatchObject({ skipped: 1 });
    });

    test('checking a unit whose times are all created checks every time', async () => {
        renderWith([
            ...made,
            { classroomId: 'b', standardSource: { id: 'chat-io' } },
            { classroomId: 'c', standardSource: { id: 'chat-message' } },
        ]);
        await waitFor(() => expect(seriesCheck()).toBeInTheDocument());
        fireEvent.click(seriesCheck());
        expect(itemCheck('chat-intro')).toBeChecked();
        expect(itemCheck('chat-io')).toBeChecked();
        expect(itemCheck('chat-message')).toBeChecked();
    });

    test('tells the board how many created times were left out', async () => {
        const onCreate = jest.fn();
        renderWith(made, onCreate);
        await waitFor(() => expect(seriesCheck()).toBeInTheDocument());
        fireEvent.click(seriesCheck());
        fireEvent.click(screen.getByTestId('classroom-standard-create'));
        await waitFor(() => expect(onCreate).toHaveBeenCalled());
        expect(onCreate.mock.calls[0][0]).toHaveLength(2);
        expect(onCreate.mock.calls[0][1]).toMatchObject({ skipped: 1 });
    });

    test('no marks without assignments of the class', async () => {
        renderWith(undefined);
        await waitFor(() => expect(seriesCheck()).toBeInTheDocument());
        expect(screen.queryByTestId('classroom-standard-created-chat-intro')).not.toBeInTheDocument();
        fireEvent.click(seriesCheck());
        expect(itemCheck('chat-intro')).toBeChecked();
    });
});

describe('TeacherStandardAssignments — nothing checked, and a created time checked (#3467)', () => {
    beforeEach(() => window.localStorage.clear());

    const UNIT_INDEX = {
        units: [
            {
                name: 'chat',
                version: '1.0.0',
                title: 'Chat',
                schoolType: 'jhs',
                times: [
                    { id: 'chat-intro', name: 'intro', number: 1, title: 'Intro' },
                    { id: 'chat-io', name: 'io', number: 2, title: 'Input and output' },
                ],
            },
        ],
    };
    const unitFetch = (url) =>
        Promise.resolve({
            ok: true,
            json: () =>
                Promise.resolve(
                    url.endsWith('index.json')
                        ? UNIT_INDEX
                        : { id: url.includes('/intro/') ? 'chat-intro' : 'chat-io', title: 'x', files: [] },
                ),
        });
    const made = [{ classroomId: 'a', standardSource: { id: 'chat-intro', version: '1.0.0' } }];
    const renderWith = (classrooms, onCreate = jest.fn()) =>
        render(
            <IntlProvider locale="en">
                <TeacherStandardAssignments
                    baseUrl={BASE}
                    classrooms={classrooms}
                    fetchFn={unitFetch}
                    onCancel={jest.fn()}
                    onCreate={onCreate}
                />
            </IntlProvider>,
        );
    const itemCheck = (id) => screen.getByTestId(`classroom-standard-item-check-${id}`);
    const createButton = () => screen.getByTestId('classroom-standard-create');

    test('cannot create while nothing is checked, even with a time shown on the right', async () => {
        renderWith(made);
        await waitFor(() => expect(screen.getByTestId('classroom-standard-detail')).toBeInTheDocument());
        expect(createButton()).toBeDisabled();
        expect(screen.getByTestId('classroom-standard-summary')).toHaveTextContent('Check the hours to create.');
        expect(screen.getByTestId('classroom-standard-summary')).not.toHaveTextContent('looking at');
    });

    test('creates without asking when no created time is checked', async () => {
        const onCreate = jest.fn();
        renderWith(made, onCreate);
        await waitFor(() => expect(itemCheck('chat-io')).toBeInTheDocument());
        fireEvent.click(itemCheck('chat-io'));
        expect(createButton()).toBeEnabled();
        fireEvent.click(createButton());
        await waitFor(() => expect(onCreate).toHaveBeenCalled());
        expect(screen.queryByTestId('classroom-standard-created-confirm')).not.toBeInTheDocument();
        expect(onCreate.mock.calls[0][0].map((c) => c.standardSource.id)).toEqual(['chat-io']);
    });

    test('asks before creating when a created time is checked, and Cancel creates nothing', async () => {
        const onCreate = jest.fn();
        renderWith(made, onCreate);
        await waitFor(() => expect(itemCheck('chat-intro')).toBeInTheDocument());
        fireEvent.click(itemCheck('chat-intro'));
        fireEvent.click(itemCheck('chat-io'));
        fireEvent.click(createButton());
        const dialog = await screen.findByTestId('classroom-standard-created-confirm');
        expect(dialog).toHaveTextContent('Create another one of an assignment already created?');
        expect(dialog).toHaveTextContent('1 of the 2 chosen');
        fireEvent.click(screen.getByTestId('classroom-standard-created-confirm-cancel'));
        expect(screen.queryByTestId('classroom-standard-created-confirm')).not.toBeInTheDocument();
        expect(onCreate).not.toHaveBeenCalled();
        expect(itemCheck('chat-intro')).toBeChecked();
    });

    test('creates them all after the teacher confirms', async () => {
        const onCreate = jest.fn();
        renderWith(made, onCreate);
        await waitFor(() => expect(itemCheck('chat-intro')).toBeInTheDocument());
        fireEvent.click(itemCheck('chat-intro'));
        fireEvent.click(createButton());
        const dialog = await screen.findByTestId('classroom-standard-created-confirm');
        // 作成済みの時間の題を出す（どれがもう 1 つできるのか分かるように）。
        expect(dialog).toHaveTextContent('The chosen one is already created in this class ("Intro")');
        expect(onCreate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('classroom-standard-created-confirm-create'));
        await waitFor(() => expect(onCreate).toHaveBeenCalled());
        expect(onCreate.mock.calls[0][0].map((c) => c.standardSource.id)).toEqual(['chat-intro']);
        expect(screen.queryByTestId('classroom-standard-created-confirm')).not.toBeInTheDocument();
    });

    test('tells which ones the teacher asked for again (#5416)', async () => {
        const onCreate = jest.fn();
        renderWith(made, onCreate);
        await waitFor(() => expect(itemCheck('chat-intro')).toBeInTheDocument());
        fireEvent.click(itemCheck('chat-intro'));
        fireEvent.click(itemCheck('chat-io'));
        fireEvent.click(createButton());
        fireEvent.click(await screen.findByTestId('classroom-standard-created-confirm-create'));
        await waitFor(() => expect(onCreate).toHaveBeenCalled());
        expect(onCreate.mock.calls[0][1]).toMatchObject({ again: ['chat-intro'], index: UNIT_INDEX });
    });

    test('a checked one that turns out to be there is unchecked, not asked for again (#5416)', async () => {
        const screenWith = (classrooms) => (
            <IntlProvider locale="en">
                <TeacherStandardAssignments
                    baseUrl={BASE}
                    classrooms={classrooms}
                    fetchFn={unitFetch}
                    onCancel={jest.fn()}
                    onCreate={jest.fn()}
                />
            </IntlProvider>
        );
        const { rerender } = render(screenWith([]));
        await waitFor(() => expect(itemCheck('chat-io')).toBeInTheDocument());
        fireEvent.click(itemCheck('chat-intro'));
        fireEvent.click(itemCheck('chat-io'));
        rerender(screenWith(made));
        expect(itemCheck('chat-intro')).not.toBeChecked();
        expect(itemCheck('chat-io')).toBeChecked();
        expect(screen.getByTestId('classroom-standard-summary')).toHaveTextContent(
            '1 chosen (1 already created was left out).',
        );
    });

    test('the unit check does not ask when it left out the created time', async () => {
        const onCreate = jest.fn();
        renderWith(made, onCreate);
        await waitFor(() => expect(itemCheck('chat-intro')).toBeInTheDocument());
        fireEvent.click(screen.getByTestId('classroom-standard-series-check-chat'));
        expect(itemCheck('chat-intro')).not.toBeChecked();
        fireEvent.click(createButton());
        await waitFor(() => expect(onCreate).toHaveBeenCalled());
        expect(screen.queryByTestId('classroom-standard-created-confirm')).not.toBeInTheDocument();
        expect(onCreate.mock.calls[0][0].map((c) => c.standardSource.id)).toEqual(['chat-io']);
    });

    test('the unit check asks when every time of the unit is created', async () => {
        const onCreate = jest.fn();
        const allMade = [
            { classroomId: 'a', standardSource: { id: 'chat-intro', version: '1.0.0' } },
            { classroomId: 'b', standardSource: { id: 'chat-io', version: '1.0.0' } },
        ];
        renderWith(allMade, onCreate);
        await waitFor(() => expect(itemCheck('chat-intro')).toBeInTheDocument());
        fireEvent.click(screen.getByTestId('classroom-standard-series-check-chat'));
        fireEvent.click(createButton());
        const dialog = await screen.findByTestId('classroom-standard-created-confirm');
        expect(dialog).toHaveTextContent('2 of the 2 chosen');
        expect(onCreate).not.toHaveBeenCalled();
    });
});

describe('TeacherStandardAssignments — the editions of a unit (#5550)', () => {
    const time = (unit, n) => ({ id: `${unit}-${n}`, name: `t${n}`, number: n, title: `${unit} ${n}` });
    const unit = (name, schoolType, schoolYear, over = {}) => ({
        name,
        version: '1.0.0',
        title: name,
        schoolType,
        schoolYear,
        times: [time(name, 1), time(name, 2)],
        ...over,
    });
    const EDITIONS = {
        units: [
            unit('first', 'es', 2026),
            unit('chat', 'jhs', 2026),
            // 目録の並びによらず、置きかえる単元のすぐ下に出る
            unit('sensor', 'jhs', 2026),
            unit('chat-2027', 'jhs', 2027, { replaces: { unit: 'chat', from: '2027-04-01' } }),
        ],
        moved: [],
    };
    const MADE = [{ classroomId: 'a', standardSource: { id: 'chat-1' }, hasAssignment: true }];
    const screenWith = ({ locale = 'ja', messages = ja, ...props } = {}) => (
        <IntlProvider locale={locale} messages={messages}>
            <TeacherStandardAssignments
                baseUrl={BASE}
                classrooms={[]}
                fetchFn={(url) =>
                    Promise.resolve({
                        ok: true,
                        json: () =>
                            Promise.resolve(url.endsWith('index.json') ? EDITIONS : { title: 'x', files: [] }),
                    })
                }
                onCancel={jest.fn()}
                onCreate={jest.fn()}
                {...props}
            />
        </IntlProvider>
    );
    const open = async (props) => {
        const result = render(screenWith(props));
        await screen.findByTestId('classroom-standard-series-chat');
        return result;
    };
    const previous = () => screen.queryByTestId('classroom-standard-previous');
    const seriesIn = (root) =>
        [...root.querySelectorAll('[data-testid^="classroom-standard-series-check-"]')].map(
            (e) => e.dataset.seriesId,
        );
    const front = () => {
        const inPrevious = previous() ? seriesIn(previous()) : [];
        return seriesIn(screen.getByTestId('classroom-standard-list')).filter((id) => !inPrevious.includes(id));
    };
    const at = (iso) => jest.spyOn(Date, 'now').mockReturnValue(Date.parse(iso));
    const setSearch = (search) => window.history.replaceState(null, '', `/${search}`);

    beforeEach(() => window.localStorage.clear());
    afterEach(() => {
        jest.restoreAllMocks();
        setSearch('');
    });

    test('every unit tells its school year (A2)', async () => {
        at('2027-03-31T14:59:59Z');
        await open();
        const header = (id) => screen.getByTestId(`classroom-standard-series-${id}`);
        expect(header('chat')).toHaveTextContent('中学校・2026年度版・版 1.0.0');
        expect(header('chat-2027')).toHaveTextContent('中学校・2027年度版・版 1.0.0');
        expect(header('first')).toHaveTextContent('小学校・2026年度版・版 1.0.0');
    });

    test('the line of a unit is separated the English way in English', async () => {
        await open({ locale: 'en', messages: en });
        expect(screen.getByTestId('classroom-standard-series-chat')).toHaveTextContent(
            'Junior high school · 2026 edition · version 1.0.0',
        );
    });

    test('until 31 March 23:59:59 in Japan the new edition is right under the present one (A3)', async () => {
        at('2027-03-31T14:59:59Z');
        await open();
        expect(front()).toEqual(['first', 'chat', 'chat-2027', 'sensor']);
        expect(previous()).toBeNull();
        fireEvent.change(schoolSelect(), { target: { value: 'jhs' } });
        expect(front()).toEqual(['chat', 'chat-2027', 'sensor']);
    });

    test('from 1 April 0:00 in Japan the present one goes into the previous editions, closed (A4)', async () => {
        at('2027-03-31T15:00:00Z');
        await open();
        expect(front()).toEqual(['first', 'chat-2027', 'sensor']);
        expect(seriesIn(previous())).toEqual(['chat']);
        expect(previous()).not.toHaveAttribute('open');
        expect(screen.getByTestId('classroom-standard-previous-toggle')).toHaveTextContent('前の年度版（1）');
        fireEvent.change(schoolSelect(), { target: { value: 'jhs' } });
        expect(front()).toEqual(['chat-2027', 'sensor']);
        expect(seriesIn(previous())).toEqual(['chat']);
        // 右の枠も、見えている先頭（前に出た年度版）から
        await waitFor(() =>
            expect(screen.getByTestId('classroom-standard-item-chat-2027-1')).toHaveAttribute('aria-pressed', 'true'),
        );
        fireEvent.change(schoolSelect(), { target: { value: 'es' } });
        expect(previous()).toBeNull();
    });

    test('the day can be moved forward by the URL (A11)', async () => {
        at('2026-12-29T00:00:00Z');
        setSearch('?assignments_date=2027-04-01');
        await open();
        expect(seriesIn(previous())).toEqual(['chat']);
    });

    test('an open screen does not change at 0:00; opened again, it does', async () => {
        at('2027-03-31T14:59:59Z');
        const { rerender, unmount } = await open();
        at('2027-03-31T15:00:00Z');
        rerender(screenWith({ classrooms: MADE }));
        expect(previous()).toBeNull();
        unmount();
        await open();
        expect(previous()).not.toBeNull();
    });

    test('an assignment can be made from a previous edition (A5)', async () => {
        at('2027-04-05T00:00:00Z');
        const onCreate = jest.fn(() => Promise.resolve({}));
        await open({ onCreate });
        fireEvent.click(screen.getByTestId('classroom-standard-series-check-chat'));
        fireEvent.submit(screen.getByTestId('classroom-standard-view'));
        await waitFor(() => expect(onCreate).toHaveBeenCalled());
        expect(onCreate.mock.calls[0][0]).toHaveLength(2);
    });

    describe('open from the start when the class has a previous edition (A5)', () => {
        beforeEach(() => at('2027-04-05T00:00:00Z'));

        test('with its assignments', async () => {
            await open({ classrooms: MADE });
            expect(previous()).toHaveAttribute('open');
        });

        test('when the assignments are read later', async () => {
            const { rerender } = await open({ classrooms: [] });
            expect(previous()).not.toHaveAttribute('open');
            rerender(screenWith({ classrooms: MADE }));
            expect(previous()).toHaveAttribute('open');
        });

        test('when the making stopped before the content was filled in', async () => {
            await open({ classrooms: [{ ...MADE[0], hasAssignment: false, hasLesson: false }] });
            expect(previous()).toHaveAttribute('open');
        });

        test('not for a class with only the new edition, or without an assignment', async () => {
            await open({ classrooms: [{ ...MADE[0], standardSource: { id: 'chat-2027-1' } }] });
            expect(previous()).not.toHaveAttribute('open');
        });

        test('what the teacher closed stays closed', async () => {
            const { rerender } = await open({ classrooms: MADE });
            previous().open = false;
            fireEvent(previous(), new Event('toggle'));
            rerender(screenWith({ classrooms: [...MADE] }));
            expect(previous()).not.toHaveAttribute('open');
        });
    });

    test('a catalog without the school year is shown as before', async () => {
        await open({
            fetchFn: (url) =>
                Promise.resolve({
                    ok: true,
                    json: () =>
                        Promise.resolve(
                            url.endsWith('index.json') ? { units: [unit('chat', 'jhs')] } : { title: 'x', files: [] },
                        ),
                }),
        });
        expect(screen.getByTestId('classroom-standard-series-chat')).toHaveTextContent('中学校・版 1.0.0');
        expect(previous()).toBeNull();
    });
});

describe('TeacherStandardAssignments — the list on the left, the detail on the right (#6000)', () => {
    beforeEach(() => window.localStorage.clear());

    const hint = /made by Smalruby/;
    const renderWith = (doFetch) =>
        render(
            <IntlProvider locale="en">
                <TeacherStandardAssignments
                    baseUrl={BASE}
                    fetchFn={doFetch}
                    onCancel={jest.fn()}
                    onCreate={jest.fn()}
                />
            </IntlProvider>,
        );

    test('the school type is in the row of the heading, with its label seen', async () => {
        renderScreen();
        await waitFor(() => expect(schoolSelect()).not.toBeDisabled());
        expect(screen.getByTestId('classroom-close-row')).toContainElement(schoolSelect());
        expect(screen.getByText('School type')).toBeVisible();
        expect(screen.getByLabelText('School type')).toBe(schoolSelect());
    });

    test('the list keeps its name for a screen reader, without a heading that is seen', async () => {
        renderScreen();
        await waitFor(() => expect(schoolSelect()).not.toBeDisabled());
        expect(screen.queryByText(/Units and hours/)).not.toBeInTheDocument();
        expect(screen.getByRole('group', { name: /Units and hours/ })).toBe(
            screen.getByTestId('classroom-standard-list'),
        );
    });

    test('the catalog cannot be read: the explanation stays, and it can be read again there', async () => {
        const doFetch = jest.fn(fetchFn).mockImplementationOnce(() => Promise.reject(new Error('offline')));
        renderWith(doFetch);
        await waitFor(() => expect(screen.getByTestId('classroom-standard-error')).toBeInTheDocument());
        expect(screen.getByText(hint)).toBeInTheDocument();

        fireEvent.click(screen.getByTestId('classroom-standard-reload'));
        expect(screen.queryByTestId('classroom-standard-error')).not.toBeInTheDocument();
        // The button pressed is gone: the focus goes to the list that is read again, not back to the top of the page.
        expect(screen.getByTestId('classroom-standard-list')).toHaveFocus();
        await waitFor(() => expect(screen.getByTestId('classroom-standard-item-es-a-one')).toBeInTheDocument());
        expect(screen.getByText(hint)).toBeInTheDocument();
    });

    test('checking a time does not change the detail, and nothing is checked at first', async () => {
        renderScreen();
        await waitFor(() => expect(screen.getByTestId('classroom-standard-detail')).toBeInTheDocument());
        expect(document.querySelectorAll('input:checked')).toHaveLength(0);
        fireEvent.click(screen.getByTestId('classroom-standard-item-check-jhs-b-one'));
        expect(screen.getByTestId('classroom-standard-detail')).toHaveTextContent('ES one');
    });
});
