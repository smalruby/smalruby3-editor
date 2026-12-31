/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import { EventEmitter } from 'events';
import path from 'path';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { MeshBoostIndicator } from '../../../src/components/mesh-boost-indicator/mesh-boost-indicator.jsx';
import ja from '../../../src/locales/ja';

const VM_DIR = path.resolve(__dirname, '../../../../scratch-vm');
const MESH_DIR = path.join(VM_DIR, 'src/extensions/scratch3_mesh_v2');

/**
 * The real service of the VM. jest cannot read two of its dependencies (ES modules only), and
 * nothing is sent here, so they are replaced.
 * @returns {Function} MeshV2Service.
 */
const loadMeshV2Service = () => {
    jest.doMock(path.join(MESH_DIR, 'mesh-client'), () => ({ getClient: () => null }));
    jest.doMock(require.resolve('uuid', { paths: [VM_DIR] }), () => ({ v4: () => 'id' }));
    // eslint-disable-next-line global-require
    return require(path.join(MESH_DIR, 'mesh-service'));
};

// Issue #5705: the rocket with the real service of the VM, by the Variable MESH_BOOST.
describe('the rocket and MESH_BOOST', () => {
    const before = process.env.MESH_BOOST;
    const MeshV2Service = loadMeshV2Service();
    let service = null;

    afterEach(() => {
        act(() => service.cleanup());
        if (typeof before === 'undefined') delete process.env.MESH_BOOST;
        else process.env.MESH_BOOST = before;
    });

    const renderInGroup = (setting) => {
        if (typeof setting === 'undefined') delete process.env.MESH_BOOST;
        else process.env.MESH_BOOST = setting;
        const runtime = new EventEmitter();
        runtime.sequencer = {};
        runtime.getTargetForStage = () => ({ variables: {} });
        service = new MeshV2Service({ runtime, opcodeFunctions: {} }, 'me', 'domain1');
        service.groupId = 'group1';
        service.setBoostContext({ inAssignment: true, fullScreen: true });
        const vm = new EventEmitter();
        vm.runtime = runtime;
        vm.extensionManager = { isExtensionLoaded: (id) => id === 'meshV2' };
        runtime.peripheralExtensions = {
            meshV2: { connectionState: 'connected', getBoostStatus: () => service.getBoostStatus() },
        };
        render(
            <IntlProvider locale="ja" messages={ja}>
                <MeshBoostIndicator canShow vm={vm} />
            </IntlProvider>,
        );
    };

    // another node of the group pressed the picture
    const receiveSignal = () =>
        act(() =>
            service.handleBatchEvent({
                firedByNodeId: 'other',
                events: [
                    {
                        name: '__smalruby_mesh_boost__',
                        payload: 'x1:manual:180000',
                        firedByNodeId: 'other',
                        timestamp: new Date().toISOString(),
                    },
                ],
            }),
        );

    test.each([
        ['not set', undefined],
        ['empty', ''],
        ['on', 'on'],
    ])('%s: the rocket appears', (_name, setting) => {
        renderInGroup(setting);
        receiveSignal();
        expect(screen.getByTestId('mesh-boost-boosting')).toHaveTextContent('3分');
    });

    test('off: no rocket, neither boosting nor resting', () => {
        renderInGroup('off');
        receiveSignal();
        expect(screen.queryByTestId('mesh-boost-boosting')).toBeNull();
        expect(screen.queryByTestId('mesh-boost-resting')).toBeNull();
    });
});
