// 判定の記録（run-program.js）は毎回新しい VM で動かすので、何も入っていない変数は 0 から始まる。画面の VM は同じ作品のまま
// 動かし直すので、前に動かしたときの値を消して、同じところから始める。
import { Variable } from '../../ruby-to-blocks-converter/constants';

/**
 * 編集しているスプライトとステージの変数を 0、リストを空にする。
 * @param {object} vm - 画面の VM。
 */
export const clearVariables = (vm) => {
    const { editingTarget, runtime } = vm;
    new Set([editingTarget, runtime.getTargetForStage()].filter(Boolean)).forEach(({ variables }) => {
        Object.values(variables).forEach((variable) => {
            // メッセージ（broadcast）の値は、その名前なので消さない
            if (variable.type === Variable.SCALAR_TYPE) variable.value = 0;
            else if (variable.type === Variable.LIST_TYPE) variable.value = [];
        });
    });
};
