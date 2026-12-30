/* eslint-env jest */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import StageHeader from '../../../src/components/stage-header/stage-header.jsx';

// The neighbors need much more of the state, and are not what is tested here
jest.mock('../../../src/containers/controls.jsx', () => () => <div data-testid="controls" />);
jest.mock('../../../src/components/mesh-status-button/mesh-status-button.jsx', () => () => null);
jest.mock('../../../src/components/smalruby-console/smalruby-console-button.jsx', () => () => null);
jest.mock('../../../src/components/koshien-practice-game-button/koshien-practice-game-button.jsx', () => () => null);
jest.mock('../../../src/components/studuino-write-button/studuino-write-button.jsx', () => () => null);

const makeVm = () => {
    const vm = new EventEmitter();
    vm.extensionManager = { isExtensionLoaded: (id) => id === 'meshV2' };
    vm.runtime = new EventEmitter();
    vm.runtime.peripheralExtensions = {
        meshV2: {
            connectionState: 'connected',
            getBoostStatus: () => ({ state: 'boosting', remainingMs: 180000 }),
        },
    };
    return vm;
};

const renderHeader = (isFullScreen, role = 'student') => {
    const noop = () => {};
    // the state says full screen in every case: only the place of the rocket is tested
    const state = {
        scratchGui: {
            classroom: { role, classroomId: 'c1', sessionToken: 'dummy' },
            mode: { isFullScreen: true },
            textbookLayout: { mobileGui: false },
        },
    };
    render(
        <Provider store={createStore(() => state)}>
            <IntlProvider locale="en">
                <StageHeader
                    isFullScreen={isFullScreen}
                    isPlayerOnly={false}
                    onKeyPress={noop}
                    onSetStageFull={noop}
                    onSetStageLarge={noop}
                    onSetStageMiddle={noop}
                    onSetStageSmall={noop}
                    onSetStageUnFull={noop}
                    showBranding={false}
                    stageSizeMode="middle"
                    vm={makeVm()}
                />
            </IntlProvider>
        </Provider>,
    );
};

describe('the mesh boost rocket in the stage header (#5222)', () => {
    test('in full screen, right after the green flag and stop', () => {
        renderHeader(true);
        expect(screen.getByTestId('controls').nextElementSibling).toBe(screen.getByTestId('mesh-boost-boosting'));
    });

    test('never in the usual screen', () => {
        renderHeader(false);
        expect(screen.getByTestId('controls')).toBeInTheDocument();
        expect(screen.queryByTestId('mesh-boost-boosting')).toBeNull();
    });

    test('not for a teacher', () => {
        renderHeader(true, 'teacher');
        expect(screen.queryByTestId('mesh-boost-boosting')).toBeNull();
    });
});
