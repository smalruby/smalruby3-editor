// Keep only the part of `cdk diff` output that says what will change, so two diffs of the
// same stack can be compared byte for byte.
//
// Deploy Infra uses it for prod changes that delete or replace resources: the diff a human
// read and approved (Environment `prod-risky`) must be the same as the diff right before
// `cdk deploy`. If prod or the code changed while the approval was pending, the deploy stops.
//
// Dropped: everything before the first `Stack <name>` line (build / publish progress, the
// change-set notice, deprecation warnings), progress lines that cdk may print later, blank
// lines, trailing spaces and ANSI colours.
//
// Masked: the new value of an `Expires` property (AppSync API key). CDK computes it from the
// time of synth (`Expiration.after(...)`), so it differs by seconds between the approved diff
// and the diff before deploy. The current value (`[-]`) is kept.
//
// CLI: node scripts/infra/normalize-cdk-diff.mjs < cdk-diff.txt > cdk-diff.norm
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ANSI_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

const NOISE_RE = [
    /^(start|success|fail):\s/,
    /^\[WARNING\]/,
    /^\s*use \{@link /,
    /^Hold on while we create a read-only change set/,
    /^AI agent detected/,
    /^◇ injected env/,
    /^✨\s+Synthesis time/,
];

const EXPIRES_RE = /\[~\] Expires$/;
const NEW_EPOCH_RE = /^(\s*[├└]─ \[\+\] )\d{9,11}$/;

function maskExpires(lines) {
    let inExpires = false;
    return lines.map(line => {
        if (EXPIRES_RE.test(line)) {
            inExpires = true;
            return line;
        }
        if (inExpires && NEW_EPOCH_RE.test(line)) {
            inExpires = false;
            return line.replace(NEW_EPOCH_RE, '$1<expires>');
        }
        if (!/^\s*[├└│]/.test(line)) {
            inExpires = false;
        }
        return line;
    });
}

export function normalizeCdkDiff(text) {
    const lines = String(text).replace(ANSI_RE, '').replace(/\r/g, '').split('\n');
    const start = lines.findIndex(line => /^Stack \S/.test(line));
    if (start === -1) {
        return '';
    }
    const kept = lines
        .slice(start)
        .map(line => line.replace(/\s+$/, ''))
        .filter(line => line !== '' && !NOISE_RE.some(re => re.test(line)));
    return maskExpires(kept)
        .join('\n')
        .concat('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const out = normalizeCdkDiff(fs.readFileSync(0, 'utf8'));
    if (out === '') {
        console.error('normalize-cdk-diff: no "Stack <name>" line in the cdk diff output');
        process.exit(1);
    }
    process.stdout.write(out);
}
