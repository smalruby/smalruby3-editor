'use strict';
/** 表のテスト用。本物の作業机・流れから番（boardTurns）を作って、表の行（boardRows）にする（#6060）。 */
const { boardTurns } = require('../src/monitor-board');
const { boardRows, inboxModel } = require('../src/monitor-inbox');
const { deskModel } = require('../src/monitor-desk');
const { forYouModel } = require('../src/human-action');

const TODAY = '2027-01-01';
/** @returns {object} 番号 → 番 */
function turnsOf(items, running = []) {
    const board = { items, running: running.map((issue) => ({ issue })), monitorQuestions: [] };
    const desk = deskModel({ board, inbox: inboxModel(board, null), forYou: forYouModel(board, {}), today: TODAY });
    return boardTurns({ board, desk, today: TODAY });
}
const tableRows = (groups, items, opts = {}) => boardRows(groups, items, { ...opts, turns: turnsOf(items, opts.running) });

module.exports = { turnsOf, tableRows };
