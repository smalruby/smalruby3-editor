/**
 * 先生へのお知らせ（お知らせセンター）の計算。全員へのお知らせ（broadcasts）と個別のお知らせを 1 つの並びにし、
 * 見出し・ページ・未読の数・帯に出すもの・行き先を決める。画面もサーバーも触らない。
 * 決まりの正は docs/classroom-notification-center/README.md。
 */

/** 見出しの順。 */
const SECTION_ORDER = ['important', 'news', 'personal'];
const PANEL_COUNT = 5;
const PAGE_SIZE = 10;

// 使い方のページは、エディタの外（公開のサイト）にある。
const GUIDE_ORIGIN = 'https://smalruby.app';
const GUIDE_PATH = /^\/guide\/(?:[a-z0-9-]+\/)*$/;

const timeOf = (iso) => {
    const time = Date.parse(iso);
    return isNaN(time) ? 0 : time;
};

const compareIds = (a, b) => {
    if (a === b) return 0;
    return a < b ? 1 : -1;
};

const compareNotifications = (a, b) =>
    SECTION_ORDER.indexOf(a.category) - SECTION_ORDER.indexOf(b.category) ||
    timeOf(b.postedAt) - timeOf(a.postedAt) ||
    timeOf(b.createdAt) - timeOf(a.createdAt) ||
    compareIds(a.notificationId, b.notificationId);

/**
 * 2 種類のお知らせを、画面に出す 1 つの並びにする。終わりの日を過ぎた全員へのお知らせは外す。
 * @param {object} lists - 受け取ったもの
 * @param {?Array<object>} lists.personal - 個別のお知らせ（読めていなければ null）
 * @param {?Array<object>} lists.broadcasts - 全員へのお知らせ（読めていなければ null）
 * @param {number} lists.now - いまの時刻（ms）
 * @returns {Array<object>} お知らせ。category（見出し）・broadcast（全員へか）・postedAt（日付）が付く
 */
const mergeNotifications = ({ personal, broadcasts, now }) =>
    [
        ...(broadcasts || [])
            .filter((n) => n.category === 'important' || n.category === 'news')
            .filter((n) => !n.endsAt || now < Date.parse(n.endsAt))
            .map((n) => ({ ...n, broadcast: true, postedAt: n.startsAt || n.createdAt })),
        ...(personal || []).map((n) => ({
            ...n,
            category: 'personal',
            broadcast: false,
            postedAt: n.createdAt,
        })),
    ].sort(compareNotifications);

const groupBySection = (items) =>
    SECTION_ORDER.map((category) => ({ category, items: items.filter((n) => n.category === category) })).filter(
        (section) => section.items.length > 0,
    );

/**
 * ベルのパネルに出す分。5 件まで。中身のある見出しに 1 件ずつ取ってから、上の見出しから詰める
 * （大事なお知らせが多くても、ほかの見出しが隠れないように）。
 * @param {Array<object>} items - mergeNotifications の並び
 * @returns {Array<{category: string, items: Array<object>}>} 中身のある見出し
 */
const panelSections = (items) => {
    const sections = groupBySection(items);
    let left = PANEL_COUNT - sections.length;
    return sections.map((section) => {
        const more = Math.min(left, section.items.length - 1);
        left -= more;
        return { ...section, items: section.items.slice(0, 1 + more) };
    });
};

/**
 * 全件のページの 1 ページ分。
 * @param {Array<object>} items - mergeNotifications の並び
 * @param {number} page - 見たいページ（0 から）。無くなっていれば最後のページ
 * @returns {{page: number, totalPages: number, sections: Array<object>}} 出すページと見出し
 */
const notificationPage = (items, page) => {
    const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    const shown = Math.min(Math.max(0, page), totalPages - 1);
    return {
        page: shown,
        totalPages,
        sections: groupBySection(items.slice(shown * PAGE_SIZE, (shown + 1) * PAGE_SIZE)),
    };
};

/**
 * @param {Array<object>} items - お知らせ
 * @returns {number} 未読の数
 */
const unreadCountOf = (items) => items.filter((n) => !n.readAt).length;

/**
 * 上の帯に出すもの: 閉じていない「大事なお知らせ」のいちばん新しい 1 件と、残りの数。既読でも出す
 * （くわしくを読んだだけでは帯は消えない）。
 * @param {Array<object>} items - mergeNotifications の並び
 * @returns {{notification: ?object, others: number}} 帯の 1 件と「ほか N 件」
 */
const bannerNotifications = (items) => {
    const open = items.filter((n) => n.category === 'important' && !n.dismissedAt);
    return { notification: open[0] || null, others: Math.max(0, open.length - 1) };
};

/**
 * お知らせの行き先。無い・この版が知らないときは null（ボタンも理由も出さない）。
 * @param {object} notification - お知らせ
 * @param {?object} notification.link - 行き先 `{kind, ...}`
 * @param {string} [notification.type] - 個別のお知らせの種類
 * @returns {?object} `{kind: 'classroom'|'share', classroomId}`・`{kind: 'post', sharedId}`・`{kind: 'guide', href}`
 */
const notificationTarget = ({ link, type }) => {
    if (!link) return null;
    if (link.kind === 'classroom' && link.classroomId) {
        return { kind: type === 'share_suggestion' ? 'share' : 'classroom', classroomId: link.classroomId };
    }
    if (link.kind === 'shared-mine') return { kind: 'post', sharedId: link.sharedId || null };
    if (link.kind === 'guide' && GUIDE_PATH.test(link.path)) {
        return { kind: 'guide', href: `${GUIDE_ORIGIN}${link.path}` };
    }
    return null;
};

/**
 * 課題へ移れるか。読んである一覧だけで決める（無い課題の API は 401 を返すことがあり、ログイン切れに見える）。
 * 課題は一覧にあるのにクラスが無いのは、その課題だけの共同の先生。課題は開ける。
 * @param {string} classroomId - 課題
 * @param {object} lists - 先生の一覧
 * @param {Array<object>} lists.classrooms - 課題
 * @param {Array<object>} lists.archivedClassrooms - アーカイブした課題
 * @param {boolean} lists.classroomsListed - 課題の一覧を読めているか
 * @param {Array<object>} lists.groups - クラス（アーカイブ済みも入る）
 * @param {boolean} lists.groupsKnown - クラスの一覧を読めているか
 * @returns {'ok'|'notFound'|'archived'|'classArchived'|'unknown'} unknown は一覧を読めていない
 */
const classroomTargetState = (
    classroomId,
    { classrooms, archivedClassrooms, classroomsListed, groups, groupsKnown },
) => {
    if (!classroomsListed) return 'unknown';
    const is = (c) => c.classroomId === classroomId;
    if ((archivedClassrooms || []).some(is)) return 'archived';
    const classroom = (classrooms || []).find(is);
    if (!classroom) return 'notFound';
    if (!classroom.groupId) return 'ok';
    if (!groupsKnown) return 'unknown';
    const group = (groups || []).find((g) => g.groupId === classroom.groupId);
    return group && group.status === 'archived' ? 'classArchived' : 'ok';
};

export {
    bannerNotifications,
    classroomTargetState,
    mergeNotifications,
    notificationPage,
    notificationTarget,
    panelSections,
    unreadCountOf,
};
