import { stageFullScreenEvent, trackStageFullScreen } from '../../../src/lib/stage-full-screen-analytics';

const vmOf = (connected) => ({ getPeripheralIsConnected: jest.fn((id) => id === 'meshV2' && connected) });

describe('stage-full-screen-analytics', () => {
    test.each([
        [false, false, 'stage_full_screen'],
        [true, false, 'stage_full_screen_class'],
        [false, true, 'stage_full_screen_mesh'],
        [true, true, 'stage_full_screen_class_mesh'],
    ])('names the press by the assignment (%s) and the mesh (%s)', (inAssignment, meshConnected, action) => {
        expect(stageFullScreenEvent({ inAssignment, meshConnected })).toEqual({
            category: 'menu_item',
            action,
            label: 'stage',
        });
    });

    test('asks the VM whether the mesh is connected', () => {
        const send = jest.fn();
        trackStageFullScreen({ vm: vmOf(true), inAssignment: true, send });
        expect(send).toHaveBeenCalledWith({
            category: 'menu_item',
            action: 'stage_full_screen_class_mesh',
            label: 'stage',
        });
    });

    test('does not send while a teacher is logged in', () => {
        const send = jest.fn();
        trackStageFullScreen({ vm: vmOf(true), teacherLoggedIn: true, send });
        expect(send).not.toHaveBeenCalled();
    });

    test('swallows a failure of the VM or of the sender', () => {
        const fail = () => {
            throw new Error('blocked');
        };
        expect(() => trackStageFullScreen({ vm: vmOf(false), send: fail })).not.toThrow();
        expect(() => trackStageFullScreen({ vm: { getPeripheralIsConnected: fail }, send: jest.fn() })).not.toThrow();
    });
});
