// ヒントの吹き出しのコンテナ。getCurrentHint の状態を読み、ヒントの `blocks`（Ruby）を
// いまの code と同じ変換でブロックの XML にして、LessonHint に渡す。
// 「プログラムを入れる」はチュートリアルのカードの insertCodeButton と同じ仕組み
// （updateRubyCode → コードタブを出すと Ruby タブが変換してブロックを入れる）。
// チャレンジの `codeTarget` が 'stage' のとき（ステージのプログラム）は、入れる前にステージを
// えらび、Ruby タブの相手（rubyCode.target）もステージにしてから入れる。
// チャレンジに `spriteCodes`（ほかのスプライトのプログラム）があるときは、それを先に
// それぞれのスプライトへ入れ（いなければライブラリから足す）、code は残りのスプライト（ネコ）を
// えらんでから入れる。
// 入れる前に同じ変換を音・背景の確かめ込みで試し、失敗するとき（Owl をまだ足していない等）は
// 入れずに吹き出しの中にわけを出す（入れると Ruby タブに切りかわってエラーになり、ブロックの
// コースの子どもには何が起きたかわかりにくいため）。`spriteCodes` も同じく、入れる前に全部を確かめる
// （ペンギンにだけ入って、ネコの分で止まる、という半端な状態にしない）。
// Ruby のコースでは、ヒントの `ruby`（ブロックの絵と並べる Ruby の文）も渡す。
// `code` / `spriteCodes` / ヒントの `blocks` / `ruby` は locale ごとに持てる（作品の中の名前が locale で変わる。
// courses.js の localizeCode）。いまの locale のものを使い、「プログラムを入れる」では、それが作品に
// 合わない（日本語の作品を英語の UI で開いた等）ときは、ほかの locale のものを試す。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { connect } from 'react-redux';
import LessonActivityDiagram from '../components/lesson-activity-diagram/lesson-activity-diagram.jsx';
import LessonHintMinimized from '../components/lesson-hint/lesson-hint-minimized.jsx';
import LessonHint from '../components/lesson-hint/lesson-hint.jsx';
import { useChallengeActivityDiagram } from '../lib/lessons/activity-diagram/use-challenge-activity-diagram';
import {
    LANGUAGES,
    RUBY_STEP_KIND,
    UNDERSTAND_STEP_KIND,
    challengeCodeCandidates,
    isAnswerHidden,
    localizeCode,
} from '../lib/lessons/courses';
import { EDITOR_TABS } from '../lib/lessons/goal';
import { rubyToBlocksXml } from '../lib/lessons/hint-blocks';
import { hintStepTitle, isSeatedStudent } from '../lib/lessons/hint-text';
import { findSpriteByName, insertSpriteCodes, resolveCodeSprite } from '../lib/lessons/insert-sprite-code';
import { LESSON_EVENTS, sendLessonEvent } from '../lib/lessons/lesson-analytics';
import { roleStepNote } from '../lib/lessons/lesson-role';
import { isReadDiagram } from '../lib/lessons/read-diagram';
import { useHintAutoAdvance } from '../lib/lessons/use-hint-auto-advance';
import { targetCodeToBlocks } from '../lib/ruby-to-blocks-converter';
import { colorModeMap } from '../lib/settings/color-mode';
import { BLOCKS_TAB_INDEX, JAPANESE_TAB_INDEX, RUBY_TAB_INDEX, activateTab } from '../reducers/editor-tab';
import {
    finishHint,
    getCurrentChallenge,
    getCurrentHint,
    hideHint,
    isAskingRubyLine,
    nextHint,
    prevHint,
    showHint,
} from '../reducers/lesson-mode';
import { updateRubyCode, updateRubyCodeTarget } from '../reducers/ruby-code';

const LessonHintContainer = ({
    activeTabIndex = 0,
    askingLine = false,
    colorMode,
    current,
    fromAssignment = false,
    hint,
    inClassroom = false,
    nudge = false,
    onFinishHint,
    onHideHint,
    onInsertCode,
    onNextHint,
    onPrevHint,
    onShowHint,
    role = null,
    roleSource = null,
    rubyVersion,
    scratchBlocks,
    teacherLoggedIn = false,
    vm,
}) => {
    const intl = useIntl();
    // ページの操作ができたら自分で次へ（`autoAdvanceHints` のレッスン）・まちがった場所の一言（`wrongPlaceTip`）
    const wrongPlaceTip = useHintAutoAdvance({
        vm,
        current,
        hint,
        activeTab: EDITOR_TABS[activeTabIndex] || null,
        onNext: onNextHint,
        onShow: onShowHint,
    });
    // 答えのプログラムから描いたアクティビティ図。ヒントの 1 ページ目に出す（課題の全文と同じ図・変換は 1 回）
    const activityDiagram = useChallengeActivityDiagram(current ? current.challenge : null, {
        rubyVersion,
        scratchBlocks,
        vm,
    });
    const blocks = hint && hint.visible && hint.step ? localizeCode(hint.step.blocks, intl.locale) : null;
    // 絵の前提の Ruby（描かずに変数の型だけを伝える。「ことばを予想する AI」3-3 の「(文) と (文字)」・#3633）
    const given = blocks && hint.step.given ? localizeCode(hint.step.given, intl.locale) : null;
    // 変換した XML は Ruby ごとに覚える（もどる・進めるで同じブロックを変換し直さない）。
    // 変換の結果は Ruby のバージョンでも変わるので、キーに含める
    const cacheRef = useRef(new Map());
    const [rendered, setRendered] = useState({ blocks: null, xml: null, error: false });
    // 「プログラムを入れる」を試して失敗したときのわけ（変換のエラーの文言）。ページが変わったら・開き直したら消す
    const [insertErrors, setInsertErrors] = useState([]);
    const hintIndex = hint ? hint.index : null;
    const hintVisible = Boolean(hint && hint.visible);
    const hintSession = hint ? hint.session : null;
    useEffect(() => setInsertErrors([]), [hintIndex, hintVisible, hintSession]);

    useEffect(() => {
        if (!blocks) return () => {};
        const cacheKey = `${rubyVersion}\n${given || ''}\n${blocks}`;
        const cached = cacheRef.current.get(cacheKey);
        if (cached) {
            setRendered({ blocks, xml: cached.xml, error: cached.error });
            return () => {};
        }
        let cancelled = false;
        const target = vm && vm.editingTarget ? vm.editingTarget : null;
        rubyToBlocksXml(vm, target, blocks, intl, { version: rubyVersion, ...(given ? { given } : {}) })
            .then(({ xml, errors }) => {
                if (errors.length > 0) {
                    // eslint-disable-next-line no-console
                    console.warn('[lesson-hint] hint blocks did not convert:', errors);
                }
                return { xml, error: !xml };
            })
            .catch((err) => {
                // eslint-disable-next-line no-console
                console.warn('[lesson-hint] hint blocks did not convert:', err);
                return { xml: null, error: true };
            })
            .then((result) => {
                cacheRef.current.set(cacheKey, result);
                if (!cancelled) setRendered({ blocks, ...result });
            });
        return () => {
            cancelled = true;
        };
    }, [blocks, given, intl, rubyVersion, vm]);

    const insertChallengeCode = useCallback(async () => {
        // 答えを見せないコース（#4437）では入れない（ボタンも出ない・getCurrentHint の code が null）
        if (!current || !current.challenge.code || isAnswerHidden(current)) return;
        const { challenge } = current;
        const hasVm = Boolean(vm && vm.runtime);
        const stage = challenge.codeTarget === 'stage' && hasVm ? vm.runtime.getTargetForStage() : null;
        const editing = vm && vm.editingTarget ? vm.editingTarget : null;
        // 始めるときにネコを置きかえたチャレンジ（`setup.sprites`）は、その 1 つめに code を入れる
        // （生徒がもう 1 つのスプライトを選んでいても、答えはいまの役の形で入る。チャレンジは getCurrentChallenge が
        // 役で入れかえた形なので、シマネコの役では setup.sprites の 1 つめがシマネコになり、code はシマネコに入る）
        const startSprites = (challenge.setup && challenge.setup.sprites) || [];
        const preferred = hasVm && startSprites.length > 0 ? startSprites[0] : null;
        // 確かめる組: [target, code]。まだいないスプライト（これから足すペンギン）は target なしで確かめる
        // （target が無いと音・コスチュームは確かめない。足すのはライブラリのままのスプライトなので足りる）
        const checksFor = (candidate) => {
            const spriteCodes = hasVm ? candidate.spriteCodes : [];
            // code を入れる相手: ステージのプログラムはステージ、setup.sprites があればその 1 つめ、spriteCodes が
            // あれば残りのスプライト（ネコ）。どれでもなければ null（いま編集中のスプライトに入れる）
            const codeSprite = hasVm ? resolveCodeSprite(vm, spriteCodes, preferred) : null;
            return [
                ...spriteCodes.map(({ sprite, code }) => [findSpriteByName(vm, sprite), code]),
                [stage || codeSprite || editing, candidate.code],
            ];
        };
        const candidates = challengeCodeCandidates(challenge, intl.locale);
        // 作品に合う最初の組を使う。どれも合わなければ、わけのいちばん少ない組（同じなら先の組 =
        // いまの locale）のわけを出す。日本語の作品を英語の UI で開いて Owl をまだ足していないとき、
        // en の組のわけ（"Meow" も Owl も無い）を出すと、作品にある「ニャー」を探させてしまう
        let chosen = null;
        let fewestErrors = null;
        try {
            for (const candidate of candidates) {
                const results = await Promise.all(
                    checksFor(candidate).map(([t, code]) =>
                        rubyToBlocksXml(vm, t, code, intl, { version: rubyVersion, validateAssets: true }),
                    ),
                );
                const errors = results.flatMap((r) => r.errors);
                if (errors.length === 0) {
                    chosen = candidate;
                    break;
                }
                if (!fewestErrors || errors.length < fewestErrors.length) fewestErrors = errors;
            }
            if (!chosen) {
                setInsertErrors(fewestErrors.map((e) => e.text).filter(Boolean));
                return;
            }
        } catch (err) {
            // 試しの変換そのものが落ちたときは、従来どおり（いまの locale の組を）入れて Ruby タブにまかせる
            // eslint-disable-next-line no-console
            console.warn('[lesson-hint] could not check the program before inserting:', err);
            chosen = candidates[0];
        }
        setInsertErrors([]);
        const spriteCodes = hasVm ? chosen.spriteCodes : [];
        let target = stage || (hasVm ? resolveCodeSprite(vm, [], preferred) : null);
        if (spriteCodes.length > 0) {
            // ほかのスプライト（ペンギン）のプログラムを先に入れ、code はネコに入れる
            target = await insertSpriteCodes(vm, spriteCodes, {
                toBlocks: (t, code) => targetCodeToBlocks(vm, t, code, intl, { version: rubyVersion }),
                preferred,
                locale: intl.locale,
            });
        }
        if (target) vm.setEditingTarget(target.id);
        onInsertCode(chosen.code, current.course.language, target, rubyVersion);
        // 正解のプログラムを確認した（入れたときだけ。入れられなかったときは上で戻る）
        sendLessonEvent(LESSON_EVENTS.ANSWER_VIEW, current, { fromAssignment, teacherLoggedIn });
    }, [current, fromAssignment, intl, onInsertCode, rubyVersion, teacherLoggedIn, vm]);

    // 「プログラムを入れる」を続けて押したときに 2 回入れない（spriteCodes ではペンギンが 2 匹足される）
    const insertingRef = useRef(false);
    const handleInsertCode = useCallback(() => {
        if (insertingRef.current) return Promise.resolve();
        insertingRef.current = true;
        return insertChallengeCode().finally(() => {
            insertingRef.current = false;
        });
    }, [insertChallengeCode]);

    if (!hint || !current) return null;
    const step = hint.step;
    // 小さくしたときは札だけを出す（スポットライトも消える）。押すと同じページで元の大きさにもどる
    if (hint.minimized) {
        return (
            <LessonHintMinimized
                askingLine={askingLine}
                count={hint.count}
                index={hint.index}
                lastResort={hint.lastResort}
                nudge={nudge}
                title={hintStepTitle(step, { inClassroom })}
                onRestore={onShowHint}
            />
        );
    }
    if (!hint.visible) return null;
    const blocksReady = blocks !== null && rendered.blocks === blocks;
    return (
        <LessonHint
            // チャレンジを開き直したら、ドラッグした位置や「置き換えますか？」を持ち越さない
            key={hint.session}
            activityDiagram={activityDiagram ? <LessonActivityDiagram layout={activityDiagram} /> : null}
            alsoTarget={step ? step.alsoTarget || null : null}
            blocksError={blocksReady && rendered.error}
            blocksXml={blocksReady ? rendered.xml : null}
            colorMode={colorMode}
            count={hint.count}
            debug={hint.debug}
            hasCode={Boolean(hint.code)}
            index={hint.index}
            insertErrors={insertErrors}
            label={step ? step.label || null : null}
            lastResort={hint.lastResort}
            mediaPath={`./static/${colorModeMap[colorMode].blocksMediaFolder}/`}
            // 「－」は閉じずに小さくする（札が残る・reducers/lesson-mode.js の HIDE_HINT）
            onClose={onHideHint}
            onFinish={onFinishHint}
            onInsertCode={handleInsertCode}
            // 「役を決めよう」のページは、役を選んだら「〜の役を選んだよ」を出す
            note={step ? roleStepNote(step, role ? { role, source: roleSource } : null) || step.note || null : null}
            onNext={onNextHint}
            onPrev={onPrevHint}
            // 図を読むページ（「図を理解しよう」の 1 ページ目と、読んで作るチャレンジの全部のページ）
            reading={isReadDiagram(current.challenge) || Boolean(step && step.kind === UNDERSTAND_STEP_KIND)}
            ruby={
                step
                    ? localizeCode(step.ruby, intl.locale) || (step.kind === RUBY_STEP_KIND ? blocks : null) || null
                    : null
            }
            scratchBlocks={scratchBlocks}
            spotlight={hint.spotlight}
            target={step ? step.target : null}
            focus={step ? step.focus || null : null}
            noPalette={Boolean(step && step.noPalette)}
            tip={wrongPlaceTip}
            vm={vm}
            title={hintStepTitle(step, { inClassroom })}
        />
    );
};

LessonHintContainer.propTypes = {
    // ルビータブの行を聞く問いに答えているところか（小さくした札を縮める・#4944）
    askingLine: PropTypes.bool,
    // いま開いているタブ（reducers/editor-tab.js の activeTabIndex。ページの `advanceOn` の `tab` が見る）
    activeTabIndex: PropTypes.number,
    colorMode: PropTypes.string.isRequired,
    current: PropTypes.shape({
        course: PropTypes.object.isRequired,
        lesson: PropTypes.object.isRequired,
        challenge: PropTypes.object.isRequired,
    }),
    // クラスの課題から開いたか（GA の計測で送る）
    fromAssignment: PropTypes.bool,
    hint: PropTypes.shape({
        visible: PropTypes.bool.isRequired,
        // 小さくして札だけを残しているか
        minimized: PropTypes.bool,
        index: PropTypes.number.isRequired,
        count: PropTypes.number.isRequired,
        step: PropTypes.object,
        spotlight: PropTypes.bool.isRequired,
        lastResort: PropTypes.bool.isRequired,
        debug: PropTypes.arrayOf(PropTypes.object).isRequired,
        // `code` は locale ごとのオブジェクトでもよい（ここでは有無だけを見る）
        code: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
        session: PropTypes.number,
    }),
    // クラスに参加中の生徒か（メッシュのつなぎ方の手順を、出席番号でつながる文言にする）
    inClassroom: PropTypes.bool,
    // 手が止まっているので、小さくした札を光らせるか（containers/lesson-mode.jsx が渡す・#2132）
    nudge: PropTypes.bool,
    onFinishHint: PropTypes.func.isRequired,
    onHideHint: PropTypes.func.isRequired,
    onInsertCode: PropTypes.func.isRequired,
    onNextHint: PropTypes.func.isRequired,
    onPrevHint: PropTypes.func.isRequired,
    // 小さくした札から元の大きさにもどす
    onShowHint: PropTypes.func.isRequired,
    // いまの役と、どう決めたか（役のあるチャレンジだけ。lib/lessons/role-swap.js の ROLES・lesson-role.js の ROLE_SOURCES）
    role: PropTypes.string,
    roleSource: PropTypes.string,
    rubyVersion: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    scratchBlocks: PropTypes.object,
    // 先生（クラス管理にログイン中）か（GA に送らない）
    teacherLoggedIn: PropTypes.bool,
    vm: PropTypes.object,
};

const mapStateToProps = (state) => ({
    activeTabIndex: state.scratchGui.editorTab ? state.scratchGui.editorTab.activeTabIndex : 0,
    askingLine: isAskingRubyLine(state),
    colorMode: state.scratchGui.settings.colorMode,
    current: getCurrentChallenge(state),
    fromAssignment: Boolean(state.scratchGui.lessonMode.fromAssignment),
    // 先生（クラス管理にログイン中）のときは GA に送らない
    teacherLoggedIn: Boolean(state.scratchGui.classroom && state.scratchGui.classroom.teacherLoggedIn),
    hint: getCurrentHint(state),
    inClassroom: isSeatedStudent(state.scratchGui.classroom),
    // 文字のまま渡す（getCurrentRole は呼ぶたびに新しいオブジェクトを作り、毎回描き直しになるため）
    role: state.scratchGui.lessonMode.role || null,
    roleSource: state.scratchGui.lessonMode.roleSource || null,
    rubyVersion: state.scratchGui.settings.rubyVersion,
    scratchBlocks: state.scratchGui.blockDisplay.scratchBlocks,
    vm: state.scratchGui.vm,
});

const mapDispatchToProps = (dispatch) => ({
    onFinishHint: () => dispatch(finishHint()),
    onHideHint: () => dispatch(hideHint()),
    onNextHint: () => dispatch(nextHint()),
    onPrevHint: () => dispatch(prevHint()),
    onShowHint: () => dispatch(showHint()),
    onInsertCode: (code, language, target, rubyVersion) => {
        // カードの insertCodeButton と同じ: Ruby を入れてから目的のタブを出す。ブロックの
        // コースではコードタブ（Ruby タブが変換してブロックにする）、Ruby のコースでは Ruby タブ
        dispatch(hideHint());
        // 入れる相手が指定されたとき（ステージ・spriteCodes のときのネコ）は、Ruby タブの相手を先に
        // その target にする
        // （Ruby タブは rubyCode.target に向けて変換するため）
        if (target) dispatch(updateRubyCodeTarget(target, rubyVersion));
        dispatch(updateRubyCode(code));
        // DNCL のコースは日本語タブ（日本語タブも Ruby を日本語にして見せる）
        const tabByLanguage = {
            [LANGUAGES.BLOCKS]: BLOCKS_TAB_INDEX,
            [LANGUAGES.DNCL]: JAPANESE_TAB_INDEX,
        };
        dispatch(activateTab(tabByLanguage[language] ?? RUBY_TAB_INDEX));
    },
});

export { LessonHintContainer as LessonHint };
export default connect(mapStateToProps, mapDispatchToProps)(LessonHintContainer);
