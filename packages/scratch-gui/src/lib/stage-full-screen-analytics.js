// ステージの右上の「全画面」のボタンを押した数を GA4 で測る（category `menu_item`・label `stage`）。
//
// メッシュを速くする機能を「全画面のときだけ」にする裏付けに、どんなときに押されるかを見る。
// GTM・GA4 の設定を変えずに分けて数えられるよう、項目の名前（action）を 4 つに分ける。
//
// - 課題に入っているか・メッシュにつながっているかだけを分ける。クラスやグループを特定する値は送らない。
// - 先生がクラス管理にログインしているあいだは送らない（授業の準備で数がゆがむため）。
// - 計測の失敗は握りつぶし、全画面にする動きを止めない。
// 一覧と意味は docs/analytics/README.md の「全画面のボタン」。
import analytics from './analytics';
import { MENU_ITEM_CATEGORY } from './menu-item-analytics';

const MESH_EXTENSION_ID = 'meshV2';

/**
 * 全画面のボタンを押したときに送るイベントを作る。
 * @param {object} state - 押したときの様子。
 * @param {boolean} state.inAssignment - 生徒が課題に入っているか。
 * @param {boolean} state.meshConnected - メッシュにつながっているか。
 * @returns {{category: string, action: string, label: string}} イベント。
 */
const stageFullScreenEvent = ({ inAssignment, meshConnected }) => ({
    category: MENU_ITEM_CATEGORY,
    action: `stage_full_screen${inAssignment ? '_class' : ''}${meshConnected ? '_mesh' : ''}`,
    label: 'stage',
});

/**
 * 全画面のボタンを押したことを送る。
 * @param {object} options - 押したときの様子と送り方。
 * @param {object} options.vm - メッシュにつながっているかを聞く VM。
 * @param {boolean} [options.inAssignment] - 生徒が課題に入っているか。
 * @param {boolean} [options.teacherLoggedIn] - 先生がクラス管理にログイン中か（そのときは送らない）。
 * @param {Function} [options.send] - 送る関数（テスト用。既定は analytics.event）。
 */
const trackStageFullScreen = ({ vm, inAssignment = false, teacherLoggedIn = false, send = analytics.event }) => {
    if (teacherLoggedIn) return;
    try {
        send(stageFullScreenEvent({ inAssignment, meshConnected: vm.getPeripheralIsConnected(MESH_EXTENSION_ID) }));
    } catch (e) {
        // 計測の失敗で、全画面にする動きを止めない
    }
};

export { stageFullScreenEvent, trackStageFullScreen };
