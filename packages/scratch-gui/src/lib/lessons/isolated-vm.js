// === Smalruby: This file is Smalruby-specific (a VM apart from the VM of the page) ===
// 画面の VM（作品・ステージ・コンソール）に触らずにプログラムを動かすための、別の VM。
//
// VM は、作るときと拡張機能を足すときに、自分をページに 1 つの登録先（scratch-vm の central-dispatch）に入れる。ふつうに
// `new VM()` すると画面の VM の登録が替わり、そのあと画面で足した拡張機能が、捨てた VM のほうに入ってしまう。そこで、
// 作って拡張機能を足すあいだだけ、登録先を空のものに替える。どちらも途中で待たない処理なので、画面の VM の処理は間に入らない。
import VM from '@smalruby/scratch-vm';
import dispatch from '@smalruby/scratch-vm/src/dispatch/central-dispatch';

/**
 * 画面の VM に触らない、別の VM を作る。使い終わったら `quit()` する。
 * @param {Array<string>} [extensionIds] - 使う拡張機能。あとから足すことはできない。
 * @returns {object} VM。
 */
export const createIsolatedVm = (extensionIds = []) => {
    const servicesOfPage = dispatch.services;
    dispatch.services = {};
    try {
        const vm = new VM();
        extensionIds.forEach((id) => vm.extensionManager.loadExtensionIdSync(id));
        // あとから足すと、画面の VM のほうに入ってしまう
        vm.extensionManager.loadExtensionURL = (id) =>
            Promise.reject(new Error(`The isolated VM cannot load an extension: ${id}`));
        return vm;
    } finally {
        dispatch.services = servicesOfPage;
    }
};
