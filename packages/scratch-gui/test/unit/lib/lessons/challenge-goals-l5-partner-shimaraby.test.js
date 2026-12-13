/**
 * レッスン 5 の練習相手のボタン・自動の返事が、シマラビの役で、どの locale でも本当に効くこと。
 * 中身は test/helpers/lesson-goal-partner.js（役ごとにファイルを分けて並べて走らせる）。
 */
import { ROLES } from '../../../../src/lib/lessons/role-swap';
import { L5_IDS, describePartnerButtons } from '../../../helpers/lesson-goal-partner';

// 役ごとに分けたもう 1 つのファイル（シマネコの役）も、同じ L5_IDS を使う
test('every lesson 5 challenge is checked', () => {
    expect(L5_IDS).toHaveLength(5);
});

describePartnerButtons(ROLES.SHIMARABY);
