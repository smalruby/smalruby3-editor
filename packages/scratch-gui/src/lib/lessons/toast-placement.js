// 「できた！」の toast を、Studuino の練習用の基板のパネルにかぶらない場所に置く（#2672）。
//   - toast は画面の上の真ん中に出る（lesson-completed-toast.css）。練習用の基板はコードエリアの右上（ステージの列の
//     すぐ左）に出るので、1300×600 では toast がパネルにかぶり、センサーの値が見えない・パネルを触れなくなる。
//   - パネルがあって、真ん中の toast とかさなるときだけ、パネルの左の空いたところの真ん中に置く。かさならないとき・
//     パネルが無いとき（ほかのコース）は、前のまま（null = CSS の既定の場所）。
//   - 左が狭すぎて toast が入らないときも前のまま（読めない幅に縮めない）。

// 避けるもの: 練習用の基板のパネル（ひらいた・たたんだ）
export const AVOID_SELECTOR = [
    'studuino-practice-board',
    'studuino-practice-board-open',
    // Studuino モードの練習用の基板のパネル
    'studuino-mode-practice-board',
    'studuino-mode-practice-board-open',
]
    .map((id) => `[data-testid="${id}"]`)
    .join(', ');
// toast の最大の幅（lesson-completed-toast.css の max-width: min(92vw, 560px) と同じ）
const MAX_WIDTH = 560;
const MAX_WIDTH_RATIO = 0.92;
// パネル・画面の端とのあいだ（px）
const GAP = 8;
// これより狭くは縮めない（ボタン 2 つとタイトルが 1 行に入るくらい）
const MIN_WIDTH = 320;

/**
 * toast を置く場所を決める。
 * @param {number} viewportWidth - 窓の幅（px）。
 * @param {?number} avoidLeft - 避けるパネルの左端（px）。無ければ null。
 * @returns {?{left: number, maxWidth: number}} toast の真ん中の x と最大の幅。前のままでよいなら null。
 */
export const toastPlacement = (viewportWidth, avoidLeft) => {
    if (typeof avoidLeft !== 'number' || !Number.isFinite(avoidLeft)) return null;
    const defaultWidth = Math.min(MAX_WIDTH, viewportWidth * MAX_WIDTH_RATIO);
    // 真ん中の toast の右端より右にパネルがあれば、かさならない
    if (avoidLeft >= viewportWidth / 2 + defaultWidth / 2 + GAP) return null;
    const room = avoidLeft - GAP * 2;
    if (room < MIN_WIDTH) return null;
    const maxWidth = Math.floor(Math.min(MAX_WIDTH, room));
    return { left: Math.floor(GAP + room / 2), maxWidth };
};

/**
 * いま出ている練習用の基板のパネルを測って、toast を置く場所を決める。
 * @returns {?{left: number, maxWidth: number}} toast を置く場所。前のままでよいなら null。
 */
export const measureToastPlacement = () => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return null;
    const panels = Array.from(document.querySelectorAll(AVOID_SELECTOR));
    if (panels.length === 0) return null;
    const left = Math.min(...panels.map((p) => p.getBoundingClientRect().left));
    return toastPlacement(window.innerWidth, left);
};
