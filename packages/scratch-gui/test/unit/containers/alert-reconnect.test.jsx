import { act, render } from '@testing-library/react';
import React from 'react';
import { combineReducers, createStore } from 'redux';
import Alert from '../../../src/containers/alert.jsx';
import alertsReducer, { closeExtensionAlerts, showExtensionAlert } from '../../../src/reducers/alerts.js';
import connectionModalReducer, { setConnectionModalExtensionId } from '../../../src/reducers/connection-modal.js';
import modalsReducer, { closeConnectionModal, openConnectionModal } from '../../../src/reducers/modals.js';

let mockAlertProps;
jest.mock('../../../src/components/alerts/alert.jsx', () => ({
    __esModule: true,
    default: (props) => {
        mockAlertProps = props;
        return <div data-testid="alert" />;
    },
}));
jest.mock('../../../src/containers/sb3-downloader.jsx', () => ({
    __esModule: true,
    default: ({ children }) => children('', () => {}),
}));

describe('Connection lost alert', () => {
    let store;
    let view;
    let onCloseAlert;

    const dispatch = (...actions) => act(() => actions.forEach((action) => store.dispatch(action)));
    const loseConnection = () => dispatch(showExtensionAlert({ extensionId: 'meshV2' }));
    const openModalFor = (extensionId) => dispatch(setConnectionModalExtensionId(extensionId), openConnectionModal());
    const renderAlert = (props = { extensionId: 'meshV2' }) => {
        view = render(<Alert {...props} index={0} level="warn" store={store} onCloseAlert={onCloseAlert} />);
    };
    const isDrawn = () => view.queryByTestId('alert') !== null;

    beforeEach(() => {
        store = createStore(
            combineReducers({
                scratchGui: combineReducers({
                    alerts: alertsReducer,
                    connectionModal: connectionModalReducer,
                    modals: modalsReducer,
                }),
            }),
        );
        onCloseAlert = jest.fn();
    });

    test('Reconnect opens the connection modal and keeps the alert until the extension is connected', () => {
        loseConnection();
        renderAlert();
        act(() => mockAlertProps.onReconnect());
        const { alerts, connectionModal, modals } = store.getState().scratchGui;
        expect(modals.connectionModal).toBe(true);
        expect(connectionModal.extensionId).toBe('meshV2');
        expect(alerts.alertsList).toHaveLength(1);
        expect(onCloseAlert).not.toHaveBeenCalled();
    });

    test('is not drawn over the connection modal of the same extension, and comes back when it is closed', () => {
        loseConnection();
        renderAlert();
        openModalFor('meshV2');
        expect(isDrawn()).toBe(false);
        dispatch(closeConnectionModal());
        expect(isDrawn()).toBe(true);
    });

    test('is drawn when the connection is lost while the connection modal is open', () => {
        // The modal keeps saying "connected", so the alert is the only sign.
        loseConnection();
        openModalFor('meshV2');
        dispatch(closeExtensionAlerts(['meshV2']));
        loseConnection();
        renderAlert();
        expect(isDrawn()).toBe(true);
    });

    test('is drawn while the connection modal of another extension is open', () => {
        loseConnection();
        renderAlert();
        openModalFor('microbit');
        expect(isDrawn()).toBe(true);
    });

    test('other alerts are drawn while the connection modal is open', () => {
        loseConnection();
        renderAlert({});
        openModalFor('meshV2');
        expect(isDrawn()).toBe(true);
    });
});
