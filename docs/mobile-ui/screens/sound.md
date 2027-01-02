# スマホ: 音タブ

- **出る条件・全体の並べ方**: [`ui-ux.md`](../ui-ux.md) の「1. 切り替えロジック」「2. MobileGui」

![sound tab](../screenshots/07-sound.png)

⚠️ **Playwright (Chromium headless) では `audioContext.createBuffer is not a function` で `<SoundEditor>` がクラッシュする。これは upstream `AudioBufferPlayer` の初期化問題で実機 iOS Safari / Android Chrome では正常動作する。** ドキュメントとしての構成は以下を想定。

| パーツ                                                                                  | data-testid / セレクタ                       | 役割                                            |
| --------------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------- |
| 音名入力 / undo/redo                                                                    | upstream `.sound-editor`                      | サウンド名編集、操作履歴                        |
| 波形表示                                                                                | upstream `.audio-trimmer`                     | クロップ / 音量編集                             |
| エフェクトボタン (大きく / 小さく / ミュート / フェードイン / フェードアウト / 逆向き / ロボット) | upstream のボタン群                          | 音響エフェクト                                  |
| サウンド一覧 (左端列)                                                                   | upstream `[class*="selector_wrapper"]`       | サウンド選択                                    |
