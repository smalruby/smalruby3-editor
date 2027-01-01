import { AlertLevels } from '../../../src/lib/alerts/index.jsx';
import {
    loadProjectOrRestore,
    loadProjectWithChecks,
    meshV1MigrationAlert,
} from '../../../src/lib/project-loader-utils';
import { ProjectLoadError } from '../../../src/lib/url-loader';
import alertsReducer, { alertsInitialState } from '../../../src/reducers/alerts';

const PROJECT_DATA = '{"targets":[]}';
const PREVIOUS_JSON = '{"targets":["previous"]}';

/**
 * Build a minimal VM mock for loadProjectWithChecks.
 * @param {object} overrides - Methods to override on the mock.
 * @returns {object} The VM mock.
 */
const makeVm = (overrides = {}) => ({
    toJSON: jest.fn(() => PREVIOUS_JSON),
    hasMeshV1Project: jest.fn(() => Promise.resolve(false)),
    hasKoshienProject: jest.fn(() => Promise.resolve(false)),
    loadProject: jest.fn(() => Promise.resolve()),
    ...overrides,
});

describe('loadProjectWithChecks', () => {
    let originalAlert;
    let onMeshV1Checked;

    beforeEach(() => {
        originalAlert = window.alert;
        window.alert = jest.fn();
        onMeshV1Checked = jest.fn();
    });

    afterEach(() => {
        window.alert = originalAlert;
    });

    test('successful load: snapshots the current project and loads the new one (no restore)', async () => {
        const vm = makeVm();

        await loadProjectWithChecks(vm, onMeshV1Checked, PROJECT_DATA);

        expect(vm.toJSON).toHaveBeenCalledTimes(1);
        expect(vm.loadProject).toHaveBeenCalledTimes(1);
        expect(vm.loadProject).toHaveBeenCalledWith(PROJECT_DATA, { migrateMeshV1ToV2: false });
    });

    test('failed load: restores the previous project and rejects with ProjectLoadError', async () => {
        const loadErr = new Error('deserialize boom');
        const vm = makeVm({
            loadProject: jest
                .fn()
                .mockImplementationOnce(() => Promise.reject(loadErr)) // new project load fails
                .mockImplementationOnce(() => Promise.resolve()), // restore succeeds
        });

        await expect(loadProjectWithChecks(vm, onMeshV1Checked, PROJECT_DATA)).rejects.toMatchObject({
            name: 'ProjectLoadError',
            cause: loadErr,
        });

        // First call loads the new project; second call restores the snapshot.
        expect(vm.loadProject).toHaveBeenCalledTimes(2);
        expect(vm.loadProject).toHaveBeenNthCalledWith(1, PROJECT_DATA, { migrateMeshV1ToV2: false });
        expect(vm.loadProject).toHaveBeenNthCalledWith(2, PREVIOUS_JSON);
    });

    test('rejects with a ProjectLoadError instance', async () => {
        const vm = makeVm({
            loadProject: jest
                .fn()
                .mockImplementationOnce(() => Promise.reject(new Error('boom')))
                .mockImplementationOnce(() => Promise.resolve()),
        });

        await expect(loadProjectWithChecks(vm, onMeshV1Checked, PROJECT_DATA)).rejects.toBeInstanceOf(
            ProjectLoadError,
        );
    });

    test('failed load with no snapshot available: does not attempt restore', async () => {
        const vm = makeVm({
            toJSON: jest.fn(() => {
                throw new Error('cannot serialize');
            }),
            loadProject: jest.fn(() => Promise.reject(new Error('boom'))),
        });

        await expect(loadProjectWithChecks(vm, onMeshV1Checked, PROJECT_DATA)).rejects.toMatchObject({
            name: 'ProjectLoadError',
        });

        // Only the failed new-project load; no restore call.
        expect(vm.loadProject).toHaveBeenCalledTimes(1);
    });

    test('restore also fails: still rejects with ProjectLoadError carrying the original cause', async () => {
        const loadErr = new Error('primary');
        const vm = makeVm({
            loadProject: jest
                .fn()
                .mockImplementationOnce(() => Promise.reject(loadErr)) // new load fails
                .mockImplementationOnce(() => Promise.reject(new Error('restore fail'))), // restore fails
        });

        await expect(loadProjectWithChecks(vm, onMeshV1Checked, PROJECT_DATA)).rejects.toMatchObject({
            name: 'ProjectLoadError',
            cause: loadErr,
        });
        expect(vm.loadProject).toHaveBeenCalledTimes(2);
    });

    test('mesh v1 project: loads with migrateMeshV1ToV2 true', async () => {
        const vm = makeVm({ hasMeshV1Project: jest.fn(() => Promise.resolve(true)) });

        await loadProjectWithChecks(vm, onMeshV1Checked, PROJECT_DATA);

        expect(vm.loadProject).toHaveBeenCalledWith(PROJECT_DATA, { migrateMeshV1ToV2: true });
        expect(onMeshV1Checked).toHaveBeenCalledTimes(1);
        expect(onMeshV1Checked).toHaveBeenCalledWith(true);
        expect(window.alert).not.toHaveBeenCalled();
    });

    test('mesh v1 project: tells about the migration only after the project is loaded', async () => {
        const calls = [];
        const vm = makeVm({
            hasMeshV1Project: jest.fn(() => Promise.resolve(true)),
            loadProject: jest.fn(() => Promise.resolve().then(() => calls.push('loaded'))),
        });

        await loadProjectWithChecks(vm, () => calls.push('told'), PROJECT_DATA);

        expect(calls).toEqual(['loaded', 'told']);
    });

    test('mesh v1 project that cannot be loaded: does not tell about the migration', async () => {
        const vm = makeVm({
            hasMeshV1Project: jest.fn(() => Promise.resolve(true)),
            loadProject: jest.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(),
        });

        await expect(loadProjectWithChecks(vm, onMeshV1Checked, PROJECT_DATA)).rejects.toBeTruthy();

        expect(onMeshV1Checked).not.toHaveBeenCalled();
    });

    test('project without mesh v1: reports it, so an old notice can be closed', async () => {
        await loadProjectWithChecks(makeVm(), onMeshV1Checked, PROJECT_DATA);

        expect(onMeshV1Checked).toHaveBeenCalledWith(false);
    });

    test('koshien project: does not alert and does not force the Ruby version', async () => {
        // A koshien project must load like any other: no Koshien detection, no
        // alert, and no forced downgrade to Ruby version 1 (v1 and v2 both work,
        // and v2 is the correct default).
        const hasKoshienProject = jest.fn(() => Promise.resolve(true));
        const vm = makeVm({ hasKoshienProject });

        await loadProjectWithChecks(vm, onMeshV1Checked, PROJECT_DATA);

        expect(hasKoshienProject).not.toHaveBeenCalled();
        expect(window.alert).not.toHaveBeenCalled();
        expect(vm.loadProject).toHaveBeenCalledTimes(1);
    });
});

describe('meshV1MigrationAlert', () => {
    test('shows the blue notice when the project was migrated, and closes it for the next project', () => {
        const migrated = alertsReducer(alertsInitialState, meshV1MigrationAlert(true));
        expect(migrated.alertsList).toHaveLength(1);
        expect(migrated.alertsList[0]).toMatchObject({
            alertId: 'meshV1AutoMigrated',
            level: AlertLevels.INFO_BLUE,
            closeButton: true,
        });

        const next = alertsReducer(migrated, meshV1MigrationAlert(false));
        expect(next.alertsList).toHaveLength(0);
    });
});

describe('loadProjectOrRestore (#5854)', () => {
    test('gives the previous project back and rejects with the error of the load as it is', async () => {
        const error = new Error('broken');
        const vm = makeVm({
            loadProject: jest.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(),
        });
        await expect(loadProjectOrRestore(vm, PROJECT_DATA)).rejects.toBe(error);
        expect(vm.loadProject).toHaveBeenNthCalledWith(1, PROJECT_DATA);
        expect(vm.loadProject).toHaveBeenNthCalledWith(2, PREVIOUS_JSON);
    });
});
