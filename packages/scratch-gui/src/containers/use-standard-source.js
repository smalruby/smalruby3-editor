/**
 * 標準課題から作った課題の、もとの標準課題を読む（#3037・EPIC #2086）。
 *
 * 課題の `standardSource`（`{id, version}`）から、版を固定した `assignment.json` と
 * `index.json` を読み、先生用の資料と新しい版があるかを出す。新しい版の `assignment.json` は
 * ［違いを見る］［新しい版の内容にする］のときだけ読む（一度読んだら覚えておく）。
 * 判断は `lib/classroom-standard-assignments.js` の純粋関数が行う。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    fetchStandardAssignment,
    fetchStandardIndex,
    newerStandardVersion,
    standardAssignmentsBaseUrl,
} from '../lib/classroom-standard-assignments.js';

const IDLE = Object.freeze({ key: null, status: 'idle', assignment: null, newerVersion: null });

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
        setState({ key, status: 'loading', assignment: null, newerVersion: null });
        const source = { id, version };
        Promise.all([
            fetchStandardAssignment(base, id, version, doFetch).catch(() => null),
            fetchStandardIndex(base, doFetch).catch(() => null),
        ]).then(([assignment, index]) => {
            // 読んでいる間に別の課題・版になったら捨てる。
            if (keyRef.current !== key) return;
            if (assignment) cacheRef.current.set(`${id}@${version}`, Promise.resolve(assignment));
            setState({
                key,
                status: assignment ? 'ready' : 'failed',
                assignment,
                newerVersion: newerStandardVersion(source, index),
            });
        });
        // base と doFetch は呼ぶたびに作られるが、読み直すのは課題と版が変わったときだけ。
    }, [key]);

    const loadVersion = useCallback(
        (otherVersion) => {
            const cacheKey = `${id}@${otherVersion}`;
            if (!cacheRef.current.has(cacheKey)) {
                const promise = fetchStandardAssignment(base, id, otherVersion, doFetch);
                // 失敗したものは覚えない（押し直したら読み直す）。
                promise.catch(() => cacheRef.current.delete(cacheKey));
                cacheRef.current.set(cacheKey, promise);
            }
            return cacheRef.current.get(cacheKey);
        },
        [id, base],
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
