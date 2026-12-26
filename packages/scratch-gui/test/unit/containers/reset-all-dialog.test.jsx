import { act, fireEvent, screen } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import ResetAllDialog from '../../../src/containers/reset-all-dialog.jsx';
import { resetAll } from '../../../src/lib/reset-all.js';
import textbookLayoutReducer, { openResetAllDialog } from '../../../src/reducers/textbook-layout.js';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

let mockDownload;
let mockSaveFinished;

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <div role="dialog">{children}</div>,
}));
jest.mock('../../../src/containers/sb3-downloader.jsx', () => ({
    __esModule: true,
    default: ({ children, onSaveFinished }) => {
        mockSaveFinished = onSaveFinished;
        return children('', () => mockDownload());
    },
}));
jest.mock('../../../src/lib/reset-all.js', () => ({
    ...jest.requireActual('../../../src/lib/reset-all.js'),
    resetAll: jest.fn(),
}));

const openDialog = (parts = {}) => {
    const store = createStore((state = {}, action) => ({
        scratchGui: {
            classroom: {},
            projectChanged: false,
            ...parts,
            textbookLayout: textbookLayoutReducer(state.scratchGui?.textbookLayout, action),
        },
    }));
    renderWithIntl(
        <Provider store={store}>
            <ResetAllDialog />
        </Provider>,
    );
    expect(screen.queryByTestId('reset-all-dialog')).toBeNull();
    act(() => {
        store.dispatch(openResetAllDialog());
    });
    return store;
};

const press = (testId) =>
    act(async () => {
        fireEvent.click(screen.getByTestId(testId));
    });

describe('ResetAllDialog container', () => {
    beforeEach(() => {
        window.localStorage.clear();
        resetAll.mockReset();
        mockDownload = () => Promise.resolve();
    });

    // A download (Safari, iPad) keeps the project marked as changed after saving.
    test('can reset after saving here, although the project stays marked as changed', async () => {
        openDialog({ projectChanged: true });
        expect(screen.getByTestId('reset-all-confirm').disabled).toBe(true);
        mockDownload = () => {
            mockSaveFinished();
            return Promise.resolve();
        };
        await press('reset-all-save');
        expect(screen.getByTestId('reset-all-confirm').disabled).toBe(false);
    });

    test('still cannot reset when the save was cancelled', async () => {
        openDialog({ projectChanged: true });
        await press('reset-all-save');
        expect(screen.getByTestId('reset-all-confirm').disabled).toBe(true);
    });

    test.each([
        ['Ruby', { rubyCode: { errors: [{ row: 0 }] } }],
        ['Japanese', { dnclMode: { japaneseEditError: true } }],
    ])('closes to show the error of the %s when saving stopped', async (_name, parts) => {
        openDialog({ projectChanged: true, ...parts });
        await press('reset-all-save');
        expect(screen.queryByTestId('reset-all-dialog')).toBeNull();
    });

    test('cannot reset while class management has work that is not finished', () => {
        openDialog({ classroom: { teacherHasUnsavedWork: true } });
        expect(screen.getByTestId('reset-all-confirm').disabled).toBe(true);
    });

    test('stays busy while the page loads again', async () => {
        const classroom = { sessionToken: 't', classroomId: 'c1' };
        resetAll.mockResolvedValue(true);
        openDialog({ classroom });
        await press('reset-all-confirm');
        expect(resetAll).toHaveBeenCalledWith(expect.objectContaining({ classroom }));
        expect(screen.getByTestId('reset-all-confirm').disabled).toBe(true);
    });

    test('closes without a reset when another tab filled the backpack', async () => {
        resetAll.mockResolvedValue(false);
        openDialog();
        await press('reset-all-confirm');
        expect(screen.queryByTestId('reset-all-dialog')).toBeNull();
    });
});
