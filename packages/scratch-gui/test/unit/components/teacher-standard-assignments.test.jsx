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
    series: [
        {
            id: 'es-pg-a',
            title: 'Elementary',
            schoolType: 'es',
            assignments: [{ id: 'es-pg-a-01', version: '0.1.0', title: 'ES one' }],
        },
        {
            id: 'jhs-tech-b',
            title: 'Junior high',
            schoolType: 'jhs',
            assignments: [{ id: 'jhs-tech-b-01', version: '0.1.0', title: 'JHS one' }],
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
