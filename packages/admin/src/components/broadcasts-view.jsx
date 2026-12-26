/**
 * 全員の先生へのお知らせ（EPIC #3859）: 書く → 確かめる → 送る、と、送ったものの一覧・取り消し。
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

const STATES = {
    scheduled: {label: 'これから', badge: 'admin-badge-muted'},
    active: {label: '出ている', badge: 'admin-badge-ok'},
    ended: {label: '終わった', badge: 'admin-badge-muted'},
    canceled: {label: '取り消した', badge: 'admin-badge-warn'}
};

const PRIVACY_NOTE = '生徒の名前など、個人が分かることは書かない。';

const emptyForm = () => ({
    category: 'important',
    title: '',
    message: '',
    startDate: jstDate(Date.now()),
    endDate: '',
    guide: ''
});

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

// 先生の画面の見本。押せるものに見えるが、どこにも進まない。
const Preview = ({form}) => {
    const label = CATEGORY_LABELS[form.category];
    const title = form.title.trim() || '（題）';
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
                        <span className="admin-broadcast-more">{'くわしく'}</span>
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
                    <span
                        aria-hidden="true"
                        className="admin-broadcast-dot"
                    />
                    <b>{title}</b>
                </div>
            </div>
            <p className="admin-meta">{'押したあと'}</p>
            <div className="admin-broadcast-item admin-broadcast-detail">
                <b>{title}</b>
                <p>{form.message.trim() || '（本文）'}</p>
                {parseGuidePath(form.guide) ? (
                    <span className="admin-broadcast-go">{'使い方のページを開く'}</span>
                ) : null}
            </div>
        </section>
    );
};

Preview.propTypes = {
    form: PropTypes.shape({
        category: PropTypes.string,
        guide: PropTypes.string,
        message: PropTypes.string,
        title: PropTypes.string
    }).isRequired
};

const BroadcastRow = ({item, onCanceled}) => {
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const once = useOnce();
    const state = STATES[item.state] || STATES.ended;

    const handleArm = useCallback(() => {
        setError('');
        setConfirming(true);
    }, []);
    const handleDisarm = useCallback(() => setConfirming(false), []);
    const handleCancel = useCallback(() => once(async () => {
        setBusy(true);
        try {
            onCanceled(await cancelBroadcast(item.notificationId));
        } catch (err) {
            setError(`取り消せませんでした: ${err.message}`);
        } finally {
            setBusy(false);
            setConfirming(false);
        }
    }), [item.notificationId, onCanceled, once]);

    return (
        <li
            className="admin-page"
            data-testid={`broadcast-row-${item.notificationId}`}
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
                        <span className="admin-confirm">
                            {'取り消すと、先生の画面に出なくなります。元には戻せません。'}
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
    const [busy, setBusy] = useState(false);
    const [sent, setSent] = useState(false);
    const [sendError, setSendError] = useState('');
    const [items, setItems] = useState(null);
    const [listError, setListError] = useState('');
    const once = useOnce();

    const loadList = useCallback(async () => {
        try {
            const {broadcasts} = await fetchBroadcasts();
            setItems(broadcasts);
            setListError('');
        } catch (err) {
            setListError(`一覧を読めませんでした: ${err.message}`);
        }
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

    const handleCheck = useCallback(() => {
        const result = buildBroadcast(form, Date.now());
        setErrors(result.errors);
        setPending(result.payload);
        setSendError('');
        setSent(false);
        // 通信が切れると、送信と一覧の読み直しが一緒に失敗しやすい。
        // 古い一覧のままだと、届いていたお知らせを見落として 2 件目を送れてしまう。
        if (result.payload && listError) loadList();
    }, [form, listError, loadList]);

    const handleBack = useCallback(() => setPending(null), []);

    const handleSend = useCallback(() => once(async () => {
        setBusy(true);
        try {
            const created = await sendBroadcast(pending);
            setItems(prev => [created, ...(prev || [])]);
            setForm(emptyForm());
            setSent(true);
        } catch (err) {
            if (err.status >= 400 && err.status < 500) {
                setSendError(`送れませんでした: ${err.message}`);
            } else {
                // 応答が無い・5xx では、サーバーに届いていることがある。
                setSendError(`送れたかどうか分かりません（${err.message}）。もう一度送る前に、下の一覧に無いかを確かめてください。`);
                await loadList();
            }
        } finally {
            setBusy(false);
            setPending(null);
        }
    }), [loadList, once, pending]);

    const handleCanceled = useCallback(updated => setItems(prev => prev.map(item => (
        item.notificationId === updated.notificationId ? updated : item
    ))), []);

    return (
        <div data-testid="broadcasts-view">
            <div className="admin-broadcast-layout">
                <div>
                    <fieldset
                        className="admin-broadcast-form"
                        disabled={Boolean(pending)}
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
                        >
                            <b>
                                {'クラス管理を使う先生の全員に送ります。'}
                                {'取り消すと、まだ読んでいない先生には出なくなります。'}
                            </b>
                            <p>{`出す期間: ${broadcastPeriodLabel(pending)}`}</p>
                            <p>{PRIVACY_NOTE}</p>
                            {findSameBroadcast(items || [], pending) ? (
                                <p
                                    className="admin-error"
                                    data-testid="broadcast-same"
                                >{'同じ内容のお知らせが、もう一覧にあります。送ると 2 件になります。'}</p>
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
                                className="admin-broadcast-primary"
                                data-testid="broadcast-check"
                                type="button"
                                onClick={handleCheck}
                            >{'送る前に確かめる'}</button>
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
                                onCanceled={handleCanceled}
                            />
                        ))}
                    </ul>
                ) : null}
            </section>
        </div>
    );
};

export default BroadcastsView;
