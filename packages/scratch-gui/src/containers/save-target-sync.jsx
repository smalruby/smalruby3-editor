// 保存先（save target）のコントローラーを VM につなぐコンテナ（#3510）。何も描かない。
//   作品が差しかわったら保存先を外す・変更を数えるのは lib/save-target.js。ここは VM と store を渡すだけ。
import { useEffect } from 'react';
import { useSelector, useStore } from 'react-redux';
import { attachSaveTarget, detachSaveTarget } from '../lib/save-target';

const SaveTargetSync = () => {
    const store = useStore();
    const vm = useSelector((state) => state.scratchGui.vm);
    useEffect(() => {
        if (!vm) return () => {};
        attachSaveTarget(vm, store);
        return () => detachSaveTarget(vm);
    }, [vm, store]);
    return null;
};

export default SaveTargetSync;
