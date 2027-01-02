import Video from '../../../../scratch-vm/src/io/video';
import noCamera, { refuseMedia } from '../../../src/play/no-camera.js';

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

    // 音量（scratch-audio）や音の機械学習は、カメラの部品を通らずに、ブラウザへ直接マイクを頼む
    test('does not ask for the microphone either', async () => {
        const getUserMedia = jest.fn();
        const mediaDevices = { getUserMedia };
        refuseMedia({ mediaDevices });
        const ended = jest.fn();
        mediaDevices.getUserMedia({ audio: true }).finally(ended);
        await Promise.resolve();
        expect(getUserMedia).not.toHaveBeenCalled();
        expect(ended).not.toHaveBeenCalled();
        expect(() => refuseMedia({})).not.toThrow();
    });
});
