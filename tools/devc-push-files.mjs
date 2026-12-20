#!/usr/bin/env node
// devc-push-files: copy the files a host program writes (the host Playwright MCP's
// screenshots and snapshots) into the dev container, over `docker exec -i`.
//
//   node devc-push-files.mjs --workspace-folder <dir> --from <host dir> [--to <container dir>]
//   node devc-push-files.mjs --container <id> --from <host dir> --to <container dir>
//
// Why not let the host program write into the shared checkout's tmp/ directly: the
// container's root can change that directory (for example, plant a symlink to a host
// file), and a host program writing there would follow it on the host. Here the host
// program writes only into a host-only directory, and the copy is written by a shell
// inside the container, so a planted symlink resolves inside the container.
//
// The default --to is /app/tmp/to-ai-files/playwright. A file at <from>/a/b.png goes to
// <to>/a/b.png. Names with anything but [A-Za-z0-9._-] in a path segment are skipped.

import {execFileSync, spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;

export const safeRelative = (rel) => {
    const parts = rel.split(path.sep);
    return parts.length > 0 && parts.every((p) => SAFE_SEGMENT.test(p) && p !== '.' && p !== '..');
};

const parseArgs = (argv) => {
    const a = {container: '', folder: '', from: '', to: '/app/tmp/to-ai-files/playwright'};
    for (let i = 0; i < argv.length; i++) {
        const k = argv[i];
        const v = argv[i + 1];
        if (k === '--container') a.container = v;
        else if (k === '--workspace-folder') a.folder = path.resolve(v);
        else if (k === '--from') a.from = path.resolve(v);
        else if (k === '--to') a.to = v;
        else throw new Error(`unknown argument: ${k}`);
        i++;
    }
    if (!a.container && !a.folder) throw new Error('give --workspace-folder or --container');
    if (!a.from) throw new Error('give --from');
    if (!a.to.startsWith('/')) throw new Error('--to must be an absolute path in the container');
    return a;
};

const log = (...a) => process.stderr.write(`[push] ${a.join(' ')}\n`);

const findContainer = (a) => {
    if (a.container) return a.container;
    const out = execFileSync('docker', ['ps', '-q', '--filter', `label=devcontainer.local_folder=${a.folder}`], {
        encoding: 'utf8',
    })
        .trim()
        .split('\n')
        .filter(Boolean);
    if (out.length > 1) throw new Error(`more than one running dev container for ${a.folder}`);
    return out[0] || '';
};

// Regular files only (no symlinks, no directories that are symlinks), with their stats.
const listFiles = (root) => {
    const files = [];
    const walk = (dir) => {
        let entries;
        try {
            entries = fs.readdirSync(dir, {withFileTypes: true});
        } catch {
            return;
        }
        for (const e of entries) {
            const p = path.join(dir, e.name);
            if (e.isDirectory()) walk(p);
            else if (e.isFile()) {
                try {
                    const st = fs.lstatSync(p);
                    if (st.isFile()) files.push({p, rel: path.relative(root, p), size: st.size, mtime: st.mtimeMs});
                } catch {
                    // removed meanwhile
                }
            }
        }
    };
    walk(root);
    return files;
};

const pushOne = (cid, file, target) =>
    new Promise((resolve) => {
        // $1 is the target path, given as an argument (not pasted into the script).
        const script = 'mkdir -p "$(dirname "$1")" && cat > "$1.part" && mv -f "$1.part" "$1"';
        const child = spawn('docker', ['exec', '-i', cid, 'sh', '-c', script, 'sh', target], {
            stdio: ['pipe', 'ignore', 'inherit'],
        });
        fs.createReadStream(file).on('error', () => child.stdin.end()).pipe(child.stdin);
        child.on('exit', (code) => resolve(code === 0));
        child.on('error', () => resolve(false));
    });

const main = () => {
    const args = parseArgs(process.argv.slice(2));
    fs.mkdirSync(args.from, {recursive: true});
    const pushed = new Map(); // rel -> "size:mtime"
    const seen = new Map(); // rel -> "size:mtime" from the previous scan (wait until it stops changing)
    let running = false;
    let again = false;

    const scan = async () => {
        if (running) {
            again = true;
            return;
        }
        running = true;
        try {
            let cid = '';
            try {
                cid = findContainer(args);
            } catch (e) {
                log(e.message);
            }
            for (const f of listFiles(args.from)) {
                const stamp = `${f.size}:${f.mtime}`;
                if (pushed.get(f.rel) === stamp) continue;
                if (!safeRelative(f.rel)) {
                    if (pushed.get(f.rel) !== 'skipped') log(`skipped (unsafe name): ${JSON.stringify(f.rel)}`);
                    pushed.set(f.rel, 'skipped');
                    continue;
                }
                // Copy a file only when two scans saw the same size and time (it is written).
                if (seen.get(f.rel) !== stamp) {
                    seen.set(f.rel, stamp);
                    again = true;
                    continue;
                }
                if (!cid) continue;
                const target = path.posix.join(args.to, ...f.rel.split(path.sep));
                if (await pushOne(cid, f.p, target)) {
                    pushed.set(f.rel, stamp);
                    log(`copied ${f.rel} -> ${target}`);
                } else {
                    log(`could not copy ${f.rel}; will retry`);
                }
            }
        } finally {
            running = false;
            if (again) {
                again = false;
                setTimeout(scan, 200);
            }
        }
    };

    try {
        fs.watch(args.from, {recursive: true}, () => setTimeout(scan, 100));
    } catch {
        // recursive watch is not available everywhere; the timer below still works
    }
    setInterval(scan, 2000);
    log(`watching ${args.from} -> container ${args.to}`);
    scan();
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    try {
        main();
    } catch (e) {
        log(e.message);
        process.exit(2);
    }
}
