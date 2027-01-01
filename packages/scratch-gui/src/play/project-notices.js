import { extensionIdsOf } from './extension-chunks.js';

/**
 * スマホでは動かない所がある拡張機能: カメラ・マイコンのボード・甲子園の練習ゲーム（盤面を出す場所が無い）。
 * makey makey は、キーのボタンで動くので入れない。
 */
const UNSUPPORTED_EXTENSIONS = [
    'videoSensing',
    'tm2scratch',
    'faceSensing',
    'microbit',
    'microbitMore',
    'ev3',
    'wedo2',
    'boost',
    'gdxfor',
    'g2s',
    'smalrubotS1',
    'koshien',
];

const usesMicrophone = ({ opcode, fields }) =>
    opcode === 'sensing_loudness' ||
    opcode === 'sensing_loud' ||
    (opcode === 'event_whengreaterthan' && fields?.WHENGREATERTHANMENU?.[0] === 'LOUDNESS');

/**
 * ［はじめる］の前に知らせること。
 * @param {object} project - `project.json` の中身。
 * @returns {string[]} `unsupported`（一部が動かない）・`mesh`（メッシュにつながらない）。
 */
const noticesOf = (project) => {
    const ids = extensionIdsOf(project);
    const blocks = (project.targets || []).flatMap((target) => Object.values(target.blocks || {}));
    const monitors = (project.monitors || []).filter((monitor) => monitor.visible);
    const unsupported =
        ids.some((id) => UNSUPPORTED_EXTENSIONS.includes(id)) || [...blocks, ...monitors].some(usesMicrophone);
    return [...(unsupported ? ['unsupported'] : []), ...(ids.includes('meshV2') ? ['mesh'] : [])];
};

export { noticesOf };
