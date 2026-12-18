/* eslint-env jest */
/**
 * 日本語タブで読めなかった貼り付けを、報告するよう促す帯（#2379）。
 */
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import DnclPasteReport from '../../../src/containers/dncl-paste-report.jsx';

jest.mock('../../../src/lib/bug-report-api.js', () => ({
    __esModule: true,
    default: {},
    isBugReportConfigured: () => true,
}));

const mockStore = configureStore();

const report = (key = 1) => ({
    key,
    pastedText: '合計 = 0\n   表示する(合計)',
    errors: [{ line: 2, text: '字下げが合っていません' }],
    patternId: 'example',
    autoCorrect: true,
});

// A VM whose project is loaded anew by giving it a new stage.
const makeVm = () => {
    let stage = { isStage: true };
    return {
        runtime: { getTargetForStage: () => stage },
        loadAnew: () => {
            stage = { isStage: true };
        },
    };
};

const renderReport = ({ classroom = {}, props = {}, vm = makeVm() } = {}) => {
    const store = mockStore({ scratchGui: { classroom } });
    const onHeightChange = jest.fn();
    const ui = (p) => (
        <Provider store={store}>
            <IntlProvider locale="en">
                <DnclPasteReport report={report()} vm={vm} onHeightChange={onHeightChange} {...p} />
            </IntlProvider>
        </Provider>
    );
    const utils = render(ui(props));
    return { store, vm, onHeightChange, rerender: (p) => utils.rerender(ui(p)), unmount: utils.unmount };
};

describe('DnclPasteReport (#2379)', () => {
    test('asks with the band at home', () => {
        renderReport();
        expect(screen.getByTestId('dncl-paste-report-band')).toBeTruthy();
        expect(screen.queryByTestId('dncl-paste-report-link')).toBeNull();
    });

    test('shows nothing without a paste', () => {
        renderReport({ props: { report: null } });
        expect(screen.queryByTestId('dncl-paste-report')).toBeNull();
    });

    test('"no" leaves only the link, and the project is not asked again', () => {
        const { rerender } = renderReport();
        fireEvent.click(screen.getByTestId('dncl-paste-report-band-later'));
        expect(screen.queryByTestId('dncl-paste-report-band')).toBeNull();
        expect(screen.getByTestId('dncl-paste-report-link')).toBeTruthy();
        rerender({ report: report(2) });
        expect(screen.queryByTestId('dncl-paste-report-band')).toBeNull();
        expect(screen.getByTestId('dncl-paste-report-link')).toBeTruthy();
    });

    test('the band gone and back (the error put right, then a new paste) does not ask again', () => {
        const vm = makeVm();
        const first = renderReport({ vm });
        fireEvent.click(screen.getByTestId('dncl-paste-report-band-later'));
        first.unmount();
        renderReport({ vm, props: { report: report(2) } });
        expect(screen.queryByTestId('dncl-paste-report-band')).toBeNull();
        expect(screen.getByTestId('dncl-paste-report-link')).toBeTruthy();
    });

    test('a project loaded anew is asked again', () => {
        const { vm, rerender } = renderReport();
        fireEvent.click(screen.getByTestId('dncl-paste-report-band-later'));
        vm.loadAnew();
        rerender({ report: report(2) });
        expect(screen.getByTestId('dncl-paste-report-band')).toBeTruthy();
    });

    test('a VM without a stage still asks only once in the band', () => {
        const { rerender } = renderReport({ vm: {} });
        fireEvent.click(screen.getByTestId('dncl-paste-report-band-later'));
        rerender({ report: report(2) });
        expect(screen.getByTestId('dncl-paste-report-link')).toBeTruthy();
    });

    test('"yes" opens the bug report with the paste written in its description', () => {
        const { store } = renderReport();
        fireEvent.click(screen.getByTestId('dncl-paste-report-band-action'));
        const [action] = store.getActions();
        expect(action.type).toBe('scratch-gui/bug-report/SET_MODAL_VISIBLE');
        expect(action.visible).toBe(true);
        expect(action.prefillDescription).toContain('合計 = 0\n   表示する(合計)');
        expect(action.prefillDescription).toContain('Line 2: 字下げが合っていません');
        expect(action.prefillDescription).toContain('Rules of the example・Auto replace: on');
        // The paste that was reported is not offered again.
        expect(screen.queryByTestId('dncl-paste-report')).toBeNull();
    });

    test('does not ask a joined student: only the link', () => {
        renderReport({ classroom: { role: 'student', classroomId: 'c1', sessionToken: 's1' } });
        expect(screen.queryByTestId('dncl-paste-report-band')).toBeNull();
        expect(screen.getByTestId('dncl-paste-report-link')).toBeTruthy();
    });

    test('does not ask while a teacher is logged in: only the link', () => {
        renderReport({ classroom: { teacherLoggedIn: true } });
        expect(screen.queryByTestId('dncl-paste-report-band')).toBeNull();
        fireEvent.click(screen.getByTestId('dncl-paste-report-link'));
        expect(screen.queryByTestId('dncl-paste-report')).toBeNull();
    });

    test('sends nothing by itself: no action until the student answers', () => {
        const { store } = renderReport();
        expect(store.getActions()).toEqual([]);
    });
});
