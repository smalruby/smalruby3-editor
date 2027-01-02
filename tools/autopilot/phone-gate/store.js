'use strict';
/**
 * store.js — スマホの入口の置き場（#6123・f11）。既定は Mac の ~/.config/smalruby-phone/（フォルダ 0700・ファイル 0600）。
 * 鍵・証明書・覚えた iPhone は、ここだけに置く。リポジトリ・コンテナ・GitHub・記録には出さない。
 *
 * | ファイル | 中身 |
 * |---|---|
 * | certs.json | もとの証明書と Mac の証明書（鍵も） |
 * | devices.json | QR コードの印に使う値と、覚えた iPhone の公開鍵・日付。前に QR コードを読んだ鍵の番号 |
 * | door.json | 家の Wi-Fi のルーターの番地と、人間・まちがいで閉じた時刻 |
 * | settings.json | 人間が書く設定（無くてよい） |
 *
 * License: MIT（tools/autopilot/LICENSE）
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

/**
 * @param {string} dir 置き場
 * @returns {{load: Function, settings: Function, saveCerts: Function, saveDevices: Function, saveDoor: Function}}
 */
function createStore(dir) {
    const file = (name) => path.join(dir, name);
    const read = (name) => {
        let text;
        try {
            text = fs.readFileSync(file(name), 'utf8');
        } catch (e) {
            if (e.code === 'ENOENT') return null;
            throw e;
        }
        try {
            return JSON.parse(text);
        } catch {
            // 空として進むと、覚えた iPhone や証明書を、次の書きこみで消してしまう
            throw new Error(`${name} がこわれている。中身を確かめるか、ファイルを消してやり直す`);
        }
    };
    const write = (name, data) => {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        fs.chmodSync(dir, 0o700);
        const tmp = file(`${name}.${process.pid}.tmp`);
        fs.rmSync(tmp, { force: true });
        fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600, flag: 'wx' });
        fs.renameSync(tmp, file(name)); // 途中で止まっても、半分だけのファイルを残さない
    };
    return {
        settings: () => read('settings.json') || {},
        load() {
            const certs = read('certs.json') || { root: null, leaf: null };
            let kept = read('devices.json');
            if (!kept) {
                kept = { secret: crypto.randomBytes(32).toString('base64'), devices: [] };
                write('devices.json', kept);
            }
            if (!Array.isArray(kept.devices) || typeof kept.secret !== 'string') throw new Error('devices.json の形がちがう');
            const door = read('door.json') || { homes: [], human: 0, mistakes: 0 };
            // 形がちがうまま進むと、閉じたはずの入口を開けてしまう
            if (!Array.isArray(door.homes) || ![door.human, door.mistakes].every(Number.isFinite)) throw new Error('door.json の形がちがう');
            return { certs, secret: Buffer.from(kept.secret, 'base64'), devices: kept.devices, past: kept.past || [], door };
        },
        saveCerts: (certs) => write('certs.json', certs),
        saveDevices: (secret, devices, past) => write('devices.json', { secret: secret.toString('base64'), devices, past }),
        saveDoor: (door) => write('door.json', door),
    };
}

module.exports = { createStore };
