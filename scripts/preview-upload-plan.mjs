// Decide which files a branch preview deploy uploads (P2 of the preview cost fix).
//
// The preview used to upload every file of the build on every CI run (about 2,000 PUT a run), only
// to keep LastModified fresh for prune-old-assets.mjs. Most files do not change between commits:
// a hashed name (`gui.<hash>.js`, `chunks/<n>.<hash>.js`) or the monaco version directory means the
// same name has the same content, and the static files are copied as they are. Now a file is
// uploaded only when S3 has no object of that name, or the object's ETag is not the file's MD5.
// The prune reads the deploy history instead of LastModified (prune-old-assets.mjs).
//
// The ETag of an object is the MD5 of its content when it was uploaded in one part (the bucket uses
// SSE-S3). aws s3 cp uploads a file of MULTIPART_THRESHOLD or more in parts of MULTIPART_CHUNKSIZE,
// and the ETag is then the MD5 of the parts' MD5s with `-<parts>`. ci-cd.yml sets both values in the
// aws configuration, so the ETag computed here is the one S3 gives.
//
// The headers (Cache-Control, Content-Type, Content-Encoding) are not in the listing. When the
// rules that decide them change, the fingerprint changes, and the next deploy of every preview
// uploads every file once (the history keeps the fingerprint of the last deploy).
//
// CLI:
//   node scripts/preview-upload-plan.mjs fingerprint
//       prints the fingerprint of the upload rules.
//   node scripts/preview-upload-plan.mjs plan --src <build dir> --listing <list-objects-v2 JSON>
//       --prefix <key prefix> --history <history JSON> --out <list>
//       writes the relative paths to upload, one per line, and prints a summary.
import {createHash} from 'node:crypto';
import {open, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

import {PREVIEW_CACHE_CONTROL} from './cache-policy.mjs';
import {IGNORED_NAMES, listLocalFiles, parseHistory} from './prune-old-assets.mjs';

/** aws s3 cp uploads files of this size or more in parts (ci-cd.yml sets the same). */
export const MULTIPART_THRESHOLD = 8 * 1024 * 1024;

/** Size of one part (ci-cd.yml sets the same). */
export const MULTIPART_CHUNKSIZE = 8 * 1024 * 1024;

/**
 * Bump when the preview upload changes how it sets a header (Content-Type, Content-Encoding) in
 * ci-cd.yml, so every preview uploads its files again with the new headers.
 */
export const UPLOAD_RULES_VERSION = 1;

/**
 * Fingerprint of what the uploaded headers depend on.
 * @returns {string} A short hex digest.
 */
export const uploadFingerprint = () =>
    createHash('sha256')
        .update(JSON.stringify({v: UPLOAD_RULES_VERSION, cache: PREVIEW_CACHE_CONTROL}))
        .digest('hex')
        .slice(0, 16);

/**
 * ETag S3 gives a file uploaded by aws s3 cp with the thresholds above.
 * @param {string} file - Path of the file.
 * @returns {Promise<string>} The ETag without quotes.
 */
export const etagOf = async file => {
    const handle = await open(file, 'r');
    try {
        const {size} = await handle.stat();
        if (size < MULTIPART_THRESHOLD) {
            return createHash('md5')
                .update(await handle.readFile())
                .digest('hex');
        }
        const parts = createHash('md5');
        const buffer = Buffer.alloc(MULTIPART_CHUNKSIZE);
        let count = 0;
        for (let position = 0; position < size; position += MULTIPART_CHUNKSIZE) {
            const {bytesRead} = await handle.read(buffer, 0, MULTIPART_CHUNKSIZE, position);
            parts.update(createHash('md5').update(buffer.subarray(0, bytesRead)).digest());
            count += 1;
        }
        return `${parts.digest('hex')}-${count}`;
    } finally {
        await handle.close();
    }
};

/**
 * Plan the upload.
 * @param {object} options - Options.
 * @param {{[rel: string]: string}} options.localEtags - ETag of each file of the build.
 * @param {Array<{Key: string, ETag?: string}>} options.objects - Objects under the prefix.
 * @param {string} [options.prefix] - Key prefix of the deploy (`'<slug>/'`).
 * @param {{fingerprint: string}} options.history - History of the last deploy (parseHistory).
 * @param {string} options.fingerprint - Fingerprint of the current upload rules.
 * @returns {{upload: string[], unchanged: number, all: boolean}} Paths to upload (sorted), the
 *     number left as they are, and whether every file is uploaded because the rules changed.
 */
export const planUpload = ({localEtags, objects, prefix = '', history, fingerprint}) => {
    const all = history.fingerprint !== fingerprint;
    const remote = new Map();
    for (const {Key: key, ETag: etag} of objects) {
        if (key.startsWith(prefix) && typeof etag === 'string') {
            remote.set(key.slice(prefix.length), etag.replace(/"/g, ''));
        }
    }
    const upload = [];
    let unchanged = 0;
    for (const rel of Object.keys(localEtags).sort()) {
        if (all || remote.get(rel) !== localEtags[rel]) {
            upload.push(rel);
        } else {
            unchanged += 1;
        }
    }
    return {upload, unchanged, all};
};

const main = async argv => {
    const {positionals, values} = parseArgs({
        args: argv.slice(2),
        allowPositionals: true,
        options: {
            src: {type: 'string'},
            listing: {type: 'string'},
            prefix: {type: 'string', default: ''},
            history: {type: 'string'},
            out: {type: 'string'},
        },
    });
    const [command] = positionals;
    if (command === 'fingerprint') {
        console.log(uploadFingerprint());
        return;
    }
    if (command !== 'plan' || !values.src || !values.listing || !values.history || !values.out) {
        console.error(
            'usage: node scripts/preview-upload-plan.mjs fingerprint\n' +
                '       node scripts/preview-upload-plan.mjs plan --src <dir> --listing <json> ' +
                '--prefix <prefix> --history <json> --out <list>',
        );
        process.exit(2);
    }
    const listingText = (await readFile(values.listing, 'utf8')).trim();
    const objects = listingText ? (JSON.parse(listingText).Contents ?? []) : [];
    // A missing history (first deploy, or an old preview) uploads everything once.
    const history = parseHistory(await readFile(values.history, 'utf8').catch(() => ''));
    const localEtags = {};
    for (const rel of await listLocalFiles(values.src)) {
        if (IGNORED_NAMES.has(path.posix.basename(rel))) continue;
        localEtags[rel] = await etagOf(path.join(values.src, rel));
    }
    const plan = planUpload({
        localEtags,
        objects,
        prefix: values.prefix,
        history,
        fingerprint: uploadFingerprint(),
    });
    await writeFile(values.out, plan.upload.map(rel => `${rel}\n`).join(''));
    console.log(
        `upload ${values.prefix || '/'}: ${plan.upload.length} file(s), ` +
            `${plan.unchanged} unchanged${plan.all ? ' (upload rules changed: every file)' : ''}`,
    );
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main(process.argv).catch(error => {
        console.error(error);
        process.exit(1);
    });
}
