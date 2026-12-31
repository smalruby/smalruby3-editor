import Video from '../../../../scratch-vm/src/io/video';
import noCamera from '../../../src/play/no-camera.js';

describe('play without a camera', () => {
    // 顔認識は、読みこんだだけで `enableVideo().finally(...)` を呼ぶ。null が返ると、作品が開けない
    test('gives a promise that does not end, and no picture', async () => {
        const video = new Video({});
        video.setProvider(noCamera);
        const ended = jest.fn();
        video.enableVideo().finally(ended);
        await Promise.resolve();
        expect(ended).not.toHaveBeenCalled();
        expect(video.videoReady).toBe(false);
        expect(video.getFrame({})).toBeNull();
        expect(() => video.disableVideo()).not.toThrow();
    });
});
