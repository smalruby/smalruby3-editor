import { useEffect } from 'react';

/**
 * 押したボタンが画面の中身と一緒に消えると、フォーカスは画面の外（body）へ落ち、Tab を押すか画面をクリックするまで
 * キーが効かない（土台の react-modal は、フォーカスが中にあるときだけ Esc を受ける）。描いたあとにフォーカスが
 * body に落ちていたら、画面の中へ戻す（#4847）。
 *
 * どの画面の移り変わりでも効くように、描くたびに見る。フォーカスがどこかにあれば動かさないので、自分で
 * フォーカスを置く画面（autoFocus・「クラスから出る」の確認など）のじゃまをしない。子の effect は親より先に走るので、
 * 中の画面と外の土台の両方で使えば、中の画面が先に受ける。
 * @param {Function} getTarget - 戻す先の要素を返す（無ければ null）
 */
const useKeepFocusInside = (getTarget) => {
    useEffect(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        const target = getTarget();
        if (target) target.focus({ preventScroll: true });
    });
};

export default useKeepFocusInside;
