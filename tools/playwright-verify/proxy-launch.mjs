/**
 * chromium.launch に HTTPS_PROXY を渡す（`on-preview` が `node --import` で先に読みこむ）。
 *
 * chromium は HTTPS_PROXY を読まないので、コンテナの中の確かめのスクリプトは、そのままではプレビューの URL を
 * 開けない。スクリプトを 1 本ずつ直さずに済むよう、起動のところだけを包む。スクリプトが proxy を渡していれば、そちらを使う。
 */
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const { proxyLaunchOptions } = createRequire(import.meta.url)('../autopilot/src/pw-check.js');
const launch = chromium.launch.bind(chromium);
chromium.launch = (options = {}) => launch({ ...proxyLaunchOptions(process.env), ...options });
