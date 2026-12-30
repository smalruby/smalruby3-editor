# -*- coding: utf-8 -*-
"""render-assignments.mjs が作った PDF を、smalruby3-editor の assignments/sensor-control/ へ置く。

    python3 assignments/src/d3-keisoku-seigyo-10h/publish-assignments.py assignments <版> [--replace-unreleased]

- assignments/sensor-control/v<版>/ に版を固定して置き、assignments/sensor-control/ （最新）を同じ中身にする。
  版は単元で 1 つ。1 時間だけ直しても単元の版を上げる。既にある版のディレクトリは上書きしない。
- --replace-unreleased: その版がまだ公開されていない（origin/develop に無い＝PR がマージされていない）ときだけ置き直す。
- 単元と時間の説明（unit.json・assignment.json）と目録（index.json）の項目はここで作る。置き方は ../publish_unit.py。
"""
import os, sys

sys.dont_write_bytecode = True  # publish_unit の __pycache__ を原本の置き場に残さない
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import publish_unit  # noqa: E402

DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DIR, 'out', 'assignments', 'sensor-control')

# ワークシートは PDF と、同じページの PowerPoint（Google スライドに直せる。先生のページだけに出す）
FILES = [
    {
        'file': 'student/worksheet.pdf',
        'kind': 'worksheet',
        'audience': 'student',
        'alternates': [{'file': 'student/worksheet.pptx', 'format': 'pptx'}],
    },
    {
        'file': 'teacher/worksheet.pdf',
        'kind': 'worksheet',
        'audience': 'teacher',
        'alternates': [{'file': 'teacher/worksheet.pptx', 'format': 'pptx'}],
    },
]

KYOU = {'course': 'kyou-kara-programmer'}
CTRL = 'jidou-sensor-motor'
L5 = ['ctrl-l5-hallway', 'ctrl-l5-fridge', 'ctrl-l5-trash-can', 'ctrl-l5-slow-car', 'ctrl-l5-doorbell']
BUILD_LESSONS = [{'course': CTRL, 'lessons': ['ctrl-l5'], 'challenges': L5}]

TIMES = [
    {
        'name': 'intro',
        'title': '計測・制御システムとスモウルビー',
        'goal': '単元の見通しをもち、計測・制御システムの言葉と流れ（計測 → 判断 → 仕事のくり返し）と、スモウルビーの画面を知る。',
        'files': FILES,
        'worksheetPages': [0, 1, 2],
        'lessons': [dict(KYOU, lessons=['blocks-l1', 'blocks-l2', 'blocks-l3'])],
        'submit': {'project': '00_れんしゅう', 'worksheet': False},
    },
    {
        'name': 'sensor-led',
        'title': '機器をつなぎ、センサーと LED をためそう',
        'goal': (
            'スタディーノ（Studuino）にセンサーと LED をつなぎ、赤外線センサー（フォトリフレクタ）の値を数値で読み取り、'
            'LED をつけたり消したりする。'
        ),
        'files': FILES,
        'worksheetPages': [3, 4],
        'lessons': [{
            'course': CTRL,
            'lessons': ['ctrl-l1'],
            'challenges': ['ctrl-l1-measure', 'ctrl-l1-blink', 'ctrl-l1-touch-led', 'ctrl-l1-threshold'],
        }],
        'submit': {'project': '01_明るさ', 'worksheet': True},
    },
    {
        'name': 'auto-light',
        'title': '自動点灯 LED ライトを作ろう',
        'goal': '計測（センサー）と制御（LED）を分岐と反復でつなぎ、暗くなったら自動で点くライトを作る。',
        'files': FILES,
        'worksheetPages': [5],
        'lessons': [{
            'course': CTRL,
            'lessons': ['ctrl-l2'],
            'challenges': ['ctrl-l2-auto-light', 'ctrl-l2-near-light', 'ctrl-l2-read-diagram'],
        }],
        'submit': {'project': '03_自動点灯ライト', 'worksheet': True},
    },
    {
        'name': 'motor',
        'title': 'モーターでスイッチを動かそう',
        'goal': 'DC モーターとサーボモーターを動かし、本物のスイッチを押せるか試して、力（トルク）の不足を工夫で解決する方法を考える。',
        'files': FILES,
        'worksheetPages': [6],
        'lessons': [{
            'course': CTRL,
            'lessons': ['ctrl-l3'],
            'challenges': ['ctrl-l3-dc-motor', 'ctrl-l3-servo', 'ctrl-l3-auto-switch', 'ctrl-l3-bumper-car'],
        }],
        'submit': {'project': '04_モーター', 'worksheet': True},
    },
    {
        'name': 'iot',
        'title': 'はなれた場所から計測・制御しよう（IoT）',
        'goal': 'メッシュを使って、ペアの相手が計測した値で自分の機器を動かす。',
        'files': FILES,
        'worksheetPages': [7],
        'lessons': [{
            'course': CTRL,
            'lessons': ['ctrl-l4'],
            'challenges': ['ctrl-l4-send', 'ctrl-l4-receive-led', 'ctrl-l4-signal-motor'],
        }],
        'submit': {'project': '05_IoT', 'worksheet': True},
    },
    {
        # 問題解決の第 6〜10 時は 1 つの課題（5 時間）。1 つの作品をとちゅうで保存しながら仕上げる
        'name': 'problem-solving',
        'title': '問題を解決する計測・制御システムを作ろう',
        'goal': (
            '身のまわりの問題を見つけて、それを解決する計測・制御システムを 5 時間かけて作る。'
            '課題発見（8 ページ）→ 設計（9 ページ）→ 制作とデバッグ（10 ページ・2 時間）→ 発表・評価（11 ページ）'
            '→ 改修とまとめ（12 ページ）の順に進め、1 つの作品をとちゅうで保存しながら仕上げて提出する。'
        ),
        'hours': 5,
        'files': FILES,
        'worksheetPages': [8, 9, 10, 11, 12],
        'schedule': [
            {
                'title': '問題を見つけて課題を決めよう',
                'goal': '身のまわりの問題を見つけ、前半で学んだ技術で解決できる課題に決める。',
                'worksheetPages': [8],
            },
            {
                'title': 'システムを構想しよう',
                'goal': '制作工程表を作り、作るものを入力・処理・出力とアクティビティ図で設計する。',
                'worksheetPages': [9],
            },
            {
                'title': '作ろう（制作とデバッグ 1）',
                'goal': '制作工程表のとおりに作り、思ったとおりに動かないところを見つけて直す（デバッグ）。次の時間にやることを書く。',
                'worksheetPages': [10],
            },
            {
                'title': '作ろう（制作とデバッグ 2・発表の準備）',
                'goal': (
                    '制作とデバッグを続けてシステムを仕上げ（とちゅうでもよい）、'
                    'できたところ・できなかったところを記録して、発表の準備をする。'
                ),
                'worksheetPages': [10],
            },
            {
                'title': '発表・評価・改善とまとめ',
                'goal': '作ったシステムを動かして見せ、おたがいに評価し、評価をもとに改善して、単元をふりかえる。',
                'worksheetPages': [11, 12],
            },
        ],
        'lessons': BUILD_LESSONS,
        'submit': {'project': '06_◯◯システム', 'worksheet': True},
    },
]


UNIT = {
    'name': 'sensor-control',
    'title': '計測・制御のプログラミングによる問題解決（自動でセンサーとモーターでうごかそう）',
    'schoolYear': 2026,
    'description': (
        '中学校 技術・家庭科〈技術分野〉D(3) の 10 時間の単元。アーテックロボの Studuino 基板で、'
        'センサーの計測と LED・モーターの制御、ネットワーク（メッシュ）でつなぐ IoT を学び、'
        '問題の発見・構想・制作・評価・改善を一巡する。第 1〜5 時は 1 時間が 1 つの課題、'
        '問題解決の第 6〜10 時（ワークシート 8〜12 ページ）は 1 つの課題（5 時間）。'
    ),
    'schoolType': 'jhs',
    'grade': 3,
    'subject': '技術・家庭科〈技術分野〉',
    'curriculum': [
        {'edition': '2017', 'item': 'D(3)', 'title': '計測・制御のプログラミングによる問題解決'},
    ],
    'order': 2,
    'files': [{'file': 'teacher/rubric.pdf', 'kind': 'rubric', 'audience': 'teacher'}],
    'times': TIMES,
}

if __name__ == '__main__':
    publish_unit.main(UNIT, OUT, sys.argv[1:])
