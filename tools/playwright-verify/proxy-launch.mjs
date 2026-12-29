/**
 * chromium.launch に HTTPS_PROXY を渡す（`on-preview.mjs` が `node --import` で先に読みこむ）。
 *
 * chromium は HTTPS_PROXY を読まないので、コンテナの中の確かめのスクリプトは、そのままではプレビューの URL を
 * 開けない。スクリプトを 1 本ずつ直さずに済むよう、ここで launch を包む。
 * playwright は流すスクリプトの場所から探す。このファイルの場所から探すと、別の作業場のスクリプトを流したときに
 * 別の playwright を包んでしまい、効かないことがある。
 */
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(path.resolve(process.argv[1]))('playwright');
const { proxyLaunchOptions } = createRequire(import.meta.url)('../autopilot/src/pw-check.js');

const launch = chromium.launch.bind(chromium);
chromium.launch = (options = {}) => launch({ ...proxyLaunchOptions(process.env), ...options });
