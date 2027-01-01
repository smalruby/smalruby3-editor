/**
 * 「標準課題から作成」のサブ画面（#3036・EPIC #2086）。［＋ 作成 ▾］→「📘 標準課題」で開く。
 *
 * 見出しの行の右に「学校の種類」の絞り込み。左に単元と時間の一覧（枠の中だけスクロール・単元ごと・時間ごとの
 * チェック）、右に選んでいる課題の中身（めあて・時間・レッスン・提出する作品の名前の例・スターター・資料・残す版）と、
 * 画面の説明。左右の枠は、ほかの画面と共通の `.list-detail`（#6000）。
 * 下に［キャンセル］と主ボタン［作成］／［N 件を作成］を 1 つ（R2）。
 * 同意したモックアップ: https://claude.ai/artifact/NUw2ZVRVz7QVQkLowwedRm （版 2）。
 * このクラスで作成済みの時間には「✓ 作成済み」の札を付け、単元の見出しのチェックでは作成済みの時間を外す（#3432）。
 * 同意したモックアップ: https://claude.ai/artifact/4H4tgZ53SB5L6aP6mFeB2g （印は緑の札・単元の見出しに数を出さない）。
 * どの単元にも年度を出し、新しい年度版が前に出た単元は、下の「前の年度版」に畳む（#5550）。
 * 同意した見本: https://claude.ai/artifact/EbGFtDUYm6aDq7Wn3xRn9U 。
 * 何もチェックしていなければ［作成］は押せず、チェックした中に作成済みの時間があれば、作る前に確認のダイアログで
 * 確かめる（#3467。右の枠に見えている 1 つを作る動きは、行を押して読んだだけで余計に 1 つ作ってしまうのでやめた）。
 */
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import useStandardEditions from '../../containers/use-standard-editions.js';
import {
    buildStandardCreations,
    fetchStandardAssignment,
    fetchStandardIndex,
    filterUnitsBySchool,
    initialStandardSchool,
    standardAssignmentsBaseUrl,
    standardCreatedCounts,
    standardFilesFor,
    standardTimesOf,
    standardUnitNames,
    standardUnitPick,
} from '../../lib/classroom-standard-assignments.js';
import {
    standardLessonsText,
    standardMessages,
    standardTextMessages,
} from '../../lib/classroom-standard-messages.js';
import { loadStandardSchool, saveStandardSchool } from '../../lib/classroom-standard-school-storage.js';
import { tabLockMessages } from '../../lib/classroom-tab-lock.js';
import { useHideStore, useKeptState } from '../../lib/kept-state.js';
import { COURSES } from '../../lib/lessons/courses.js';
import { joinMeta } from '../../lib/text-separator.js';
import ClassroomButton from './classroom-button.jsx';
import ClassroomConfirmDialog from './classroom-confirm-dialog.jsx';
import styles from './classroom-modal.css';
import StandardFileList from './standard-file-list.jsx';
import { closeRowMessages } from './teacher-close-row.jsx';
import { TeacherSubView } from './teacher-view-layout.jsx';
import useRevealOnExpand from './use-reveal-on-expand.js';

export { standardMessages, standardTextMessages };

// 学校の種類の名前。絞り込みの選択肢もこの並びで作るので、種類を足すのはここだけでよい。
const SCHOOL_MESSAGES = {
    es: standardMessages.schoolEs,
    jhs: standardMessages.schoolJhs,
    hs: standardMessages.schoolHs,
};

/**
 * 作成済みの時間の札（#3432）。済んだ知らせの緑（$color-success*）。2 つ以上なら数も出す。
 * @param {object} props - component props
 * @param {number} props.count - このクラスで作った数
 * @param {string} props.itemId - 時間の id
 * @returns {React.ReactElement} 札
 */
const CreatedTag = ({ count, itemId }) => (
    <span className={styles.standardCreated} data-testid={`classroom-standard-created-${itemId}`}>
        <FormattedMessage
            defaultMessage="{count, plural, =1 {✓ Created} other {✓ Created #}}"
            description="Tag on a standard assignment hour already created in this class (#3432)"
            id="gui.classroom.standard.created"
            values={{ count }}
        />
    </span>
);

CreatedTag.propTypes = {
    count: PropTypes.number.isRequired,
    itemId: PropTypes.string.isRequired,
};

const defaultBaseUrl = () =>
    standardAssignmentsBaseUrl(typeof document === 'undefined' ? 'http://localhost/' : document.baseURI);

/**
 * 右の枠: 選んでいる課題の中身。
 * @param {object} props - component props
 * @param {?object} props.assignment - assignment.json（読んでいる間は null）
 * @param {string} props.baseUrl - standardAssignmentsBaseUrl
 * @param {number} props.createdCount - このクラスで作った数（#3432）
 * @param {boolean} props.failed - 読めなかった
 * @param {object} props.item - index.json の時間
 * @param {object} props.series - index.json の単元
 * @returns {React.ReactElement} 中身
 */
const StandardDetail = ({ assignment, baseUrl, createdCount, failed, item, series }) => {
    const intl = useIntl();
    let body;
    if (failed) {
        body = (
            <p className={styles.standardMuted}>
                <FormattedMessage
                    defaultMessage="Could not load this standard assignment."
                    description="The detail of a standard assignment could not be loaded"
                    id="gui.classroom.standard.detailFailed"
                />
            </p>
        );
    } else if (assignment) {
        // Written as on ［違いを見る］, with the narrowed challenges (#3413).
        const lessons = standardLessonsText(intl, assignment.lessons);
        const project = assignment.submit && assignment.submit.project;
        const files = standardFilesFor(assignment, 'all');
        body = (
            <React.Fragment>
                <dl className={styles.standardFacts}>
                    <dt>{intl.formatMessage(standardMessages.goal)}</dt>
                    <dd data-testid="classroom-standard-detail-goal">{assignment.goal}</dd>
                    <dt>
                        <FormattedMessage
                            defaultMessage="Hours"
                            description="Label of the number of class hours of a standard assignment"
                            id="gui.classroom.standard.hoursLabel"
                        />
                    </dt>
                    <dd>
                        <FormattedMessage
                            defaultMessage="{hours} h"
                            description="Number of class hours of a standard assignment"
                            id="gui.classroom.standard.hours"
                            values={{ hours: assignment.hours || 1 }}
                        />
                    </dd>
                    <dt>
                        <FormattedMessage
                            defaultMessage="Lesson"
                            description="Create menu item: a new assignment with a lesson (the lesson panel opens)"
                            id="gui.classroom.board.createLessonItem"
                        />
                    </dt>
                    <dd data-testid="classroom-standard-detail-lesson">
                        {lessons || (
                            <FormattedMessage
                                defaultMessage="None"
                                description="A standard assignment has no lesson / no starter"
                                id="gui.classroom.standard.none"
                            />
                        )}
                    </dd>
                    <dt>{intl.formatMessage(standardMessages.project)}</dt>
                    <dd>
                        {project ? (
                            <FormattedMessage
                                defaultMessage="{name} (an example of the name)"
                                description="The example name of the work to submit of a standard assignment"
                                id="gui.classroom.standard.projectExample"
                                values={{ name: project }}
                            />
                        ) : (
                            <FormattedMessage
                                defaultMessage="None (the worksheet only)"
                                description="A standard assignment has no work to submit"
                                id="gui.classroom.standard.noProject"
                            />
                        )}
                    </dd>
                    <dt>
                        <FormattedMessage
                            defaultMessage="Starter"
                            description="Label of the starter project of a standard assignment"
                            id="gui.classroom.standard.starterLabel"
                        />
                    </dt>
                    <dd>
                        {assignment.starter ? (
                            assignment.starter
                        ) : (
                            <FormattedMessage
                                defaultMessage="None"
                                description="A standard assignment has no lesson / no starter"
                                id="gui.classroom.standard.none"
                            />
                        )}
                    </dd>
                    <dt>{intl.formatMessage(standardMessages.materials)}</dt>
                    <dd>
                        <StandardFileList
                            assignment={assignment}
                            baseUrl={baseUrl}
                            files={files}
                            testId="classroom-standard-detail-files"
                        />
                    </dd>
                </dl>
                <p className={styles.standardMuted} data-testid="classroom-standard-detail-version">
                    <FormattedMessage
                        defaultMessage="Standard assignment version {version}"
                        description="Which version of the standard assignment the created assignment keeps (#3433: no id, no folder)"
                        id="gui.classroom.standard.keptVersion"
                        values={{ version: <code>{assignment.version}</code> }}
                    />
                </p>
            </React.Fragment>
        );
    } else {
        body = (
            <p className={styles.standardMuted}>
                <FormattedMessage
                    defaultMessage="Loading…"
                    description="Shown while the counts of an opened assignment row load"
                    id="gui.classroom.board.rowLoading"
                />
            </p>
        );
    }
    return (
        <section className={styles.standardDetail} data-testid="classroom-standard-detail">
            <span className={styles.standardMuted}>
                <FormattedMessage
                    defaultMessage="{series} · Session {number}"
                    description="Which series (unit) and which session the chosen standard assignment is (#3424)"
                    id="gui.classroom.standard.detailOf"
                    values={{ series: series.title, number: item.number }}
                />
            </span>
            <h4 className={styles.standardDetailTitle}>{item.title}</h4>
            {createdCount > 0 ? (
                <p className={styles.standardCreatedInfo} data-testid="classroom-standard-detail-created">
                    <FormattedMessage
                        defaultMessage={
                            '{count, plural, =1 {✓ Already created in this class.} ' +
                            'other {✓ Already created in this class (#).}} Check it and create to make another one.'
                        }
                        description="Detail of a standard assignment hour already created in this class (#3432)"
                        id="gui.classroom.standard.detailCreated"
                        values={{ count: createdCount }}
                    />
                </p>
            ) : null}
            {body}
        </section>
    );
};

StandardDetail.propTypes = {
    assignment: PropTypes.object,
    baseUrl: PropTypes.string.isRequired,
    createdCount: PropTypes.number,
    failed: PropTypes.bool,
    item: PropTypes.object.isRequired,
    series: PropTypes.object.isRequired,
};

/**
 * 単元の行のチェック: 全部選んだら ✓、一部なら「−」（indeterminate）。
 * @param {object} props - component props
 * @param {boolean} props.checked - 全部選んでいる
 * @param {boolean} props.mixed - 一部だけ選んでいる
 * @param {Function} props.onChange - change handler
 * @param {string} props.seriesId - 単元の名前
 * @param {string} props.label - accessible name
 * @returns {React.ReactElement} チェックボックス
 */
const SeriesCheckbox = ({ checked, mixed, onChange, seriesId, label }) => {
    const ref = useRef(null);
    useEffect(() => {
        if (ref.current) ref.current.indeterminate = mixed;
    }, [mixed]);
    return (
        <input
            aria-label={label}
            checked={checked}
            data-series-id={seriesId}
            data-testid={`classroom-standard-series-check-${seriesId}`}
            ref={ref}
            type="checkbox"
            onChange={onChange}
        />
    );
};

SeriesCheckbox.propTypes = {
    checked: PropTypes.bool.isRequired,
    label: PropTypes.string.isRequired,
    mixed: PropTypes.bool.isRequired,
    onChange: PropTypes.func.isRequired,
    seriesId: PropTypes.string.isRequired,
};

// 単元の題の下の行（「中学校・2026年度版・版 1.1.0」）。年度の無い古い目録では、年度を出さない。
const seriesMeta = (intl, { schoolType, schoolYear, version }) =>
    joinMeta(
        intl,
        [
            SCHOOL_MESSAGES[schoolType] ? intl.formatMessage(SCHOOL_MESSAGES[schoolType]) : schoolType,
            schoolYear ? intl.formatMessage(standardMessages.schoolYear, { year: schoolYear }) : null,
            intl.formatMessage(standardMessages.seriesVersion, { version }),
        ].filter(Boolean),
    );

const noop = () => {};
const runNow = (job) => job();

const TeacherStandardAssignments = ({
    baseUrl,
    classrooms,
    fetchFn,
    groupId = '',
    isLoading,
    isMaking = false,
    lastResult = null,
    screenMemory = null,
    onCancel,
    onClearLastResult = noop,
    onCreate,
    onRun = runNow,
}) => {
    const intl = useIntl();
    const base = useMemo(() => baseUrl || defaultBaseUrl(), [baseUrl]);
    const doFetch = fetchFn || ((url) => fetch(url));
    const [index, setIndex] = useState(null);
    const [indexFailed, setIndexFailed] = useState(false);
    const [school, setSchool] = useState('all');
    // 右の枠に出す課題。先生が行を押すまでは null で、一覧のいちばん上の課題を出す。
    // 選んだものは、クラス管理を隠して戻しても残す（作っている途中に隠せる・#5912）。
    const kept = useHideStore(screenMemory, `standard-assignments:${groupId}`);
    const [pickedId, setPickedId] = useKeptState(kept, 'pickedId', null);
    const [checked, setChecked] = useKeptState(kept, 'checked', []);
    // 単元の見出しのチェックで外した作成済みの時間（#3432。件数の文と作ったあとの知らせに出す）。
    const [skipped, setSkipped] = useKeptState(kept, 'skipped', []);
    const [details, setDetails] = useState({});
    // 作れなかったわけ。隠しているあいだに終わっても分かるように、container が持つ（#5912）。
    const prepareFailed = !!(lastResult && lastResult.failed);
    // 別のタブが作っているので、作らなかった（失敗ではない・#5457）。もう一度押すまで出す。
    const busyInAnotherTab = !!(lastResult && lastResult.busy);
    // チェックした中に作成済みの時間があるときの確認のダイアログ（#3467）。
    const [confirming, setConfirming] = useState(false);

    // 目録を読めなかったとき、その場で読み直した回数。
    const [reloads, setReloads] = useState(0);
    const listRef = useRef(null);
    const handleReload = useCallback(() => {
        // 押したボタンは消えるので、フォーカスを、読み直す一覧へ移す（画面の先頭に戻さない）。
        if (listRef.current) listRef.current.focus();
        setIndexFailed(false);
        setReloads((n) => n + 1);
    }, []);

    useEffect(() => {
        let alive = true;
        fetchStandardIndex(base, doFetch)
            .then((json) => {
                if (!alive) return;
                // 前に選んだ学校の種類から始める（#3431。目録に無い種類なら「すべて」）。目録より先に決める: あとにすると、
                // 「すべて」のいちばん上の課題を右の枠に一度読んでしまう。
                setSchool(initialStandardSchool(json, loadStandardSchool()));
                setIndex(json);
            })
            .catch(() => alive && setIndexFailed(true));
        return () => {
            alive = false;
        };
        // Once per open, and when the teacher reads it again.
    }, [base, reloads]);

    // 並べ方（年度版・#5550）を変えるのは、一覧に出すこの 2 つだけ。ほかはいつも目録の全部の単元から引く。
    const editions = useStandardEditions(index);
    const front = filterUnitsBySchool({ units: editions.front }, school);
    const previous = filterUnitsBySchool({ units: editions.previous }, school);
    const createdCounts = useMemo(() => standardCreatedCounts(classrooms, index), [classrooms, index]);
    // チェックしたあとで作成済みになった時間（一覧が遅れて届いた・途中まで作って止まった）は、先生がもう 1 つ
    // 作ると決めたものではないので、チェックを外す（#5416）。
    // 見比べるのは目録が届いてから。隠して戻したときは、隠す前の数と見比べる（先生が、もう 1 つ作ると決めて
    // チェックした作成済みの時間を外さないように）。
    const [knownCounts, setKnownCounts] = useKeptState(kept, 'knownCounts', null);
    useEffect(() => {
        if (!index) return;
        const known = knownCounts || createdCounts;
        setKnownCounts(createdCounts);
        const found = checked.filter((id) => createdCounts[id] && !known[id]);
        if (found.length === 0) return;
        setChecked((prev) => prev.filter((id) => !found.includes(id)));
        setSkipped((prev) => [...prev.filter((id) => !found.includes(id)), ...found]);
        // 見比べるのは、作成済みの数が変わったときだけ。
    }, [createdCounts]);
    const findItem = (id) => {
        for (const series of filterUnitsBySchool(index, 'all')) {
            const item = standardTimesOf(series).find((t) => t.id === id);
            if (item) return { series, item };
        }
        return null;
    };
    const firstShown = [...front, ...previous].find((u) => standardTimesOf(u).length > 0);
    const currentId = pickedId || (firstShown ? standardTimesOf(firstShown)[0].id : null);
    const current = currentId ? findItem(currentId) : null;
    // このクラスに前の年度版の課題がもうあれば、はじめから開く（中身がまだ空の課題も数える。課題の一覧があとから
    // 届いても開く）。先生が開け閉めしたら、そのまま。
    const unitNames = Object.values(standardUnitNames(classrooms, index));
    const [previousToggled, setPreviousToggled] = useState(null);
    const previousOpen =
        previousToggled === null ? previous.some((u) => unitNames.includes(u.name)) : previousToggled;
    const handlePreviousToggle = useCallback(
        (e) => {
            // はじめから開いたときにも届くので、先生が変えたときだけ覚える。
            if (e.currentTarget.open !== previousOpen) setPreviousToggled(e.currentTarget.open);
        },
        [previousOpen],
    );
    const reveal = useRevealOnExpand();
    const handlePreviousClick = useCallback(
        (e) => {
            if (!e.currentTarget.parentElement.open) reveal(e.currentTarget);
        },
        [reveal],
    );

    // 右の枠の中身は、選んだときに読む（1 度読んだものは覚えておく）。
    useEffect(() => {
        if (!current || details[current.item.id]) return;
        const { item, series } = current;
        setDetails((prev) => ({ ...prev, [item.id]: { loading: true } }));
        fetchStandardAssignment(base, { unit: series.name, name: item.name, version: series.version }, doFetch)
            .then((json) => setDetails((prev) => ({ ...prev, [item.id]: { data: json } })))
            .catch(() => setDetails((prev) => ({ ...prev, [item.id]: { failed: true } })));
    }, [currentId, index]);

    // 学校の種類を変えたら、見えなくなった課題の選択と、右の枠の課題を外す（従属する入力は既定値に戻す）。
    const handleSchoolChange = useCallback(
        (e) => {
            const next = e.target.value;
            setSchool(next);
            saveStandardSchool(next);
            const visible = new Set(
                filterUnitsBySchool(index, next).flatMap((u) => standardTimesOf(u).map((t) => t.id)),
            );
            setChecked((prev) => prev.filter((id) => visible.has(id)));
            setSkipped((prev) => prev.filter((id) => visible.has(id)));
            setPickedId((prev) => (visible.has(prev) ? prev : null));
        },
        [index],
    );
    const handleSelectItem = useCallback((e) => setPickedId(e.currentTarget.dataset.itemId), []);
    const handleItemKeyDown = useCallback((e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setPickedId(e.currentTarget.dataset.itemId);
        }
    }, []);
    const handleItemCheck = useCallback((e) => {
        const id = e.target.dataset.itemId;
        const on = e.target.checked;
        setChecked((prev) => (on ? [...prev.filter((x) => x !== id), id] : prev.filter((x) => x !== id)));
    }, []);
    const handleSeriesCheck = useCallback(
        (e) => {
            const series = filterUnitsBySchool(index, 'all').find((u) => u.name === e.target.dataset.seriesId);
            if (!series) return;
            const ids = standardTimesOf(series).map((t) => t.id);
            const on = e.target.checked;
            // 作成済みの時間は外して選ぶ（#3432）。外さないと、名前に「(2)」が付いた同じ時間の課題が増える。
            // 先生がもうチェックしている作成済みの時間は、先生が選んだものなので外さない。
            const { pick, skipped: left } = standardUnitPick(series, createdCounts);
            const rest = (prev) => prev.filter((x) => !ids.includes(x));
            setChecked((prev) =>
                on ? [...rest(prev), ...ids.filter((id) => pick.includes(id) || prev.includes(id))] : rest(prev),
            );
            setSkipped((prev) => (on ? [...rest(prev), ...left] : rest(prev)));
        },
        [index, createdCounts],
    );
    // チェックの欄を押しても、その行を右の枠に出す（行の押下に伝えない）。
    const stopPropagation = useCallback((e) => e.stopPropagation(), []);

    // 作るのはチェックした時間だけ（#3467。右の枠に見えている 1 つは作らない）。
    const targetIds = checked;
    // 外したあと、先生がチェックを入れ直したものは数えない。その単元のチェックを全部外したときも数えない
    // （ほかの単元だけを選んでいるのに「作成済みの K 件は外しました」と出さない）。
    const skippedCount = skipped.filter((id) => {
        if (checked.includes(id)) return false;
        const found = findItem(id);
        return !!found && standardTimesOf(found.series).some((t) => checked.includes(t.id));
    }).length;
    const currentCreated = current ? createdCounts[current.item.id] || 0 : 0;
    // チェックした中の作成済みの時間（#3467。作る前に確かめる）。
    const checkedCreated = checked.filter((id) => createdCounts[id] > 0);
    const busy = isLoading || isMaking;
    // ファイルを読むところから作り終わるまでが、1 つの作業（`onRun`）。
    const createChecked = useCallback(() => {
        if (!index || targetIds.length === 0 || busy) return;
        onRun(async () => {
            let creations;
            try {
                creations = await buildStandardCreations({
                    index,
                    ids: targetIds,
                    baseUrl: base,
                    messages: standardTextMessages(intl),
                    courses: COURSES,
                    fetchFn: doFetch,
                });
            } catch (err) {
                return { failed: true };
            }
            return onCreate(creations, { skipped: skippedCount, again: checkedCreated, index });
        });
    }, [index, targetIds, checkedCreated, skippedCount, busy, base, intl, onCreate, onRun]);
    const handleSubmit = useCallback(
        (e) => {
            e.preventDefault();
            if (!index || targetIds.length === 0 || busy) return;
            onClearLastResult();
            if (checkedCreated.length > 0) {
                setConfirming(true);
                return;
            }
            createChecked();
        },
        [index, targetIds, checkedCreated, busy, createChecked, onClearLastResult],
    );
    const handleConfirmCancel = useCallback(() => setConfirming(false), []);
    const handleConfirmCreate = useCallback(() => {
        setConfirming(false);
        createChecked();
    }, [createChecked]);

    const count = checked.length;
    const footer = (
        <>
            <ClassroomButton dataTestId="classroom-standard-cancel" disabled={isMaking} onClick={onCancel}>
                <FormattedMessage
                    defaultMessage="Cancel"
                    description="Cancel button of the assignment create screen"
                    id="gui.classroom.board.createCancel"
                />
            </ClassroomButton>
            <span className={styles.standardFooterEnd}>
                {/* 押したボタンのすぐ左に、件数の文の代わりに出す（#5460）。チェックが無ければ押せないので、チェックを促す文のほうを出す。 */}
                {busyInAnotherTab && count > 0 ? (
                    <span className={styles.standardAssignNote} data-testid="classroom-standard-busy" role="status">
                        <FormattedMessage {...tabLockMessages.busy} />
                    </span>
                ) : (
                    <span className={styles.standardMuted} data-testid="classroom-standard-summary">
                        {count > 0 ? (
                            <FormattedMessage
                                defaultMessage={
                                    '{count} chosen{skipped, plural, =0 {} =1 { (1 already created was left out)} ' +
                                    'other { (# already created were left out)}}. ' +
                                    'Several go into the topic named after their unit.'
                                }
                                description="Footer of the standard assignments: how many are checked, and how many already created hours the unit check left out (#3432)"
                                id="gui.classroom.standard.summaryChecked"
                                values={{ count, skipped: skippedCount }}
                            />
                        ) : (
                            <FormattedMessage
                                defaultMessage="Check the hours to create."
                                description="Footer of the standard assignments: nothing checked, so nothing can be created yet (#3467)"
                                id="gui.classroom.standard.summaryNone"
                            />
                        )}
                    </span>
                )}
                <ClassroomButton
                    dataTestId="classroom-standard-create"
                    disabled={busy || targetIds.length === 0}
                    type="submit"
                    variant="primary"
                >
                    {count > 0 ? (
                        <FormattedMessage
                            defaultMessage="Create {count}"
                            description="Primary button of the standard assignments when several are checked"
                            id="gui.classroom.standard.createCount"
                            values={{ count }}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Create"
                            description="Submit button of the assignment create screen"
                            id="gui.classroom.board.createSubmit"
                        />
                    )}
                </ClassroomButton>
            </span>
        </>
    );

    // 単元 1 つ（見出しと時間の行）。前に出す単元も「前の年度版」の中も、同じ形で出す。
    const renderSeries = (series) => {
        const ids = standardTimesOf(series).map((t) => t.id);
        // 見出しのチェックで選ぶもの（作成済みを外したもの）が全部選ばれていれば ✓（#3432）。
        const { pick } = standardUnitPick(series, createdCounts);
        const all = pick.length > 0 && pick.every((id) => checked.includes(id));
        const some = ids.some((id) => checked.includes(id));
        return (
            <div
                key={series.name}
                className={styles.standardSeries}
                data-testid={`classroom-standard-series-${series.name}`}
            >
                <div className={styles.standardSeriesHeader}>
                    <SeriesCheckbox
                        checked={all}
                        label={series.title}
                        mixed={some && !all}
                        seriesId={series.name}
                        onChange={handleSeriesCheck}
                    />
                    <span className={styles.standardSeriesTitle}>{series.title}</span>
                    <span className={styles.standardSeriesMeta}>{seriesMeta(intl, series)}</span>
                </div>
                {standardTimesOf(series).map((item) => (
                    <div
                        key={item.id}
                        aria-pressed={item.id === currentId}
                        className={item.id === currentId ? styles.standardItemCurrent : styles.standardItem}
                        data-item-id={item.id}
                        data-testid={`classroom-standard-item-${item.id}`}
                        role="button"
                        tabIndex={0}
                        onClick={handleSelectItem}
                        onKeyDown={handleItemKeyDown}
                    >
                        <input
                            aria-label={item.title}
                            checked={checked.includes(item.id)}
                            data-item-id={item.id}
                            data-testid={`classroom-standard-item-check-${item.id}`}
                            type="checkbox"
                            onChange={handleItemCheck}
                            onClick={stopPropagation}
                        />
                        <span className={styles.standardItemNumber}>{`${item.number}.`}</span>
                        <span className={styles.standardItemTitle}>{item.title}</span>
                        {createdCounts[item.id] ? (
                            <CreatedTag count={createdCounts[item.id]} itemId={item.id} />
                        ) : null}
                    </div>
                ))}
            </div>
        );
    };

    const detail = current && details[current.item.id];
    // 見出しの行の右に置く（一覧の高さを減らさないように・#6000）。
    const schoolFilter = (
        <label className={styles.standardFilter} htmlFor="classroom-standard-school">
            <span className={styles.label}>
                <FormattedMessage
                    defaultMessage="School type"
                    description="Label of the school type filter of the standard assignments"
                    id="gui.classroom.standard.schoolLabel"
                />
            </span>
            <select
                className={styles.input}
                data-testid="classroom-standard-school"
                disabled={!index}
                id="classroom-standard-school"
                value={school}
                onChange={handleSchoolChange}
            >
                <option value="all">{intl.formatMessage(standardMessages.schoolAll)}</option>
                {Object.entries(SCHOOL_MESSAGES).map(([type, message]) => (
                    <option key={type} value={type}>
                        {intl.formatMessage(message)}
                    </option>
                ))}
            </select>
        </label>
    );
    return (
        <TeacherSubView
            as="form"
            className={styles.standardView}
            closeDisabled={isMaking}
            closeLabel={intl.formatMessage(closeRowMessages.backToAssignments)}
            footer={footer}
            testId="classroom-standard-view"
            title={intl.formatMessage(standardMessages.title)}
            titleEnd={schoolFilter}
            onClose={onCancel}
            onSubmit={handleSubmit}
        >
            {indexFailed || prepareFailed ? (
                <p className={styles.standardError} data-testid="classroom-standard-error" role="alert">
                    <FormattedMessage {...standardMessages.loadFailed} />
                    {/* 目録は、画面を開き直さずに読み直せる。課題の中身（prepareFailed）は［作成］をもう一度押す。 */}
                    {indexFailed ? (
                        <ClassroomButton dataTestId="classroom-standard-reload" onClick={handleReload}>
                            <FormattedMessage
                                defaultMessage="Read again"
                                description="Button that reads the list of the standard assignments again after a failure"
                                id="gui.classroom.standardAssign.reload"
                            />
                        </ClassroomButton>
                    ) : null}
                </p>
            ) : null}
            {confirming ? (
                <ClassroomConfirmDialog
                    cancelLabel={
                        <FormattedMessage
                            defaultMessage="Cancel"
                            description="Cancel button of the assignment create screen"
                            id="gui.classroom.board.createCancel"
                        />
                    }
                    cancelTestId="classroom-standard-created-confirm-cancel"
                    confirmLabel={
                        <FormattedMessage
                            defaultMessage="Create"
                            description="Button of the dialog that creates the checked standard assignments, already created ones too (#3467)"
                            id="gui.classroom.standard.createdConfirmCreate"
                        />
                    }
                    confirmTestId="classroom-standard-created-confirm-create"
                    isLoading={busy}
                    testId="classroom-standard-created-confirm"
                    title={
                        <FormattedMessage
                            defaultMessage="Create another one of an assignment already created?"
                            description="Title of the dialog shown when the checked standard assignments include one already created in this class (#3467)"
                            id="gui.classroom.standard.createdConfirmTitle"
                        />
                    }
                    onCancel={handleConfirmCancel}
                    onConfirm={handleConfirmCreate}
                >
                    <FormattedMessage
                        defaultMessage={
                            '{count, plural, =1 {The chosen one is} other {{created} of the {count} chosen are}} ' +
                            'already created in this class ({titles}). Creating makes another one of the same assignment.'
                        }
                        description="Body of the dialog shown when the checked standard assignments include one already created in this class (#3467)"
                        id="gui.classroom.standard.createdConfirmBody"
                        values={{
                            count: checked.length,
                            created: checkedCreated.length,
                            titles: intl.formatList(
                                checkedCreated.map((id) => {
                                    const found = findItem(id);
                                    const title = found ? found.item.title : id;
                                    // 題に「と」などが入っていても区切りが分かるよう、かぎかっこで囲む。
                                    return intl.locale.startsWith('ja') ? `「${title}」` : `"${title}"`;
                                }),
                            ),
                        }}
                    />
                </ClassroomConfirmDialog>
            ) : null}
            <div className={styles.listDetail}>
                {/* R6: 件数で長さが変わる一覧なので、この枠の中だけスクロールする。 */}
                <div
                    ref={listRef}
                    aria-label={intl.formatMessage({
                        defaultMessage: 'Units and hours (check to create several)',
                        description: 'Label of the list of units and hours of the standard assignments',
                        id: 'gui.classroom.standard.listLabel',
                    })}
                    className={styles.listDetailList}
                    data-testid="classroom-standard-list"
                    role="group"
                    tabIndex={-1}
                >
                    {!index && !indexFailed ? (
                        <p className={styles.standardMuted}>
                            <FormattedMessage
                                defaultMessage="Loading…"
                                description="Shown while the counts of an opened assignment row load"
                                id="gui.classroom.board.rowLoading"
                            />
                        </p>
                    ) : null}
                    {front.map(renderSeries)}
                    {previous.length > 0 ? (
                        <details
                            className={styles.standardPrevious}
                            data-testid="classroom-standard-previous"
                            open={previousOpen}
                            onToggle={handlePreviousToggle}
                        >
                            <summary
                                className={styles.standardPreviousToggle}
                                data-testid="classroom-standard-previous-toggle"
                                onClick={handlePreviousClick}
                            >
                                <FormattedMessage
                                    defaultMessage="Previous editions ({count})"
                                    description="Heading of the folded standard assignments that a newer school year edition replaced"
                                    id="gui.classroom.standard.previousCount"
                                    values={{ count: previous.length }}
                                />
                            </summary>
                            {previous.map(renderSeries)}
                        </details>
                    ) : null}
                </div>
                <div className={styles.listDetailBody}>
                    {current ? (
                        <StandardDetail
                            assignment={detail && detail.data ? detail.data : null}
                            baseUrl={base}
                            createdCount={currentCreated}
                            failed={!!(detail && detail.failed)}
                            item={current.item}
                            series={current.series}
                        />
                    ) : null}
                    {/* 目録が読めず、右に出す課題が無いときも出す。 */}
                    <p className={styles.standardHint}>
                        <FormattedMessage
                            defaultMessage="Standard assignments are lessons of one class hour each, made by Smalruby. You can change the assignments after creating them."
                            description="Explanation of the standard assignments on their create screen"
                            id="gui.classroom.standard.hint"
                        />
                    </p>
                </div>
            </div>
        </TeacherSubView>
    );
};

TeacherStandardAssignments.propTypes = {
    /** 標準課題の置き場（既定は同じオリジンの `assignments/`）。テスト用。 */
    baseUrl: PropTypes.string,
    /** このクラスの課題（授業の一覧に見えているもの）。作成済みの時間に印を付ける（#3432）。 */
    classrooms: PropTypes.arrayOf(PropTypes.object),
    /** fetch（テスト用）。 */
    fetchFn: PropTypes.func,
    /** 開いているクラス。 */
    groupId: PropTypes.string,
    isLoading: PropTypes.bool,
    /** 作っているあいだ（ファイルを読む・送る）。ほかの画面へ移れない（#5912）。 */
    isMaking: PropTypes.bool,
    /** 前の `onRun` の結果。`failed` は標準課題を読めなかった、`busy` は別のタブが作っている。 */
    lastResult: PropTypes.shape({ busy: PropTypes.bool, failed: PropTypes.bool }),
    /** 隠しているあいだ、選んだものを置く所（`useHideStore`）。 */
    screenMemory: PropTypes.shape({ hidden: PropTypes.bool, stores: PropTypes.instanceOf(Map) }),
    onCancel: PropTypes.func.isRequired,
    /** 前の結果（`lastResult`）を消す。もう一度押したときに呼ぶ。 */
    onClearLastResult: PropTypes.func,
    /**
     * (creations, {skipped, again, index}) => Promise<{busy}>。buildStandardCreations の結果と、外した作成済みの数・
     * 作成済みと知ってもう 1 つ作ると答えた時間の id・目録。`busy` は、別のタブが作っているので作らなかったとき true。
     */
    onCreate: PropTypes.func.isRequired,
    /** (job) => Promise。作る作業 1 つ（ファイルを読む・`onCreate`）を動かす。渡さなければ、そのまま動かす。 */
    onRun: PropTypes.func,
};

export default TeacherStandardAssignments;
