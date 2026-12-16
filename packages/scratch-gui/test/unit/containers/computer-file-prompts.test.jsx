// パソコンのファイルの保存の知らせと上書きの問いを、画面の部品で出す（#3665）。
import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ComputerFilePrompts from '../../../src/containers/computer-file-prompts.jsx';
import { askComputerFile, dismissComputerFile, notifyComputerFile } from '../../../src/lib/computer-file-prompts';
import en from '../../../src/locales/en';
import alertsReducer from '../../../src/reducers/alerts';
import saveTargetReducer, { setSaveTargetProblem } from '../../../src/reducers/save-target';

jest.mock('../../../src/containers/modal.jsx', () => {
    // eslint-disable-next-line react/prop-types
    const FakeModal = ({ children, contentLabel, onRequestClose }) => (
        <div aria-label={contentLabel} data-testid="fake-modal" role="dialog">
            <button data-testid="fake-modal-esc" onClick={onRequestClose} />
            {children}
        </div>
    );
    return FakeModal;
});

const makeStore = () =>
    createStore(
        combineReducers({ scratchGui: combineReducers({ alerts: alertsReducer, saveTarget: saveTargetReducer }) }),
    );

const alertsOf = (store) => store.getState().scratchGui.alerts.alertsList;

const renderHost = () => {
    const store = makeStore();
    const view = render(
        <Provider store={store}>
            <IntlProvider locale="en" messages={en}>
                <button data-testid="save-now">Save directly</button>
                <ComputerFilePrompts />
            </IntlProvider>
        </Provider>,
    );
    return { store, view };
};

const flushFocus = () =>
    act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    });

describe('ComputerFilePrompts (#3665)', () => {
    beforeEach(() => {
        window.alert = jest.fn();
        window.confirm = jest.fn(() => true);
    });

    afterEach(cleanup);

    test.each([
        ['conflict', 'computerFileAutoSaveConflict'],
        ['missing', 'computerFileAutoSaveMissing'],
        ['error', 'computerFileAutoSaveFailed'],
        ['writeBlocked', 'computerFileWriteBlocked'],
        ['saveFailed', 'computerFileSaveFailed'],
    ])('tells "%s" with the warning alert that has a close button', (kind, alertId) => {
        const { store } = renderHost();
        act(() => {
            notifyComputerFile(kind);
        });
        expect(alertsOf(store)).toEqual([expect.objectContaining({ alertId, level: 'warn', closeButton: true })]);
        expect(window.alert).not.toHaveBeenCalled();
    });

    test('a new notice replaces the earlier one instead of piling up', () => {
        const { store } = renderHost();
        act(() => {
            notifyComputerFile('conflict');
            notifyComputerFile('saveFailed');
        });
        expect(alertsOf(store).map((a) => a.alertId)).toEqual(['computerFileSaveFailed']);
    });

    test.each([
        ['conflict', 'computerFileAutoSaveConflict'],
        ['missing', 'computerFileAutoSaveMissing'],
    ])('closes the "%s" notice when asked to, and leaves another notice (#3673)', (kind, alertId) => {
        const { store } = renderHost();
        act(() => {
            notifyComputerFile('writeBlocked');
            dismissComputerFile(kind);
        });
        expect(alertsOf(store).map((a) => a.alertId)).toEqual(['computerFileWriteBlocked']);
        act(() => {
            notifyComputerFile(kind);
        });
        expect(alertsOf(store).map((a) => a.alertId)).toEqual([alertId]);
        act(() => {
            dismissComputerFile(kind);
        });
        expect(alertsOf(store)).toEqual([]);
    });

    test('the overwrite question is not covered by the "stopped" notice (#3673)', async () => {
        const { store } = renderHost();
        act(() => {
            notifyComputerFile('conflict');
        });
        let answer;
        act(() => {
            dismissComputerFile('conflict');
            answer = askComputerFile('overwriteConflict');
        });
        expect(alertsOf(store)).toEqual([]);
        expect(screen.getByTestId('computer-file-overwrite-dialog')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('computer-file-overwrite-dialog-cancel'));
        await expect(answer).resolves.toBe(false);
        // キャンセルしても出し直さない
        expect(alertsOf(store)).toEqual([]);
    });

    test.each(['conflict', 'missing', 'error', 'saveFailed'])(
        'closes the "%s" notice when the save problem goes away (saved, reconnected or another project)',
        (kind) => {
            const { store } = renderHost();
            act(() => {
                store.dispatch(setSaveTargetProblem('conflict'));
                notifyComputerFile(kind);
            });
            expect(alertsOf(store)).toHaveLength(1);
            act(() => {
                store.dispatch(setSaveTargetProblem(null));
            });
            expect(alertsOf(store)).toEqual([]);
        },
    );

    test('keeps the notice while the problem stays, and keeps the write-blocked notice', () => {
        const { store } = renderHost();
        act(() => {
            store.dispatch(setSaveTargetProblem('conflict'));
            notifyComputerFile('conflict');
            store.dispatch(setSaveTargetProblem('failed'));
        });
        expect(alertsOf(store).map((a) => a.alertId)).toEqual(['computerFileAutoSaveConflict']);
        act(() => {
            notifyComputerFile('writeBlocked');
            store.dispatch(setSaveTargetProblem(null));
        });
        expect(alertsOf(store).map((a) => a.alertId)).toEqual(['computerFileWriteBlocked']);
    });

    test('asks with the dialog; the primary button overwrites', async () => {
        renderHost();
        let answer;
        act(() => {
            answer = askComputerFile('overwriteConflict');
        });
        expect(screen.getByTestId('computer-file-overwrite-dialog')).toHaveTextContent(
            'The file was changed somewhere else (in another tab or app). Do you want to overwrite it with this project?',
        );
        const overwrite = screen.getByTestId('computer-file-overwrite-dialog-overwrite');
        expect(overwrite).toHaveTextContent('Overwrite');
        expect(screen.getAllByRole('button', { name: /Cancel|Overwrite/ }).map((b) => b.dataset.testid)).toEqual([
            'computer-file-overwrite-dialog-cancel',
            'computer-file-overwrite-dialog-overwrite',
        ]);
        fireEvent.click(overwrite);
        await expect(answer).resolves.toBe(true);
        expect(screen.queryByTestId('computer-file-overwrite-dialog')).toBeNull();
        expect(window.confirm).not.toHaveBeenCalled();
    });

    test('Cancel does not overwrite', async () => {
        renderHost();
        let answer;
        act(() => {
            answer = askComputerFile('overwriteConflict');
        });
        fireEvent.click(screen.getByTestId('computer-file-overwrite-dialog-cancel'));
        await expect(answer).resolves.toBe(false);
        expect(screen.queryByTestId('computer-file-overwrite-dialog')).toBeNull();
    });

    test('Esc (closing the modal) is the same as Cancel', async () => {
        renderHost();
        let answer;
        act(() => {
            answer = askComputerFile('overwriteConflict');
        });
        fireEvent.click(screen.getByTestId('fake-modal-esc'));
        await expect(answer).resolves.toBe(false);
    });

    test('focuses the primary button when it opens, and gives the focus back when it closes', async () => {
        renderHost();
        const saveNow = screen.getByTestId('save-now');
        saveNow.focus();
        let answer;
        act(() => {
            answer = askComputerFile('overwriteConflict');
        });
        await flushFocus();
        expect(screen.getByTestId('computer-file-overwrite-dialog-overwrite')).toHaveFocus();
        fireEvent.click(screen.getByTestId('computer-file-overwrite-dialog-cancel'));
        await answer;
        await flushFocus();
        expect(saveNow).toHaveFocus();
    });

    test('a second question answers the first one with "no"', async () => {
        renderHost();
        let first;
        let second;
        act(() => {
            first = askComputerFile('overwriteConflict');
        });
        act(() => {
            second = askComputerFile('overwriteConflict');
        });
        await expect(first).resolves.toBe(false);
        fireEvent.click(screen.getByTestId('computer-file-overwrite-dialog-overwrite'));
        await expect(second).resolves.toBe(true);
    });

    test('without the host on the screen, does not overwrite and does not use the browser dialogs', async () => {
        await expect(askComputerFile('overwriteConflict')).resolves.toBe(false);
        notifyComputerFile('conflict');
        expect(window.confirm).not.toHaveBeenCalled();
        expect(window.alert).not.toHaveBeenCalled();
    });

    test('leaving the screen while asking answers "no"', async () => {
        const { view } = renderHost();
        let answer;
        act(() => {
            answer = askComputerFile('overwriteConflict');
        });
        view.unmount();
        await expect(answer).resolves.toBe(false);
    });
});
