// レッスンモードのコンテナ。gui.jsx のメニューバーと本体のあいだに常時マウントし、
//   - startChallenge(id) で開こうとしているチャレンジを、新しい作品 → setup →
//     openChallenge(id) の順に進める
//   - レッスンモードのあいだ課題バー（LessonTaskBar）を出す
// パレットの絞り込みは Blocks コンテナが getLessonAllowedBlocks で行う。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { answerMessage } from '../components/lesson-answer/answer-messages';
import LessonAssignmentBand, {
    AssignmentReviewBand,
} from '../components/lesson-assignment-band/lesson-assignment-band.jsx';
import LessonHintNudge from '../components/lesson-hint/lesson-hint-nudge.jsx';
import LessonPartNames from '../components/lesson-part-names/lesson-part-names.jsx';
import LessonPartQuiz from '../components/lesson-part-quiz/lesson-part-quiz.jsx';
import LessonReadinessOffer from '../components/lesson-readiness-check/lesson-readiness-offer.jsx';
import LessonTaskBar from '../components/lesson-task-bar/lesson-task-bar.jsx';
import { askConfirm } from '../lib/confirm-dialog';
import { useChallengeActivityDiagram } from '../lib/lessons/activity-diagram/use-challenge-activity-diagram';
import {
    LARGER_SCREEN_ALERT_ID,
    SCREEN_SHRUNK_ALERT_ID,
    isTooSmallForAnswers,
    useIsTooSmallForAnswers,
} from '../lib/lessons/answer-problems/larger-screen';
import { LESSON_SAVE_STOPPED_ALERT_ID, setSaveStopped } from '../lib/lessons/answer-problems/lesson-save-stop';
import { applySetup, normalizeRubyVersion } from '../lib/lessons/apply-setup';
import { assignmentProgress, isAssignmentChallenge } from '../lib/lessons/assignment-progress';
import { setupForChallenge } from '../lib/lessons/challenge-setup';
import { applyChallengeStart } from '../lib/lessons/challenge-start';
import { findChallenge } from '../lib/lessons/courses';
import { LESSON_EVENTS, sendLessonEvent } from '../lib/lessons/lesson-analytics';
import {
    ROLE_SOURCES,
    connectedGroupSeats,
    loadRememberedRole,
    pairKeyOf,
    resolveChallengeRole,
    roleChangeRestarts,
    saveRememberedRole,
} from '../lib/lessons/lesson-role';
import { openAssignmentLessonsLibrary } from '../lib/lessons/open-lessons-library';
import { isRubyLineQuestion, partQuizAnswerSprite } from '../lib/lessons/part-quiz';
import { challengeOpenContext, readinessOffer, reviewReturnTarget } from '../lib/lessons/readiness';
import { startNeedsReplaceConfirm } from '../lib/lessons/replace-confirm';
import { challengeForRole } from '../lib/lessons/role-swap';
import { useIdleNudge } from '../lib/lessons/use-idle-nudge';
import { computeBoundSeat } from '../lib/mesh-v2-classroom-binding.jsx';
import { targetCodeToBlocks } from '../lib/ruby-to-blocks-converter';
import { saveBeforeReplace } from '../lib/save-before-replace';
import { startChallengeGuard } from '../lib/studuino-lesson-guard';
import { useMeshV2Presence } from '../lib/use-mesh-v2-presence';
import { closeAlertsWithId, showAlertWithTimeout } from '../reducers/alerts';
import { closeCards } from '../reducers/cards';
import { selectStudentLesson } from '../reducers/classroom';
import { requestExternalExitDnclMode, setDnclMode } from '../reducers/dncl-mode';
import { clearGoogleDriveFile } from '../reducers/google-drive-file';
import {
    cancelStartChallenge,
    closeLesson,
    dismissCompleted,
    getCurrentChallenge,
    getCurrentHint,
    getCurrentRole,
    hideCompleted,
    hideHint,
    markReadinessOffered,
    missPartQuiz,
    openChallenge,
    setLessonRole,
    setMeshConnected,
    showCompleted,
    showHint,
    solvePartQuiz,
    startChallenge,
} from '../reducers/lesson-mode';
import { PRACTICE_MODES, getPractice } from '../reducers/lesson-practice';
import { openLessonsLibrary } from '../reducers/modals';
import { setProjectUnchanged } from '../reducers/project-changed';
import {
    getIsAnyCreatingNewState,
    getIsShowingProject,
    getIsShowingWithoutId,
    requestNewProject,
} from '../reducers/project-state';
import { updateRubyCodeTarget } from '../reducers/ruby-code';
import { isStuduinoMode, openStuduinoLessonGuard } from '../reducers/studuino-mode';
import LessonHint from './lesson-hint.jsx';
import LessonPracticePartner from './lesson-practice-partner.jsx';
import LessonReadinessCheck from './lesson-readiness-check.jsx';

const replaceMessages = defineMessages({
    title: {
        id: 'gui.lessons.replaceConfirm.title',
        defaultMessage: 'Start the lesson',
        description: 'Title of the dialog shown before a lesson replaces the project that is not saved',
    },
    body: {
        id: 'gui.lessons.replaceConfirm.body',
        defaultMessage:
            'Your project has changes that are not saved. When you start the lesson, the project of the lesson replaces it.',
        description: 'Body of the dialog shown before a lesson replaces the project that is not saved',
    },
    confirm: {
        id: 'gui.lessons.replaceConfirm.confirm',
        defaultMessage: 'Replace and start',
        description: 'Button that replaces the project and starts the lesson',
    },
});

// 通し練習で時間を計っているあいだに、レッスンを出るとき。「やめる」では、何をやめるのか分からないので、両方のボタンに文を書く
const leavePracticeMessages = {
    title: answerMessage('practice.leaveTitle'),
    body: answerMessage('practice.leaveBody'),
    confirm: answerMessage('practice.leaveConfirm'),
    cancel: answerMessage('practice.leaveCancel'),
};

const LessonMode = ({
    answerText = '',
    assignmentLesson = null,
    completedHidden = false,
    current,
    dispatch,
    dnclMode,
    editingTargetId = null,
    fromAssignment = false,
    fromReview = false,
    hint,
    isAnyCreatingNewState,
    isShowingProject,
    isShowingWithoutId,
    lastAssignmentChallengeId = null,
    menuOpen,
    mySeat = null,
    notYetOffered = false,
    onCancelStart,
    onCloseLesson,
    onDismissCompleted,
    onEndLesson,
    onExitDnclMode,
    onHideCompleted,
    onHideHint,
    onMarkReadinessOffered,
    onMissPartQuiz,
    onOpenChallenge,
    onOpenStuduinoLessonGuard,
    onRequestNewProject,
    onSetMeshConnected,
    onSetRole,
    onShowCompleted,
    onShowHint,
    onSolvePartQuiz,
    onStartChallenge,
    onTellLargerScreen,
    onTellScreenShrunk,
    partQuizSolved = 0,
    pendingChallengeId,
    pendingRole = null,
    pendingRoleSource = null,
    practiceMode = null,
    progress,
    projectChanged,
    readiness = null,
    role = null,
    rolePair = null,
    rubyVersion,
    scratchBlocks = null,
    studuinoMode = false,
    taskPartsDone = null,
    teacherLoggedIn = false,
    toastVisible,
    vm,
}) => {
    const intl = useIntl();
    // 答えのプログラムから描いたアクティビティ図（チャレンジの定義が出すとしたときだけ）。課題の全文の中に出す
    const activityDiagram = useChallengeActivityDiagram(current ? current.challenge : null, {
        rubyVersion,
        scratchBlocks,
        vm,
    });

    // 1. 開こうとしているチャレンジがあれば、新しい作品にする（いまの作品に変更が
    //    あればメニューの「新規」と同じ確認）。新しい作品を頼んだことを ref で覚え、
    //    作品ができる前に別のチャレンジに変わっても二度は頼まない（できた作品で
    //    そのチャレンジを開く）。ref は pendingChallengeId が無くなるときに消す
    const startedForRef = useRef(null);
    // 作品の作成中（新しい作品・既定の作品の読みこみ）を見たか。2. はこれが「作成中 → 表示中」に変わったときに
    // setup を当てる。1. で新しい作品を頼む前に消し、頼んだあとの作成だけを数える。起動のとき（`?lesson=` の
    // URL）は既定の作品の読みこみ中に開くチャレンジが決まるので、消さないとその読みこみの終わりにも setup を当て、
    // 頼んだ新しい作品とあわせて 2 回当たる（スプライトが 2 体になる・#3615）
    const wasCreatingRef = useRef(isAnyCreatingNewState);
    // 最後にチャレンジを開いたときのステージの target とチャレンジ（#3350）。いまのステージがこれと同じなら、いまの
    // 作品はレッスンのチャレンジのために作った作品なので、次のチャレンジへ移るときに置きかえの確認を出さない。
    // チャレンジは、「ほかのチャレンジへ」などでレッスンを閉じたあとに同じチャレンジを選びなおしたとき、始めなおしとして
    // 確認するのに使う（取り組み中のプログラムが消えるため）。「レッスンをおえる」で消す（そのあとはレッスンの外の作品として扱う）
    const lessonProjectRef = useRef(null);
    // チャレンジのために新しい作品を頼んだ回数（2. で、頼むより前に作り始めていた作品を見分ける・#3611）
    const newProjectRequestsRef = useRef(0);
    // いま出している問い（置きかえ・通し練習をやめる）（#3118）。答えを待つあいだに、始めるのが取り消された・別の問いに変わったら、
    // 前の問いの答えは使わない
    const replaceQuestionRef = useRef(null);
    // 次のチャレンジへ移る前の保存を待っている印（#5854）。始めるのが取り消された・外されたら null にして、続きをしない
    const savingBeforeStartRef = useRef(null);
    useEffect(
        () => () => {
            savingBeforeStartRef.current = null;
        },
        [],
    );
    // 答えたときのモードと関数を使う（待つあいだに変わることがある）
    const startRef = useRef(null);
    startRef.current = { dnclMode, onCancelStart, onExitDnclMode, onRequestNewProject };
    const openedChallengeId = current ? current.challenge.id : null;
    const isTimed = practiceMode === PRACTICE_MODES.TIMED;
    // 時間を計っているレッスン。ほかのレッスンへ移る前に確かめる（確かめているあいだに変わることがあるので ref）
    const timedLessonRef = useRef(null);
    timedLessonRef.current = isTimed && current ? current.lesson.id : null;
    useEffect(() => {
        if (pendingChallengeId === null) {
            startedForRef.current = null;
            replaceQuestionRef.current = null;
            savingBeforeStartRef.current = null;
            return;
        }
        if (!isShowingProject || startedForRef.current !== null) return;
        // いま表示中で、まだ新しい作品を頼んでいない。ちょうど終わった作成中（起動のときの既定の作品の読みこみなど）は
        // 頼んだ作品ではないので、2. で setup を当てないよう消す（1. と 2. は同じ描画で続けて走り、1. が先）。
        // 確かめ（Studuino・置きかえ）で止まるときも当てない
        wasCreatingRef.current = false;
        // 答えを書く問題は、スマホでは解けないので始めない。いまの作品・いまのレッスンはそのまま
        const pending = findChallenge(pendingChallengeId);
        if (pending && pending.challenge.answerProblem && isTooSmallForAnswers()) {
            onTellLargerScreen();
            onCancelStart();
            return;
        }
        // 計測と制御のコースは通常モード専用（#3094）。Studuino モードのままなら、先に通常モードへもどすよう促す。
        // もどせばここをもう一度通って始まり、やめれば確かめのダイアログ（containers/studuino-lesson-guard.jsx）が
        // 始めるのを取り消す
        const studuinoGuard = startChallengeGuard({ studuinoMode, challengeId: pendingChallengeId });
        if (studuinoGuard) {
            onOpenStuduinoLessonGuard(studuinoGuard);
            return;
        }
        startedForRef.current = pendingChallengeId;
        const lessonProject = lessonProjectRef.current;
        const needsConfirm = startNeedsReplaceConfirm({
            projectChanged,
            lessonStage: lessonProject ? lessonProject.stage : null,
            stage: vm && vm.runtime && vm.runtime.getTargetForStage ? vm.runtime.getTargetForStage() : null,
            restartsCurrent:
                openedChallengeId === pendingChallengeId ||
                Boolean(lessonProject && lessonProject.challengeId === pendingChallengeId),
        });
        // 日本語モードのままだと、パレットが日本語で書けるブロックに絞られたうえにチャレンジの
        // 絞り込みが重なり、チャレンジで使うブロックが出てこない（#1735）。レッスンに入ると決まって
        // から（作品の置きかえを断ったときは変えない）、ふりがなモードに戻す
        const start = () => {
            if (startRef.current.dnclMode) startRef.current.onExitDnclMode();
            newProjectRequestsRef.current += 1;
            startRef.current.onRequestNewProject();
        };
        // どの始め方（レッスン表・「次へ」・おすすめなど）も、ここを通る
        const leavesPractice =
            timedLessonRef.current !== null && (!pending || pending.lesson.id !== timedLessonRef.current);
        const startAfterSaving = () => {
            // 変更があるのに聞かないのは、前のチャレンジの作品だけ。ファイルにつながっていれば、残った変更を保存してから
            // 移る（中身を取るあいだだけ待つ・#5854）
            const saving = projectChanged ? saveBeforeReplace(vm) : null;
            if (!saving) {
                start();
                return;
            }
            savingBeforeStartRef.current = saving;
            saving.then(() => {
                if (savingBeforeStartRef.current !== saving) return;
                savingBeforeStartRef.current = null;
                start();
            });
        };
        const questions = [leavesPractice && leavePracticeMessages, needsConfirm && replaceMessages].filter(Boolean);
        const proceed = () => {
            if (questions.length === 0) {
                if (needsConfirm) start();
                else startAfterSaving();
                return;
            }
            const question = askConfirm(questions.shift());
            replaceQuestionRef.current = question;
            question.then((agreed) => {
                if (replaceQuestionRef.current !== question) return;
                replaceQuestionRef.current = null;
                if (agreed) proceed();
                else startRef.current.onCancelStart();
            });
        };
        proceed();
    }, [
        pendingChallengeId,
        isShowingProject,
        projectChanged,
        openedChallengeId,
        studuinoMode,
        vm,
        onCancelStart,
        onOpenStuduinoLessonGuard,
        onTellLargerScreen,
    ]);

    // 2. 新しい作品ができたら setup を適用してレッスンモードに入る（titled-hoc と同じ
    //    「作成中 → 表示中」の遷移で検出する）
    // いま作っている作品を作り始めたときに、新しい作品を何回頼んでいたか。できたときにそれより多く頼んでいたら、
    // その作品は頼むより前に作り始めていたもの（`?lesson=` で起動したときの、起動時の作品）なので setup を当てない。
    // 当てると、頼んだ作品ができたときに project-fetcher-hoc がタブをコードタブに戻し、setup のタブが消える（#3611）
    const requestsAtCreatingRef = useRef(0);
    const pendingRef = useRef(pendingChallengeId);
    pendingRef.current = pendingChallengeId;
    // setup のプログラムの変換に使う（effect をこれらの変化で走らせ直さないよう ref で持つ）
    const convertRef = useRef({ intl, rubyVersion });
    convertRef.current = { intl, rubyVersion };
    // 役を決めるのに使う（#2062。effect をこれらの変化で走らせ直さないよう ref で持つ）
    const roleInputRef = useRef({ mySeat, pendingRole, pendingRoleSource, rolePair });
    roleInputRef.current = { mySeat, pendingRole, pendingRoleSource, rolePair };
    useEffect(() => {
        if (!wasCreatingRef.current && isAnyCreatingNewState) {
            requestsAtCreatingRef.current = newProjectRequestsRef.current;
        }
        const finished = wasCreatingRef.current && !isAnyCreatingNewState && isShowingWithoutId;
        wasCreatingRef.current = isAnyCreatingNewState;
        if (!finished || pendingChallengeId === null) return;
        if (newProjectRequestsRef.current > requestsAtCreatingRef.current) return;
        const found = findChallenge(pendingChallengeId);
        if (!found) return;
        const challengeId = pendingChallengeId;
        // 役のあるチャレンジは、始める前に役を決める（最初から入るプログラムも役で入れかわる・#2062）。役を選び
        // なおして始めなおすときはその役、ほかは前回の役・出席番号のペア・シマラビの役の順（lesson-role.js）。
        // つながっているメッシュはチャレンジを始めなおしても切れないので、前のチャレンジのペアがわかる
        let roleInfo = null;
        if (found.challenge.roles) {
            const input = roleInputRef.current;
            const groupSeats = connectedGroupSeats(vm);
            roleInfo = input.pendingRole
                ? {
                      role: input.pendingRole,
                      source: input.pendingRoleSource || ROLE_SOURCES.CHOSEN,
                      pair: pairKeyOf(groupSeats) || input.rolePair,
                  }
                : resolveChallengeRole({ remembered: loadRememberedRole(), mySeat: input.mySeat, groupSeats });
        }
        const challenge = challengeForRole(found.challenge, roleInfo ? roleInfo.role : null);
        const setup = setupForChallenge(found.course, challenge);
        const { intl: convertIntl, rubyVersion: currentVersion } = convertRef.current;
        // setup で Ruby のバージョンを決めるチャレンジは、その版で答えを変換する
        const version = normalizeRubyVersion(setup.rubyVersion) || currentVersion;
        // 準備のあいだに、ほかのチャレンジ・ほかの作品に変わったら止める（作品が差しかわるとステージも変わる）
        const stageOf = () =>
            vm && vm.runtime && vm.runtime.getTargetForStage ? vm.runtime.getTargetForStage() : null;
        const startStage = stageOf();
        const isCurrent = () => pendingRef.current === challengeId && stageOf() === startStage;
        applySetup(setup, dispatch, vm)
            .catch((err) => {
                // setup が失敗してもチャレンジは開く（拡張機能などは手で足せる）
                // eslint-disable-next-line no-console
                console.warn('[lesson-mode] setup failed:', err);
            })
            // 拡張機能を読み込んだあとで、ネコの置きかえと前の段の答えを入れる（lib/lessons/challenge-start.js）
            .then(() =>
                applyChallengeStart(vm, setup, {
                    locale: convertIntl.locale,
                    toBlocks: (target, code) => targetCodeToBlocks(vm, target, code, convertIntl, { version }),
                    isCurrent,
                }),
            )
            .then((changed) => {
                if (!changed) return;
                // Ruby タブは編集中のスプライトが変わったときにしかプログラムを作り直さないので、入れた答えを出し直す
                if (vm.editingTarget) dispatch(updateRubyCodeTarget(vm.editingTarget, version));
                // 準備で変えたのは生徒の変更ではない。「変更あり」のままだと、チャレンジを選び直すだけで
                // 「作品を置きかえますか」の確認やページを離れるときの確認が出てしまう
                dispatch(setProjectUnchanged());
            })
            .catch((err) => {
                // eslint-disable-next-line no-console
                console.warn('[lesson-mode] the start of the challenge failed:', err);
            })
            .then(() => {
                // 途中で取り消された・別のチャレンジに変わったときは開かない
                if (pendingRef.current !== challengeId) return;
                // この作品はレッスンの作品（次のチャレンジへ移るときに置きかえの確認を出さない・#3350）。準備のあいだに
                // ほかの作品に差しかわったときは、その作品をレッスンの作品として覚えない
                const stage = stageOf();
                lessonProjectRef.current = stage === startStage ? { stage, challengeId } : null;
                onOpenChallenge(challengeId, roleInfo);
            });
    }, [isAnyCreatingNewState, isShowingWithoutId, pendingChallengeId, dispatch, onOpenChallenge, vm]);

    // レッスン表（別の画面）ができるまでの入口。Playwright / Selenium からも呼ぶ
    useEffect(() => {
        if (typeof window === 'undefined') return () => {};
        window.smalruby = window.smalruby || {};
        window.smalruby.startChallenge = onStartChallenge;
        return () => {
            if (window.smalruby) delete window.smalruby.startChallenge;
        };
    }, [onStartChallenge]);

    // 課題バー（画面の幅いっぱい）が出る・消えると、ステージの列がその高さの分だけ上下に動く。
    // ステージ（containers/stage.jsx）は canvas の位置を window の resize / scroll でしか測り直さない
    // ので、知らせないとマウスの位置が課題バーの高さの分ずれて、ネコにマウスを重ねても
    // 「さわった」にならない（#1581）。ブロックの作業場所も高さが変わるので同じく resize で知らせる
    const taskBarVisible = Boolean(current);

    // 通し練習で時間を計っているあいだは、作品の保存と提出を止める。この部品は、レッスンのあいだいつも描かれている
    useLayoutEffect(() => {
        if (!isTimed) return () => {};
        setSaveStopped(true);
        return () => {
            setSaveStopped(false);
            dispatch(closeAlertsWithId(LESSON_SAVE_STOPPED_ALERT_ID));
        };
    }, [dispatch, isTimed]);
    // 課題バーの 1 行。通し練習では、いますること（解き方を選ぶ・いまの問・結果を見る）にする
    const barChallenge = useMemo(() => {
        const challenge = current ? current.challenge : null;
        const tasks = {
            [PRACTICE_MODES.CHOOSE]: answerMessage('practice.startTask'),
            [PRACTICE_MODES.TIMED]: challenge && challenge.name,
            [PRACTICE_MODES.RESULT]: answerMessage('practice.resultTask'),
        };
        return tasks[practiceMode] ? { ...challenge, task: tasks[practiceMode] } : challenge;
    }, [current, practiceMode]);
    const taskBarVisibleRef = useRef(taskBarVisible);
    useEffect(() => {
        if (taskBarVisibleRef.current === taskBarVisible) return;
        taskBarVisibleRef.current = taskBarVisible;
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('resize'));
    }, [taskBarVisible]);

    // 役を選びなおす（課題バーの役のボタン）。役を変えたら、その役のプログラムでチャレンジを始めなおす（変更があれば、
    // 作品を新しくするときの確認が出る。メッシュはつながったまま。ヒントのページはそのまま）。先に作った変数の名前と、
    // 入れかわった練習相手の変数の名前がぶつからないように、最初のプログラムが無いチャレンジ（3-3・4-1）も始めなおす。
    // 同じ役のまま決め方だけ変わるとき（出席番号でつながった）は、始めなおさない。生徒が選んだ役だけを端末に覚える
    // （次の役のあるチャレンジで「前回は…」と最初に選んでおく。reducer は端末に触らない）
    const currentId = current ? current.challenge.id : null;
    const changeRole = useCallback(
        (next, { roleSource = ROLE_SOURCES.CHOSEN, rolePair: pair } = {}) => {
            const found = currentId ? findChallenge(currentId) : null;
            if (!found || !found.challenge.roles) return;
            if (roleSource === ROLE_SOURCES.CHOSEN) {
                saveRememberedRole({ role: next, pair: pairKeyOf(connectedGroupSeats(vm)) || rolePair });
            }
            if (roleChangeRestarts(found.challenge) && next !== (role && role.role)) {
                onStartChallenge(currentId, { fromAssignment, fromReview, role: next, roleSource });
            } else {
                onSetRole(next, { roleSource, rolePair: pair });
            }
        },
        [currentId, fromAssignment, fromReview, onSetRole, onStartChallenge, role, rolePair, vm],
    );
    const handleChooseRole = useCallback((next) => changeRole(next), [changeRole]);

    // チャレンジの途中で出席番号のペアにつながったら、まだこのチャレンジで役を選んでいなければ、チャレンジを開くときと
    // 同じ決め方（resolveChallengeRole）で役を決めなおす（小さい人がシマラビの役・先生の判断 p3）。同じペアで前に
    // 選んだ役を覚えていれば、出席番号の役で上書きしない。作品を変えたあとに始めなおすことはしない（作ったものを消さない）
    const seatInputRef = useRef({ changeRole, mySeat, projectChanged, role });
    seatInputRef.current = { changeRole, mySeat, projectChanged, role };
    const roleChallengeOpen = Boolean(current && current.challenge.roles);
    useEffect(() => {
        if (!roleChallengeOpen || !vm || !vm.runtime || typeof vm.runtime.on !== 'function') return () => {};
        const onConnected = () => {
            const { changeRole: change, mySeat: seat, projectChanged: changed, role: now } = seatInputRef.current;
            if (!now || now.source === ROLE_SOURCES.CHOSEN || now.source === ROLE_SOURCES.SEAT) return;
            const groupSeats = connectedGroupSeats(vm);
            const resolved = resolveChallengeRole({ remembered: loadRememberedRole(), mySeat: seat, groupSeats });
            // 出席番号のペアでない・同じペアで選んだ役を覚えている（REMEMBERED）ときは、いまの役のまま
            if (resolved.source !== ROLE_SOURCES.SEAT) return;
            if (resolved.role !== now.role && changed) return;
            change(resolved.role, { roleSource: ROLE_SOURCES.SEAT, rolePair: resolved.pair });
        };
        vm.runtime.on('PERIPHERAL_CONNECTED', onConnected);
        return () => vm.runtime.removeListener('PERIPHERAL_CONNECTED', onConnected);
    }, [roleChallengeOpen, vm]);

    // つながっているときは「メッシュにつなごう」、つながっていないときは「役を決めよう」のヒントを飛ばす
    // （lib/lessons/hint-pages.js）。つながっているかは reducer が見るので、変わるたびに知らせる
    const { connected: meshConnected } = useMeshV2Presence(vm);
    useEffect(() => {
        onSetMeshConnected(meshConnected);
    }, [meshConnected, onSetMeshConnected]);

    // 画面の部分の名前の札（#2133）。`showPartNames` のレッスンはチャレンジを開いたときから出しっぱなしにし、
    // ほかは課題バーの「ガイド」で数秒だけ出す（どこかを押す・Esc でも消える）。チャレンジが変わったら、
    // そのレッスンの決まりにもどす。出しっぱなしのレッスンで消したあと「ガイド」を押すと、また出しっぱなしにする
    // 「どこでしょう？」のクイズ（#2134）のチャレンジでは、名前の札を出さない（答えが見えてしまう）。「ガイド」のボタンも出さない
    const partQuiz = current ? current.challenge.partQuiz : null;
    // 答えを書く問題（#5620）は、右の列がレッスンの欄になる（containers/lesson-answer.jsx）ので、同じく出さない
    const answerProblem = current ? current.challenge.answerProblem : null;
    // 途中で画面が小さくなったとき（窓を縮める・大きくズームする）。答える欄が見えなくなるので、わけと直し方を
    // 知らせる（もうパソコンかタブレットで開いているので、始めるときとは別の文）。レッスンと書いた答えはそのままで、もどすと続きから解ける
    const isTooSmall = useIsTooSmallForAnswers() && Boolean(answerProblem);
    useEffect(() => {
        if (isTooSmall) onTellScreenShrunk();
    }, [isTooSmall, onTellScreenShrunk]);
    const hidesPartNames = Boolean(partQuiz || answerProblem);
    const lessonShowsPartNames = Boolean(current && current.lesson.showPartNames && !hidesPartNames);
    const [partNames, setPartNames] = useState({ visible: lessonShowsPartNames, timed: false });
    useEffect(() => {
        setPartNames({ visible: lessonShowsPartNames, timed: false });
    }, [currentId, lessonShowsPartNames]);
    const handleTogglePartNames = useCallback(() => {
        setPartNames((prev) =>
            prev.visible ? { visible: false, timed: false } : { visible: true, timed: !lessonShowsPartNames },
        );
    }, [lessonShowsPartNames]);
    const handleClosePartNames = useCallback(() => setPartNames({ visible: false, timed: false }), []);
    const handleSolvePartQuiz = useCallback(
        (index) => {
            if (currentId) onSolvePartQuiz(currentId, index);
        },
        [currentId, onSolvePartQuiz],
    );
    const handleMissPartQuiz = useCallback(() => {
        if (currentId) onMissPartQuiz(currentId);
    }, [currentId, onMissPartQuiz]);
    // 行を聞く問い（Ruby のコースの「読む」段）は、チャレンジの `code` を入れたスプライト（ネコ）のプログラムの行を聞く。
    // ほかのスプライト（ネズミ）を選んでいると、ルビータブにそのプログラムが出て、行の番号だけでは答え合わせできない。
    // 問いのあいだはクイズの受け皿でスプライトを選び直せないので、答えのスプライトを編集中にもどす（#3316）
    // 答えのスプライトは始め方と同じ setup（コースの setup を合わせたもの・setupForChallenge）で決める。
    // ほかのチャレンジを準備しているあいだ（pendingChallengeId）は、作品が差しかわる途中なので切りかえない（準備の
    // 最後に、始め方が code を入れたスプライトを編集中にする）
    const asksRubyLine = Boolean(
        partQuiz &&
        partQuizSolved < partQuiz.questions.length &&
        isRubyLineQuestion(partQuiz.questions[partQuizSolved]),
    );
    const answerSprite = asksRubyLine
        ? partQuizAnswerSprite(vm, setupForChallenge(current.course, current.challenge))
        : null;
    const answerSpriteId = answerSprite ? answerSprite.id : null;
    const editingAnswerSprite = !answerSpriteId || editingTargetId === answerSpriteId;
    const preparingChallenge = Boolean(pendingChallengeId);
    useEffect(() => {
        if (editingAnswerSprite || preparingChallenge || !vm || typeof vm.setEditingTarget !== 'function') return;
        vm.setEditingTarget(answerSpriteId);
    }, [answerSpriteId, editingAnswerSprite, preparingChallenge, vm]);

    // 「先にじゅんびチェックをする？」（#2299）: じゅんびチェックのあるコースのレッスン 1 の最初のチャレンジを、はじめて
    // 開いたときに 1 回だけ聞く（lib/lessons/readiness.js の readinessOffer）。聞いたらすぐ覚える（閉じずにページを
    // 離れても、もう聞かない）。出しているあいだはこの部品の state に持つ（覚えると readinessOffer が null になるため）
    const [offer, setOffer] = useState(null);
    const offerInputRef = useRef({ readiness, fromAssignment });
    offerInputRef.current = { readiness, fromAssignment };
    useEffect(() => {
        if (!currentId) {
            setOffer(null);
            return;
        }
        const input = offerInputRef.current;
        const next = input.readiness
            ? readinessOffer({
                  challengeId: currentId,
                  readiness: input.readiness,
                  fromAssignment: input.fromAssignment,
              })
            : null;
        setOffer(next);
        if (next) onMarkReadinessOffered(next.courseId);
    }, [currentId, onMarkReadinessOffered]);
    // 課題から開いた 1-1 で聞いたときは、じゅんびチェックを課題の「おさらい」として開く（課題に入っていれば課題から・#2300）
    const handleOfferYes = useCallback(() => {
        if (!offer) return;
        setOffer(null);
        onStartChallenge(
            offer.checkChallengeId,
            challengeOpenContext(assignmentLesson, offer.checkChallengeId, fromAssignment || fromReview),
        );
    }, [assignmentLesson, fromAssignment, fromReview, offer, onStartChallenge]);
    const handleOfferSkip = useCallback(() => setOffer(null), []);
    // 答えないまま課題ができたら、問いを閉じる（「このまま始める」と同じ）。帯に重なって「次のチャレンジへ」を押せなくなるため
    useEffect(() => {
        if (toastVisible) setOffer(null);
    }, [toastVisible]);
    const offerCount = offer ? findChallenge(offer.checkChallengeId).challenge.readinessCheck.questions.length : 0;

    const handleHint = useCallback(() => {
        if (hint && hint.visible) onHideHint();
        else onShowHint();
    }, [hint, onHideHint, onShowHint]);

    // 手が止まったら「ヒント」を光らせる（#2129 の Q5）。プログラムもステージも 2 分変わらなければ、課題バーの
    // 「ヒント」（小さくした札があれば札も）をゆっくり光らせ、「ヒントを見てみよう」と出す。何か操作したら止める。
    // ヒントを読んでいるあいだ・「できた！」のあいだは光らせない。ページを変える・小さくするとそこから数え直す
    const hintNudge = useIdleNudge({
        vm,
        enabled: Boolean(current),
        hintAvailable: Boolean(hint && hint.count > 0),
        hintVisible: Boolean(hint && hint.visible),
        blocked: Boolean(toastVisible),
        // 答えを書く問題では、書くことが操作（VM は変わらない）なので、書くたびに数え直す
        resetKey: hint ? `${currentId}|${hint.stepIndex}|${hint.minimized ? 'small' : ''}|${answerText}` : '',
    });

    // タップで全文を開くときは、吹き出しと「できた！」に重ねない。クイズのある「できた！」は閉じずに
    // 全文のあいだだけ隠し、全文を閉じたら出し直す（閉じるとクイズにもどれないため・#1639）
    const quizToast = Boolean(toastVisible && current && current.challenge.quiz);
    const handleOpenFullText = useCallback(() => {
        if (hint && hint.visible) onHideHint();
        if (quizToast) onHideCompleted();
        else if (toastVisible) onDismissCompleted();
    }, [hint, onHideHint, quizToast, toastVisible, onHideCompleted, onDismissCompleted]);
    const handleCloseFullText = useCallback(() => {
        if (completedHidden) onShowCompleted();
    }, [completedHidden, onShowCompleted]);

    // ［どこがまだ？］を開く（#5858）。課題の文に重ならないよう、ヒントは小さくする（ページはそのまま）
    const handleOpenNotYet = useCallback(
        (partIndex) => {
            handleOpenFullText();
            sendLessonEvent(LESSON_EVENTS.NOT_YET_VIEW, current, {
                fromAssignment,
                // 印の付いた言葉の番号（1 から）
                ...(partIndex === null ? {} : { page: partIndex + 1 }),
                teacherLoggedIn,
            });
        },
        [current, fromAssignment, handleOpenFullText, teacherLoggedIn],
    );

    // 通し練習で時間を計っているあいだと結果は、レッスン表を見るだけなら続ける。ほかのレッスンを始めたら、そこでおわる
    const keeps = useMemo(() => {
        const { TIMED, RESULT, REVIEW } = PRACTICE_MODES;
        return [TIMED, RESULT, REVIEW].includes(practiceMode) ? { keepsLesson: true } : {};
    }, [practiceMode]);

    // 課題バーのボタンの GA 計測（どのチャレンジで押したか。lib/lessons/lesson-analytics.js）
    // 課題のチャレンジからは、レッスン表を課題のチャレンジだけで開き直す（#1599）
    // 「おさらい」のチャレンジからも課題のチャレンジだけで開き直す（おさらいの前にやっていた課題のチャレンジの次から）
    const handleQuit = useCallback(() => {
        sendLessonEvent(LESSON_EVENTS.OTHER_CHALLENGE, current, { fromAssignment, teacherLoggedIn });
        if (fromAssignment) onCloseLesson({ ...keeps, assignmentOnly: true, afterId: current.challenge.id });
        else if (fromReview) onCloseLesson({ ...keeps, assignmentOnly: true, afterId: lastAssignmentChallengeId });
        else onCloseLesson(keeps);
    }, [current, fromAssignment, fromReview, keeps, lastAssignmentChallengeId, onCloseLesson, teacherLoggedIn]);

    // 「課題にもどる」（おさらいのチャレンジの中・#2300）: おさらいの前にやっていた課題のチャレンジがまだできていなければ、
    // それを開きなおす。ほかは課題だけのレッスン表を開く
    const handleBackToAssignment = useCallback(() => {
        const target = reviewReturnTarget(assignmentLesson, progress, lastAssignmentChallengeId);
        if (target.challengeId) onStartChallenge(target.challengeId, { fromAssignment: true });
        else onCloseLesson({ ...keeps, assignmentOnly: true, afterId: target.libraryAfterId });
    }, [assignmentLesson, keeps, lastAssignmentChallengeId, onCloseLesson, onStartChallenge, progress]);

    const endLesson = useCallback(
        (options) => {
            sendLessonEvent(LESSON_EVENTS.LESSON_END, current, { fromAssignment, teacherLoggedIn });
            // レッスンをおえたあとの作品は、レッスンの外の作品として扱う（チャレンジを始めるときに確認する・#3350）
            lessonProjectRef.current = null;
            onEndLesson(options);
        },
        [current, fromAssignment, onEndLesson, teacherLoggedIn],
    );
    const handleEnd = useCallback(() => {
        if (timedLessonRef.current === null) {
            endLesson();
            return;
        }
        askConfirm(leavePracticeMessages).then((agreed) => {
            if (agreed && timedLessonRef.current !== null) endLesson({ quitsPractice: true });
        });
    }, [endLesson]);

    if (!current) return null;
    // 課題のチャレンジの中では、課題バーの同じ行に小さな課題の帯（丸と「あと n つ」）を出す（高さは変えない）
    const assignmentStatus = isAssignmentChallenge(assignmentLesson, current.challenge.id)
        ? assignmentProgress(assignmentLesson, progress)
        : null;
    // 課題の「おさらい（課題の外）」のチャレンジの中では、課題の数に入らないことと「課題にもどる」を出す（#2300）
    const reviewing = Boolean(fromReview && assignmentLesson && !assignmentStatus);
    let assignmentBand = null;
    if (assignmentStatus) assignmentBand = <LessonAssignmentBand status={assignmentStatus} variant="compact" />;
    else if (reviewing) assignmentBand = <AssignmentReviewBand onBack={handleBackToAssignment} />;
    // ヒントの吹き出し（containers/lesson-hint.jsx）は document.body に portal で出るので、
    // ここに置いても本体のレイアウトには影響しない
    return (
        <>
            <LessonTaskBar
                activityDiagram={activityDiagram}
                assignmentBand={assignmentBand}
                challenge={barChallenge}
                challengeCount={current.lesson.challenges.length}
                hintAvailable={Boolean(hint && hint.count > 0)}
                hintNudge={hintNudge}
                hintVisible={Boolean(hint && hint.visible)}
                menuOpen={menuOpen}
                onEnd={handleEnd}
                onCloseFullText={handleCloseFullText}
                onChooseRole={handleChooseRole}
                // 答えを書く問題のうち、ヒントの無いもの（表・回数）では、押せないボタンを出さない
                onHint={answerProblem && !(hint && hint.count > 0) ? null : handleHint}
                onOpenFullText={handleOpenFullText}
                notYetDone={notYetOffered ? taskPartsDone : null}
                onOpenNotYet={handleOpenNotYet}
                onQuit={handleQuit}
                onTogglePartNames={hidesPartNames ? null : handleTogglePartNames}
                partNamesVisible={partNames.visible && !hidesPartNames}
                overQuiz={Boolean(partQuiz)}
                role={role}
                toastVisible={toastVisible}
            />
            {/* 小さくしたヒントの札も、手が止まったら光らせる */}
            <LessonHint nudge={hintNudge} />
            {/* 手が止まったときの「ヒントを見てみよう」（これも document.body への portal） */}
            <LessonHintNudge visible={hintNudge} />
            {/* 画面の部分の名前の札（これも document.body への portal） */}
            {partNames.visible && !hidesPartNames && (
                <LessonPartNames onClose={handleClosePartNames} timed={partNames.timed} />
            )}
            {/* 「どこでしょう？」のクイズ（これも document.body への portal。クイズのあいだ画面のクリックを受ける） */}
            {partQuiz && (
                <LessonPartQuiz
                    key={currentId}
                    editingAnswerSprite={editingAnswerSprite}
                    questions={partQuiz.questions}
                    solved={partQuizSolved}
                    onMiss={handleMissPartQuiz}
                    onSolve={handleSolvePartQuiz}
                />
            )}
            {/* じゅんびチェックの問い（チャレンジに readinessCheck があるときだけ。これも document.body への portal） */}
            {current.challenge.readinessCheck && <LessonReadinessCheck />}
            {/* 「先にじゅんびチェックをする？」（これも document.body への portal） */}
            {offer && <LessonReadinessOffer count={offerCount} onSkip={handleOfferSkip} onYes={handleOfferYes} />}
            {/* メッシュの練習相手（チャレンジに partner があるときだけ。これも document.body への portal） */}
            <LessonPracticePartner />
        </>
    );
};

LessonMode.propTypes = {
    // 答えを書く問題で、いま書いてある答え（変わったことを知るためだけに使う）
    answerText: PropTypes.string,
    // 参加している課題のレッスンの設定（assignment-progress.js）。無ければ null
    assignmentLesson: PropTypes.shape({
        challengeIds: PropTypes.arrayOf(PropTypes.string).isRequired,
    }),
    current: PropTypes.shape({
        course: PropTypes.object.isRequired,
        lesson: PropTypes.object.isRequired,
        challenge: PropTypes.object.isRequired,
    }),
    dispatch: PropTypes.func.isRequired,
    dnclMode: PropTypes.bool,
    // 編集中のスプライトの id（reducers/targets.js）。行を聞く問いの答えのスプライトかを見る（#3316）
    editingTargetId: PropTypes.string,
    // クラスの課題から開いたか（GA の計測で送る）
    fromAssignment: PropTypes.bool,
    // 課題の「おさらい（課題の外）」として開いたか（課題バーに「おさらい中」と「課題にもどる」・#2300）
    fromReview: PropTypes.bool,
    hint: PropTypes.shape({
        visible: PropTypes.bool.isRequired,
        minimized: PropTypes.bool,
        index: PropTypes.number.isRequired,
        stepIndex: PropTypes.number,
        count: PropTypes.number.isRequired,
        step: PropTypes.object,
    }),
    isAnyCreatingNewState: PropTypes.bool.isRequired,
    isShowingProject: PropTypes.bool.isRequired,
    isShowingWithoutId: PropTypes.bool.isRequired,
    // 最後に課題から開いた課題のチャレンジ id（「課題にもどる」の行き先）
    lastAssignmentChallengeId: PropTypes.string,
    menuOpen: PropTypes.bool,
    onCancelStart: PropTypes.func.isRequired,
    onCloseLesson: PropTypes.func.isRequired,
    onDismissCompleted: PropTypes.func.isRequired,
    // クイズのある「できた！」を、全文のあいだだけ隠す・出し直す（#1639）
    onHideCompleted: PropTypes.func.isRequired,
    onShowCompleted: PropTypes.func.isRequired,
    // 「できた！」をいっとき隠しているか（reducers/lesson-mode.js の completedHidden）
    completedHidden: PropTypes.bool,
    onEndLesson: PropTypes.func.isRequired,
    onExitDnclMode: PropTypes.func.isRequired,
    onHideHint: PropTypes.func.isRequired,
    // 「先にじゅんびチェックをする？」を聞いたことを覚える（コース id）
    onMarkReadinessOffered: PropTypes.func.isRequired,
    // 「どこでしょう？」のクイズでまちがえた（1 回もまちがえずに答えたら、レッスンを飛ばせる）
    onMissPartQuiz: PropTypes.func.isRequired,
    onOpenChallenge: PropTypes.func.isRequired,
    // 計測と制御のコースを Studuino モードのまま始めようとしたときの確かめを開く（#3094）
    onOpenStuduinoLessonGuard: PropTypes.func.isRequired,
    // メッシュにつながった・切れたことを知らせる（ヒントの要らないページを飛ばす）
    onSetMeshConnected: PropTypes.func.isRequired,
    // いまのチャレンジの役を選びなおす（始めなおさない役の変更・#2062）
    onSetRole: PropTypes.func.isRequired,
    onRequestNewProject: PropTypes.func.isRequired,
    onShowHint: PropTypes.func.isRequired,
    // 「どこでしょう？」のクイズの問いに正しく答えた（#2134）
    onSolvePartQuiz: PropTypes.func.isRequired,
    onStartChallenge: PropTypes.func.isRequired,
    // 答えを書く問題は、パソコンかタブレットで開くよう知らせる
    onTellLargerScreen: PropTypes.func.isRequired,
    // 答えを書く問題の途中で画面が小さくなったので、もどすよう知らせる
    onTellScreenShrunk: PropTypes.func.isRequired,
    // 「どこでしょう？」のクイズで正しく答えた数（reducers/lesson-mode.js の partQuizSolved）
    partQuizSolved: PropTypes.number,
    pendingChallengeId: PropTypes.string,
    // 役を選びなおして始めなおすときの役と、どう決めたか（#2062）
    pendingRole: PropTypes.string,
    pendingRoleSource: PropTypes.string,
    // クラスでの自分の出席番号（クラスの外・先生は null。出席番号のペアで役を決める）
    mySeat: PropTypes.number,
    // 動かしたのに「できた！」が出なかったか（課題バーに［どこがまだ？］を出す）と、課題の文の言葉ごとの「できた」
    notYetOffered: PropTypes.bool,
    taskPartsDone: PropTypes.arrayOf(PropTypes.bool),
    // いまのチャレンジの役（役のあるチャレンジだけ）と、出席番号のペアの印
    role: PropTypes.shape({ role: PropTypes.string.isRequired, source: PropTypes.string }),
    rolePair: PropTypes.string,
    // 通し練習の形（reducers/lesson-practice.js の PRACTICE_MODES）。ほかでは null
    practiceMode: PropTypes.string,
    // lesson-progress.js の記録（課題の帯の数）
    progress: PropTypes.shape({ challenges: PropTypes.object.isRequired }),
    projectChanged: PropTypes.bool.isRequired,
    // じゅんびチェックの記録（lib/lessons/readiness.js）
    readiness: PropTypes.shape({ courses: PropTypes.object, offered: PropTypes.object }),
    rubyVersion: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    // 対応していないブロックの名前を図に書くときの Msg（reducers/block-display）
    scratchBlocks: PropTypes.object,
    studuinoMode: PropTypes.bool,
    // 先生（クラス管理にログイン中）か（GA に送らない）
    teacherLoggedIn: PropTypes.bool,
    toastVisible: PropTypes.bool,
    vm: PropTypes.object,
};

// クラスでの自分の出席番号（生徒だけ）
const seatOf = (classroom) => {
    const seat = computeBoundSeat(classroom);
    return seat && !seat.teacher && Number.isInteger(seat.seat) ? seat.seat : null;
};

const mapStateToProps = (state) => {
    const { loadingState } = state.scratchGui.projectState;
    const written = (state.scratchGui.answerProblem || {})[state.scratchGui.lessonMode.challengeId];
    return {
        answerText: written ? JSON.stringify(written.values) : '',
        assignmentLesson: selectStudentLesson(state),
        current: getCurrentChallenge(state),
        dnclMode: state.scratchGui.dnclMode.dnclMode,
        editingTargetId: state.scratchGui.targets.editingTarget || null,
        fromAssignment: Boolean(state.scratchGui.lessonMode.fromAssignment),
        fromReview: Boolean(state.scratchGui.lessonMode.fromReview),
        lastAssignmentChallengeId: state.scratchGui.lessonMode.lastAssignmentChallengeId || null,
        // 先生（クラス管理にログイン中）のときは GA に送らない
        teacherLoggedIn: Boolean(state.scratchGui.classroom && state.scratchGui.classroom.teacherLoggedIn),
        hint: getCurrentHint(state),
        isAnyCreatingNewState: getIsAnyCreatingNewState(loadingState),
        isShowingProject: getIsShowingProject(loadingState),
        isShowingWithoutId: getIsShowingWithoutId(loadingState),
        // メニューバーのメニューがどれか開いているか（課題バーのホバーの全文がメニューに重ならないように）
        menuOpen: Object.values(state.scratchGui.menus).some(Boolean),
        partQuizSolved: state.scratchGui.lessonMode.partQuizSolved || 0,
        pendingChallengeId: state.scratchGui.lessonMode.pendingChallengeId,
        practiceMode: (getPractice(state) || {}).mode || null,
        pendingRole: state.scratchGui.lessonMode.pendingRole || null,
        pendingRoleSource: state.scratchGui.lessonMode.pendingRoleSource || null,
        mySeat: seatOf(state.scratchGui.classroom),
        notYetOffered: Boolean(state.scratchGui.lessonMode.notYetOffered),
        taskPartsDone: state.scratchGui.lessonMode.taskPartsDone || null,
        role: getCurrentRole(state),
        rolePair: state.scratchGui.lessonMode.rolePair || null,
        progress: state.scratchGui.lessonMode.progress,
        projectChanged: state.scratchGui.projectChanged,
        readiness: state.scratchGui.lessonMode.readiness || null,
        rubyVersion: state.scratchGui.settings.rubyVersion,
        scratchBlocks: state.scratchGui.blockDisplay.scratchBlocks,
        studuinoMode: isStuduinoMode(state),
        // lesson-goal-watcher.jsx が「できた！」の toast を出す条件と同じ（いっとき隠しているあいだは出ていない）
        toastVisible:
            state.scratchGui.lessonMode.challengeId !== null &&
            state.scratchGui.lessonMode.justCompletedId === state.scratchGui.lessonMode.challengeId &&
            !state.scratchGui.lessonMode.completedHidden,
        completedHidden: Boolean(state.scratchGui.lessonMode.completedHidden),
        vm: state.scratchGui.vm,
    };
};

const mapDispatchToProps = (dispatch) => ({
    dispatch,
    onCancelStart: () => dispatch(cancelStartChallenge()),
    onCloseLesson: ({ assignmentOnly = false, afterId = null, keepsLesson = false } = {}) => {
        // 「ほかのチャレンジへ」: いまのチャレンジを終えてレッスン表を開く（次のチャレンジをすぐ選べるように）。
        // 課題のチャレンジ・おさらいのチャレンジからは、課題のチャレンジだけで開き、次の課題のチャレンジに「次はこれ！」
        if (!keepsLesson) dispatch(closeLesson());
        if (assignmentOnly) openAssignmentLessonsLibrary(dispatch, afterId);
        else dispatch(openLessonsLibrary());
    },
    onDismissCompleted: () => dispatch(dismissCompleted()),
    onHideCompleted: () => dispatch(hideCompleted()),
    onShowCompleted: () => dispatch(showCompleted()),
    // 「レッスンをおえる」: レッスンから出るだけ（レッスン表は開かない・確認は、通し練習で計っているあいだだけ）。作品はそのまま残り、
    // パレットは getLessonAllowedBlocks が null になって全部のブロックにもどる
    onEndLesson: (options) => dispatch(closeLesson(options)),
    // 日本語モードのバナーの「Rubyふりがなモードに戻す」と同じ（containers/gui.jsx）。ブロックはすぐ全部
    // 戻し、次に Ruby タブを開いたときに日本語の表示に戻さないよう ruby-tab に知らせる
    onExitDnclMode: () => {
        dispatch(setDnclMode(false));
        dispatch(requestExternalExitDnclMode());
    },
    onHideHint: () => dispatch(hideHint()),
    onMarkReadinessOffered: (courseId) => dispatch(markReadinessOffered(courseId)),
    onMissPartQuiz: (challengeId) => dispatch(missPartQuiz(challengeId)),
    onOpenChallenge: (challengeId, roleInfo) =>
        dispatch(
            openChallenge(
                challengeId,
                roleInfo ? { role: roleInfo.role, roleSource: roleInfo.source, rolePair: roleInfo.pair } : {},
            ),
        ),
    onOpenStuduinoLessonGuard: (guard) => dispatch(openStuduinoLessonGuard(guard)),
    onSetMeshConnected: (connected) => dispatch(setMeshConnected(connected)),
    onSetRole: (role, options) => dispatch(setLessonRole(role, options)),
    onRequestNewProject: () => {
        // メニューの「新規」と同じ: Google Drive のファイルとの結び付きも切る。
        // 開いていたチュートリアルのカードも閉じる（カードの allowedBlocks が
        // レッスンをやめた後のパレットに残らないように）
        dispatch(closeCards());
        dispatch(clearGoogleDriveFile());
        dispatch(requestNewProject(false));
    },
    onShowHint: () => dispatch(showHint()),
    onSolvePartQuiz: (challengeId, index) => dispatch(solvePartQuiz(challengeId, index)),
    onStartChallenge: (challengeId, options) => dispatch(startChallenge(challengeId, options)),
    onTellLargerScreen: () => showAlertWithTimeout(dispatch, LARGER_SCREEN_ALERT_ID),
    onTellScreenShrunk: () => showAlertWithTimeout(dispatch, SCREEN_SHRUNK_ALERT_ID),
});

export { LessonMode };
export default connect(mapStateToProps, mapDispatchToProps)(LessonMode);
