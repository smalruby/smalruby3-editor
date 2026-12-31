/**
 * カメラの代わり。使えるようになるのを待ち続けるだけで、許可の窓を出さない。
 *
 * 何もつながないと VM の `video.enableVideo()` は null を返し、その返事を待つ拡張機能（顔認識）を使う作品が
 * 読めずに終わる。カメラのほかの所を動かすため、終わらない Promise を返す。
 */
const noCamera = {
    videoReady: false,
    enableVideo: () => new Promise(() => {}),
    disableVideo: () => {},
    getFrame: () => null,
};

export default noCamera;
