import { act, render } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import BackpackContentsWatcher from '../../../src/containers/backpack-contents-watcher.jsx';
import { BACKPACK_STORAGE_KEY, notifyBackpackChanged } from '../../../src/lib/backpack-local-storage.js';

const SET = 'scratch-gui/textbook-layout/SET_BACKPACK_HAS_CONTENTS';

const renderWatcher = () => {
    const store = configureStore()({ scratchGui: { textbookLayout: {} } });
    const view = render(
        <Provider store={store}>
            <BackpackContentsWatcher />
        </Provider>,
    );
    const sets = () => store.getActions().filter((action) => action.type === SET);
    return { ...view, sets };
};

describe('BackpackContentsWatcher', () => {
    beforeEach(() => window.localStorage.clear());

    test('notes the backpack when the screen opens', () => {
        window.localStorage.setItem(BACKPACK_STORAGE_KEY, '[{"id":"x"}]');
        const { sets } = renderWatcher();
        expect(sets()).toEqual([{ type: SET, has: true }]);
    });

    test('notes the backpack again when something goes in or out', () => {
        const { sets } = renderWatcher();
        window.localStorage.setItem(BACKPACK_STORAGE_KEY, '[{"id":"x"}]');
        act(() => notifyBackpackChanged());
        expect(sets()).toEqual([
            { type: SET, has: false },
            { type: SET, has: true },
        ]);
    });

    test('notes the backpack when another tab changes it', () => {
        const { sets } = renderWatcher();
        window.localStorage.setItem(BACKPACK_STORAGE_KEY, '[{"id":"x"}]');
        act(() => {
            window.dispatchEvent(new StorageEvent('storage', { key: 'other' }));
            window.dispatchEvent(new StorageEvent('storage', { key: BACKPACK_STORAGE_KEY }));
        });
        expect(sets()).toEqual([
            { type: SET, has: false },
            { type: SET, has: true },
        ]);
    });

    test('stops listening when the screen goes away', () => {
        const { sets, unmount } = renderWatcher();
        unmount();
        act(() => notifyBackpackChanged());
        expect(sets()).toHaveLength(1);
    });
});
