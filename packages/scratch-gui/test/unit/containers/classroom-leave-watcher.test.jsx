/* eslint-env jest */
/** 「クラスから出る」を押したタブのほかのタブ（EPIC #5514・共用の PC）。 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomLeaveWatcher from '../../../src/containers/classroom-leave-watcher.jsx';
import { announceClassLeft } from '../../../src/lib/classroom-leave-signal.js';
import classroomReducer, { openClassroomModal, setClassroomSession } from '../../../src/reducers/classroom.js';

const KEY = 'smalruby:classroom';
let mockUnchangedSinceSubmit = false;
jest.mock('../../../src/lib/classroom-unsent-changes.js', () => ({
    isUnchangedSinceSubmit: () => mockUnchangedSinceSubmit,
}));

const session = (sessionToken, seatNumber) => ({
    role: 'student',
    classroomId: 'a1',
    groupId: 'g1',
    seatNumber,
    sessionToken,
});

const setup = ({ projectChanged = false, rubyModified = false, joined = true } = {}) => {
    const alerts = [];
    const store = createStore(
        combineReducers({
            scratchGui: combineReducers({
                classroom: classroomReducer,
                projectChanged: () => projectChanged,
                rubyCode: () => ({ modified: rubyModified }),
                vm: () => null,
                alerts: (state = null, action) => {
                    if (action.alertId) alerts.push(action.alertId);
                    return state;
                },
            }),
        }),
    );
    if (joined) store.dispatch(setClassroomSession(session('tok3', 3)));
    store.dispatch(openClassroomModal());
    render(
        <Provider store={store}>
            <ClassroomLeaveWatcher />
        </Provider>,
    );
    return { alerts, classroom: () => store.getState().scratchGui.classroom };
};

// The browser tells the other tabs only; this test plays the other tab.
const leaveInAnotherTab = (stored = null) => {
    if (stored) window.localStorage.setItem(KEY, JSON.stringify(stored));
    else window.localStorage.removeItem(KEY);
    const write = jest.spyOn(Storage.prototype, 'setItem');
    announceClassLeft();
    const [key, newValue] = write.mock.calls[0];
    write.mockRestore();
    act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
        window.dispatchEvent(new StorageEvent('storage', { key, newValue: null }));
    });
};

describe('ClassroomLeaveWatcher', () => {
    beforeEach(() => {
        mockUnchangedSinceSubmit = false;
        window.localStorage.clear();
    });

    test('H12: leaves the class and closes the class screen in the other tab', () => {
        const { alerts, classroom } = setup();
        leaveInAnotherTab();
        expect(classroom()).toMatchObject({ sessionToken: null, seatNumber: null, modalVisible: false });
        expect(alerts).toEqual([]);
    });

    test.each([
        ['blocks', { projectChanged: true }],
        ['Ruby not turned into blocks yet', { rubyModified: true }],
    ])('with unsent work (%s): keeps it and says that it can be saved', (_name, state) => {
        const { alerts } = setup(state);
        leaveInAnotherTab();
        expect(alerts).toEqual(['classroomLeftInAnotherTab']);
    });

    test('says nothing when everything was submitted', () => {
        mockUnchangedSinceSubmit = true;
        const { alerts } = setup({ projectChanged: true });
        leaveInAnotherTab();
        expect(alerts).toEqual([]);
    });

    test('does not take away the session of the next student, who joined meanwhile', () => {
        const { classroom } = setup();
        leaveInAnotherTab(session('tok4', 4));
        expect(classroom().sessionToken).toBeNull();
        expect(JSON.parse(window.localStorage.getItem(KEY)).sessionToken).toBe('tok4');
    });

    test('a tab that is not in a class does nothing', () => {
        const { alerts, classroom } = setup({ projectChanged: true, joined: false });
        leaveInAnotherTab();
        expect(classroom().modalVisible).toBe(true);
        expect(alerts).toEqual([]);
    });

    test('leaves nothing in the storage', () => {
        announceClassLeft();
        expect(window.localStorage).toHaveLength(0);
    });
});
