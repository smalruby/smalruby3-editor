// Record the GitHub stars and the repository traffic (views, clones, referrers, popular pages)
// of smalruby3-editor, and write a summary per month.
//
// The traffic API of GitHub keeps only the last 14 days. A scheduled workflow
// (.github/workflows/repo-stats.yml) runs `collect` every day and commits the store to the
// `repo-stats` branch, so the days older than 14 days stay. See docs/repo-stats/README.md.
//
// Only counts, referrer domains and page paths are stored: nothing that identifies a person
// (no stargazer names, no visitor data).
//
// CLI:
//   node scripts/repo-stats/repo-stats.mjs collect <stats.json> [--date YYYY-MM-DD]
//       GH_TOKEN: a token that can read the traffic (Administration: read). Without it,
//       only the stars are recorded.
//   node scripts/repo-stats/repo-stats.mjs summary <stats.json> [YYYY-MM ...]
import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

export const STORE_VERSION = 1;

// The traffic API returns the last 14 days.
export const TRAFFIC_WINDOW_DAYS = 14;

// The referrers and the popular pages are 14-day totals, not per day. A snapshot once a week
// leaves no gap between two snapshots and keeps the file small.
export const SNAPSHOT_INTERVAL_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

const toDate = ms => new Date(ms).toISOString().slice(0, 10);
const toMs = date => Date.parse(`${date}T00:00:00Z`);
const num = v => (Number.isFinite(v) ? v : 0);

/**
 * An empty store.
 * @returns {object} The store with no records.
 */
export const emptyStore = () => ({version: STORE_VERSION, stars: {}, traffic: {}, referrers: {}, paths: {}});

/**
 * Fill the missing sections of a store read from a file.
 * @param {object|null} data - The parsed file, or null when there is no file yet.
 * @returns {object} A store with all the sections.
 */
export const normalizeStore = data => {
    const store = emptyStore();
    if (!data || typeof data !== 'object') return store;
    for (const key of ['stars', 'traffic', 'referrers', 'paths']) {
        if (data[key] && typeof data[key] === 'object') store[key] = {...data[key]};
    }
    return store;
};

/**
 * Record the counts of the repository (GET /repos/{owner}/{repo}) on a date.
 * @param {object} store - The store.
 * @param {string} date - The date of the record (YYYY-MM-DD, UTC).
 * @param {object} repo - The repository from the API.
 * @returns {object} The new store.
 */
export const mergeRepo = (store, date, repo) => ({
    ...store,
    stars: {
        ...store.stars,
        [date]: {
            stars: num(repo.stargazers_count),
            forks: num(repo.forks_count),
            watchers: num(repo.subscribers_count),
        },
    },
});

/**
 * Record the views and the clones per day. A day the API returns is overwritten (the newer value
 * is more complete). A day of the 14-day window that the API left out has no visit: it is
 * recorded as zero, unless it is already recorded.
 * @param {object} store - The store.
 * @param {string} date - The date of the collection (YYYY-MM-DD, UTC).
 * @param {object} traffic - The responses.
 * @param {object} traffic.views - GET /repos/{owner}/{repo}/traffic/views.
 * @param {object} traffic.clones - GET /repos/{owner}/{repo}/traffic/clones.
 * @returns {object} The new store.
 */
export const mergeTraffic = (store, date, {views, clones}) => {
    const fetched = {};
    const entry = d => {
        fetched[d] ||= {views: 0, viewsUniques: 0, clones: 0, clonesUniques: 0};
        return fetched[d];
    };
    for (const v of views?.views || []) {
        const e = entry(String(v.timestamp).slice(0, 10));
        e.views = num(v.count);
        e.viewsUniques = num(v.uniques);
    }
    for (const c of clones?.clones || []) {
        const e = entry(String(c.timestamp).slice(0, 10));
        e.clones = num(c.count);
        e.clonesUniques = num(c.uniques);
    }
    const traffic = {...store.traffic};
    const end = toMs(date);
    for (let i = TRAFFIC_WINDOW_DAYS - 1; i >= 0; i--) {
        const d = toDate(end - i * DAY_MS);
        if (!fetched[d] && !traffic[d]) {
            traffic[d] = {views: 0, viewsUniques: 0, clones: 0, clonesUniques: 0};
        }
    }
    Object.assign(traffic, fetched);
    return {...store, traffic};
};

/**
 * Whether to take a new snapshot of the referrers and the popular pages.
 * @param {object} snapshots - The snapshots so far, by date.
 * @param {string} date - The date of the collection.
 * @returns {boolean} True when the last snapshot is a week old or more.
 */
export const shouldSnapshot = (snapshots, date) => {
    const dates = Object.keys(snapshots || {}).sort();
    if (dates.length === 0) return true;
    const last = dates[dates.length - 1];
    return toMs(date) - toMs(last) >= SNAPSHOT_INTERVAL_DAYS * DAY_MS;
};

/**
 * Record a snapshot of the referrers (domains) and the popular pages (paths of the repository),
 * once a week.
 * @param {object} store - The store.
 * @param {string} date - The date of the collection.
 * @param {object} popular - The responses.
 * @param {Array} popular.referrers - GET /repos/{owner}/{repo}/traffic/popular/referrers.
 * @param {Array} popular.paths - GET /repos/{owner}/{repo}/traffic/popular/paths.
 * @returns {object} The new store.
 */
export const mergePopular = (store, date, {referrers, paths}) => {
    if (!shouldSnapshot(store.referrers, date)) return store;
    return {
        ...store,
        referrers: {
            ...store.referrers,
            [date]: (referrers || []).map(r => ({
                referrer: String(r.referrer),
                count: num(r.count),
                uniques: num(r.uniques),
            })),
        },
        paths: {
            ...store.paths,
            [date]: (paths || []).map(p => ({
                path: String(p.path),
                title: String(p.title ?? ''),
                count: num(p.count),
                uniques: num(p.uniques),
            })),
        },
    };
};

const datesIn = (records, month) =>
    Object.keys(records || {})
        .filter(d => d.startsWith(`${month}-`))
        .sort();

const daysInMonth = month => {
    const [y, m] = month.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/**
 * The summary of a month.
 * @param {object} store - The store.
 * @param {string} month - The month (YYYY-MM).
 * @returns {object} The stars at the end of the month and their change from the last month,
 *   the views and the clones added up over the recorded days, and the last snapshot of the
 *   referrers and the popular pages in the month.
 */
export const summarizeMonth = (store, month) => {
    const starDates = datesIn(store.stars, month);
    const last = starDates.length ? store.stars[starDates[starDates.length - 1]] : null;
    const before = Object.keys(store.stars)
        .filter(d => d < `${month}-01`)
        .sort();
    const previous = before.length ? store.stars[before[before.length - 1]] : null;

    const trafficDates = datesIn(store.traffic, month);
    const sum = key => trafficDates.reduce((acc, d) => acc + num(store.traffic[d][key]), 0);

    const popularDates = datesIn(store.referrers, month);
    const popularDate = popularDates.length ? popularDates[popularDates.length - 1] : null;

    return {
        month,
        stars: last ? last.stars : null,
        starsGained: last && previous ? last.stars - previous.stars : null,
        forks: last ? last.forks : null,
        views: sum('views'),
        viewsUniques: sum('viewsUniques'),
        clones: sum('clones'),
        clonesUniques: sum('clonesUniques'),
        trafficDays: trafficDates.length,
        daysInMonth: daysInMonth(month),
        popularDate,
        referrers: popularDate ? store.referrers[popularDate] : [],
        paths: popularDate ? store.paths[popularDate] || [] : [],
    };
};

const monthsOf = store => {
    const months = new Set();
    for (const key of ['stars', 'traffic', 'referrers']) {
        for (const d of Object.keys(store[key] || {})) months.add(d.slice(0, 7));
    }
    return [...months];
};

const signed = n => (n > 0 ? `+${n}` : `${n}`);
// Escape the backslash first, so that an escaped pipe in the input cannot end the cell.
const cell = s => String(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|');

/**
 * Write the summary per month in markdown, the newest month first.
 * @param {object} store - The store.
 * @param {string[]} [months] - The months to write (YYYY-MM). All the months by default.
 * @returns {string} The markdown.
 */
export const formatSummary = (store, months) => {
    const list = (months && months.length ? [...months] : monthsOf(store)).sort().reverse();
    const lines = [
        '# smalruby3-editor の star と訪問（月ごと）',
        '',
        '`scripts/repo-stats/repo-stats.mjs` が `stats.json` から作る。見方は `docs/repo-stats/README.md`。',
        '訪問者の数は、日ごとの訪問者の数を足したもの（同じ人が 2 日来ると 2 と数える）。',
    ];
    for (const month of list) {
        const s = summarizeMonth(store, month);
        let star = '—';
        if (s.stars !== null) star = s.starsGained === null ? `${s.stars}` : `${s.stars}（${signed(s.starsGained)}）`;
        lines.push(
            '',
            `## ${month}`,
            '',
            '| 項目 | 数 |',
            '|---|---|',
            `| star | ${star} |`,
            `| fork | ${s.forks === null ? '—' : s.forks} |`,
            `| 訪問（views） | ${s.views}（訪問者 ${s.viewsUniques}） |`,
            `| clone | ${s.clones}（clone した人 ${s.clonesUniques}） |`,
            `| 訪問を記録した日 | ${s.trafficDays} / ${s.daysInMonth} 日 |`,
        );
        if (s.popularDate) {
            lines.push('', `### 参照元（${s.popularDate} までの 14 日）`, '');
            if (s.referrers.length) {
                lines.push('| 参照元 | 訪問 | 訪問者 |', '|---|---|---|');
                for (const r of s.referrers) lines.push(`| ${cell(r.referrer)} | ${r.count} | ${r.uniques} |`);
            } else {
                lines.push('（なし）');
            }
            lines.push('', `### よく見られるページ（${s.popularDate} までの 14 日）`, '');
            if (s.paths.length) {
                lines.push('| ページ | 訪問 | 訪問者 |', '|---|---|---|');
                for (const p of s.paths) lines.push(`| ${cell(p.path)} | ${p.count} | ${p.uniques} |`);
            } else {
                lines.push('（なし）');
            }
        }
    }
    return `${lines.join('\n')}\n`;
};

const sortKeys = value => {
    if (Array.isArray(value)) return value.map(sortKeys);
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.keys(value)
                .sort()
                .map(k => [k, sortKeys(value[k])]),
        );
    }
    return value;
};

/**
 * The store as the text of the file (keys sorted, so that the diffs stay small).
 * @param {object} store - The store.
 * @returns {string} The JSON text.
 */
export const serializeStore = store => `${JSON.stringify(sortKeys(store), null, 2)}\n`;

const readStore = async file => {
    try {
        return normalizeStore(JSON.parse(await readFile(file, 'utf8')));
    } catch (e) {
        if (e.code === 'ENOENT') return emptyStore();
        throw e;
    }
};

const api = async (repo, path, token) => {
    const headers = {Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {headers});
    if (!res.ok) {
        const accepted = res.headers.get('x-accepted-github-permissions');
        throw new Error(
            `GET /repos/${repo}${path}: HTTP ${res.status}${accepted ? ` (needs ${accepted})` : ''}`,
        );
    }
    return res.json();
};

const collect = async (file, date) => {
    const repo = process.env.REPO_STATS_REPO || process.env.GITHUB_REPOSITORY || 'smalruby/smalruby3-editor';
    const token = process.env.GH_TOKEN || '';
    let store = await readStore(file);
    store = mergeRepo(store, date, await api(repo, '', token));
    let failure = null;
    if (token) {
        try {
            const [views, clones, referrers, paths] = await Promise.all([
                api(repo, '/traffic/views?per=day', token),
                api(repo, '/traffic/clones?per=day', token),
                api(repo, '/traffic/popular/referrers', token),
                api(repo, '/traffic/popular/paths', token),
            ]);
            store = mergeTraffic(store, date, {views, clones});
            store = mergePopular(store, date, {referrers, paths});
        } catch (e) {
            failure = e;
        }
    } else {
        console.log('::warning::GH_TOKEN is not set: recorded the stars only, not the traffic.');
    }
    // Keep what was collected (the stars) even when the traffic failed.
    await writeFile(file, serializeStore(store));
    if (failure) throw failure;
};

const main = async argv => {
    const [command, file, ...rest] = argv;
    if (command === 'collect' && file) {
        const i = rest.indexOf('--date');
        const date = i >= 0 ? rest[i + 1] : toDate(Date.now());
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('--date must be YYYY-MM-DD');
        await collect(file, date);
        return;
    }
    if (command === 'summary' && file) {
        if (rest.some(m => !/^\d{4}-\d{2}$/.test(m))) throw new Error('months must be YYYY-MM');
        process.stdout.write(formatSummary(await readStore(file), rest));
        return;
    }
    throw new Error(
        'usage: repo-stats.mjs collect <stats.json> [--date YYYY-MM-DD] | summary <stats.json> [YYYY-MM ...]',
    );
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main(process.argv.slice(2)).catch(e => {
        console.error(e.message);
        process.exit(1);
    });
}
