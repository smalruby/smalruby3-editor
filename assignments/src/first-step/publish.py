# -*- coding: utf-8 -*-
"""render.mjs が作った PDF を、smalruby3-editor の assignments/kyou-kara-programmer/ へ置く。

    python3 assignments/src/first-step/publish.py assignments <版> [--replace-unreleased]

- 単元 kyou-kara-programmer（スモウルビーのレッスン「きょうからプログラマー」と合わせて使う、
  小学校のプログラミングの時間）の 1 つめの時間「はじめの一歩」（first-step）を置く。
- assignments/kyou-kara-programmer/v<版>/ に版を固定して置き、assignments/kyou-kara-programmer/ （最新）を同じ中身にする。
  既にある版のディレクトリは上書きしない。置き方は ../publish_unit.py。
"""
import os, sys

sys.dont_write_bytecode = True  # publish_unit の __pycache__ を原本の置き場に残さない
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import publish_unit  # noqa: E402

DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DIR, 'out', 'assignments', 'kyou-kara-programmer')

TIMES = [
    {
        'name': 'first-step',
        'title': 'はじめの一歩（スモウルビーの地図と最初の 5 分）',
        'goal': 'スモウルビーの画面の部分の名前と、ヒントを見ながら進めるレッスンの進め方を知る。',
        # レッスン 0「スモウルビーをたんけんしよう」（blocks-l0・コースの数に入れない warmup）→ レッスン 1 の順
        'lessons': [{'course': 'kyou-kara-programmer', 'lessons': ['blocks-l0', 'blocks-l1']}],
        'submit': {'project': None, 'worksheet': False},
        'files': [
            {'file': 'student/map.pdf', 'kind': 'map', 'audience': 'student'},
            {'file': 'teacher/script.pdf', 'kind': 'script', 'audience': 'teacher'},
        ],
    },
]

UNIT = {
    'name': 'kyou-kara-programmer',
    'title': 'きょうからプログラマー（小学校）',
    'schoolYear': 2026,
    'description': (
        'スモウルビーのレッスン「きょうからプログラマー」と合わせて使う、小学 4〜6 年のプログラミングの時間。'
        '最初の時間は、プロジェクターで「スモウルビーの地図」を見せて画面の部分の名前を覚え、'
        'ヒントを見ながら進めるレッスンの進め方をやって見せてから、レッスン 0「スモウルビーをたんけんしよう」に進む。'
        '1 時間が 1 つの課題。'
    ),
    'schoolType': 'es',
    'grade': 4,
    'subject': '教科を問わない（総合的な学習の時間・算数・理科などのプログラミング）',
    'curriculum': [
        {
            'edition': '2017',
            'item': '総則 第3の1(3)イ',
            'title': 'プログラミングを体験しながら、論理的思考力を身に付けるための学習活動',
        },
    ],
    'order': 1,
    'files': [],
    'times': TIMES,
}

if __name__ == '__main__':
    publish_unit.main(UNIT, OUT, sys.argv[1:])
