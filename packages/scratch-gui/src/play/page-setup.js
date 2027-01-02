// `/play/` のページの頭（index.ejs）に、そのまま埋めこむスクリプト。GTM と、ほかのどの JS よりも先に動く。
// ビルドの変換を通らず、このまま配られる（`import` などは使えない）。
(() => {
    // 1. QR コードの値を `#` から取り、URL から消す（GTM・画面の共有・履歴に残さない）。
    //    再読み込みでも開けるように、このタブの history.state に移す。
    const takeShareFromHash = () => {
        const id = window.location.hash.replace(/^#/, '');
        if (!id) return false;
        window.history.replaceState({ playShare: { id } }, '', window.location.pathname + window.location.search);
        return true;
    };
    takeShareFromHash();
    // 開いたままのタブで別の QR コードを読むと、`#` だけが変わり、ページは読み直されない。
    // ブラウザは popstate を hashchange より先に送り、GTM は popstate でも URL を読むので、両方で先に取る。
    ['popstate', 'hashchange'].forEach((name) => {
        window.addEventListener(name, () => {
            if (takeShareFromHash()) window.location.reload();
        });
    });

    // 2. localStorage を、このページだけの入れ物に差しかえる。同じブラウザのエディタの作品・クラス・メッシュ・設定を
    //    読まない・変えない。VM や storage の中のログの部品などは、読みこんだだけで localStorage に書く。
    const store = {};
    const methods = {
        getItem: (key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
        setItem: (key, value) => {
            store[key] = String(value);
        },
        removeItem: (key) => {
            delete store[key];
        },
        clear: () => {
            Object.keys(store).forEach((key) => {
                delete store[key];
            });
        },
        key: (index) => Object.keys(store)[index] || null,
    };
    Object.keys(methods).forEach((name) => {
        Object.defineProperty(store, name, { value: methods[name] });
    });
    Object.defineProperty(store, 'length', {
        get: () => Object.keys(store).length,
    });
    Object.defineProperty(window, 'localStorage', { value: store, configurable: true });
})();
