/**
 * 標準課題の単元を、選ぶ画面に並べる順にする（#5550）。前に出す単元と「前の年度版」に分ける。
 * 並べ方の決まりは `lib/standard-assignment-editions.js`。日付は画面を開いたときに 1 回だけ見るので、開いたまま
 * 4 月 1 日 0 時（日本時間）をまたいだ画面は、開き直したときに変わる（選んでいる途中で並びを変えない）。
 */
import { useMemo, useState } from 'react';
import { arrangeUnits, jstDate } from '../lib/standard-assignment-editions.js';
import { parseUrlParams } from '../lib/url-params.js';

/**
 * @param {?object} index - index.json
 * @returns {{front: Array<object>, previous: Array<object>}} 前に出す単元と、前の年度版（新しい年度から）
 */
const useStandardEditions = (index) => {
    const [date] = useState(() => parseUrlParams().assignmentsDate || jstDate(Date.now()));
    return useMemo(() => arrangeUnits(index, date), [index, date]);
};

export default useStandardEditions;
