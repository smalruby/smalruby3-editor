/* eslint-env jest */
/**
 * 標準課題を選ぶ画面の「学校の種類」は、前に選んだものから始める（#3431）。
 * 覚えた値が目録に無い種類なら「すべて」に戻す。
 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherStandardAssignments from '../../../src/components/classroom-modal/teacher-standard-assignments.jsx';
import { STANDARD_SCHOOL_STORAGE_KEY } from '../../../src/lib/classroom-standard-school-storage.js';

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
