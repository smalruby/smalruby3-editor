/**
 * レッスン 5 の練習相手のボタン・自動の返事が、シマネコの役で、どの locale でも本当に効くこと。
 * 中身は test/helpers/lesson-goal-partner.js（役ごとにファイルを分けて並べて走らせる）。
 */
import { ROLES } from '../../../../src/lib/lessons/role-swap';
import { describePartnerButtons } from '../../../helpers/lesson-goal-partner';

describePartnerButtons(ROLES.SHIMACAT);
