/**
 * 全員の先生へのお知らせ（EPIC #5903）: 書く → 確かめる → 送る、と、送ったものの一覧・取り消し。
 *
 * 先生のクラス管理の画面に出る。1 つの課題を管理する先生だけに送るのは、
 * classrooms-view.jsx の「先生へのお知らせ」。
 */
import PropTypes from 'prop-types';
import {useCallback, useEffect, useRef, useState} from 'react';
import {cancelBroadcast, fetchBroadcasts, sendBroadcast} from '../lib/admin-api.js';
import {
    CATEGORY_LABELS,
    GUIDE_ORIGIN,
    LIVE_STATES,
    MAX_MESSAGE_LENGTH,
    MAX_TITLE_LENGTH,
    broadcastPeriodLabel,
    buildBroadcast,
    findSameBroadcast,
    jstDate,
    parseGuidePath
} from '../lib/broadcast-form.js';
import {checkGuidePage} from '../lib/guide-page.js';
import teacherLabels from '../lib/teacher-screen-labels.json';

const STATES = {
    scheduled: {label: 'これから', badge: 'admin-badge-muted'},
    active: {label: '出ている', badge: 'admin-badge-ok'},
    ended: {label: '終わった', badge: 'admin-badge-muted'},
    canceled: {label: '取り消した', badge: 'admin-badge-warn'}
};

const PRIVACY_NOTE = '生徒の名前など、個人が分かることは書かない。';

const CANCEL_EFFECT = '取り消すと、先生が次に開いたときから出なくなります。';

const GUIDE_ERRORS = {
    missing: 'このページがありません。URL を確かめてください。',
    unknown: 'ページがあるかを確かめられませんでした。少し待って、もう一度押してください。'
};

// 同じ送信の番号で、もう送ってあったとき（API の 409 の reason）。
const CONFLICTS = {
    broadcastAlreadySent: '前に送ったものが、もう送ってあります。いま書いてある中身は送っていません。' +
        '直したものを出すときは、先に下の一覧で前のものを取り消してから、もう一度確かめて送ってください。',
    broadcastCanceled: '前に送ったものは、もう取り消してあります。今回は送っていません。' +
        'もう一度出すときは、もう一度確かめて送ってください。'
};

const emptyForm = () => ({
    category: 'important',
    title: '',
    message: '',
    startDate: jstDate(Date.now()),
    endDate: '',
    guide: ''
});

// 4xx は API が断ったもの。応答が無い・5xx では、サーバーに届いていることがある。
const isRefused = err => err.status >= 400 && err.status < 500;

// 続けて押した 2 回目は、disabled が描かれる前に届く。state ではなく ref で止める。
const useOnce = () => {
    const runningRef = useRef(false);
    return useCallback(async action => {
        if (runningRef.current) return;
        runningRef.current = true;
        await action().finally(() => {
            runningRef.current = false;
        });
    }, []);
};

// 確かめの欄が出たら欄へ、閉じたら押したボタンへ、キーボードの位置を移す。ボタンも無くなっていれば fallbackRef へ。
const useConfirmFocus = (open, fallbackRef) => {
    const confirmRef = useRef(null);
    const openerRef = useRef(null);
    const wasOpenRef = useRef(false);
    useEffect(() => {
        if (open) {
            confirmRef.current.focus();
        } else if (wasOpenRef.current) {
            (openerRef.current || fallbackRef.current).focus();
        }
        wasOpenRef.current = open;
    }, [fallbackRef, open]);
    return {confirmRef, openerRef};
};

const FieldError = ({field, errors}) => (errors[field] ? (
    <span
        className="admin-broadcast-field-error"
        data-testid={`broadcast-error-${field}`}
        id={`broadcast-error-${field}`}
        role="alert"
    >{errors[field]}</span>
) : null);

FieldError.propTypes = {
    errors: PropTypes.objectOf(PropTypes.string).isRequired,
    field: PropTypes.string.isRequired
};

const describedBy = (errors, field) => (errors[field] ?
    {'aria-invalid': true, 'aria-describedby': `broadcast-error-${field}`} : {});

const teacherText = id => teacherLabels[`gui.classroom.notifications.${id}`];

// 先生の画面の見本。押せるものに見えるが、どこにも進まない。
// 形の元は scratch-gui の teacher-important-band.jsx・teacher-notification-sections.jsx・teacher-notification-detail.jsx。
const Preview = ({form}) => {
    const label = CATEGORY_LABELS[form.category];
    const title = form.title.trim() || '（題）';
    const message = form.message.trim() || '（本文）';
    const date = form.startDate ?
        form.startDate.split('-').map(Number)
            .join('/') :
        '（出し始める日）';
    return (
        <section className="admin-broadcast-preview">
            <h3>{'先生に見える形'}</h3>
            {form.category === 'important' ? (
                <div>
                    <p className="admin-meta">{'クラス管理の上の帯（先生が閉じるまで）'}</p>
                    <div
                        className="admin-broadcast-band"
                        data-testid="broadcast-preview-band"
                    >
                        <span className="admin-broadcast-tag">{label}</span>
                        <span className="admin-broadcast-band-title">{title}</span>
                        <span className="admin-broadcast-more">{teacherText('band.detail')}</span>
                        <span aria-hidden="true">{'×'}</span>
                    </div>
                </div>
            ) : null}
            <p className="admin-meta">{'ベルの一覧'}</p>
            <div
                className="admin-broadcast-item"
                data-testid="broadcast-preview-item"
            >
                <div className="admin-broadcast-item-heading">{label}</div>
                <div className="admin-broadcast-item-row">
                    <div className="admin-broadcast-item-title">
                        <span
                            aria-hidden="true"
                            className="admin-broadcast-dot"
                        />
                        <b>{title}</b>
                    </div>
                    <div className="admin-broadcast-item-body">{message}</div>
                    <div className="admin-broadcast-date">{date}</div>
                </div>
            </div>
            <p className="admin-meta">{'押したあと'}</p>
            <div
                className="admin-broadcast-item"
                data-testid="broadcast-preview-detail"
            >
                <div className="admin-broadcast-detail-header">{teacherText('backToList')}</div>
                <div className="admin-broadcast-detail">
                    <div className="admin-broadcast-detail-meta">
                        <span className="admin-broadcast-detail-category">{label}</span>
                        <span className="admin-broadcast-date">{date}</span>
                    </div>
                    <b className="admin-broadcast-detail-title">{title}</b>
                    <p>{message}</p>
                    {parseGuidePath(form.guide) ? (
                        <span className="admin-broadcast-go">{teacherText('go.guide')}</span>
                    ) : null}
                </div>
            </div>
        </section>
    );
};

Preview.propTypes = {
    form: PropTypes.shape({
        category: PropTypes.string,
        guide: PropTypes.string,
        message: PropTypes.string,
        startDate: PropTypes.string,
        title: PropTypes.string
    }).isRequired
};

const BroadcastRow = ({item, onCanceled}) => {
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const once = useOnce();
    const rowRef = useRef(null);
    const {confirmRef, openerRef} = useConfirmFocus(confirming, rowRef);
    const state = STATES[item.state] || STATES.ended;

    const handleArm = useCallback(() => {
        setError('');
        setConfirming(true);
    }, []);
    const handleDisarm = useCallback(() => setConfirming(false), []);
    const handleCancel = useCallback(() => once(async () => {
        setBusy(true);
        try {
            // 開いているあいだに終わったものは、もう出ていない。取り消した記録を残さない。
            const isOver = Date.parse(item.endsAt) <= Date.now();
            onCanceled(isOver ? {...item, state: 'ended'} : await cancelBroadcast(item.notificationId));
        } catch (err) {
            setError(isRefused(err) ?
                `取り消せませんでした: ${err.message}` :
                `取り消せたか分かりません（${err.message}）。もう一度取り消してください（2 回取り消しても同じです）。`);
        } finally {
            setBusy(false);
            setConfirming(false);
        }
    }), [item, onCanceled, once]);

    return (
        <li
            className="admin-page"
            data-testid={`broadcast-row-${item.notificationId}`}
            ref={rowRef}
            tabIndex={-1}
        >
            <div>
                <b>{item.title}</b>
                <span className={`admin-badge ${state.badge}`}>{state.label}</span>
            </div>
            <div className="admin-meta">
                {[
                    CATEGORY_LABELS[item.category],
                    broadcastPeriodLabel(item),
                    `送った人: ${item.createdBy}`,
                    ...(item.canceledBy ? [`取り消した人: ${item.canceledBy}`] : [])
                ].join(' ・ ')}
            </div>
            <p className="admin-broadcast-body">{item.body}</p>
            {item.link && item.link.path ? (
                <div className="admin-meta">{`行き先: ${item.link.path}`}</div>
            ) : null}
            {error ? (
                <p
                    className="admin-error"
                    data-testid="broadcast-cancel-error"
                    role="alert"
                >{error}</p>
            ) : null}
            {LIVE_STATES.includes(item.state) ? (
                <div className="admin-actions">
                    {confirming ? (
                        <span
                            className="admin-confirm"
                            data-testid="broadcast-cancel-confirm"
                            ref={confirmRef}
                            role="group"
                            tabIndex={-1}
                        >
                            {`${CANCEL_EFFECT}元には戻せません。`}
                            <button
                                data-testid="broadcast-cancel-yes"
                                disabled={busy}
                                type="button"
                                onClick={handleCancel}
                            >{'お知らせを取り消す'}</button>
                            <button
                                disabled={busy}
                                type="button"
                                onClick={handleDisarm}
                            >{'やめる'}</button>
                        </span>
                    ) : (
                        <button
                            ref={openerRef}
                            type="button"
                            onClick={handleArm}
                        >{'取り消す'}</button>
                    )}
                </div>
            ) : null}
        </li>
    );
};

BroadcastRow.propTypes = {
    item: PropTypes.shape({
        body: PropTypes.string,
        canceledBy: PropTypes.string,
        category: PropTypes.string,
        createdBy: PropTypes.string,
        endsAt: PropTypes.string,
        link: PropTypes.shape({path: PropTypes.string}),
        notificationId: PropTypes.string,
        startsAt: PropTypes.string,
        state: PropTypes.string,
        title: PropTypes.string
    }).isRequired,
    onCanceled: PropTypes.func.isRequired
};

const BroadcastsView = () => {
    const [form, setForm] = useState(emptyForm);
    const [errors, setErrors] = useState({});
    // 確かめている中身。確かめたものと送るものがずれないよう、ここで固める。
    const [pending, setPending] = useState(null);
    const [checking, setChecking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [sent, setSent] = useState(false);
    const [sendError, setSendError] = useState('');
    // 前の送信が届いたか分からない。同じ番号で送り直すので、届いていても 1 件のまま。
    const [unsure, setUnsure] = useState(false);
    // 中身を変えた送り直しが断られたときの、前に送ったお知らせの id。
    const [earlierId, setEarlierId] = useState(null);
    const [items, setItems] = useState(null);
    const [listError, setListError] = useState('');
    // 書いているお知らせの送信の番号。送れたか、もう送ってあると分かるまで変えない。
    const sendIdRef = useRef(null);
    const loadRef = useRef(0);
    const changeRef = useRef(0);
    const checkOnce = useOnce();
    const sendOnce = useOnce();
    const {confirmRef, openerRef} = useConfirmFocus(Boolean(pending));

    const loadList = useCallback(async () => {
        const load = ++loadRef.current;
        try {
            let broadcasts;
            let change;
            // 読んでいるあいだに送った・取り消したときは、古い一覧で上書きしないよう読み直す。
            do {
                change = changeRef.current;
                ({broadcasts} = await fetchBroadcasts());
                if (!Array.isArray(broadcasts)) throw new Error('返事を読めませんでした');
            } while (change !== changeRef.current);
            if (load !== loadRef.current) return;
            setItems(broadcasts);
            setListError('');
        } catch (err) {
            if (load === loadRef.current) setListError(`一覧を読めませんでした: ${err.message}`);
        }
    }, []);

    const putItem = useCallback(item => {
        changeRef.current++;
        setItems(prev => {
            const rest = prev || [];
            return rest.some(({notificationId}) => notificationId === item.notificationId) ?
                rest.map(old => (old.notificationId === item.notificationId ? item : old)) :
                [item, ...rest];
        });
    }, []);

    useEffect(() => {
        loadList();
    }, [loadList]);

    const handleChange = useCallback(e => {
        const {name, value} = e.target;
        setForm(prev => ({...prev, [name]: value}));
        // 終わりの日の理由は、出し始める日との前後でも出る。
        setErrors(prev => ({...prev, [name]: '', ...(name === 'startDate' ? {endDate: ''} : {})}));
        setSent(false);
    }, []);

    const handleCheck = useCallback(() => checkOnce(async () => {
        const {errors: found, payload} = buildBroadcast(form, Date.now());
        setErrors(found);
        setSendError('');
        setSent(false);
        if (!payload) return;
        // 通信が切れると、送信と一覧の読み直しが一緒に失敗しやすい。
        // 古い一覧のままだと、届いていたお知らせを見落とす。
        if (listError) loadList();
        if (payload.link) {
            setChecking(true);
            const page = await checkGuidePage(payload.link.path);
            setChecking(false);
            if (page !== 'ok') {
                setErrors({guide: GUIDE_ERRORS[page]});
                return;
            }
        }
        setPending(payload);
    }), [checkOnce, form, listError, loadList]);

    const handleBack = useCallback(() => setPending(null), []);

    const handleSend = useCallback(() => sendOnce(async () => {
        setBusy(true);
        sendIdRef.current = sendIdRef.current || crypto.randomUUID();
        const settle = earlier => {
            sendIdRef.current = null;
            setUnsure(false);
            setEarlierId(earlier);
        };
        try {
            const created = await sendBroadcast({...pending, sendId: sendIdRef.current});
            if (!created.notificationId) throw new Error('返事を読めませんでした');
            putItem(created);
            settle(null);
            setForm(emptyForm());
            setSent(true);
        } catch (err) {
            if (err.status === 409 && CONFLICTS[err.reason]) {
                // もう送ってあると分かったので、ここで止める。次に確かめて送るものは、別のお知らせになる。
                settle(err.broadcast ? err.broadcast.notificationId : null);
                setSendError(CONFLICTS[err.reason]);
                if (err.broadcast) {
                    putItem(err.broadcast);
                } else {
                    await loadList();
                }
            } else if (isRefused(err)) {
                setSendError(`送れませんでした: ${err.message}`);
            } else {
                setUnsure(true);
                setSendError(`送れたか分かりません（${err.message}）。下の一覧にあるかを確かめてください。` +
                    '無ければ、そのままもう一度送れます（2 件にはなりません）。');
                await loadList();
            }
        } finally {
            setBusy(false);
            setPending(null);
        }
    }), [loadList, pending, putItem, sendOnce]);

    const list = items || [];
    const isEarlierLive = list.some(({notificationId, state}) =>
        notificationId === earlierId && LIVE_STATES.includes(state));
    let sameNotice = null;
    if (pending && findSameBroadcast(list, pending)) {
        sameNotice = unsure ?
            '同じ内容のお知らせが、もう一覧にあります。さっき送ったものなら、もう一度送っても 1 件のままです。' :
            '同じ内容のお知らせが、もう一覧にあります。送ると 2 件になります。';
    } else if (isEarlierLive) {
        sameNotice = '前に送ったお知らせを、まだ取り消していません。送ると 2 件になります。';
    }

    return (
        <div data-testid="broadcasts-view">
            <div className="admin-broadcast-layout">
                <div>
                    <fieldset
                        className="admin-broadcast-form"
                        disabled={checking || Boolean(pending)}
                    >
                        <fieldset className="admin-broadcast-kind">
                            <legend>{'だれに・何を'}</legend>
                            {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                                <label key={key}>
                                    <input
                                        checked={form.category === key}
                                        data-testid={`broadcast-category-${key}`}
                                        name="category"
                                        type="radio"
                                        value={key}
                                        onChange={handleChange}
                                    />
                                    {` 全員へ: ${label}`}
                                </label>
                            ))}
                            <FieldError
                                errors={errors}
                                field="category"
                            />
                        </fieldset>
                        <label>
                            {`題（1 行・${MAX_TITLE_LENGTH} 文字まで）`}
                            <input
                                data-testid="broadcast-title"
                                maxLength={MAX_TITLE_LENGTH}
                                name="title"
                                type="text"
                                value={form.title}
                                onChange={handleChange}
                                {...describedBy(errors, 'title')}
                            />
                            <FieldError
                                errors={errors}
                                field="title"
                            />
                        </label>
                        <label>
                            {`本文（${MAX_MESSAGE_LENGTH} 文字まで）`}
                            <textarea
                                data-testid="broadcast-message"
                                maxLength={MAX_MESSAGE_LENGTH}
                                name="message"
                                rows={5}
                                value={form.message}
                                onChange={handleChange}
                                {...describedBy(errors, 'message')}
                            />
                            <FieldError
                                errors={errors}
                                field="message"
                            />
                        </label>
                        <p
                            className="admin-broadcast-privacy"
                            data-testid="broadcast-privacy"
                        >{PRIVACY_NOTE}</p>
                        <div className="admin-broadcast-dates">
                            <label>
                                {'出し始める日'}
                                <input
                                    data-testid="broadcast-start"
                                    name="startDate"
                                    type="date"
                                    value={form.startDate}
                                    onChange={handleChange}
                                    {...describedBy(errors, 'startDate')}
                                />
                                <FieldError
                                    errors={errors}
                                    field="startDate"
                                />
                            </label>
                            <label>
                                {'終わりの日（必ず入れる）'}
                                <input
                                    data-testid="broadcast-end"
                                    min={form.startDate}
                                    name="endDate"
                                    type="date"
                                    value={form.endDate}
                                    onChange={handleChange}
                                    {...describedBy(errors, 'endDate')}
                                />
                                <FieldError
                                    errors={errors}
                                    field="endDate"
                                />
                            </label>
                        </div>
                        <label>
                            {'使い方のページ（ボタンで開く。無くてもよい）'}
                            <input
                                data-testid="broadcast-guide"
                                name="guide"
                                placeholder={`${GUIDE_ORIGIN}/guide/first-screen/`}
                                type="text"
                                value={form.guide}
                                onChange={handleChange}
                                {...describedBy(errors, 'guide')}
                            />
                            <FieldError
                                errors={errors}
                                field="guide"
                            />
                        </label>
                    </fieldset>
                    {sendError ? (
                        <p
                            className="admin-error"
                            data-testid="broadcast-send-error"
                            role="alert"
                        >{sendError}</p>
                    ) : null}
                    {sent ? (
                        <p
                            data-testid="broadcast-sent"
                            role="status"
                        >{'送りました。下の一覧に入っています。'}</p>
                    ) : null}
                    {pending ? (
                        <div
                            className="admin-broadcast-confirm"
                            data-testid="broadcast-confirm"
                            ref={confirmRef}
                            role="group"
                            tabIndex={-1}
                        >
                            <b>
                                {'クラス管理を使う先生の全員に送ります。'}
                                {CANCEL_EFFECT}
                            </b>
                            <p>{`出す期間: ${broadcastPeriodLabel(pending)}`}</p>
                            <p>{PRIVACY_NOTE}</p>
                            {sameNotice ? (
                                <p
                                    className="admin-error"
                                    data-testid="broadcast-same"
                                >{sameNotice}</p>
                            ) : null}
                            {listError || !items ? (
                                <p
                                    className="admin-error"
                                    data-testid="broadcast-unverified"
                                >{'一覧を読めていないので、同じ内容のお知らせがもうあるかを確かめられていません。'}</p>
                            ) : null}
                            <div className="admin-actions">
                                <button
                                    className="admin-broadcast-primary"
                                    data-testid="broadcast-send"
                                    disabled={busy}
                                    type="button"
                                    onClick={handleSend}
                                >{busy ? '送っています…' : '全員に送る'}</button>
                                {' '}
                                <button
                                    data-testid="broadcast-back"
                                    disabled={busy}
                                    type="button"
                                    onClick={handleBack}
                                >{'やめる'}</button>
                            </div>
                        </div>
                    ) : (
                        <div className="admin-actions">
                            <button
                                aria-busy={checking}
                                className="admin-broadcast-primary"
                                data-testid="broadcast-check"
                                ref={openerRef}
                                type="button"
                                onClick={handleCheck}
                            >{checking ? 'ページを確かめています…' : '送る前に確かめる'}</button>
                        </div>
                    )}
                </div>
                <Preview form={form} />
            </div>

            <section className="admin-section">
                <h3>{'送ったもの'}</h3>
                {listError ? (
                    <p
                        className="admin-error"
                        data-testid="broadcast-list-error"
                        role="alert"
                    >{listError}</p>
                ) : null}
                {!items && !listError ? <p>{'読み込み中…'}</p> : null}
                {items ? (
                    <ul
                        className="admin-list"
                        data-testid="broadcast-list"
                    >
                        {items.length === 0 ? <li>{'まだありません。'}</li> : null}
                        {items.map(item => (
                            <BroadcastRow
                                item={item}
                                key={item.notificationId}
                                onCanceled={putItem}
                            />
                        ))}
                    </ul>
                ) : null}
            </section>
        </div>
    );
};

export default BroadcastsView;
