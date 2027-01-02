import Renderer from '@smalruby/scratch-render';
import VM from '@smalruby/scratch-vm';
import JSZip from 'jszip';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Provider } from 'react-redux';
import AudioEngine from 'scratch-audio';
import { ScratchStorage } from 'scratch-storage';
import Stage from '../containers/stage.jsx';
import AnswerBar from './answer-bar.jsx';
import { extensionIdsOf, loadExtensionChunks } from './extension-chunks.js';
import KeyPad from './key-pad.jsx';
import createKeyPresses from './key-presses.js';
import MeshStatus from './mesh-status.jsx';
import noCamera, { refuseMedia } from './no-camera.js';
import { createPhoneMesh, usesMesh } from './phone-mesh.js';
import { PlayError } from './play-api.js';
import { createPlayerStore } from './player-state.js';
import styles from './player.css';
import { keyPadOf, usedKeysOf } from './project-keys.js';
import { noticesOf } from './project-notices.js';
import { takeQuestions } from './questions.js';
import splitFingers from './split-fingers.js';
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

const PlayerStage = ({ keyPad, mesh = null, store, usesConsole }) => {
    const stageRef = useRef(null);
    const answerRef = useRef(null);
    // `id` は、続けて同じ文で聞かれたときに、前の書きかけを残さないため
    const [question, setQuestion] = useState({ id: 0, text: null });
    const [stageSize, setStageSize] = useState(() =>
        applyStageScale(fitStageScale(window.innerWidth, window.innerHeight), null),
    );
    const vm = useMemo(() => store.getState().scratchGui.vm, [store]);
    const presses = useMemo(() => createKeyPresses((data) => vm.postIOData('keyboard', data)), [vm]);
    useEffect(() => {
        const resize = () =>
            setStageSize((current) => applyStageScale(fitStageScale(window.innerWidth, window.innerHeight), current));
        // ステージは、出したあとの変化でだけ描く大きさを合わせるので、最初に 1 回合わせる
        resize();
        window.addEventListener('resize', resize);
        return () => window.removeEventListener('resize', resize);
    }, []);
    useEffect(() => {
        const onQuestion = (text) => setQuestion(({ id }) => ({ id: id + 1, text }));
        answerRef.current = takeQuestions(vm.runtime, store, onQuestion, () => usesConsole).answer;
        return splitFingers(stageRef.current);
    }, [store, usesConsole, vm]);
    const handleAnswer = useCallback((text) => answerRef.current(text), []);
    return (
        <>
            <div className={styles.stage}>
                <div className={styles.stageBody} ref={stageRef}>
                    <Provider store={store}>
                        <Stage stageSize={stageSize} vm={vm} />
                    </Provider>
                </div>
                {question.text === null ? null : (
                    <AnswerBar key={question.id} question={question.text} onAnswer={handleAnswer} />
                )}
            </div>
            {mesh ? <MeshStatus hasKeysBelow={keyPad.arrows.length > 0 || keyPad.keyboard} mesh={mesh} /> : null}
            <KeyPad pad={keyPad} presses={presses} questionId={question.text === null ? null : question.id} />
        </>
    );
};

PlayerStage.propTypes = {
    keyPad: KeyPad.propTypes.pad,
    mesh: MeshStatus.propTypes.mesh,
    store: PropTypes.shape({ getState: PropTypes.func }).isRequired,
    usesConsole: PropTypes.bool.isRequired,
};

/**
 * 作品を動かすもの（VM・ステージ・音）を作る。動かすしくみは、エディタと同じ VM とステージを使う。
 * @param {object} options - 設定。
 * @param {string} options.locale - 言語。
 * @param {object} options.messages - 訳。
 * @returns {{read: Function, load: Function, connectMesh: Function, greenFlag: Function, Stage: Function}} ページが使うもの。
 */
const createPlayer = ({ locale, messages }) => {
    refuseMedia(navigator);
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

    let work = null;
    let mesh = null;
    /**
     * 作品を受け取り、始める前に知らせることを返す。
     * @param {string} url - 作品の URL。
     * @returns {Promise<{notices: string[]}>} 知らせること（project-notices.js）。
     */
    const read = async (url) => {
        const data = await fetchProject(url);
        const zip = await JSZip.loadAsync(data);
        const project = JSON.parse(await zip.file('project.json').async('string'));
        work = {
            data,
            extensionIds: extensionIdsOf(project),
            keyPad: keyPadOf(usedKeysOf(project), { keepsLeft: usesMesh(project) }),
            usesMesh: usesMesh(project),
        };
        return { notices: noticesOf(project) };
    };
    /** `read` で受け取った作品を、VM に渡す。 */
    const load = async () => {
        try {
            await loadExtensionChunks(work.extensionIds);
        } catch (error) {
            throw new PlayError('network', error);
        }
        await vm.loadProject(work.data);
    };
    /**
     * メッシュを使う作品なら、作った生徒の端末とつなぐ。つながらなくても、失敗にしない。
     * @param {string} domain - この QR コードだけのドメイン。
     * @param {function(): Promise<boolean>} isShareGone - この QR コードが、もう使えないか。
     * @returns {Promise<void>} つながるか、あきらめたら終わる。
     */
    const connectMesh = async (domain, isShareGone) => {
        if (!work.usesMesh) return;
        mesh = createPhoneMesh(vm.runtime, domain, isShareGone);
        await mesh.connect();
    };

    const BoundStage = () => (
        <PlayerStage
            keyPad={work.keyPad}
            mesh={mesh}
            store={store}
            usesConsole={work.extensionIds.includes('smalrubyConsole')}
        />
    );
    return { read, load, connectMesh, greenFlag: () => vm.greenFlag(), Stage: BoundStage, vm };
};

export default createPlayer;
