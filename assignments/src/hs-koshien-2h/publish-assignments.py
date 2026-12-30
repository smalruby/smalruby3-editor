# -*- coding: utf-8 -*-
"""render-assignments.mjs が作った PDF を、smalruby3-editor の assignments/koshien/ へ置く。

    python3 assignments/src/hs-koshien-2h/publish-assignments.py assignments <版> [--replace-unreleased]

- assignments/koshien/v<版>/ に版を固定して置き、assignments/koshien/ （最新）を同じ中身にする。
  版は単元で 1 つ。1 時間だけ直しても単元の版を上げる。既にある版のディレクトリは上書きしない。
- --replace-unreleased: その版がまだ公開されていない（origin/develop に無い＝PR がマージされていない）ときだけ置き直す。
- 単元と時間の説明（unit.json・assignment.json）と目録（index.json）の項目はここで作る。置き方は ../publish_unit.py。
"""
import os, sys

sys.dont_write_bytecode = True  # publish_unit の __pycache__ を原本の置き場に残さない
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import publish_unit  # noqa: E402

DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DIR, 'out', 'assignments', 'koshien')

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

COURSE = 'koshien-ni-chousen'

TIMES = [
    {
        'name': 'search-goal',
        'title': '1 時間目 調べてゴールへ進む AI を作ろう',
        'goal': (
            '練習ゲームで 1 ターンずつ確かめながら、座標の文字列・変数・リストを使い、'
            '毎ターン調べてゴールまで最短の道で進む AI を作る（レッスン 1〜6）。'
        ),
        'files': FILES,
        'worksheetPages': [0, 1],
        'lessons': [{'course': COURSE, 'lessons': [f'koshien-l{n}' for n in range(1, 7)]}],
        'submit': {'project': '01_しらべてゴールへ', 'worksheet': False},
    },
    {
        'name': 'strategy',
        'title': '2 時間目 作戦を立てて対戦しよう',
        'goal': (
            '作戦シートで点数の取り方を比べて作戦を決め、アイテム・減点・ターンの数を考えた AI に育て（レッスン 7〜11）、'
            '練習ゲームで対戦する。「AIを保存」で .rb にして提出する。'
        ),
        'files': FILES,
        'worksheetPages': [2, 3],
        'lessons': [{'course': COURSE, 'lessons': [f'koshien-l{n}' for n in range(7, 12)]}],
        'submit': {'project': '02_甲子園AI.rb', 'worksheet': True},
    },
]


# 高校生向け・2 時間の特別授業。教科の単元ではないので、教科は「特別授業」とし、
# 学習指導要領は内容が最も近い 情報I (3) を挙げる
UNIT = {
    'name': 'koshien',
    'title': 'スモウルビー甲子園にちょうせん（高校 2 時間の特別授業）',
    'schoolYear': 2026,
    'description': (
        '高校生向けの 2 時間の特別授業。スモウルビー甲子園の AI を、練習ゲームで 1 ターンずつ確かめながら作り、'
        '作戦を立てて対戦する。1 時間が 1 つの課題。ワークシートは、画面と一緒に手もとで見るチートシート・座標の方眼・'
        '作戦シート・練習マップ集。'
    ),
    'schoolType': 'hs',
    'grade': 1,
    'subject': '特別授業（プログラミング）',
    'curriculum': [
        {'edition': '2018', 'item': '情報I (3)', 'title': 'コンピュータとプログラミング'},
    ],
    'order': 3,
    'files': [],
    'times': TIMES,
}

if __name__ == '__main__':
    publish_unit.main(UNIT, OUT, sys.argv[1:])
