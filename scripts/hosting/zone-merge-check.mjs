// Check that a parent Route 53 zone already holds every record of its child zones (EPIC #2011 / issue #2880).
//
// `api.smalruby.app` and `preview.smalruby.app` are delegated to zones of their own. Before the
// delegation NS and the child zones are deleted, every record of each child (except its SOA and its
// apex NS) must also be in the `smalruby.app` zone with the same name, type and values — including
// records made by hand outside CDK. This script reads the zones and lists what is missing or
// different. It only runs `aws route53 list-*`; it changes nothing.
//
// CLI:
//   node scripts/hosting/zone-merge-check.mjs --parent smalruby.app \
//     --child api.smalruby.app --child preview.smalruby.app [--profile <aws profile>] [--json]
//
// A zone is `<name>` (looked up with the aws CLI) or `<name>=<file>` (saved JSON of
// `aws route53 list-resource-record-sets`).
//
// Output: nothing when the parent holds everything. Otherwise one `MISSING` / `DIFF` block per record
// set. TTL differences go to stderr as warnings only.
// Exit code: 0 = nothing missing, 1 = something missing or different, 2 = bad arguments / aws failure.
import {execFile} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

import {absoluteName, parseRoute53, toRecordSets} from './dns-compare.mjs';

/**
 * Find the apex of a zone from the SOA in `list-resource-record-sets` JSON.
 * @param {string} text - The JSON text.
 * @returns {string} The apex (lowercase, without the trailing dot).
 */
export const zoneApexOf = text => {
    const data = JSON.parse(text);
    const sets = Array.isArray(data) ? data : data.ResourceRecordSets;
    const soa = (sets || []).find(s => String(s.Type).toUpperCase() === 'SOA');
    if (!soa) throw new Error('route53: no SOA record; cannot tell the zone apex');
    return absoluteName(String(soa.Name), '.');
};

/**
 * Read one zone from `list-resource-record-sets` JSON.
 * @param {string} text - The JSON text.
 * @returns {{apex: string, records: object[]}} The zone.
 */
export const zoneFromRoute53 = text => {
    const apex = zoneApexOf(text);
    return {apex, records: parseRoute53(text, apex)};
};

/**
 * Parse `<name>` or `<name>=<file>`.
 * @param {string} spec - The zone argument.
 * @returns {{name: string, file: (string|null)}} The zone name and the saved file, if any.
 */
export const parseZoneSpec = spec => {
    const m = /^([^=]+?)(?:=(.+))?$/.exec(spec || '');
    if (!m) throw new Error(`zone must be <name> or <name>=<file> (got ${spec})`);
    return {name: absoluteName(m[1].trim(), '.'), file: m[2] || null};
};

/**
 * Pick the hosted zone id from `list-hosted-zones-by-name` JSON.
 * @param {string} text - The JSON text.
 * @param {string} name - The zone name.
 * @returns {string} The hosted zone id (without `/hostedzone/`).
 */
export const findHostedZoneId = (text, name) => {
    const zones = (JSON.parse(text).HostedZones || [])
        .filter(z => absoluteName(String(z.Name), '.') === name && !(z.Config && z.Config.PrivateZone));
    if (zones.length === 0) throw new Error(`no public hosted zone named ${name}`);
    if (zones.length > 1) {
        throw new Error(`${zones.length} public hosted zones are named ${name}; save the right one with ` +
            '`aws route53 list-resource-record-sets --hosted-zone-id <id>` and pass <name>=<file>');
    }
    return String(zones[0].Id).replace(/^\/hostedzone\//, '');
};

const execFileP = promisify(execFile);

const runAws = async args => {
    try {
        return (await execFileP('aws', args, {timeout: 60000, maxBuffer: 64 * 1024 * 1024})).stdout;
    } catch (err) {
        throw new Error(`aws ${args.join(' ')} failed: ${String(err.stderr || err.message).trim()}`);
    }
};

/**
 * Load a zone from a saved file or, without one, with the aws CLI (read-only `list-*` calls).
 * @param {{name: string, file: (string|null)}} spec - Result of `parseZoneSpec`.
 * @param {object} [options] - Options.
 * @param {string} [options.profile] - AWS profile passed to the aws CLI.
 * @param {Function} [options.run] - `(args) => Promise<string>`; replaced in tests.
 * @param {Function} [options.readFile] - `(path) => string`; replaced in tests.
 * @returns {Promise<{apex: string, records: object[]}>} The zone.
 */
export const loadZone = async (spec, options = {}) => {
    let text;
    if (spec.file) {
        text = (options.readFile || (p => readFileSync(p, 'utf8')))(spec.file);
    } else {
        const run = options.run || runAws;
        const extra = ['--output', 'json', ...(options.profile ? ['--profile', options.profile] : [])];
        const id = findHostedZoneId(
            await run(['route53', 'list-hosted-zones-by-name', '--dns-name', `${spec.name}.`, ...extra]), spec.name);
        text = await run(['route53', 'list-resource-record-sets', '--hosted-zone-id', id, ...extra]);
    }
    const zone = zoneFromRoute53(text);
    if (zone.apex !== spec.name) throw new Error(`${spec.file || spec.name}: SOA says the zone is ${zone.apex}, not ${spec.name}`);
    return zone;
};

/**
 * Check that every record set of the child (except its apex NS; SOA is never read) is in the parent
 * with the same values. Records that only the parent has are not reported.
 * @param {{apex: string, records: object[]}} child - The child zone.
 * @param {{apex: string, records: object[]}} parent - The parent zone.
 * @returns {{problems: object[], warnings: object[]}} `problems` are `missing` / `differ` rows;
 *   `warnings` are TTL differences.
 */
export const checkZoneMerge = (child, parent) => {
    if (!child.apex.endsWith(`.${parent.apex}`)) throw new Error(`${child.apex} is not under ${parent.apex}`);
    const childSets = toRecordSets(child.records.filter(r => !(r.type === 'NS' && r.name === child.apex)));
    const parentSets = toRecordSets(parent.records);
    const problems = [];
    const warnings = [];
    for (const key of [...childSets.keys()].sort()) {
        const c = childSets.get(key);
        const p = parentSets.get(key);
        const row = {zone: child.apex, name: c.name, type: c.type, child: c.values, parent: p ? p.values : []};
        if (!p) {
            problems.push({status: 'missing', ...row});
        } else if (c.values.join('\n') !== p.values.join('\n')) {
            problems.push({status: 'differ', ...row});
        } else if (c.ttl !== null && p.ttl !== null && c.ttl !== p.ttl) {
            warnings.push({...row, ttlChild: c.ttl, ttlParent: p.ttl});
        }
    }
    return {problems, warnings};
};

/**
 * Turn the problems into lines for people (empty when there are none).
 * @param {{problems: object[]}} result - Result of `checkZoneMerge`.
 * @returns {string} The report.
 */
export const formatProblems = ({problems}) => problems.map(p => {
    const lines = [`${p.status === 'missing' ? 'MISSING' : 'DIFF   '} ${p.name} ${p.type}`,
        `        child:  ${p.child.join(' | ')}`];
    if (p.status === 'differ') lines.push(`        parent: ${p.parent.join(' | ')}`);
    return `${lines.join('\n')}\n`;
}).join('');

const parseArgs = argv => {
    const opts = {children: [], json: false};
    for (let i = 0; i < argv.length; i++) {
        const k = argv[i];
        const v = () => {
            if (i + 1 >= argv.length) throw new Error(`${k} needs a value`);
            return argv[++i];
        };
        if (k === '--parent') opts.parent = parseZoneSpec(v());
        else if (k === '--child') opts.children.push(parseZoneSpec(v()));
        else if (k === '--profile') opts.profile = v();
        else if (k === '--json') opts.json = true;
        else throw new Error(`unknown argument: ${k}`);
    }
    if (!opts.parent || opts.children.length === 0) throw new Error('--parent and at least one --child are required');
    return opts;
};

const main = async argv => {
    const opts = parseArgs(argv);
    const parent = await loadZone(opts.parent, {profile: opts.profile});
    const problems = [];
    const warnings = [];
    for (const spec of opts.children) {
        const result = checkZoneMerge(await loadZone(spec, {profile: opts.profile}), parent);
        problems.push(...result.problems);
        warnings.push(...result.warnings);
    }
    if (opts.json) {
        if (problems.length || warnings.length) process.stdout.write(`${JSON.stringify({problems, warnings}, null, 2)}\n`);
    } else {
        process.stdout.write(formatProblems({problems}));
    }
    for (const w of warnings) {
        process.stderr.write(`warn: TTL ${w.name} ${w.type} child=${w.ttlChild} parent=${w.ttlParent}\n`);
    }
    return problems.length ? 1 : 0;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main(process.argv.slice(2)).then(code => {
        process.exitCode = code;
    }, err => {
        process.stderr.write(`zone-merge-check: ${err.message}\n`);
        process.exitCode = 2;
    });
}
