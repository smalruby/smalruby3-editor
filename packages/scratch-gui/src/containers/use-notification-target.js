/**
 * お知らせの行き先: 説明の青いボタンを出してよいか（無ければその理由）と、押したときに確かめて移ること。
 *
 * 無くなった課題の API は 401 を返すことがあり、ログイン切れに見える（#3860）。そのため、移る前に、課題とクラスは
 * 一覧で、みんなの課題の投稿は 1 件だけ読んで確かめる。確かめられないときはボタンを出しておき、押したら移る。
 */
import { useCallback, useRef, useState } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { pickShareSuggestionGroup } from '../lib/share-suggestion-group.js';
import { classroomTargetState, notificationTarget } from '../lib/teacher-notifications.js';

const GONE_STATES = ['notFound', 'archived', 'classArchived', 'postNotFound', 'postNotMine'];
/**
 * @param {string} state - 行き先の状態
 * @returns {boolean} 行き先が無い（青いボタンの代わりに理由を出す）
 */
const isTargetGone = (state) => GONE_STATES.includes(state);

const goNow = (action) => action();

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token
 * @param {Function} params.handleTeacher401 - 401 handler from auth hook
 * @param {Function} params.isCurrent - whether the teacher of this render is still logged in
 * @param {string} params.phase - current screen
 * @param {boolean} [params.visible] - whether class management is shown
 * @param {object} params.notifications - useTeacherNotifications
 * @param {object} params.classrooms - useTeacherClassrooms
 * @param {object} params.groups - useTeacherGroups
 * @param {object} params.shared - useSharedAssignments
 * @param {Function} params.openMine - opens「自分の投稿」of みんなの課題
 * @param {Function} params.showNoClass - says that the teacher has no class to show the screen in
 * @returns {object} `describe(notification)`・`check(notification)`・`go(notification, where, leave)`・`goingId`
 */
const useNotificationTarget = (params) => {
    // 確かめているあいだに描き直されるので、移るときはいつも最新のものを使う。
    const latestRef = useRef(params);
    latestRef.current = params;
    // お知らせの id → 確かめた結果。
    const [checked, setChecked] = useState({});
    const [goingId, setGoingId] = useState(null);

    const describe = (notification) => {
        const target = notificationTarget(notification);
        if (!target) return null;
        if (target.kind === 'guide' || (target.kind === 'post' && !target.sharedId))
            return { ...target, state: 'ok' };
        const known = checked[notification.notificationId];
        if (target.kind === 'post') return { ...target, state: known || 'checking' };
        if (isTargetGone(known)) return { ...target, state: known };
        const { classrooms, groups } = params;
        const live = classroomTargetState(target.classroomId, { ...classrooms, ...groups });
        return { ...target, state: live === 'unknown' ? known || 'checking' : live };
    };

    const readPost = async (sharedId) => {
        const { idToken, handleTeacher401 } = latestRef.current;
        try {
            const post = await classroomAPI.getSharedAssignment(idToken, sharedId);
            return post && post.isMine === false ? 'postNotMine' : 'ok';
        } catch (err) {
            if (err.status === 404) return 'postNotFound';
            if (err.status === 401) await handleTeacher401();
            return 'unknown';
        }
    };

    const readClassroom = async (classroomId, fresh) => {
        const { classrooms, groups } = latestRef.current;
        const live = classroomTargetState(classroomId, { ...classrooms, ...groups });
        if (!fresh && live !== 'unknown') return live;
        const [list, groupList] = await Promise.all([classrooms.readClassroomsQuietly(), groups.readGroups()]);
        // 読めなかったほうは、前に読めた一覧で決める。続けて移るときは、描き直される前に使うので、ここで覚える。
        const latest = latestRef.current;
        latestRef.current = {
            ...latest,
            classrooms: { ...latest.classrooms, ...(list ? { ...list, classroomsListed: true } : {}) },
            groups: { ...latest.groups, ...(groupList ? { groups: groupList, groupsKnown: true } : {}) },
        };
        return classroomTargetState(classroomId, { ...latestRef.current.classrooms, ...latestRef.current.groups });
    };

    /**
     * 行き先があるかを確かめる。
     * @param {object} notification - お知らせ
     * @param {boolean} [fresh] - 一覧を読んであっても、読み直して確かめる
     * @returns {Promise<string>} 行き先の状態
     */
    const check = async (notification, fresh = false) => {
        const target = notificationTarget(notification);
        if (!target || target.kind === 'guide' || (target.kind === 'post' && !target.sharedId)) return 'ok';
        const id = notification.notificationId;
        // 前に開いたときの結果は、もう古いかもしれない（戻したアーカイブなど）。
        if (!fresh) setChecked((prev) => ({ ...prev, [id]: null }));
        const state =
            target.kind === 'post' ? await readPost(target.sharedId) : await readClassroom(target.classroomId, fresh);
        setChecked((prev) => ({ ...prev, [id]: state }));
        return state;
    };

    const openClassroom = (classroomId) => {
        const { classrooms, groups } = latestRef.current;
        const classroom = (classrooms.classrooms || []).find((c) => c.classroomId === classroomId);
        const group =
            classroom && classroom.groupId && (groups.groups || []).find((g) => g.groupId === classroom.groupId);
        // 先にクラスを選ぶと、パンくずと戻る先がクラスの画面からのときと同じになる。クラスに属さない前の課題と、
        // クラスが一覧に無い課題（その課題だけの共同の先生）は、ほかのクラスの中に見えないよう、クラスを選んでいない所から開く。
        if (group) groups.handleSelectGroup(group);
        else if (classroom && groups.selectedGroup) groups.handleShowClassList();
        classrooms.handleSelectClassroom(classroomId);
    };

    const openShare = (classroomId) => {
        const { classrooms, groups, shared, showNoClass } = latestRef.current;
        const classroom = (classrooms.classrooms || []).find((c) => c.classroomId === classroomId);
        if (!classroom) {
            // 一覧を読めていない: 課題の画面を開く（そこから共有できる）。
            openClassroom(classroomId);
            return;
        }
        const group = pickShareSuggestionGroup(classroom, groups.selectedGroup, groups.groups);
        if (!group) {
            showNoClass();
            return;
        }
        groups.handleSelectGroup(group);
        shared.handleOpenShareFor(classroom);
    };

    const isShown = (notification, where) => {
        const { notifications, phase, visible } = latestRef.current;
        if (visible === false) return false;
        const shown =
            where === 'page' ? phase === 'teacher-notifications' && notifications.pageOpened : notifications.opened;
        return !!shown && shown.notificationId === notification.notificationId;
    };

    /**
     * 青いボタン。行き先をもう一度確かめ、無ければ理由に変える。あれば、離れてよいかを聞いてから移る。
     * @param {object} notification - 説明を開いているお知らせ
     * @param {string} where - どこの説明か（'panel' / 'page'）
     * @param {Function} [leave] - 移ってよいかを聞き、よければ渡したものを呼ぶ
     */
    const go = async (notification, where, leave = goNow) => {
        const target = notificationTarget(notification);
        if (!target || target.kind === 'guide' || goingId || !isShown(notification, where)) return;
        const { isCurrent } = latestRef.current;
        setGoingId(notification.notificationId);
        let state;
        try {
            state = await check(notification, true);
        } finally {
            setGoingId(null);
        }
        // 確かめているあいだに、閉じた・ほかを開いた・ログアウトした: 連れて行かない。
        if (!isCurrent() || !isShown(notification, where) || isTargetGone(state)) return;
        const { classrooms, groups, notifications, phase } = latestRef.current;
        const selected = classrooms.selectedClassroom;
        if (
            target.kind === 'classroom' &&
            phase === 'teacher-class-detail' &&
            selected &&
            selected.classroomId === target.classroomId
        ) {
            // もう開いている課題: 書きかけを残したまま、パネルだけ閉じる。
            notifications.handleCloseNotifications();
            return;
        }
        const move = () => {
            latestRef.current.notifications.handleCloseNotifications();
            if (target.kind === 'classroom') openClassroom(target.classroomId);
            else if (target.kind === 'share') openShare(target.classroomId);
            else latestRef.current.openMine();
        };
        // クラスが無くて移れないことを伝えるだけのときは、離れてよいかを聞かない。
        const noClass = groups.groupsKnown && !(groups.groups || []).some((g) => g.status !== 'archived');
        if (target.kind === 'post' && noClass && !groups.selectedGroup) move();
        else leave(move);
    };

    return { check, describe, go, goingId };
};

export { isTargetGone };
export default useNotificationTarget;
