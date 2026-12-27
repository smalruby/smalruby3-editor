/**
 * 標準課題から作った課題の、もとの標準課題を読む（#3037・EPIC #2086）。
 *
 * 課題の `standardSource`（`{id, version}`）から、目録の `index.json` を読んで id の単元と時間を引き、
 * 版を固定した `assignment.json`（`<単元>/v<版>/<時間>/`）を読んで、先生用の資料と新しい版があるかを出す。
 * 目録に無い id（前の形で作った課題）は読めない（'failed'）。新しい版の `assignment.json` は
 * ［違いを見る］［新しい版の内容にする］のときだけ読む（一度読んだら覚えておく）。
 * 判断は `lib/classroom-standard-assignments.js` の純粋関数が行う。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    fetchStandardAssignment,
    fetchStandardIndex,
    findStandardTime,
    newerStandardVersion,
    standardAssignmentsBaseUrl,
} from '../lib/classroom-standard-assignments.js';

const IDLE = Object.freeze({ key: null, status: 'idle', assignment: null, newerVersion: null, ref: null });

// 目録（index.json）は置き場ごとに 1 回だけ読む（課題の一覧と課題の画面の両方が使う）。失敗したものは覚えない。
const indexCache = new Map();

/**
 * @param {string} base - 標準課題の置き場
 * @param {Function} doFetch - fetch
 * @returns {Promise<?object>} index.json（読めなければ null）
 */
const loadIndex = (base, doFetch) => {
    if (!indexCache.has(base)) {
        const promise = fetchStandardIndex(base, doFetch).catch(() => {
            indexCache.delete(base);
            return null;
        });
        indexCache.set(base, promise);
    }
    return indexCache.get(base);
};

/** テスト用: 覚えた目録を忘れる。 */
export const resetStandardIndexCache = () => indexCache.clear();

/** @returns {string} 標準課題の置き場（エディタと同じオリジン） */
export const defaultStandardBaseUrl = () =>
    standardAssignmentsBaseUrl(typeof document === 'undefined' ? 'http://localhost/' : document.baseURI);

/**
 * @param {?{id: string, version: string}} standardSource - 課題の standardSource（無ければ null）
 * @param {object} [options] - options
 * @param {string} [options.baseUrl] - 標準課題の置き場
 * @param {Function} [options.fetchFn] - fetch
 * @returns {{status: string, assignment: ?object, newerVersion: ?string, baseUrl: string,
 *   loadVersion: Function}} 読んだもの。status は 'idle' / 'loading' / 'ready' / 'failed'
 */
const useStandardSource = (standardSource, { baseUrl, fetchFn } = {}) => {
    const base = baseUrl || defaultStandardBaseUrl();
    const doFetch = fetchFn || ((url) => fetch(url));
    const id = standardSource && standardSource.id;
    const version = standardSource && standardSource.version;
    const key = id && version ? `${id}@${version}` : null;
    const [state, setState] = useState(IDLE);
    // 読んだ版の assignment.json（Promise）。同じ版を 2 回読まない。
    const cacheRef = useRef(new Map());
    const keyRef = useRef(key);
    keyRef.current = key;

    useEffect(() => {
        if (!key) {
            setState(IDLE);
            return;
        }
        setState({ key, status: 'loading', assignment: null, newerVersion: null, ref: null });
        const source = { id, version };
        loadIndex(base, doFetch)
            .then((index) => {
                const found = findStandardTime(index, id);
                if (!found) return { index, ref: null, assignment: null };
                const ref = { unit: found.unit.name, name: found.time.name };
                return fetchStandardAssignment(base, { ...ref, version }, doFetch)
                    .catch(() => null)
                    .then((assignment) => ({ index, ref, assignment }));
            })
            .then(({ index, ref, assignment }) => {
                // 読んでいる間に別の課題・版になったら捨てる。
                if (keyRef.current !== key) return;
                if (assignment) cacheRef.current.set(`${id}@${version}`, Promise.resolve(assignment));
                setState({
                    key,
                    status: assignment ? 'ready' : 'failed',
                    assignment,
                    // 残した版が読めなくても、目録で引ければ新しい版は知らせる（［違いを見る］だけ出さない）。
                    newerVersion: ref ? newerStandardVersion(source, index) : null,
                    ref,
                });
            });
        // base と doFetch は呼ぶたびに作られるが、読み直すのは課題と版が変わったときだけ。
    }, [key]);

    const loadVersion = useCallback(
        (otherVersion) => {
            const cacheKey = `${id}@${otherVersion}`;
            if (!cacheRef.current.has(cacheKey)) {
                const ref = state.key === key ? state.ref : null;
                if (!ref) return Promise.reject(new Error(`Unknown standard assignment ${id}`));
                const promise = fetchStandardAssignment(base, { ...ref, version: otherVersion }, doFetch);
                // 失敗したものは覚えない（押し直したら読み直す）。
                promise.catch(() => cacheRef.current.delete(cacheKey));
                cacheRef.current.set(cacheKey, promise);
            }
            return cacheRef.current.get(cacheKey);
        },
        [id, base, key, state.key, state.ref],
    );

    const current = state.key === key ? state : IDLE;
    return {
        status: current.status,
        assignment: current.assignment,
        newerVersion: current.newerVersion,
        baseUrl: base,
        loadVersion,
    };
};

export default useStandardSource;

/**
 * 目録（index.json）を 1 回読む（フックを使えない所で使う。useStandardIndex と同じ覚えを使う）。
 * @returns {Promise<?object>} index.json（読めなければ null）
 */
export const loadStandardIndex = () => loadIndex(defaultStandardBaseUrl(), (url) => fetch(url));

/**
 * 目録（index.json）を読む。課題の一覧が「📘 第 N 時」の札を付けるのに使う（standardMarkNumbers）。
 * @param {boolean} enabled - 読むか（標準課題から作った課題があるときだけ読む）
 * @param {object} [options] - options
 * @param {string} [options.baseUrl] - 標準課題の置き場
 * @param {Function} [options.fetchFn] - fetch
 * @returns {?object} index.json（読むまで・読めなければ null）
 */
export const useStandardIndex = (enabled, { baseUrl, fetchFn } = {}) => {
    const base = baseUrl || defaultStandardBaseUrl();
    const [index, setIndex] = useState(null);
    useEffect(() => {
        if (!enabled || index) return;
        let alive = true;
        const doFetch = fetchFn || ((url) => fetch(url));
        loadIndex(base, doFetch).then((json) => {
            if (alive && json) setIndex(json);
        });
        return () => {
            alive = false;
        };
        // 読み直すのは、標準課題の課題が出てきたとき（と置き場が変わったとき）だけ。
    }, [enabled, base]);
    return index;
};
