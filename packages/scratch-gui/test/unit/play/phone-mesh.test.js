import EventEmitter from 'events';
import fs from 'fs';
import path from 'path';
import { CONNECT_TIMEOUT_MS, createPhoneMesh, usesMesh } from '../../../src/play/phone-mesh.js';

const makeMesh = () => {
    const runtime = new EventEmitter();
    let status = 'idle';
    let settle = null;
    const extension = {
        joinOneTimeGroup: jest.fn(
            () =>
                new Promise((resolve) => {
                    settle = resolve;
                }),
        ),
        disconnect: jest.fn(() => settle({ result: 'cancelled' })),
        getOneTimeStatus: () => ({ state: status }),
    };
    runtime.peripheralExtensions = { meshV2: extension };
    const changeStatus = (next) => {
        status = next;
        runtime.emit('MESH_V2_ONE_TIME_CHANGED');
    };
    const mesh = createPhoneMesh(runtime, 'abc123');
    const finish = async (connecting, result) => {
        if (result === 'connected') changeStatus('connected');
        settle({ result });
        await connecting;
    };
    return { mesh, extension, changeStatus, finish };
};

describe('createPhoneMesh', () => {
    test('joins the group of the domain of the shared work', async () => {
        const { mesh, extension, finish } = makeMesh();
        const connecting = mesh.connect();
        expect(mesh.getState()).toBe('connecting');
        await finish(connecting, 'connected');
        expect(mesh.getState()).toBe('connected');
        expect(extension.joinOneTimeGroup.mock.calls).toEqual([['abc123']]);
    });

    test.each([
        ['noGroup', 'notYet'],
        ['failed', 'failed'],
        ['busy', 'failed'],
    ])('tells why it is not connected (%s)', async (result, state) => {
        const { mesh, finish } = makeMesh();
        await finish(mesh.connect(), result);
        expect(mesh.getState()).toBe(state);
    });

    test('gives up after 10 seconds', async () => {
        jest.useFakeTimers();
        const { mesh, extension } = makeMesh();
        const connecting = mesh.connect();
        jest.advanceTimersByTime(CONNECT_TIMEOUT_MS - 1);
        expect(extension.disconnect).not.toHaveBeenCalled();
        jest.advanceTimersByTime(1);
        jest.useRealTimers();
        await connecting;
        expect(CONNECT_TIMEOUT_MS).toBe(10000);
        expect(extension.disconnect).toHaveBeenCalledTimes(1);
        expect(mesh.getState()).toBe('failed');
    });

    test('tells that the connection was lost, does not search by itself, and connects again', async () => {
        const { mesh, extension, changeStatus, finish } = makeMesh();
        const listener = jest.fn();
        mesh.subscribe(listener);
        await finish(mesh.connect(), 'connected');
        listener.mockClear();
        changeStatus('idle');
        expect(mesh.getState()).toBe('lost');
        expect(listener).toHaveBeenCalledTimes(1);
        expect(extension.joinOneTimeGroup).toHaveBeenCalledTimes(1);
        await finish(mesh.connect(), 'connected');
        expect(mesh.getState()).toBe('connected');
    });

    test('connects once when it is asked twice', async () => {
        const { mesh, extension, finish } = makeMesh();
        const connecting = mesh.connect();
        mesh.connect();
        await finish(connecting, 'connected');
        mesh.connect();
        expect(extension.joinOneTimeGroup).toHaveBeenCalledTimes(1);
    });
});

describe('usesMesh', () => {
    const work = (opcode) => ({
        extensions: ['meshV2'],
        targets: [{ blocks: { a: { opcode }, b: [12, 'v', 'id'] } }],
    });

    // 生徒の画面（containers/use-play-mesh.js）は、ブロックだけを見て［スマホとメッシュでつなぐ］を出す
    test('looks at the blocks, of the old mesh too', () => {
        expect(usesMesh(work('meshV2_getSensorValue'))).toBe(true);
        expect(usesMesh(work('mesh_getSensorValue'))).toBe(true);
        expect(usesMesh(work('motion_movesteps'))).toBe(false);
        expect(usesMesh({})).toBe(false);
    });
});

// 足りないと、プレビュー（stg）でも、スマホだけが本番のメッシュにつながり、生徒の端末と会えない
test('the build of the phone page gives the mesh every setting it reads', () => {
    const folder = path.resolve(__dirname, '../../../../scratch-vm/src/extensions/scratch3_mesh_v2');
    const read = fs
        .readdirSync(folder)
        .filter((file) => file.endsWith('.js'))
        .flatMap((file) => fs.readFileSync(path.join(folder, file), 'utf8').match(/process\.env\.MESH_\w+/g) || [])
        .map((name) => name.replace('process.env.', ''));
    const config = fs.readFileSync(path.resolve(__dirname, '../../../webpack.play.config.js'), 'utf8');
    const given = config.match(/'MESH_\w+'/g) || [];
    expect(read).toContain('MESH_GRAPHQL_ENDPOINT');
    expect([...new Set(read)].filter((name) => !given.includes(`'${name}'`))).toEqual([]);
});
