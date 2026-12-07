/**
 * 「標準課題から作成」のサブ画面（#3036・EPIC #2086）。［＋ 作成 ▾］→「📘 標準課題」で開く。
 *
 * 上に「学校の種類」の絞り込み、左に単元と時間の一覧（枠の中だけスクロール・単元ごと・時間ごとのチェック）、
 * 右に選んでいる課題の中身（めあて・時間・レッスン・提出する作品の名前の例・スターター・資料・残す版）。
 * 下に［キャンセル］と主ボタン［作成］／［N 件を作成］を 1 つ（R2）。
 * 同意したモックアップ: https://claude.ai/artifact/NUw2ZVRVz7QVQkLowwedRm （版 2）。
 */
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import {
    buildStandardCreations,
    fetchStandardAssignment,
    fetchStandardIndex,
    filterSeriesBySchool,
    standardAssignmentsBaseUrl,
    standardFileUrl,
    standardFilesFor,
} from '../../lib/classroom-standard-assignments.js';
import { COURSES, courseLessons, lessonNumberOf } from '../../lib/lessons/courses.js';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';
import { closeRowMessages } from './teacher-close-row.jsx';
import { TeacherSubView } from './teacher-view-layout.jsx';

export const standardMessages = defineMessages({
    title: {
        defaultMessage: 'Create from a standard assignment',
        description: 'Title of the screen that creates assignments from the standard assignments (#3036)',
        id: 'gui.classroom.standard.title',
    },
    crumb: {
        defaultMessage: 'Standard assignments',
        description: 'Breadcrumb and create-menu item of the standard assignments (#3036)',
        id: 'gui.classroom.standard.crumb',
    },
    schoolAll: {
        defaultMessage: 'All',
        description: 'School type filter of the standard assignments: every school',
        id: 'gui.classroom.standard.schoolAll',
    },
    schoolEs: {
        defaultMessage: 'Elementary school',
        description: 'School type of a standard assignment: elementary school',
        id: 'gui.classroom.standard.schoolEs',
    },
    schoolJhs: {
        defaultMessage: 'Junior high school',
        description: 'School type of a standard assignment: junior high school',
        id: 'gui.classroom.standard.schoolJhs',
    },
    goal: {
        defaultMessage: 'Goal',
        description: 'The goal of a standard assignment (also written on the page of the created assignment)',
        id: 'gui.classroom.standard.goal',
    },
    project: {
        defaultMessage: 'Name of the work',
        description: 'The name of the work to submit (also written on the page of the created assignment)',
        id: 'gui.classroom.standard.project',
    },
    materials: {
        defaultMessage: 'Materials',
        description: 'The materials (PDF) of a standard assignment',
        id: 'gui.classroom.standard.materials',
    },
    kindWorksheet: {
        defaultMessage: 'Worksheet',
        description: 'Kind of a material of a standard assignment: worksheet',
        id: 'gui.classroom.standard.kindWorksheet',
    },
    kindRubric: {
        defaultMessage: 'Rubric',
        description: 'Kind of a material of a standard assignment: rubric',
        id: 'gui.classroom.standard.kindRubric',
    },
    kindMap: {
        defaultMessage: 'Map of Smalruby',
        description: 'Kind of a material of a standard assignment: the map of the Smalruby screen',
        id: 'gui.classroom.standard.kindMap',
    },
    kindScript: {
        defaultMessage: 'Script of the lesson',
        description: 'Kind of a material of a standard assignment: the script of the lesson for the teacher',
        id: 'gui.classroom.standard.kindScript',
    },
});

/**
 * @param {object} intl - react-intl
 * @returns {object} standardPageText の messages（課題のページに書く言葉）
 */
export const standardTextMessages = (intl) => ({
    goal: intl.formatMessage(standardMessages.goal),
    project: intl.formatMessage(standardMessages.project),
    materials: intl.formatMessage(standardMessages.materials),
    kinds: {
        worksheet: intl.formatMessage(standardMessages.kindWorksheet),
        rubric: intl.formatMessage(standardMessages.kindRubric),
        map: intl.formatMessage(standardMessages.kindMap),
        script: intl.formatMessage(standardMessages.kindScript),
    },
});

const SCHOOL_MESSAGES = { es: standardMessages.schoolEs, jhs: standardMessages.schoolJhs };

const defaultBaseUrl = () =>
    standardAssignmentsBaseUrl(typeof document === 'undefined' ? 'http://localhost/' : document.baseURI);

/**
 * 「レッスン「チャットをつくろう」のレッスン 1・2」の中身。
 * @param {object} intl - react-intl
 * @param {?Array<object>} lessons - assignment.json の `lessons`
 * @returns {?string} 表示する文。レッスンが無ければ null
 */
const lessonLine = (intl, lessons) => {
    const entry = Array.isArray(lessons) ? lessons[0] : null;
    if (!entry) return null;
    const course = COURSES.find((c) => c.id === entry.course);
    if (!course) return entry.course;
    const numbers = (entry.lessons || [])
        .map((id) => courseLessons(course).find((l) => l.id === id))
        .filter(Boolean)
        .map((l) => lessonNumberOf(course, l));
    return intl.formatMessage(
        {
            defaultMessage: '"{course}" lesson {numbers}',
            description: 'The lessons of a standard assignment: the course and the lesson numbers',
            id: 'gui.classroom.standard.lessonLine',
        },
        { course: intl.formatMessage(course.name), numbers: numbers.join('・') },
    );
};

/**
 * 右の枠: 選んでいる課題の中身。
 * @param {object} props - component props
 * @param {?object} props.assignment - assignment.json（読んでいる間は null）
 * @param {string} props.baseUrl - standardAssignmentsBaseUrl
 * @param {boolean} props.failed - 読めなかった
 * @param {object} props.item - index.json の課題
 * @param {object} props.series - index.json のシリーズ
 * @returns {React.ReactElement} 中身
 */
const StandardDetail = ({ assignment, baseUrl, failed, item, series }) => {
    const intl = useIntl();
    const kindLabel = (kind) => {
        const key = `kind${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
        return standardMessages[key] ? intl.formatMessage(standardMessages[key]) : kind;
    };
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
        const lessons = lessonLine(intl, assignment.lessons);
        const project = assignment.submit && assignment.submit.project;
        const files = standardFilesFor(assignment, 'all');
        const pinned = `${baseUrl}${assignment.id}/${assignment.version}/`;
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
                        <ul className={styles.standardFiles} data-testid="classroom-standard-detail-files">
                            {files.map((f) => (
                                <li key={f.file}>
                                    <a
                                        href={standardFileUrl(baseUrl, assignment, f.file)}
                                        rel="noopener noreferrer"
                                        target="_blank"
                                    >
                                        {kindLabel(f.kind)}
                                    </a>
                                    {f.audience === 'teacher' ? (
                                        <span className={styles.standardAudienceTeacher}>
                                            <FormattedMessage
                                                defaultMessage="Teacher only"
                                                description="Tag of a material that only the teacher sees"
                                                id="gui.classroom.standard.audienceTeacher"
                                            />
                                        </span>
                                    ) : (
                                        <span className={styles.standardAudience}>
                                            <FormattedMessage
                                                defaultMessage="Shown to students"
                                                description="Tag of a material that the students also see"
                                                id="gui.classroom.standard.audienceStudent"
                                            />
                                        </span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </dd>
                </dl>
                <p className={styles.standardMuted} data-testid="classroom-standard-detail-version">
                    <FormattedMessage
                        defaultMessage="Kept on the assignment: {id} version {version} ({link})"
                        description="Which standard assignment and version the created assignment keeps"
                        id="gui.classroom.standard.keptVersion"
                        values={{
                            id: <code>{assignment.id}</code>,
                            version: <code>{assignment.version}</code>,
                            link: (
                                <a href={pinned} rel="noopener noreferrer" target="_blank">
                                    {`/assignments/${assignment.id}/${assignment.version}/`}
                                </a>
                            ),
                        }}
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
                    defaultMessage="{series} · hour {number}"
                    description="Which series (unit) and which hour the chosen standard assignment is"
                    id="gui.classroom.standard.detailOf"
                    values={{ series: series.title, number: item.number }}
                />
            </span>
            <h4 className={styles.standardDetailTitle}>{item.title}</h4>
            {body}
        </section>
    );
};

StandardDetail.propTypes = {
    assignment: PropTypes.object,
    baseUrl: PropTypes.string.isRequired,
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
 * @param {string} props.seriesId - シリーズの ID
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

const TeacherStandardAssignments = ({ baseUrl, fetchFn, isLoading, onCancel, onCreate }) => {
    const intl = useIntl();
    const base = useMemo(() => baseUrl || defaultBaseUrl(), [baseUrl]);
    const doFetch = fetchFn || ((url) => fetch(url));
    const [index, setIndex] = useState(null);
    const [indexFailed, setIndexFailed] = useState(false);
    const [school, setSchool] = useState('all');
    const [currentId, setCurrentId] = useState(null);
    const [checked, setChecked] = useState([]);
    const [details, setDetails] = useState({});
    const [preparing, setPreparing] = useState(false);
    const [prepareFailed, setPrepareFailed] = useState(false);

    useEffect(() => {
        let alive = true;
        fetchStandardIndex(base, doFetch)
            .then((json) => {
                if (!alive) return;
                setIndex(json);
                const first = filterSeriesBySchool(json, 'all').find((s) => (s.assignments || []).length > 0);
                if (first) setCurrentId(first.assignments[0].id);
            })
            .catch(() => alive && setIndexFailed(true));
        return () => {
            alive = false;
        };
        // Once per open.
    }, [base]);

    const seriesList = filterSeriesBySchool(index, school);
    const findItem = (id) => {
        for (const series of filterSeriesBySchool(index, 'all')) {
            const item = (series.assignments || []).find((a) => a.id === id);
            if (item) return { series, item };
        }
        return null;
    };
    const current = currentId ? findItem(currentId) : null;

    // 右の枠の中身は、選んだときに読む（1 度読んだものは覚えておく）。
    useEffect(() => {
        if (!current || details[current.item.id]) return;
        const { item } = current;
        setDetails((prev) => ({ ...prev, [item.id]: { loading: true } }));
        fetchStandardAssignment(base, item.id, item.version, doFetch)
            .then((json) => setDetails((prev) => ({ ...prev, [item.id]: { data: json } })))
            .catch(() => setDetails((prev) => ({ ...prev, [item.id]: { failed: true } })));
    }, [currentId, index]);

    // 学校の種類を変えたら、見えなくなった課題の選択と、右の枠の課題を外す（従属する入力は既定値に戻す）。
    const handleSchoolChange = useCallback(
        (e) => {
            const next = e.target.value;
            setSchool(next);
            const visible = new Set(
                filterSeriesBySchool(index, next).flatMap((s) => (s.assignments || []).map((a) => a.id)),
            );
            setChecked((prev) => prev.filter((id) => visible.has(id)));
            setCurrentId((prev) => {
                if (prev && visible.has(prev)) return prev;
                const first = filterSeriesBySchool(index, next).find((s) => (s.assignments || []).length > 0);
                return first ? first.assignments[0].id : null;
            });
        },
        [index],
    );
    const handleSelectItem = useCallback((e) => setCurrentId(e.currentTarget.dataset.itemId), []);
    const handleItemKeyDown = useCallback((e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setCurrentId(e.currentTarget.dataset.itemId);
        }
    }, []);
    const handleItemCheck = useCallback((e) => {
        const id = e.target.dataset.itemId;
        const on = e.target.checked;
        setChecked((prev) => (on ? [...prev.filter((x) => x !== id), id] : prev.filter((x) => x !== id)));
    }, []);
    const handleSeriesCheck = useCallback(
        (e) => {
            const series = filterSeriesBySchool(index, 'all').find((s) => s.id === e.target.dataset.seriesId);
            if (!series) return;
            const ids = (series.assignments || []).map((a) => a.id);
            const on = e.target.checked;
            setChecked((prev) =>
                on ? [...prev.filter((x) => !ids.includes(x)), ...ids] : prev.filter((x) => !ids.includes(x)),
            );
        },
        [index],
    );
    // チェックの欄を押しても、その行を右の枠に出す（行の押下に伝えない）。
    const stopPropagation = useCallback((e) => e.stopPropagation(), []);

    const targetIds = checked.length > 0 ? checked : current ? [current.item.id] : [];
    const handleSubmit = useCallback(
        async (e) => {
            e.preventDefault();
            if (!index || targetIds.length === 0 || preparing || isLoading) return;
            setPreparing(true);
            setPrepareFailed(false);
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
                setPrepareFailed(true);
                setPreparing(false);
                return;
            }
            setPreparing(false);
            onCreate(creations);
        },
        [index, targetIds, preparing, isLoading, base, intl, onCreate],
    );

    const busy = isLoading || preparing;
    const count = checked.length;
    const footer = (
        <>
            <ClassroomButton dataTestId="classroom-standard-cancel" onClick={onCancel}>
                <FormattedMessage
                    defaultMessage="Cancel"
                    description="Cancel button of the assignment create screen"
                    id="gui.classroom.board.createCancel"
                />
            </ClassroomButton>
            <span className={styles.standardFooterEnd}>
                <span className={styles.standardMuted} data-testid="classroom-standard-summary">
                    {count > 0 ? (
                        <FormattedMessage
                            defaultMessage="{count} chosen. Several go into the topic named after their unit."
                            description="Footer of the standard assignments: how many are checked (bulk create)"
                            id="gui.classroom.standard.summaryChecked"
                            values={{ count }}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Creates the one you are looking at."
                            description="Footer of the standard assignments: nothing checked, the shown one is created"
                            id="gui.classroom.standard.summaryOne"
                        />
                    )}
                </span>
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

    const detail = current && details[current.item.id];
    return (
        <TeacherSubView
            as="form"
            className={styles.standardView}
            closeLabel={intl.formatMessage(closeRowMessages.backToAssignments)}
            footer={footer}
            testId="classroom-standard-view"
            title={intl.formatMessage(standardMessages.title)}
            onClose={onCancel}
            onSubmit={handleSubmit}
        >
            <div className={styles.standardFilters}>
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
                        <option value="es">{intl.formatMessage(standardMessages.schoolEs)}</option>
                        <option value="jhs">{intl.formatMessage(standardMessages.schoolJhs)}</option>
                    </select>
                </label>
                <span className={styles.standardMuted}>
                    <FormattedMessage
                        defaultMessage="Standard assignments are lessons of one class hour each, made by Smalruby. You can change the assignments after creating them."
                        description="Explanation of the standard assignments on their create screen"
                        id="gui.classroom.standard.hint"
                    />
                </span>
            </div>
            {indexFailed || prepareFailed ? (
                <p className={styles.standardError} data-testid="classroom-standard-error" role="alert">
                    <FormattedMessage
                        defaultMessage="Could not load the standard assignments. Check the network and try again."
                        description="The standard assignments (index.json / assignment.json) could not be loaded"
                        id="gui.classroom.standard.loadFailed"
                    />
                </p>
            ) : null}
            <div className={styles.standardColumns}>
                <div className={styles.standardListColumn}>
                    <span className={styles.label}>
                        <FormattedMessage
                            defaultMessage="Units and hours (check to create several)"
                            description="Label of the list of units and hours of the standard assignments"
                            id="gui.classroom.standard.listLabel"
                        />
                    </span>
                    {/* R6: 件数で長さが変わる一覧なので、この枠の中だけスクロールする。 */}
                    <div className={styles.standardList} data-testid="classroom-standard-list">
                        {!index && !indexFailed ? (
                            <p className={styles.standardMuted}>
                                <FormattedMessage
                                    defaultMessage="Loading…"
                                    description="Shown while the counts of an opened assignment row load"
                                    id="gui.classroom.board.rowLoading"
                                />
                            </p>
                        ) : null}
                        {seriesList.map((series) => {
                            const ids = (series.assignments || []).map((a) => a.id);
                            const all = ids.length > 0 && ids.every((id) => checked.includes(id));
                            const some = ids.some((id) => checked.includes(id));
                            return (
                                <div
                                    key={series.id}
                                    className={styles.standardSeries}
                                    data-testid={`classroom-standard-series-${series.id}`}
                                >
                                    <div className={styles.standardSeriesHeader}>
                                        <SeriesCheckbox
                                            checked={all}
                                            label={series.title}
                                            mixed={some && !all}
                                            seriesId={series.id}
                                            onChange={handleSeriesCheck}
                                        />
                                        <span className={styles.standardSeriesTitle}>{series.title}</span>
                                        <span className={styles.standardSeriesMeta}>
                                            {SCHOOL_MESSAGES[series.schoolType]
                                                ? intl.formatMessage(SCHOOL_MESSAGES[series.schoolType])
                                                : series.schoolType}
                                            {'・'}
                                            <FormattedMessage
                                                defaultMessage="version {version}"
                                                description="The version of a standard assignment series"
                                                id="gui.classroom.standard.seriesVersion"
                                                values={{ version: series.version }}
                                            />
                                        </span>
                                    </div>
                                    {(series.assignments || []).map((item) => (
                                        <div
                                            key={item.id}
                                            aria-pressed={item.id === currentId}
                                            className={
                                                item.id === currentId
                                                    ? styles.standardItemCurrent
                                                    : styles.standardItem
                                            }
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
                                        </div>
                                    ))}
                                </div>
                            );
                        })}
                    </div>
                </div>
                {current ? (
                    <StandardDetail
                        assignment={detail && detail.data ? detail.data : null}
                        baseUrl={base}
                        failed={!!(detail && detail.failed)}
                        item={current.item}
                        series={current.series}
                    />
                ) : (
                    <span />
                )}
            </div>
        </TeacherSubView>
    );
};

TeacherStandardAssignments.propTypes = {
    /** 標準課題の置き場（既定は同じオリジンの `assignments/`）。テスト用。 */
    baseUrl: PropTypes.string,
    /** fetch（テスト用）。 */
    fetchFn: PropTypes.func,
    isLoading: PropTypes.bool,
    onCancel: PropTypes.func.isRequired,
    /** (creations) => void。buildStandardCreations の結果。 */
    onCreate: PropTypes.func.isRequired,
};

export default TeacherStandardAssignments;
