import { hintViewport } from './hint-targets.js';

// 「できた！」の toast を、Studuino の練習用の基板のパネルにかぶらない場所に置く（#2672）。
//   - toast は画面の上の真ん中に出る（lesson-completed-toast.css）。練習用の基板はコードエリアの右上（ステージの列の
//     すぐ左）に出るので、1300×600 では toast がパネルにかぶり、センサーの値が見えない・パネルを触れなくなる。
//   - パネルがあって、真ん中の toast とかさなるときだけ、パネルの左の空いたところの真ん中に置く。かさならないとき・
//     パネルが無いとき（ほかのコース）は、前のまま（null = CSS の既定の場所）。
//   - 左が狭すぎて toast が入らないときも前のまま（読めない幅に縮めない）。
// スマホのサイドレールは toast より上の層にあるので、レールがあるときは、その右の範囲の真ん中に、範囲に収まる幅で
// 置く（画面の真ん中に置くと、左の絵がレールの下に隠れる・#4943）。

// 避けるもの: 練習用の基板のパネル（ひらいた・たたんだ）と、通し練習の右の列（結果・答えを見ながら解いた問題）
export const AVOID_SELECTOR = [
    'studuino-practice-board',
    'studuino-practice-board-open',
    // Studuino モードの練習用の基板（右の列。たたむ・ひらくボタンは無い・#3103）
    'studuino-mode-practice-board',
    // 通し練習の結果（右の列）。「課題クリア！」が、点と［もう一度解く］にかぶらないように
    'lesson-practice-result',
]
    .map((id) => `[data-testid="${id}"]`)
    // 点の付く問題だけ。公開したコースの答えを書く問題では、前のまま画面の真ん中に出す
    .concat('[data-testid="lesson-answer-panel"][data-scored="true"]')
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
 * @param {number} [viewportLeft] - 左の使えない幅（px。スマホのサイドレール）。無ければ 0。
 * @returns {?{left: number, maxWidth: number}} toast の真ん中の x と最大の幅。前のままでよいなら null。
 */
export const toastPlacement = (viewportWidth, avoidLeft, viewportLeft = 0) => {
    const base =
        viewportLeft > 0
            ? {
                  left: (viewportLeft + viewportWidth) / 2,
                  maxWidth: Math.min(MAX_WIDTH, viewportWidth - viewportLeft - GAP * 2),
              }
            : null;
    if (typeof avoidLeft !== 'number' || !Number.isFinite(avoidLeft)) return base;
    const center = base ? base.left : viewportWidth / 2;
    const width = base ? base.maxWidth : Math.min(MAX_WIDTH, viewportWidth * MAX_WIDTH_RATIO);
    // 真ん中の toast の右端より右にパネルがあれば、かさならない
    if (avoidLeft >= center + width / 2 + GAP) return base;
    const room = avoidLeft - viewportLeft - GAP * 2;
    if (room < MIN_WIDTH) return base;
    const maxWidth = Math.floor(Math.min(MAX_WIDTH, room));
    return { left: Math.floor(viewportLeft + GAP + room / 2), maxWidth };
};

/**
 * いま出ているサイドレールと練習用の基板のパネルを測って、toast を置く場所を決める。
 * @returns {?{left: number, maxWidth: number}} toast を置く場所。前のままでよいなら null。
 */
export const measureToastPlacement = () => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return null;
    const panels = Array.from(document.querySelectorAll(AVOID_SELECTOR));
    const avoidLeft = panels.length > 0 ? Math.min(...panels.map((p) => p.getBoundingClientRect().left)) : null;
    const { left, width } = hintViewport(document, window);
    return toastPlacement(width, avoidLeft, left);
};
