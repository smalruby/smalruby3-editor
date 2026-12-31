import Renderer from '@smalruby/scratch-render';
import VM from '@smalruby/scratch-vm';
import JSZip from 'jszip';
import PropTypes from 'prop-types';
import React, { useEffect, useMemo, useState } from 'react';
import { Provider } from 'react-redux';
import AudioEngine from 'scratch-audio';
import { ScratchStorage } from 'scratch-storage';
import Stage from '../containers/stage.jsx';
import { extensionIdsOf, loadExtensionChunks } from './extension-chunks.js';
import noCamera from './no-camera.js';
import { PlayError } from './play-api.js';
import { createPlayerStore } from './player-state.js';
import { applyStageScale, fitStageScale } from './stage-size.js';

const fetchProject = async (url) => {
    try {
        const response = await fetch(url);
        if (response.ok) return await response.arrayBuffer();
        throw new Error(`HTTP ${response.status}`);
    } catch (error) {
        throw new PlayError('network', error);
    }
};

const PlayerStage = ({ store }) => {
    const [stageSize, setStageSize] = useState(() =>
        applyStageScale(fitStageScale(window.innerWidth, window.innerHeight), null),
    );
    useEffect(() => {
        const resize = () =>
            setStageSize((current) => applyStageScale(fitStageScale(window.innerWidth, window.innerHeight), current));
        // ステージは、出したあとの変化でだけ描く大きさを合わせるので、最初に 1 回合わせる
        resize();
        window.addEventListener('resize', resize);
        return () => window.removeEventListener('resize', resize);
    }, []);
    const vm = useMemo(() => store.getState().scratchGui.vm, [store]);
    return (
        <Provider store={store}>
            <Stage stageSize={stageSize} vm={vm} />
        </Provider>
    );
};

PlayerStage.propTypes = {
    store: PropTypes.shape({ getState: PropTypes.func }).isRequired,
};

/**
 * 作品を動かすもの（VM・ステージ・音）を作る。動かすしくみは、エディタと同じ VM とステージを使う。
 * @param {object} options - 設定。
 * @param {string} options.locale - 言語。
 * @param {object} options.messages - 訳。
 * @returns {{load: Function, greenFlag: Function, Stage: Function}} ページが使うもの。
 */
const createPlayer = ({ locale, messages }) => {
    const vm = new VM();
    // 絵と音は、どれも作品のファイルに入っている。外の置き場は足さない。
    vm.attachStorage(new ScratchStorage());
    // ［はじめる］を押すより前に作る。押したことをきっかけに、ブラウザが音を許すため。
    vm.attachAudioEngine(new AudioEngine());
    // ここで renderer をつなぐと、containers/stage.jsx は VideoProvider をつながない（カメラの許可の窓を出さない）。
    vm.attachRenderer(new Renderer(document.createElement('canvas')));
    vm.setVideoProvider(noCamera);
    vm.renderer.draw();
    vm.setCompatibilityMode(true);
    vm.setLocale(locale, messages);
    const store = createPlayerStore(vm);
    vm.start();

    const load = async (url) => {
        const data = await fetchProject(url);
        const zip = await JSZip.loadAsync(data);
        const project = JSON.parse(await zip.file('project.json').async('string'));
        try {
            await loadExtensionChunks(extensionIdsOf(project));
        } catch (error) {
            throw new PlayError('network', error);
        }
        await vm.loadProject(data);
    };

    const BoundStage = () => <PlayerStage store={store} />;
    return { load, greenFlag: () => vm.greenFlag(), Stage: BoundStage, vm };
};

export default createPlayer;
