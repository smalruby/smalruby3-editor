/**
 * みんなの課題 (shared assignment library) hook — EPIC #1066.
 *
 * S2 (#1069): publishing an assignment from the detail view.
 * S3 (#1070): the catalog — browse/filter, detail preview, import into the
 * current class, own-posts management (unlist/republish) and reporting.
 */
import { useCallback, useRef, useState } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { useDraftStore } from '../lib/kept-state.js';
import { detectSharedAuthorProfile, pickAuthorProfileFromPosts } from '../lib/shared-author-profile.js';
import translateError from './classroom-error-utils.js';
import useTeacherLogin from './use-teacher-login.js';

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token
 * @param {Function} params.handleTeacher401 - 401 handler from auth hook
 * @param {Function} params.loadClassrooms - refresh the assignment list after an import
 * @param {Function} params.clearError - clear error helper
 * @param {Function} params.showError - error display helper
 * @param {object} params.intl - react-intl intl object
 * @param {Function} params.setIsLoading - loading state setter
 * @returns {object} shared assignment state and handlers
 */
const useSharedAssignments = ({
    idToken,
    handleTeacher401,
    loadClassrooms,
    clearError,
    showError,
    intl,
    setIsLoading,
}) => {
    const { login, isCurrentLogin } = useTeacherLogin(idToken);
    // The screens below belong to the class they were opened in (#5447). An answer asked for in
    // one visit to a class must not change the screens opened after leaving it.
    const visitRef = useRef(0);
    const followVisit = useCallback(() => {
        const visit = visitRef.current;
        return () => isCurrentLogin(login) && visit === visitRef.current;
    }, [login, isCurrentLogin]);
    // 共有導線はボード（課題一覧）の各行から開く（#1109）。shareTarget が
    // その課題（classroom）で、これが立っている間だけ共有設定ステップを出す。
    // lastShared に発行結果（限定公開なら合言葉）を保持してステップ内で確認する。
    const [shareTarget, setShareTarget] = useState(null);
    const [lastShared, setLastShared] = useState(null);
    // 自分の過去の投稿の表示名・所属（#3013）。共有フォームの表示名の初期値に使う
    // （この端末に前回の値が記憶されていないとき）。まだ分からなければ null。
    // 読んだときの idToken と組で持ち、いまの idToken と同じときだけ使う。先生のモーダルは
    // ログアウトしてもマウントされたままなので、別の先生がログインしたときに前の先生の
    // 表示名を出さないため（読みかけの応答があとから届いても同じ）。
    const [ownAuthorEntry, setOwnAuthorEntry] = useState(null);
    const ownAuthorProfile = ownAuthorEntry && ownAuthorEntry.idToken === idToken ? ownAuthorEntry.profile : null;
    // 共有の手順を開いたときに自分の投稿を読みにいった idToken（読むのはログインごとに 1 回）。
    const ownAuthorLookupTokenRef = useRef(null);
    const rememberOwnAuthorProfile = useCallback((items, token) => {
        const profile = pickAuthorProfileFromPosts(items);
        if (!profile.authorName) return;
        setOwnAuthorEntry({ idToken: token, profile });
    }, []);

    // Catalog state (S3). `catalogTab` switches the whole list between the
    // public catalog and the caller's own posts (mine=1).
    // 合言葉で取り込み（#1109・受け取る側）。プレビュー（lookup）→ 取り込み。
    const [showPasscodeImport, setShowPasscodeImport] = useState(false);
    const [passcodeLookup, setPasscodeLookup] = useState(null);
    const [passcodeError, setPasscodeError] = useState(null);

    const [showCatalog, setShowCatalog] = useState(false);
    const [catalogTab, setCatalogTab] = useState('all');
    const [catalogItems, setCatalogItems] = useState([]);
    const [catalogCursor, setCatalogCursor] = useState(null);
    const [catalogLoading, setCatalogLoading] = useState(false);
    // The filters apply as soon as they change (#2789), so requests can overlap:
    // only the latest one may set the list.
    const catalogRequestRef = useRef(0);
    const [sharedDetail, setSharedDetail] = useState(null);
    const [lastImported, setLastImported] = useState(null);
    const [reportSent, setReportSent] = useState(false);
    // A failed report is shown in the report dialog, which stays open with the reason (#3277),
    // not at the top of the screen behind the dialog's backdrop.
    const [reportError, setReportError] = useState(null);
    // 限定公開 → 全体公開に広げる (#1110)。broadenTarget は自分の限定公開
    // 項目の detail で、これが立っている間はカタログ内に公開フォームを出す。
    const [broadenTarget, setBroadenTarget] = useState(null);
    const [broadenDone, setBroadenDone] = useState(false);
    // 取り下げ・再公開の結果のトースト（#3214）: { id, status, title }。id は同じ操作を続けたときにトーストを出し直すため。
    const [sharedStatusChanged, setSharedStatusChanged] = useState(null);
    const sharedStatusSeqRef = useRef(0);
    // What the teacher entered in the share form and the broaden form, kept here so it
    // lives through a hide of class management (#3235). A new target starts empty.
    const shareDraft = useDraftStore(shareTarget);
    const broadenDraft = useDraftStore(broadenTarget);

    // Moving between screens (the share step, the catalog, a shared item, the passcode
    // import, the broaden form) drops the error of the screen left behind (#3239):
    // a failed report on a shared item must not stay above the share step.
    const handleOpenShareFor = useCallback(
        (classroom) => {
            clearError();
            setLastShared(null);
            setShareTarget(classroom);
            // 表示名の初期値（#3013）: この端末に記憶が無ければ、自分の投稿から探す。
            // 失敗しても共有はできる（欄が空のまま）ので、エラーは出さない。
            if (!idToken || detectSharedAuthorProfile().authorName || ownAuthorProfile) return;
            if (ownAuthorLookupTokenRef.current === idToken) return;
            ownAuthorLookupTokenRef.current = idToken;
            classroomAPI
                .listSharedAssignments(idToken, { mine: '1' })
                .then((data) => rememberOwnAuthorProfile(data && data.items, idToken))
                .catch(() => {});
        },
        [idToken, ownAuthorProfile, rememberOwnAuthorProfile, clearError],
    );
    const handleCloseShareForm = useCallback(() => {
        clearError();
        setShareTarget(null);
        setLastShared(null);
    }, [clearError]);

    const handleShareAssignment = useCallback(
        async (payload) => {
            const isSameVisit = followVisit();
            clearError();
            setIsLoading(true);
            try {
                const shared = await classroomAPI.shareAssignment(idToken, payload);
                if (!isSameVisit()) return;
                // ステップに留まり、結果（限定公開なら合言葉）を確認させる。
                setLastShared(shared);
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            } finally {
                setIsLoading(false);
            }
        },
        [idToken, followVisit, clearError, showError, handleTeacher401, intl, setIsLoading],
    );

    // --- 合言葉で取り込み（#1109・受け取る側） ---

    const handleOpenPasscodeImport = useCallback(() => {
        clearError();
        setPasscodeLookup(null);
        setPasscodeError(null);
        setShowPasscodeImport(true);
    }, [clearError]);
    const handleClosePasscodeImport = useCallback(() => {
        clearError();
        setShowPasscodeImport(false);
        setPasscodeLookup(null);
        setPasscodeError(null);
    }, [clearError]);

    /** Preview a limited-published item by 合言葉 (sharedId は返らない). */
    const handleLookupPasscode = useCallback(
        async (passcode) => {
            const isSameVisit = followVisit();
            setPasscodeError(null);
            setPasscodeLookup(null);
            setIsLoading(true);
            try {
                const found = await classroomAPI.lookupSharedByPasscode(idToken, passcode);
                if (isSameVisit()) setPasscodeLookup(found);
            } catch (err) {
                if (!isCurrentLogin(login)) return;
                if (err.status === 401) {
                    await handleTeacher401();
                } else if (isSameVisit()) {
                    setPasscodeError(translateError(intl, err));
                }
            } finally {
                setIsLoading(false);
            }
        },
        [idToken, login, isCurrentLogin, followVisit, handleTeacher401, intl, setIsLoading],
    );

    /** Import a limited item by 合言葉 into the given class (組). */
    const handleImportByPasscode = useCallback(
        async (passcode, groupId) => {
            const isSameVisit = followVisit();
            setPasscodeError(null);
            setIsLoading(true);
            try {
                const created = await classroomAPI.importSharedByPasscode(idToken, { passcode, groupId });
                // Reload the list before leaving this step, so the board does not show
                // "no assignments" next to the import toast while the list loads (#3283).
                if (loadClassrooms) {
                    await loadClassrooms();
                }
                if (!isSameVisit()) return;
                setLastImported(created);
                // One result toast at a time: the new one replaces the old (#3011).
                setBroadenDone(false);
                setSharedStatusChanged(null);
                setShowPasscodeImport(false);
                setPasscodeLookup(null);
            } catch (err) {
                if (!isCurrentLogin(login)) return;
                if (err.status === 401) {
                    await handleTeacher401();
                } else if (isSameVisit()) {
                    setPasscodeError(translateError(intl, err));
                } else {
                    // The step is closed: say it where the teacher is now.
                    showError(translateError(intl, err));
                }
            } finally {
                setIsLoading(false);
            }
        },
        [
            idToken,
            login,
            isCurrentLogin,
            followVisit,
            loadClassrooms,
            showError,
            handleTeacher401,
            intl,
            setIsLoading,
        ],
    );

    // --- Catalog (S3) ---

    const loadCatalog = useCallback(
        async ({ tab = catalogTab, filters = {}, cursor = null, append = false } = {}) => {
            const isSameVisit = followVisit();
            const request = ++catalogRequestRef.current;
            const isLatest = () => request === catalogRequestRef.current;
            const isWanted = () => isLatest() && isCurrentLogin(login);
            clearError();
            setCatalogLoading(true);
            try {
                const data = await classroomAPI.listSharedAssignments(idToken, {
                    ...filters,
                    ...(tab === 'mine' ? { mine: '1' } : {}),
                    ...(cursor ? { cursor } : {}),
                });
                if (!isWanted()) return;
                // 続きのページは古い投稿なので、最初のページだけから選ぶ。
                if (tab === 'mine' && !append) rememberOwnAuthorProfile(data.items, idToken);
                setCatalogItems((prev) => (append ? [...prev, ...(data.items || [])] : data.items || []));
                setCatalogCursor(data.cursor || null);
            } catch (err) {
                if (!isWanted()) return;
                if (err.status === 401) {
                    await handleTeacher401();
                } else if (isSameVisit()) {
                    showError(translateError(intl, err));
                }
            } finally {
                if (isLatest()) setCatalogLoading(false);
            }
        },
        [
            idToken,
            login,
            isCurrentLogin,
            followVisit,
            catalogTab,
            clearError,
            showError,
            handleTeacher401,
            intl,
            rememberOwnAuthorProfile,
        ],
    );

    const handleOpenCatalog = useCallback(() => {
        clearError();
        setShowCatalog(true);
        setCatalogTab('all');
        setSharedDetail(null);
        setLastImported(null);
        // broaden 状態はカタログの開閉・タブ切替のたびに必ず捨てる
        // （レビュー指摘: 残すと後で古い公開フォームが再表示される）。
        setBroadenTarget(null);
        setBroadenDone(false);
        setSharedStatusChanged(null);
        loadCatalog({ tab: 'all' });
    }, [loadCatalog, clearError]);

    /**
     * Open the catalog directly on 自分の投稿 (お知らせの推薦通知からの
     * ジャンプ先 #1110/#1111).
     */
    const handleOpenCatalogMine = useCallback(() => {
        clearError();
        setShowCatalog(true);
        setCatalogTab('mine');
        setSharedDetail(null);
        setLastImported(null);
        setBroadenTarget(null);
        setBroadenDone(false);
        setSharedStatusChanged(null);
        loadCatalog({ tab: 'mine' });
    }, [loadCatalog, clearError]);

    const handleCloseCatalog = useCallback(() => {
        clearError();
        setShowCatalog(false);
        setSharedDetail(null);
        setBroadenTarget(null);
        setBroadenDone(false);
        setSharedStatusChanged(null);
    }, [clearError]);

    const handleCatalogTabChange = useCallback(
        (tab) => {
            clearError();
            setCatalogTab(tab);
            setSharedDetail(null);
            setBroadenTarget(null);
            setBroadenDone(false);
            setSharedStatusChanged(null);
            loadCatalog({ tab });
        },
        [loadCatalog, clearError],
    );

    const handleApplyCatalogFilters = useCallback((filters) => loadCatalog({ filters }), [loadCatalog]);

    const handleLoadMoreCatalog = useCallback(
        (filters) => loadCatalog({ filters, cursor: catalogCursor, append: true }),
        [loadCatalog, catalogCursor],
    );

    const handleOpenSharedDetail = useCallback(
        async (sharedId) => {
            const isSameVisit = followVisit();
            clearError();
            setCatalogLoading(true);
            setReportSent(false);
            setReportError(null);
            try {
                const detail = await classroomAPI.getSharedAssignment(idToken, sharedId);
                if (isSameVisit()) setSharedDetail(detail);
            } catch (err) {
                if (!isCurrentLogin(login)) return;
                if (err.status === 401) {
                    await handleTeacher401();
                } else if (isSameVisit()) {
                    showError(translateError(intl, err));
                }
            } finally {
                setCatalogLoading(false);
            }
        },
        [idToken, login, isCurrentLogin, followVisit, clearError, showError, handleTeacher401, intl],
    );

    const handleCloseSharedDetail = useCallback(() => {
        clearError();
        setSharedDetail(null);
    }, [clearError]);

    const handleImportShared = useCallback(
        async (sharedId, groupId) => {
            const isSameVisit = followVisit();
            clearError();
            setIsLoading(true);
            try {
                const created = await classroomAPI.importSharedAssignment(idToken, sharedId, { groupId });
                // Reload the list before closing the catalog, so the board does not show
                // "no assignments" next to the import toast while the list loads (#3283).
                if (loadClassrooms) {
                    await loadClassrooms();
                }
                if (!isSameVisit()) return;
                setLastImported(created);
                // One result toast at a time: the new one replaces the old (#3011).
                setBroadenDone(false);
                setSharedStatusChanged(null);
                setShowCatalog(false);
                setSharedDetail(null);
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            } finally {
                setIsLoading(false);
            }
        },
        [idToken, followVisit, clearError, loadClassrooms, showError, handleTeacher401, intl, setIsLoading],
    );

    /**
     * Own-posts management: unlist / republish, then go back to the mine tab and say so with a
     * toast (#3214). The tab is switched with the list, so 「すべて」 is never selected over the
     * caller's own posts (the detail may have been opened from 「すべて」).
     * @param {string} sharedId - the caller's own post
     * @param {string} status - unlisted or published
     * @param {string} title - the post's title, for the toast
     */
    const handleSetSharedStatus = useCallback(
        async (sharedId, status, title) => {
            const isSameVisit = followVisit();
            clearError();
            setCatalogLoading(true);
            try {
                if (status === 'unlisted') {
                    await classroomAPI.unlistSharedAssignment(idToken, sharedId);
                } else {
                    await classroomAPI.updateSharedAssignment(idToken, sharedId, { status });
                }
                if (!isSameVisit()) return;
                setSharedDetail(null);
                setLastImported(null);
                setBroadenDone(false);
                sharedStatusSeqRef.current += 1;
                setSharedStatusChanged({ id: sharedStatusSeqRef.current, status, title: title || '' });
                setCatalogTab('mine');
                await loadCatalog({ tab: 'mine' });
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            } finally {
                setCatalogLoading(false);
            }
        },
        [idToken, followVisit, clearError, loadCatalog, showError, handleTeacher401, intl],
    );

    // --- 限定公開 → 全体公開に広げる (#1110) ---

    const handleOpenBroaden = useCallback(
        (detail) => {
            clearError();
            setBroadenDone(false);
            setSharedStatusChanged(null);
            setBroadenTarget(detail);
        },
        [clearError],
    );
    const handleCloseBroaden = useCallback(() => {
        clearError();
        setBroadenTarget(null);
    }, [clearError]);

    /**
     * PATCH the caller's own limited item to public. The server requires the
     * full public metadata + CC BY consent on this transition (#1109), so the
     * payload comes from the share form in edit mode.
     * @param {object} payload - metadata + licenseConsent from the form
     */
    const handleBroadenShared = useCallback(
        async (payload) => {
            const isSameVisit = followVisit();
            if (!broadenTarget) return;
            clearError();
            setIsLoading(true);
            try {
                await classroomAPI.updateSharedAssignment(idToken, broadenTarget.sharedId, {
                    ...payload,
                    visibility: 'public',
                });
                if (!isSameVisit()) return;
                setBroadenTarget(null);
                setLastImported(null);
                setBroadenDone(true);
                setSharedStatusChanged(null);
                setSharedDetail(null);
                // The list below is 自分の投稿, so the tab says so too (#3214).
                setCatalogTab('mine');
                await loadCatalog({ tab: 'mine' });
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            } finally {
                setIsLoading(false);
            }
        },
        [
            idToken,
            followVisit,
            broadenTarget,
            clearError,
            loadCatalog,
            showError,
            handleTeacher401,
            intl,
            setIsLoading,
        ],
    );

    const handleReportShared = useCallback(
        async (sharedId, reason) => {
            const isSameVisit = followVisit();
            clearError();
            setReportError(null);
            setCatalogLoading(true);
            try {
                await classroomAPI.reportSharedAssignment(idToken, sharedId, reason);
                if (!isSameVisit()) return;
                setReportSent(true);
            } catch (err) {
                if (!isCurrentLogin(login)) return;
                if (err.status === 401) {
                    await handleTeacher401();
                } else if (isSameVisit()) {
                    setReportError(translateError(intl, err));
                } else {
                    // The dialog is closed: say it where the teacher is now.
                    showError(translateError(intl, err));
                }
            } finally {
                setCatalogLoading(false);
            }
        },
        [idToken, login, isCurrentLogin, followVisit, clearError, showError, handleTeacher401, intl],
    );
    const handleClearReportError = useCallback(() => setReportError(null), []);

    // The result toasts (#3011) call these when they go away (time, ✕ or the button).
    const handleDismissImported = useCallback(() => setLastImported(null), []);
    const handleDismissBroaden = useCallback(() => setBroadenDone(false), []);
    const handleDismissSharedStatusChanged = useCallback(() => setSharedStatusChanged(null), []);

    /**
     * Close every screen and result toast of the class the teacher leaves (#5447): they are kept here,
     * not in the screen of the class, so they would come back over the class opened next.
     */
    const closeSharedScreens = useCallback(() => {
        visitRef.current += 1;
        setShareTarget(null);
        setLastShared(null);
        setShowPasscodeImport(false);
        setPasscodeLookup(null);
        setPasscodeError(null);
        setShowCatalog(false);
        setSharedDetail(null);
        setLastImported(null);
        setReportSent(false);
        setReportError(null);
        setBroadenTarget(null);
        setBroadenDone(false);
        setSharedStatusChanged(null);
    }, []);

    /** Forget all of the teacher who leaves (logout). */
    const resetSharedAssignments = useCallback(() => {
        closeSharedScreens();
        setCatalogItems([]);
        setCatalogCursor(null);
        setOwnAuthorEntry(null);
        ownAuthorLookupTokenRef.current = null;
    }, [closeSharedScreens]);

    return {
        shareTarget,
        shareDraft,
        lastShared,
        ownAuthorProfile,
        handleOpenShareFor,
        handleCloseShareForm,
        handleShareAssignment,
        showPasscodeImport,
        passcodeLookup,
        passcodeError,
        handleOpenPasscodeImport,
        handleClosePasscodeImport,
        handleLookupPasscode,
        handleImportByPasscode,
        showCatalog,
        catalogTab,
        catalogItems,
        catalogCursor,
        catalogLoading,
        sharedDetail,
        lastImported,
        handleDismissImported,
        reportSent,
        reportError,
        handleClearReportError,
        handleOpenCatalog,
        handleOpenCatalogMine,
        handleCloseCatalog,
        handleCatalogTabChange,
        handleApplyCatalogFilters,
        handleLoadMoreCatalog,
        handleOpenSharedDetail,
        handleCloseSharedDetail,
        handleImportShared,
        handleSetSharedStatus,
        handleReportShared,
        broadenTarget,
        broadenDone,
        handleDismissBroaden,
        sharedStatusChanged,
        handleDismissSharedStatusChanged,
        handleOpenBroaden,
        handleCloseBroaden,
        broadenDraft,
        handleBroadenShared,
        closeSharedScreens,
        resetSharedAssignments,
    };
};

export default useSharedAssignments;
