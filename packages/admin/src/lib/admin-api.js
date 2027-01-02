/**
 * Admin API client (EPIC #1073 S2).
 *
 * The id_token lives in module memory only — never in localStorage — so a
 * stray XSS cannot exfiltrate a long-lived credential (N1). A page reload
 * simply requires signing in again, which is acceptable for an operator
 * tool.
 */
const ADMIN_API_ENDPOINT = process.env.ADMIN_API_ENDPOINT || '';

let idToken = null;

/**
 * Store the verified Google id_token for subsequent requests.
 * @param {string|null} token - the id_token (null clears it)
 */
const setIdToken = token => {
    idToken = token;
};

/** @returns {boolean} whether a token is held */
const hasIdToken = () => Boolean(idToken);

/**
 * Expose the held token to sibling API clients (the bug-report read view) —
 * still module memory only, never persisted.
 * @returns {string|null} the current id_token
 */
const getIdToken = () => idToken;

/**
 * Perform an authenticated request against the admin API.
 * @param {string} method - HTTP method
 * @param {string} path - API path (starting with /admin/)
 * @param {object} [body] - JSON body for mutations
 * @returns {Promise<object|null>} parsed JSON (null on 204)
 */
const request = async (method, path, body) => {
    const response = await fetch(`${ADMIN_API_ENDPOINT}${path}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`
        },
        ...(body ? {body: JSON.stringify(body)} : {})
    });
    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        // Google ID tokens expire after ~1 hour: broadcast 401s so the app
        // shell can prompt for a reload (no listener is attached while the
        // login probe itself runs, so a bad first login stays a plain error).
        if (response.status === 401 && typeof window !== 'undefined') {
            window.dispatchEvent(new Event('smalruby-admin:unauthorized'));
        }
        const error = new Error(data.error || `API error ${response.status}`);
        error.status = response.status;
        // お知らせの送り直しの 409 だけが持つ（docs/admin/README.md の「送信の番号」）。
        error.reason = data.reason;
        error.broadcast = data.broadcast;
        throw error;
    }
    return data;
};

/**
 * Authorization probe: 200 = allowlisted admin, 403 = authenticated but not
 * an admin, 401 = bad/expired token.
 * @returns {Promise<object>} {email, name, stage}
 */
const fetchMe = () => request('GET', '/admin/me');

export {ADMIN_API_ENDPOINT, setIdToken, hasIdToken, getIdToken, request, fetchMe};

// --- みんなの課題 management (S3 #1083) ---

/**
 * Report queue: reported items grouped, most-reported first.
 * @returns {Promise<object>} {queue: [{sharedId, count, reports, item}]}
 */
const fetchSharedReports = () => request('GET', '/admin/shared-assignments/reports');

/**
 * Fleet-wide shared assignment list.
 * @param {object} [filters] - {status?, q?, visibility?}
 * @returns {Promise<object>} {items}
 */
const fetchSharedAssignments = (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.status) params.set('status', filters.status);
    if (filters.q) params.set('q', filters.q);
    if (filters.visibility) params.set('visibility', filters.visibility);
    const qs = params.toString();
    return request('GET', `/admin/shared-assignments${qs ? `?${qs}` : ''}`);
};

/**
 * Shared assignment detail (pages with presigned image URLs).
 * @param {string} sharedId - shared assignment id
 * @returns {Promise<object>} detail
 */
const fetchSharedAssignment = sharedId => request('GET', `/admin/shared-assignments/${sharedId}`);

/**
 * Moderation action: flip publication status (audited server-side).
 * @param {string} sharedId - shared assignment id
 * @param {string} status - 'published' | 'unlisted'
 * @returns {Promise<object>} updated summary
 */
const setSharedStatus = (sharedId, status) =>
    request('PATCH', `/admin/shared-assignments/${sharedId}`, {status});

/**
 * Admin 推薦 (#1110): mark / unmark a shared assignment as recommended.
 * Recommending notifies the author through the notification center (#1111);
 * withdrawal is silent. Audited server-side.
 * @param {string} sharedId - shared assignment id
 * @param {boolean} recommended - true = recommend, false = withdraw
 * @returns {Promise<object>} updated summary
 */
const setSharedRecommendation = (sharedId, recommended) =>
    request(recommended ? 'POST' : 'DELETE', `/admin/shared-assignments/${sharedId}/recommend`);

export {
    fetchSharedReports,
    fetchSharedAssignments,
    fetchSharedAssignment,
    setSharedStatus,
    setSharedRecommendation
};

// --- クラス・課題管理 + 期限切れ復元 (S4 #1084) ---
//
// 用語 (#1131・辞典は docs/admin/README.md「用語辞典」): ここで扱う "classroom" は
// すべて **課題（1授業）= `Classrooms` テーブル / `classroomId`** を指す。
// クラス（学級）= `ClassroomGroups` / `groupId` を操作するのは末尾の
// `fetchClassroomGroups` 以下（#1133）。この節の API は例外として
// `executeRestore` だけが `ClassroomGroups` に触れる（親クラスも一緒に
// 削除されていた場合にサーバー側が復元する。restore-plan の dry-run を参照）。
// 関数名・API パスの `classroom` は **意図的に現状維持**（サーバー実装・
// ddb-archive スナップショットのキー・E2E と一体の互換識別子）。改名すると
// 破壊的変更になるため、ねじれは日本語の文言と本コメントで吸収する。

/**
 * Fleet-wide classroom list (quota rows filtered server-side).
 * @param {string} [q] - join code (exact) or class/assignment name (substring)
 * @returns {Promise<object>} {items}
 */
const fetchClassrooms = q =>
    request('GET', `/admin/classrooms${q ? `?q=${encodeURIComponent(q)}` : ''}`);

/**
 * Classroom detail with member/submission counts.
 * @param {string} classroomId - classroom id
 * @returns {Promise<object>} detail
 */
const fetchClassroom = classroomId => request('GET', `/admin/classrooms/${classroomId}`);

/**
 * Flip a classroom between active and archived (audited server-side).
 * @param {string} classroomId - classroom id
 * @param {string} status - 'active' | 'archived'
 * @returns {Promise<object>} updated summary
 */
const setClassroomStatus = (classroomId, status) =>
    request('PATCH', `/admin/classrooms/${classroomId}`, {status});

/**
 * Fleet-wide overview aggregation for the dashboard (creation trend, content
 * richness, theme keywords, みんなの課題 candidates).
 * @returns {Promise<object>} {summary, creationTrend, richnessDistribution, candidates, themeKeywords}
 */
const fetchClassroomOverview = () => request('GET', '/admin/classrooms/overview');

/**
 * Browse ddb-archive snapshots of deleted classrooms, narrowed by facets.
 * q is optional now — omit it to browse everything and classify with the
 * returned facets (削除時期 / 先生).
 * @param {object} [filters] - {q?, month?, teacher?}
 * @returns {Promise<object>} {items, total, facets:{byMonth, byTeacher}}
 */
const fetchRestoreCandidates = (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.month) params.set('month', filters.month);
    if (filters.teacher) params.set('teacher', filters.teacher);
    const qs = params.toString();
    return request('GET', `/admin/classrooms/restore-candidates${qs ? `?${qs}` : ''}`);
};

/**
 * Dry-run summary for one restore ({alive:true} when the classroom still
 * exists — the teacher UI handles that case).
 * @param {string} classroomId - classroom id
 * @returns {Promise<object>} plan summary
 */
const fetchRestorePlan = classroomId =>
    request('GET', `/admin/classrooms/${classroomId}/restore-plan`);

/**
 * Execute the restore (rehydrates group/classroom/members/submissions with
 * fresh TTLs; audited server-side).
 * @param {string} classroomId - classroom id
 * @returns {Promise<object>} {restored, missingFiles, classroom}
 */
const executeRestore = classroomId =>
    request('POST', `/admin/classrooms/${classroomId}/restore`);

/**
 * お知らせ送信 (notification center #1111): notify every teacher who manages
 * the assignment (its owner and co-teachers, plus the owner and co-teachers of the
 * class it belongs to). Recipients are resolved server-side from the classroomId —
 * teacher subs and co-teacher emails never reach the SPA. Audited server-side.
 * @param {string} classroomId - classroom id
 * @param {object} payload - notice content
 * @param {string} payload.title - short heading (max 100 chars)
 * @param {string} payload.message - body text (max 1000 chars)
 * @returns {Promise<object>} {notificationId}
 */
const sendNotification = (classroomId, {title, message}) =>
    request('POST', '/admin/notifications', {classroomId, title, message});

/**
 * 共有推奨 (#1106): flag / unflag an assignment as "worth sharing to
 * みんなの課題". Flagging notifies every teacher who manages the assignment
 * (same recipients as `sendNotification`) and lights the banner in their editing
 * view; withdrawal is silent. Audited server-side.
 * @param {string} classroomId - classroom id
 * @param {boolean} recommended - true = flag, false = withdraw
 * @returns {Promise<object>} updated classroom summary
 */
const setSharingRecommendation = (classroomId, recommended) =>
    request(recommended ? 'POST' : 'DELETE', `/admin/classrooms/${classroomId}/recommend-sharing`);

export {
    fetchClassrooms,
    fetchClassroom,
    setClassroomStatus,
    fetchClassroomOverview,
    fetchRestoreCandidates,
    fetchRestorePlan,
    executeRestore,
    sendNotification,
    setSharingRecommendation
};

// --- クラス（学級）管理 (EPIC #1129 C #1133) ---
//
// ここだけが **クラス（学級）= `ClassroomGroups` / `groupId`** を扱う
// （上の `classroom*` 群はすべて課題）。パスも `/admin/classroom-groups` と
// 分けてあり、先生用 API の `/classroom-groups` と同じ命名。

/**
 * クラス（学級）の検索。同名クラスが並ぶので、クラス名だけでなく年度・組・
 * 中の課題名も検索対象になる（サーバー側で判定）。
 * @param {object} [filters] - {q?, status?}
 * @returns {Promise<object>} {items, total}
 */
const fetchClassroomGroups = (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.status) params.set('status', filters.status);
    const qs = params.toString();
    return request('GET', `/admin/classroom-groups${qs ? `?${qs}` : ''}`);
};

/**
 * クラス（学級）の詳細と、そのクラスに属する課題の一覧。
 * @param {string} groupId - クラス（学級）ID
 * @returns {Promise<object>} detail
 */
const fetchClassroomGroup = groupId => request('GET', `/admin/classroom-groups/${groupId}`);

/**
 * クラス（学級）のアーカイブ⇄利用中を切り替える（監査ログはサーバー側）。
 * 利用中に戻すと保持期間は実行時点から数え直され、中の課題の状態は変わらない。
 * @param {string} groupId - クラス（学級）ID
 * @param {string} status - 'active' | 'archived'
 * @returns {Promise<object>} 更新後のクラス
 */
const setClassroomGroupStatus = (groupId, status) =>
    request('PATCH', `/admin/classroom-groups/${groupId}`, {status});

export {
    fetchClassroomGroups,
    fetchClassroomGroup,
    setClassroomGroupStatus
};

// --- 全員へのお知らせ (EPIC #3859) ---
//
// 項目の決まりは docs/admin/README.md の「先生へのお知らせの API」。

// API は 30 秒で打ち切って 5xx を返す。それでも来なければ、ブラウザが諦める（数分）のを待たない。
const REPLY_TIMEOUT_MS = 35000;

const withinTimeout = promise => {
    let timer;
    const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('返事がありません')), REPLY_TIMEOUT_MS);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

/**
 * 全員へのお知らせの一覧（新しい順。終わった・取り消したものも返る）。
 * @returns {Promise<object>} {broadcasts}
 */
const fetchBroadcasts = () => withinTimeout(request('GET', '/admin/notifications/broadcasts'));

/**
 * 全員の先生へ送る。同じ `sendId` は、何回送っても 1 件になる。
 * @param {object} payload - `buildBroadcast` が作った中身と、送信の番号 `sendId`
 * @returns {Promise<object>} 作ったお知らせ（送り直しなら、前に作ったもの）
 */
const sendBroadcast = payload =>
    withinTimeout(request('POST', '/admin/notifications/broadcasts', payload));

/**
 * 取り消す（行は残り、先生には出なくなる）。
 * @param {string} notificationId - お知らせの id
 * @returns {Promise<object>} 取り消したお知らせ
 */
const cancelBroadcast = notificationId =>
    withinTimeout(request('POST', '/admin/notifications/broadcasts/cancel', {notificationId}));

export {fetchBroadcasts, sendBroadcast, cancelBroadcast};
