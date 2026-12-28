import { jaHira as koshienPracticeDifferencesMessages } from '../components/koshien-practice-differences/koshien-practice-differences.locale.js';
import { jaHira as activityDiagramMessages } from '../lib/lessons/activity-diagram/activity-diagram.locale.js';
import { jaHira as lessonsMessages } from '../lib/lessons/lessons.locale.js';

export default {
    'gui.computerFile.writeBlocked':
        'このコンピューターでは、ファイルにちょくせつほぞんできないため、ダウンロードでほぞんします。このブラウザでは、これからも「コンピューターにほぞんする」でダウンロードします。',
    'gui.computerFile.saveFailed': 'ファイルにほぞんできませんでした。さくひんはまだほぞんされていません。',
    'gui.computerFile.overwriteConflict':
        'ファイルが、ほかのばしょ（べつのタブやアプリ）でへんこうされています。このさくひんでうわがきしますか？',
    'gui.computerFile.autoSaveConflict':
        'ファイルが、ほかのばしょ（べつのタブやアプリ）でへんこうされたため、じどうほぞんをとめました。うわがきするときは「ただちにほぞん」を、りょうほうをのこすときは「コンピューターにほぞんする」をつかってください。',
    'gui.computerFile.autoSaveMissing':
        'ファイルがみつからない（いどうした・なまえをかえた・けした）ため、じどうほぞんをとめました。「コンピューターにほぞんする」でさくひんをほぞんしてください。',
    'gui.computerFile.autoSaveFailed':
        'ファイルにほぞんできなかったため、じどうほぞんをとめました。さくひんはまだほぞんされていません。「ただちにほぞん」でもういちどほぞんするか、「コンピューターにほぞんする」をつかってください。',
    'gui.computerFile.needsPermission': 'おすと、ファイルにほぞんしてよいかをきいてからほぞんします。',
    'gui.computerFile.openRetry':
        'ファイルをえらぶがめんをひらけませんでした。もういちど「コンピューターからよみこむ」をおしてください。',
    'gui.computerFile.autoSaveConflictMobile':
        'ファイルが、ほかのばしょ（べつのタブやアプリ）でへんこうされたため、じどうほぞんをとめました。うわがきするときはメニュー（☰）の「ほぞん」を、りょうほうをのこすときは「なまえをつけてほぞん...」をつかってください。',
    'gui.computerFile.autoSaveMissingMobile':
        'ファイルがみつからない（いどうした・なまえをかえた・けした）ため、じどうほぞんをとめました。メニュー（☰）の「なまえをつけてほぞん...」でさくひんをほぞんしてください。',
    'gui.computerFile.autoSaveFailedMobile':
        'ファイルにほぞんできなかったため、じどうほぞんをとめました。さくひんはまだほぞんされていません。メニュー（☰）の「ほぞん」でもういちどほぞんするか、「なまえをつけてほぞん...」をつかってください。',
    'gui.computerFile.openRetryMobile':
        'ファイルをえらぶがめんをひらけませんでした。もういちどメニュー（☰）の「つぎからひらく」の「デバイス」をおしてください。',
    'gui.computerFile.writeBlockedMobile':
        'このコンピューターでは、ファイルにちょくせつほぞんできないため、ダウンロードでほぞんします。このブラウザでは、これからもメニュー（☰）の「ほぞん」と「なまえをつけてほぞん...」でダウンロードします。',
    'gui.computerFile.autoSaveStopped': 'じどうほぞんをとめています。おすと、いまほぞんします。',
    'gui.computerFile.overwriteTitle': 'ファイルのうわがき',
    'gui.computerFile.overwriteButton': 'うわがきする',
    'gui.computerFile.overwriteCancel': 'キャンセル',
    // 共通の確認のモーダル（lib/confirm-dialog.js）
    'gui.confirmDialog.cancel': 'やめる',
    'gui.lessons.replaceConfirm.title': 'レッスンを　はじめる',
    'gui.lessons.replaceConfirm.body':
        'いまの　さくひんに、ほぞんしていない　へんこうが　あります。レッスンを　はじめると、いまの　さくひんは　レッスンの　さくひんに　おきかわります。',
    'gui.lessons.replaceConfirm.confirm': 'おきかえて　はじめる',
    'gui.rubyTab.v1Confirm.title': 'Rubyの　バージョン',
    'gui.rubyTab.v1Confirm.body':
        'にゅうりょくした　コードは、きょうかしょの　「v1」の　かきかたです。「v1」に　きりかえると、この　かきかたの　まま　プログラムを　つくれます。',
    'gui.rubyTab.v1Confirm.confirm': 'v1に　きりかえる',
    'gui.rubyTab.v1Confirm.keep': 'このまま',
    'gui.menuBar.updateConfirm.title': 'あたらしい　バージョン',
    'gui.menuBar.updateConfirm.body':
        'スモウルビーの　あたらしい　バージョンが　あります。よみこみなおすと、ほぞんしていない　へんこうは　きえます。',
    'gui.menuBar.updateConfirm.confirm': 'よみこみなおす',
    'gui.menuBar.updateConfirm.later': 'あとで',
    'gui.feedbackConfirm.title': 'フィードバックを　そうしん',
    'gui.feedbackConfirm.body':
        'スモウルビーへの　ごいけんを　おくる　フォーム（Googleフォーム）を、あたらしい　タブで　ひらきます。',
    'gui.feedbackConfirm.confirm': 'フォームを　ひらく',
    'gui.rubyTab.dnclIndexConfirm.title': 'そえじの　かぞえかた',
    'gui.rubyTab.dnclIndexConfirm.body':
        'はりつけた　プログラムには、はいれつの　そえじは　1　から　はじまると　かいてあります。プログラムの　はじめに　「すべての配列の添字は 1 から始まる。」と　かいて、そえじを　1　から　かぞえる　せっていに　します。',
    'gui.rubyTab.dnclIndexConfirm.confirm': 'かきかえる',
    'gui.modal.reload': 'さいよみこみ',
    'gui.modal.stop': 'ちゅうし',
    // 上流の訳に折り返しの目印（\u200B）を足したもの（slider-prompt.css の .title）
    'gui.sliderModal.title': 'スライダーの\u200Bしていはんいを\u200Bへんこう',
    'gui.confirmationPrompt.confirm': 'はい',
    'gui.confirmationPrompt.cancel': 'いいえ',
    'gui.menuBar.loadFromUrl': 'Scratchからよみこむ',
    'gui.menuBar.colorMode': 'カラーモード',
    'gui.menuBar.rubyVersion': 'ルビー',
    'gui.rubyTab.paste': 'はりつけ',
    'gui.rubyVersion.v1': 'バージョン1',
    'gui.rubyVersion.v2': 'バージョン2 (しょきせってい)',
    'gui.menuBar.meshV2': 'メッシュ',
    'gui.menuBar.smalrubotS1': 'アーテックロボ',
    'gui.menuBar.smalrubotS1.portSettings': 'にゅうしゅつりょくのせってい',
    'gui.menuBar.smalrubotS1.checkPorts': 'にゅうしゅつりょくをたしかめる',
    'gui.menuBar.smalrubotS1.modeGroup': 'つかいかた',
    'gui.menuBar.smalrubotS1.modeNormal': 'つないでうごかす',
    'gui.menuBar.smalrubotS1.modeNormalDescription': 'パソコンと USB でつないだまま、ブロックでうごかす',
    'gui.menuBar.smalrubotS1.modeStuduino': 'かきこんでうごかす',
    'gui.menuBar.smalrubotS1.modeStuduinoDescription': 'スタディーノにかきこみ、USB をぬいてもうごく',
    'gui.studuinoMode.writeButton': 'スタディーノにかきこむ',
    'gui.studuinoMode.writeButtonTitle':
        'プログラムをスタディーノにかきこみます。みどりのはたは、ここでれんしゅうようのきばんをつかってためします。',
    'gui.studuinoMode.categoryName': 'アーテックロボ',
    'gui.studuinoMode.portSettingsButton': 'にゅうしゅつりょくのせってい',
    'gui.studuinoMode.unusableBlocks': 'つかえないブロックが {count} こあります',
    'gui.studuinoMode.unusableBlocksClose': 'とじる',
    'gui.studuinoMode.switchDialog.toStuduinoTitle': 'スタディーノモードにきりかえる',
    'gui.studuinoMode.switchDialog.toNormalTitle': 'つうじょうモードにきりかえる',
    'gui.studuinoMode.switchDialog.message': 'つかえないブロックが {count} こあるので、きりかえられません。',
    'gui.studuinoMode.switchDialog.showBlocks': 'ブロックをみる',
    'gui.studuinoMode.switchDialog.clearAndSwitch': 'すべてけしてきりかえる…',
    'gui.studuinoMode.switchDialog.cancel': 'やめる',
    'gui.studuinoMode.switchDialog.showUnusableBlocks': 'つかえないブロックをみる',
    'gui.studuinoMode.switchDialog.confirmClear':
        'すべてのブロックをけして、あたらしいさくひんにします。ほぞんしていないへんこうもきえます。もとにもどせません。',
    'gui.studuinoMode.switchDialog.confirmClearButton': 'けしてきりかえる',
    'gui.studuinoMode.lessonGuard.enterTitle': 'かきこんでうごかす',
    'gui.studuinoMode.lessonGuard.startTitle': 'レッスンをはじめる',
    'gui.studuinoMode.lessonGuard.enterMessage':
        '「{course}」のコースは、「つないでうごかす」ですすめます。「かきこんでうごかす」にするには、さきにレッスンをおえてください。',
    'gui.studuinoMode.lessonGuard.startMessage':
        '「{course}」のコースは、「つないでうごかす」ですすめます。「つないでうごかす」にもどしてから、はじめます。',
    'gui.studuinoMode.lessonGuard.endAndSwitch': 'レッスンをおえてきりかえる',
    'gui.studuinoMode.lessonGuard.switchAndStart': '「つないでうごかす」にもどしてはじめる',
    'gui.studuinoMode.lessonGuard.loadTitle': 'さくひんをひらく',
    'gui.studuinoMode.lessonGuard.loadMessage':
        'このさくひんは「かきこんでうごかす」のさくひんです。「{course}」のコースは、「つないでうごかす」ですすめます。ひらくには、さきにレッスンをおえてください。',
    'gui.studuinoMode.lessonGuard.endAndOpen': 'レッスンをおえてひらく',
    'gui.studuinoWrite.title': 'スタディーノにかきこむ',
    'gui.studuinoWrite.step.check': 'プログラムをしらべる',
    'gui.studuinoWrite.step.compile': 'スタディーノようのプログラムをつくる',
    'gui.studuinoWrite.step.write': 'スタディーノにかきこむ',
    'gui.studuinoWrite.noFlag':
        '「みどりのはたがおされたとき」のブロックをおいてください。スタディーノのでんげんをいれると、そのしたのプログラムがうごきます。',
    'gui.studuinoWrite.unusableBlocks':
        'つかえないブロックが {count} こあります。なおしてから、もういちどためしてください。',
    'gui.studuinoWrite.notice.usedFlag':
        'スタディーノでうごくのは、この「みどりのはたがおされたとき」のスクリプトです。',
    'gui.studuinoWrite.notice.unusedFlag':
        'この「みどりのはたがおされたとき」のスクリプトはつかわれません。スタディーノでうごくのは 1 つだけです。1 つにまとめてください。',
    'gui.studuinoWrite.notice.stringInitialValue':
        'へんすう「{variable}」のいまのあたいがかずではありません。スタディーノでは 0 からはじめます。',
    'gui.studuinoWrite.notice.stringValue': 'かずをいれるところにもじがはいっています。',
    'gui.studuinoWrite.notice.portNotAssigned':
        'このポートには、にゅうしゅつりょくのせっていでぶひんをえらんでいません。',
    'gui.studuinoWrite.notice.wrongPart':
        'このポートには、にゅうしゅつりょくのせっていでべつのぶひんをえらんでいます。',
    'gui.studuinoWrite.notice.tooLarge': 'このあたりで、プログラムがおおきすぎます。',
    'gui.studuinoWrite.notice.tooManyVariables': 'このへんすうで、{limit} こをこえました。',
    'gui.studuinoWrite.notice.unsupportedBlock': 'このブロックはスタディーノモードではつかえません。',
    'gui.studuinoWrite.notice.recursiveCall':
        'ここで、ブロックていぎがじぶんをよんでいます。スタディーノでは、じぶんをよぶブロックていぎはつかえません。',
    'gui.studuinoWrite.notice.tooManyFunctions': 'このブロックで、ブロックていぎが {limit} こをこえました。',
    'gui.studuinoWrite.notice.tooManyArguments': 'このブロックていぎは、ひきすうが {limit} こよりおおいです。',
    'gui.studuinoWrite.notice.tooDeepCalls':
        'ここから、ブロックていぎがブロックていぎをよぶだんがふかすぎます。スタディーノでは {limit} だんまでです。',
    'gui.studuinoWrite.notice.label.stop': 'なおす',
    'gui.studuinoWrite.notice.label.warning': 'ちゅうい',
    'gui.studuinoWrite.notice.label.info': 'うごく',
    'gui.studuinoWrite.notice.hint': 'おすと、そのブロックをみられます。',
    'gui.studuinoWrite.ready': 'スタディーノを USB ケーブルでつないで、［かきこむ］をおしてください。',
    'gui.studuinoWrite.noWebSerial':
        'このブラウザではスタディーノにかきこめません。Chrome か Edge をつかってください。',
    'gui.studuinoWrite.writeFailed':
        'スタディーノにかきこめませんでした。USB ケーブルをたしかめて、もういちどためしてください。',
    'gui.studuinoWrite.portBusy':
        'スタディーノをほかでつかっています。USBケーブルをぬいてさしなおしてから、もういちどかきこんでください。',
    'gui.studuinoWrite.aborted':
        'とめました。もういちどかきこむか、パソコンからうごかすときはファームウェアをかきもどしてください。',
    'gui.studuinoWrite.done': 'できました！ USB ケーブルをぬいてでんちをつなぐと、プログラムがうごきます。',
    'gui.studuinoWrite.retry': 'もういちどためす',
    'gui.studuinoWrite.write': 'かきこむ',
    'gui.studuinoWrite.close': 'とじる',
    'gui.studuinoWrite.abort': 'ちゅうだんする',
    'gui.studuinoWrite.abortedCompile': 'とめました。',
    'gui.studuinoWrite.license':
        'かきこむプログラムは、アーテックしゃのスタディーノライブラリ（GPL）をつかっています。ライブラリのソースは {library}、このページのソースは {smalruby} にあります。',
    'gui.studuinoWrite.saveSource': 'このプログラムの C++ をほぞんする',
    'gui.studuinoWrite.trademark':
        'Studuino®（スタディーノ）はかぶしきがいしゃアーテックのとうろくしょうひょうです。',
    'gui.studuinoWrite.error.notConfigured': 'ここではスタディーノにかきこめません。',
    'gui.studuinoWrite.error.network':
        'サーバーにつながりませんでした。ネットワークをたしかめて、もういちどためしてください。',
    'gui.studuinoWrite.error.invalidIr': 'かきこめないものがプログラムにはいっています。',
    'gui.studuinoWrite.error.forbidden': 'このページからはスタディーノにかきこめません。',
    'gui.studuinoWrite.error.tooLarge': 'プログラムがおおきすぎます。ちいさくしてください。',
    'gui.studuinoWrite.error.tooManyVariables':
        'へんすうがおおすぎます。スタディーノでつかえるへんすうは {limit} こまでです。へんすうをへらしてください。',
    'gui.studuinoWrite.error.compileFailed': 'スタディーノようのプログラムをつくれませんでした。',
    'gui.studuinoWrite.error.flashOverflow':
        'スタディーノにはいりきらないおおきさです。スタディーノは 16KB で、プログラムにつかえるのは 15.5KB までです。プログラムをちいさくしてください。',
    'gui.studuinoWrite.error.rateLimited':
        'みじかいじかんになんどもかきこんでいます。すこしまってから、もういちどためしてください。',
    'gui.studuinoWrite.error.timeout': 'つくるのにじかんがかかりすぎました。もういちどためしてください。',
    'gui.studuinoWrite.error.internal': 'サーバーでもんだいがおきました。もういちどためしてください。',
    'gui.studuinoPortSettings.title': 'にゅうしゅつりょくのせってい',
    'gui.studuinoPortSettings.checkTitle': 'にゅうしゅつりょくをたしかめる',
    'gui.studuinoPortSettings.readOnlyNote':
        'つないでうごかすときは、アーテックロボのきまったわりあてでうごきます。ここではかえられません。かえたいときは、スタディーノモードにきりかえてください。',
    'gui.studuinoPortSettings.pickerTitle': '{port} につないだぶひんをえらぶ',
    'gui.studuinoPortSettings.cancel': 'やめる',
    'gui.studuinoPortSettings.close': 'とじる',
    'gui.studuinoPortSettings.discardConfirm': 'かえたないようをすてますか？',
    'gui.studuinoPortSettings.keepEditing': 'もどる',
    'gui.studuinoPortSettings.discard': 'すててとじる',
    'gui.studuinoPortSettings.description':
        'ポートをおして、つないだぶひんをえらびます。えらんだぶひんだけがブロックにでます。',
    'gui.studuinoPortSettings.none': 'つながない',
    'gui.studuinoPortSettings.servoCalibration': 'ずれ（ど）',
    'gui.studuinoPortSettings.dcMotorCalibration': 'さいだいのはやさ（%）',
    'gui.studuinoPortSettings.clearAll': 'すべて「つながない」にする',
    'gui.studuinoPortSettings.assign': 'けってい',
    'gui.studuinoPortSettings.trademark':
        'Studuino®（スタディーノ）はかぶしきがいしゃアーテックのとうろくしょうひょうです。',
    'gui.studuinoPortSettings.part.servoMotor': 'サーボモーター',
    'gui.studuinoPortSettings.part.dcMotor': 'DCモーター',
    'gui.studuinoPortSettings.part.led': 'LED',
    'gui.studuinoPortSettings.part.buzzer': 'ブザー',
    'gui.studuinoPortSettings.part.lightSensor': 'ひかりセンサー',
    'gui.studuinoPortSettings.part.soundSensor': 'おとセンサー',
    'gui.studuinoPortSettings.part.irPhotoreflector': 'せきがいせんセンサー',
    'gui.studuinoPortSettings.part.temperatureSensor': 'おんどセンサー',
    'gui.studuinoPortSettings.part.touchSensor': 'タッチセンサー',
    'gui.studuinoPortSettings.part.pushSwitch': 'ボタン',
    'gui.smalrubotFirmware.title': 'スタディーノのファームウェア',
    'gui.smalrubotFirmware.description':
        'スタディーノようのファームウェアをきばんにかきこみます。USBケーブルできばんをせつぞくしてから、したのボタンをおしてシリアルポートせんたくダイアログで、おつかいのスタディーノをえらんでください。',
    'gui.smalrubotFirmware.warning': 'ファームウェアかきこみちゅうにUSBケーブルをぬかないでください。',
    'gui.smalrubotFirmware.flashButton': 'ファームウェアかきこみ',
    'gui.smalrubotFirmware.cancelButton': 'キャンセル',
    'gui.smalrubotFirmware.progress': 'かきこみちゅう... {progressPercent}%',
    'gui.smalrubotFirmware.success': 'ファームウェアのかきこみにせいこうしました！',
    'gui.smalrubotFirmware.error': 'ファームウェアのかきこみにしっぱいしました。',
    'gui.smalrubotFirmware.retryButton': 'もういちどためす',
    'gui.smalrubotFirmware.closeButton': 'とじる',
    'gui.smalrubotFirmware.closeAfterErrorButton': 'とじる',
    'gui.smalrubotFirmware.macSetupTitle': 'macOSセットアップがひつようです',
    'gui.smalrubotFirmware.macSetupDescription':
        'macOSでファームウェアをかきこむには、Mac App StoreからPL2303 Serial Driverアプリのインストールがひつようです。',
    'gui.smalrubotFirmware.macSetupLink': 'Mac App Storeでひらく',
    'gui.smalrubotFirmware.macSetupInstruction':
        'アプリのせつめいにしたがってインストール・セットアップをおこなってください。',
    'gui.smalrubotFirmware.macSetupProceed': 'セットアップかんりょう、かきこみにすすむ',
    // クラス管理（先生の画面）は、ja-Hira でも ja の文言を使う（ClassroomTeacherIntl・#3750）。
    // ここに置くのは生徒の画面の訳（gui.classroom*）だけ。先生の画面の訳は ja.js と en.js を直す。
    // 生徒の画面が使うキーとの揃いは test/unit/lib/classroom-ja-hira-catalog.test.js が見張る。
    'gui.classroom.title': 'クラス',
    'gui.menuBar.classroom': 'クラス',
    'gui.classroomPeerPanel.title': 'みんなのさくひん',
    'gui.classroomPeerPanel.minimize': 'ちいさくする',
    'gui.classroomPeerPanel.restore': 'もとのおおきさにもどす',
    'gui.classroomPeerPanel.close': 'とじる',
    'gui.classroomPeerPanel.openSeat': '{seatNumber}ばんのさくひんをみる',
    'gui.classroomPeerPanel.notSubmittedSeat': '{seatNumber}ばん: まだていしゅつしていません',
    'gui.classroomPeerPanel.ownSeat': '{seatNumber}ばん: あなた',
    'gui.classroomPeerPanel.errorOff': 'このかだいでは、ほかのひとのさくひんはみられません。',
    'gui.classroomPeerPanel.errorNotSubmitted': 'ていしゅつすると、みんなのさくひんがみられます。',
    'gui.classroomPeerPanel.errorEnded': 'クラスがおわったか、クラスからぬけています。',
    'gui.classroomPeerPanel.errorFailed':
        'さくひんをよみこめませんでした。こうしんボタンでもういちどためしてください。',
    'gui.classroomPeerPanel.hint': 'まねするのではなく、よいところをみつけてじぶんのさくひんにいかそう。',
    'gui.classroomPeerPanel.count': 'ていしゅつ: {count}にん',
    'gui.classroomPeerPanel.empty': 'まだだれもていしゅつしていません。',
    'gui.classroomPeerPanel.viewerTitle': '{seatNumber}ばんのさくひん',
    'gui.classroomPeerPanel.stageImage': 'ステージ',
    'gui.classroomPeerPanel.spriteImage': 'スプライト {number}',
    'gui.classroom.studentStatus.peerView': 'みんなのさくひんをみる',
    'gui.classroom.studentStatus.peerViewLocked': 'ていしゅつするとみられます',
    'gui.menuBar.classroomJoined': 'クラス:しゅっせきばんごう{seatNumber}',
    'gui.menuBar.classroomManagement': 'クラス管理...',
    'gui.textbookLayout.handyFeatures': 'べんりなきのうをつかってみる',
    'gui.textbookLayout.handyFeaturesLocked': 'バックパックになかみがあるあいだは、きりにできません。',
    'gui.japaneseTabLock.locked': 'いまは にほんごタブは つかえません',
    'gui.japaneseTabLock.switchAnyway': 'それでも つかう',
    'gui.textbookLayout.joinClassroom': 'クラスにさんか...',
    'gui.textbookLayout.resetSettings': 'せっていのリセット',
    'gui.textbookLayout.resetDisplayLocked': 'バックパックになかみがあるあいだは、リセットできません。',
    'gui.textbookLayout.resetDisplay': 'ひょうじのせっていをリセット...',
    'gui.textbookLayout.resetConfirmTitle': 'ひょうじのせっていをリセット',
    'gui.textbookLayout.resetConfirm':
        'さくひんはそのままのこります。げんご・いろ・ルビーのバージョン・ステージのおおきさ・べんりなきのうがさいしょにもどります。',
    'gui.textbookLayout.resetConfirmOk': 'さいしょにもどす',
    'gui.textbookLayout.resetAll': 'すべてのせっていときろくをリセット...',
    // \u200B: 見出しを折り返してよい場所（reset-all-dialog.css の .title）
    'gui.resetAll.title': 'すべてのせっていときろくを\u200Bリセットしますか？',
    'gui.resetAll.keepsProjects': 'ほぞんしたさくひんはきえません。',
    'gui.resetAll.removes': 'このたんまつにのこっている、つぎのものがきえます。もとにはもどせません。',
    'gui.resetAll.display':
        'ひょうじのせってい（げんご・いろ・ルビーのバージョン・ステージのおおきさ・べんりなきのうなど）',
    'gui.resetAll.lessons': 'レッスンのすすみ（できたチャレンジ{count}こ）',
    'gui.resetAll.joined': 'クラスへのさんか（{name}・しゅっせきばんごう{seatNumber}）',
    'gui.resetAll.joinedName': 'クラスへのさんか（{name}）',
    'gui.resetAll.joinedSeat': 'クラスへのさんか（しゅっせきばんごう{seatNumber}）',
    'gui.resetAll.joinedOnly': 'クラスへのさんか',
    'gui.resetAll.leaves': 'クラスからでます。ていしゅつしたさくひんはのこります。',
    'gui.resetAll.teacherLogin': 'せんせいのログイン',
    'gui.resetAll.teacherLoginAndGrade': 'せんせいのログインと、そうごうのひょうかのせってい',
    'gui.resetAll.overallGrade': 'せんせいがきめたそうごうのひょうかのせってい',
    'gui.resetAll.others': 'そのほかのきろく（じどうちかんやれんしゅうあいてのせってい、あんないをみたきろくなど）',
    'gui.resetAll.keptTitle': 'のこるもの',
    'gui.resetAll.kept': 'パソコンやGoogleドライブにほぞんしたさくひん',
    'gui.resetAll.unsaved':
        'ひらいているさくひんに、ほぞんしていないへんこうがあります。ほぞんするとリセットできます。いらないさくひんなら、さきにあたらしいさくひんをつくってください。',
    'gui.resetAll.save': 'コンピューターにほぞんする',
    'gui.resetAll.teacherWork':
        'クラスかんりに、へんきゃくしていないコメントなどのとちゅうのさぎょうがあります。さきにおわらせるか、ログアウトしてください。',
    'gui.resetAll.cancel': 'キャンセル',
    'gui.resetAll.confirm': 'リセットする',
    'gui.resetAll.busy': 'リセットしています...',
    'gui.menuBar.classroomSubmit': 'ていしゅつする',
    'gui.menuBar.classroomSubmitted': 'ていしゅつずみ ✓',
    'gui.menuBar.classroomReturned': 'へんきゃくずみ ✓',
    'gui.menuBar.classroomSubmitAgain': 'もういちどていしゅつする',
    'gui.menuBar.classroomSubmitting': 'ていしゅつちゅう...',
    'gui.classroom.submitReminder.text': 'そろそろ さくひんを ていしゅつして みよう（とちゅうでも だしなおせるよ）',
    'gui.classroom.submitReminder.close': 'とじる',
    'gui.menuBar.aboutSmalruby': 'スモウルビーについて',
    'gui.menuBar.reportBug': 'ふぐあいをほうこく',
    'gui.menuBar.version': 'バージョン: {version}',
    'gui.menuBar.versionDevelopment': 'かいはつばん',
    'gui.menuBar.debug': 'デバッグ',
    'gui.menuBar.tutorials': 'チュートリアル',
    'gui.menuBar.showWelcomeAgain': 'ウェルカムをもういちどみる',
    'gui.welcomeModal.title': 'スモウルビーへようこそ',
    'gui.welcomeModal.lead':
        'スモウルビーは、ブラウザだけでつかえるむりょうのプログラミングかんきょうです。' +
        'ブロックからはじめて、Rubyのコードまでちょうせんできます。',
    'gui.welcomeModal.cardBlocksTitle': 'ブロックでつくる',
    'gui.welcomeModal.cardBlocksDesc': 'ブロックをならべてゲームやアニメをつくれます。',
    'gui.welcomeModal.cardBlocksDescShort': 'ゲームやアニメをつくれます。',
    'gui.welcomeModal.cardRubyTitle': 'Rubyにちょうせん',
    'gui.welcomeModal.cardRubyDesc': 'ふりがなつきのRubyコードでステップアップ。',
    'gui.welcomeModal.cardRubyDescShort': 'ふりがなつきでステップアップ。',
    'gui.welcomeModal.cardMeshTitle': 'ともだちとつなぐ',
    'gui.welcomeModal.cardMeshDesc': 'メッシュきのうでふくすうのたんまつをつないであそべます。',
    'gui.welcomeModal.cardMeshDescShort': 'ふくすうのたんまつをつないであそべます。',
    'gui.welcomeModal.startLessons': 'レッスンをはじめる',
    'gui.welcomeModal.courseGuideTitle': 'はじめのいっぽ: レッスン『{course}』',
    'gui.welcomeModal.courseGuideDetail':
        '{lessonCount} こ のレッスン・{challengeCount} のチャレンジ。1 つ 5 ふん。ヒントをみながらすすめられます。',
    'gui.welcomeModal.learnMore': 'スモウルビーについてくわしく',
    'gui.welcomeModal.leadShort': 'ブロックからはじめて、Rubyのコードまでちょうせんできます。',
    'gui.welcomeModal.later': 'あとでみる',
    'gui.mobile.drawer.section.help': 'ヘルプ',
    'gui.mobile.drawer.help.showWelcome': 'ウェルカムをもういちどみる',
    'gui.classroom.back': 'もどる',
    'gui.classroom.studentJoin.hintAskTeacher':
        'さんかコードは、せんせいがこくばんやがめんにだしています。みつからないときは、せんせいにきいてください。',
    'gui.classroom.studentJoin.teacherLink': 'クラスかんりをひらく',
    'gui.classroom.studentJoin.codeLabel': 'さんかコード（せんせいがみせている 6 もじ）',
    'gui.classroom.studentJoin.teacherQuestion':
        'あなたはせんせいですか？ クラスをつくると、せいとにくばるさんかコードがでます。',
    'gui.classroom.error.joinCodeLength':
        'さんかコードは 6 もじです。せんせいがだしているコードとみくらべて、もういちどいれてください。',
    'gui.classroom.error.joinCodeInvalidChars':
        'このさんかコードには、つかえないもじがはいっています。せんせいがだしているコードと 1 もじずつみくらべて、もういちどいれてください。',
    'gui.classroom.error.invalidJoinCode':
        'このさんかコードのかだいはみつかりませんでした。せんせいがだしているコードと 1 もじずつみくらべて、もういちどいれてください。',
    'gui.classroom.error.classroomInactive': 'このかだいはおわっています。',
    'gui.classroom.error.classroomInactiveJoin':
        'このかだいはおわっています。いまのかだいのさんかコードを、せんせいにきいてください。',
    'gui.classroom.error.classroomInactiveSubmit':
        'このかだいはおわったので、ていしゅつできません。さくひんは［ファイル］→［コンピューターにほぞんする］でのこして、せんせいにつたえてください。',
    'gui.classroom.error.classroomInactiveSubmitMobile':
        'このかだいはおわったので、ていしゅつできません。さくひんは［ファイル］→［なまえをつけてほぞん...］でのこして、せんせいにつたえてください。',
    'gui.classroom.studentStatus.teacherComment': 'せんせいから',
    'gui.classroom.previousComment.context': 'ぜんかいのかだい「{assignmentName}」',
    'gui.classroom.previousComment.contextNoName': 'ぜんかいのかだい',
    'gui.classroom.studentJoin.title': 'さんかコードをにゅうりょく',
    'gui.classroom.studentJoin.next': 'つぎへ',
    'gui.classroom.studentJoin.hintTitle': 'ヒント',
    'gui.classroom.studentJoin.historyLabel': 'まえにさんかしたかだい',
    'gui.classroom.studentJoin.historyPlaceholder': 'これまでにさんかしたクラス・かだいのさんかコード',
    'gui.classroom.studentSeat.seatLost': 'もういちど、しゅっせきばんごうをえらんでください。',
    'gui.classroom.studentSeat.prompt': 'しゅっせきばんごうをえらんでください',
    'gui.classroom.studentSeat.join': 'はい、{seatNumber} ばんです',
    'gui.classroom.studentSeat.numberInputLabel': 'しゅっせきばんごう',
    'gui.classroom.studentSeat.numberInputPlaceholder': '1〜{seatCount}',
    'gui.classroom.studentSeat.numberSubmit': 'このばんごうにする',
    'gui.classroom.studentSeat.numberToggle': 'ばんごうがみつからないとき',
    'gui.classroom.studentSeat.reselect': 'えらびなおす',
    'gui.classroom.studentSeat.numberError': '1から{seatCount}までのすうじをいれてください。',
    'gui.classroom.studentSeat.previousSeat': 'ぜんかいは {seatNumber} ばんでした',
    'gui.classroom.studentSeat.confirmTitle':
        'あなたのしゅっせきばんごうは {seatNumber} ばんでまちがいありませんか？',
    'gui.classroom.kicked.banner.title': 'せんせいによってかだいからたいしつさせられました。',
    'gui.classroom.kicked.banner.subtitle':
        '「{className}」にもういちどさんかするには、しゅっせきばんごうをえらびなおしてください。',
    'gui.classroom.seatWaiting.title': 'しゅっせきばんごう {seatNumber} のせきを、せんせいがよういしています',
    'gui.classroom.seatWaiting.note':
        'すこしまっていてください。よういができたら、じどうではじまります。1 ぷんまってもはじまらないときは、せんせいにこえをかけてください。',
    'gui.classroom.seatWaiting.callTitle': 'てをあげて、せんせいをよんでください',
    'gui.classroom.seatWaiting.callNote':
        'しゅっせきばんごう {seatNumber} のせきをまっています。せんせいには、もうしらせてあります。',
    'gui.classroom.kickRequest.rejectedBanner':
        'せんせいが、しゅっせきばんごう{seatNumber}のせきをよういしませんでした。せんせいにこえをかけてください。',
    'gui.classroom.studentJoined.seat': 'しゅっせきばんごう{seatNumber}',
    'gui.classroom.studentJoined.start': 'はじめる',
    'gui.askAi.lead': 'ここで AI がすること:',
    'gui.askAi.onlyWhenPressed': 'AI はボタンをおしたときだけうごきます。',
    'gui.askAi.used': 'ここの AI はじっこうずみです。',
    'gui.askAi.running': 'AI がかんがえています…',
    'gui.innerStepper.done': 'すみ',
    'gui.innerStepper.now': 'いまここ',
    'gui.innerStepper.todo': 'まだ',
    'gui.classroom.stepBand.label': 'すすむじゅん',
    'gui.classroom.stepBand.join': '① さんか',
    'gui.classroom.stepBand.seat': '② ばんごう',
    'gui.classroom.stepBand.start': '③ はじめる',
    'gui.classroom.stepBand.make': '④ つくる',
    'gui.classroom.stepBand.submit': '⑤ ていしゅつ',
    'gui.classroom.stepBand.stateDone': '（すみ）',
    'gui.classroom.stepBand.stateNow': '（いま）',
    'gui.classroom.stepBand.stateTodo': '（まだ）',
    'gui.classroom.studentStatus.title': 'おかえりなさい',
    'gui.classroom.studentStatus.seatLabel': 'しゅっせきばんごう{seatNumber}',
    'gui.classroom.studentStatus.continue': 'つづける',
    'gui.classroom.studentStatus.continueAsIs': 'このまま つづける',
    'gui.classroom.studentStatus.continueNote': 'いまのさくひんのまま、つづきをつくる',
    'gui.classroom.studentStatus.wrongSeat': 'しゅっせきばんごうがちがう',
    'gui.classroom.studentStatus.reload': 'さくひんをよみこみなおす',
    'gui.classroom.studentStatus.leaveQuestion': 'クラスからでますか？ でても、ていしゅつしたさくひんはのこります。',
    'gui.classroom.studentStatus.leaveConfirm': 'でる',
    'gui.classroom.studentStatus.leaveCancel': 'やめる',
    'gui.classroom.studentStatus.submitted': 'ていしゅつずみ',
    'gui.classroom.studentStatus.notSubmitted': 'みていしゅつ',
    'gui.classroom.studentStatus.leave': 'クラスからでる',
    'gui.classroom.submitConfirm.title': 'さくひんをていしゅつします',
    'gui.classroom.submitConfirm.message': 'いまのプロジェクトをていしゅつしてよいですか？',
    'gui.classroom.submitConfirm.cancel': 'やめる',
    'gui.classroom.submitConfirm.submit': 'ていしゅつする',
    'gui.classroom.submitConfirm.submitting': 'ていしゅつちゅう...',
    'gui.classroom.submitConfirm.checking': 'ていしゅつのじょうたいをたしかめています...',
    'gui.classroom.submitConfirm.resubmitTitle': 'もういちどていしゅつします',
    'gui.classroom.submitConfirm.resubmitMessage': 'まえにだしたさくひんは、いまのさくひんにおきかわります。',
    'gui.classroom.submitConfirm.resubmit': 'もういちどていしゅつする',
    'gui.classroom.submitDone.title': 'ていしゅつできました ✓',
    'gui.classroom.submitDone.continue': 'つづける',
    'gui.classroom.submitDone.backToToday': 'きょうの かだいに もどる',
    'gui.classroom.submitDone.backToTodayNote': '『{name}』',
    'gui.classroom.refresh': 'よみこみなおす',
    'gui.classroom.joinCode.fullscreenShort': 'ぜんがめん',
    'gui.classroom.error.networkUnreachableStudent':
        'サーバーにつながりませんでした。インターネットにつながっているかたしかめて、なおらなければせんせいにつたえてください。',
    'gui.classroom.error.uploadFailedSubmit':
        'さくひんをおくれませんでした。すこしまってから、もういちどていしゅつしてください。なおらなければ、さくひんは［ファイル］→［コンピューターにほぞんする］でのこして、せんせいにつたえてください。',
    'gui.classroom.error.uploadFailedSubmitMobile':
        'さくひんをおくれませんでした。すこしまってから、もういちどていしゅつしてください。なおらなければ、さくひんは［ファイル］→［なまえをつけてほぞん...］でのこして、せんせいにつたえてください。',
    'gui.classroom.error.uploadFailed':
        'ファイルをアップロードできませんでした。すこしまってから、もういちどためしてください。',
    'gui.classroom.error.joinTitle': 'さんかできませんでした',
    'gui.classroom.error.switchSeatTitle': 'せきをきりかえられませんでした',
    'gui.classroom.error.urlJoinKept':
        'いまのかだい（{assignmentName}）のままです。URLのかだいはひらけませんでした。{reason}',
    'gui.classroom.error.urlJoinKeptNoName': 'いまのかだいのままです。URLのかだいはひらけませんでした。{reason}',
    'gui.classroom.error.switchSeatNoJoinCode':
        'このかだいにはいまさんかコードがないので、ここではしゅっせきばんごうをえらびなおせません。せんせいにしゅっせきばんごうをつたえてください。',
    'gui.classroom.error.seatTaken': 'このせきはすでにつかわれています。べつのせきをえらんでください。',
    'gui.classroom.error.sessionExpired': 'セッションがむこうになりました。もういちどさんかしてください。',
    'gui.classroom.sessionExpiredBanner': 'セッションがむこうになりました。',
    'gui.classroom.alert.rejoin': 'さんかしなおす',
    'gui.classroom.error.networkUnreachable':
        'サーバーにせつぞくできませんでした。ネットワークやファイアウォールのせっていで {host}（HTTPS / 443）へのつうしんがきょかされているかごかくにんください。',
    'gui.classroom.error.googleTokenExpired':
        'Google のにんしょうのゆうこうきげんがきれました。もういちどおためしいただき、Google Classroom へのアクセスをきょかしてください。',
    'gui.classroom.error.googlePermissionDenied':
        'このクラスの Google Classroom にかだいをはいしんするけんげんがありません。もういちどログインしてすべてのこうもくをきょかし、そのクラスのせんせいとしてさんかしているかごかくにんください。',
    'gui.classroom.error.googleCourseNotFound':
        'ひもづいている Google Classroom のクラスがみつかりませんでした。クラスがさくじょされたか、アクセスできなくなっているかのうせいがあります。クラスかんりのがめんで Google Classroom をれんけいしなおしてください。',
    'gui.classroom.error.googleNotCourseTeacher':
        'ログインちゅうの Google アカウントは、ひもづいている Google Classroom のクラスのせんせいではないためきょうゆうできません。れんけいしたせんせいにきょうゆうをいらいしてください。',
    'gui.classroom.error.googleApiFailedDetail': 'Google Classroom にはいしんできませんでした。（Google: {detail}）',
    'gui.classroom.error.googleApiFailed':
        'Google Classroom にはいしんできませんでした。しばらくまってからもういちどおためしください。',
    'gui.classroom.error.generic': 'よきしないエラーがはっせいしました。もういちどおためしください。',
    'gui.classroom.serverError.evalDailyLimit':
        'AI のさいてんは 1にち {limit}かいまでです。きょうのぶんを つかいきりました。0じ（ひづけが かわると）また つかえます。',
    'gui.classroom.serverError.evalRateLimit':
        'みじかい じかんに AI のさいてんを なんども たのんだため、いまは つかえません。しばらく まってから、もういちど ためしてください。',
    'gui.classroom.serverError.sharedDailyLimit':
        'このそうさは 1にち {limit}かいまでです。きょうのぶんを つかいきりました。0じ（ひづけが かわると）また できます。',
    'gui.classroom.serverError.joinRateLimit':
        'さんかの そうさが おおすぎます。しばらく まってから、もういちど ためしてください。',
    'gui.classroom.serverError.lessonProgressRateLimit':
        'すすみぐあいを みじかい じかんに なんども おくったため、いまは おくれません。しばらく まってから、もういちど ためしてください。',
    'gui.classroom.serverError.aiTimeout':
        'AI のこたえが じかんないに かえってきませんでした。すこし まってから、もういちど ためしてください。',
    'gui.classroom.serverError.aiApiError':
        'いま AI が こたえられませんでした。すこし まってから、もういちど ためしてください。',
    'gui.classroom.serverError.aiResponseInvalid':
        'AI のこたえを よみとれませんでした。もういちど ためしてください。',
    'gui.classroom.serverError.aiNotConfigured': 'このサーバーでは AI のさいてんを つかえません。',
    'gui.classroom.serverError.classroomNotFound':
        'クラス（かだい）が みつかりません。さくじょされた かのうせいが あります。',
    'gui.classroom.serverError.submissionNotFound':
        'ていしゅつされた さくひんが みつかりません。さくじょされた かのうせいが あります。',
    'gui.classroom.serverError.projectNotUploaded':
        'さくひんを アップロード できませんでした。もういちど ていしゅつ してください。',
    'gui.classroom.serverError.sharedNotFound':
        'こうかいされた かだいが みつかりません。さくじょされた かのうせいが あります。',
    'gui.classroom.serverError.noLesson': 'このかだいには レッスンが ありません。',
    'gui.classroom.serverError.shareNoContent':
        'このかだいには こうかいできる なかみが ありません。さきに ページ・はじめのさくひん・レッスンの どれかを いれてください。',
    'gui.classroom.serverError.starterTooLarge': 'はじめのさくひんが おおきすぎます。{size} MB いかに してください。',
    'gui.classroom.serverError.coTeacherOwnerOnly':
        'きょうどうの せんせいを かえられるのは、クラスを つくった せんせいだけです。',
    'gui.classroom.serverError.coTeacherMax': 'きょうどうの せんせいは 1つのクラスに {max}にんまでです。',
    'gui.classroom.serverError.seatNotOccupied': 'いま {seat}ばんの せきには だれも いません。',
    'gui.classroom.serverError.joinCodeFailed': 'コードを つくれませんでした。もういちど ためしてください。',
    'gui.classroom.serverError.internalError':
        'サーバーで もんだいが おきました。すこし まってから、もういちど ためしてください。',
    'gui.classroom.serverError.httpStatus':
        'サーバーから エラーが かえりました（{status}）。すこし まってから、もういちど ためしてください。',
    'gui.classroom.classList.yearLabel': '{year}ねんど',
    'gui.classroom.studentAssignment.title': 'かだい',
    'gui.classroom.studentAssignment.joinedNotice': 'さんかしました！ しゅっせきばんごう {seatNumber}',
    'gui.classroom.studentAssignment.prevPage': '← まえへ',
    'gui.classroom.studentAssignment.nextPage': 'つぎへ →',
    'gui.classroom.startMethod.current': 'このかだいでだしたさくひんからつづける',
    'gui.classroom.startMethod.previous': 'ぜんかいのさくひんからつづける',
    'gui.classroom.startMethod.currentNote': '{date} にだしたもの',
    'gui.classroom.startMethod.previousNote': '『{assignmentName}』{date} にだしたもの',
    'gui.classroom.startMethod.keepNote': 'いまのさくひんのままつくる',
    'gui.classroom.startMethod.others': 'ほかのはじめかた',
    'gui.classroom.startMethod.readWait': 'よく よもう… {seconds}',
    'gui.classroom.assignmentGoal.title': 'ゴール',
    'gui.classroom.assignmentGoal.count': 'チャレンジを {target} こ クリア',
    'gui.classroom.assignmentGoal.required': '（★ {required} こは かならず）',
    'gui.classroom.assignmentGoal.noCount': 'レッスンを すすめて、ゴールを めざそう',
    'gui.classroom.assignmentGoal.lessons': 'レッスン: {lessons}',
    'gui.classroom.assignmentGoal.lesson': 'レッスン {number}「{name}」',
    'gui.classroom.assignmentGoal.submit': 'そのあと、じぶんの プログラムを つくって ていしゅつしよう',
    'gui.classroom.assignmentGoal.cleared': 'クリアしたら かだいクリア！',
    'gui.classroom.studentAssignment.mainNextPage': 'つぎのページ',
    'gui.classroom.studentAssignment.closeReopened': 'とじる',
    'gui.classroom.studentAssignment.viewButton': 'かだいをみる',
    'gui.classroom.studentAssignment.overwriteConfirm':
        'かだいのスタータープロジェクトをひらきますか？ いまつくっているプロジェクトはおきかわります。',
    'gui.classroom.studentAssignment.overwriteOk': 'おきかえてひらく',
    'gui.classroom.studentAssignment.starterLoadFailed': 'スタータープロジェクトをひらけませんでした',
    'gui.classroom.continueChoice.starter': 'スターターからはじめる',
    'gui.classroom.continueChoice.loadFailed': 'ていしゅつしたさくひんをひらけませんでした',
    'gui.classroom.continueChoice.gone': 'そのていしゅつぶつはもうよみこめません（きげんぎれか、けされました）',
    'gui.classroom.continueChoice.starterDetail': 'せんせいがよういしたさくひんからつくる',
    'gui.classroom.continueChoice.keep': 'いまのさくひんのままはじめる',
    'gui.classroom.continueChoice.confirmPrevious':
        'ぜんかいのていしゅつぶつをひらきますか？ いまつくっているプロジェクトはおきかわります。',
    'gui.classroom.continueChoice.confirmCurrent':
        'このかだいでていしゅつしたさくひんをひらきますか？ いまつくっているプロジェクトはおきかわります。',
    'gui.classroom.error.fileTooLarge': 'プロジェクトがおおきすぎます（{size}MB）。じょうげんは10MBです。',
    'gui.classroom.studentStatus.returned': 'へんきゃくずみ',
    'gui.externalLink.newTab': '（あたらしいタブでひらきます）',
    'gui.classroom.statusIcon.seated': 'ちゃくせきちゅう',
    'gui.classroom.statusIcon.notSeated': 'みちゃくせき',
    'gui.classroom.statusIcon.notJoined': 'くうせき',
    'gui.classroom.statusIcon.submitted': 'ていしゅつずみ',
    'gui.classroom.statusIcon.notSubmitted': 'みていしゅつ',
    'gui.classroom.statusIcon.returned': 'へんきゃくずみ',
    'gui.classroom.statusIcon.kickRequested': 'せきをまっています',
    'gui.classroom.statusIcon.occupied': 'しようちゅう',
    'gui.classroom.assignmentText.materialLink': '{name}（{type}）',
    'gui.carousel.prev': 'まえへ',
    'gui.carousel.next': 'つぎへ',
    'gui.carousel.pause': 'いちじていし',
    'gui.carousel.play': 'さいせい',
    'gui.carousel.slide': '{total} まいちゅう {current} まいめ',
    'gui.classroom.loading': 'よみこみちゅう...',
    'gui.sharedMessages.backdrop': 'はいけい{index}',
    'gui.sharedMessages.costume': 'コスチューム{index}',
    'gui.sharedMessages.pop': 'ポップ',
    'gui.sharedMessages.sprite': 'スプライト{index}',
    'gui.sharedMessages.replaceProjectWarning': 'げんざいのプロジェクトのないようを おきかえますか？',
    'gui.sharedMessages.loadFromComputerTitle': 'コンピューターからよみこむ',
    'gui.sharedMessages.meshV1AutoMigrated':
        'じゅうらいの\u3000メッシュの\u3000サービスは\u3000しゅうりょうしたため、さくひんの\u3000なかの\u3000メッシュの\u3000ブロックを\u3000あたらしいものに\u3000おきかえました。どうさを\u3000たしかめてください。',
    'gui.sharedMessages.meshV1BackpackAutoMigrated':
        'バックパックのなかのじゅうらいのメッシュブロックを{count}けん、あたらしいメッシュブロックにじどうでおきかえました。',
    'gui.menuBar.loadFromGoogleDrive': 'Google ドライブからよみこむ',
    'gui.menuBar.saveToGoogleDrive': 'Googleドライブにコピーをほぞん...',
    'gui.menuBar.saveDirectlyToGoogleDrive': 'Googleドライブにただちにほぞん',
    'gui.menuBar.savingToGoogleDrive': 'プロジェクトをほぞんちゅう...',
    'gui.menuBar.savedToGoogleDrive': 'プロジェクトがほぞんされました。',
    'gui.menuBar.saveDirectlyButton': 'ただちにほぞん',
    'gui.menuBar.authExpired': 'にんしょうがきげんきれです。クリックしてさいにんしょうしてからほぞんしてください。',
    'gui.menuBar.reAuthAndSaveButton': 'さいにんしょうしてほぞん',
    'gui.menuBar.koshien': 'スモウルビーこうしえん',
    'gui.menuBar.koshienMenu': 'スモウルビーこうしえん',
    'gui.menuBar.saveAI': 'AIをほぞん',
    'gui.menuBar.saveAIAs': 'AIになまえをつけてほぞん...',
    'gui.menuBar.testAI': 'AIをためす',
    'gui.menuBar.koshienEntryForm': 'さんかもうしこみ',
    'gui.menuBar.koshienSettings': 'れんしゅうせってい',
    'gui.menuBar.koshienCannotChangeRubyVersion':
        'スモウルビーこうしえんかくちょうきのうがよみこまれているときは、Rubyのバージョンをへんこうできません。',
    'gui.menuBar.aiSaving': 'ルビーをほぞんちゅう...',
    'gui.menuBar.aiSaved': 'ルビーがほぞんされました。',
    'gui.smalruby3.alerts.rubyVersionChangeFailed':
        'ルビーのバージョンをへんこうできません：さきにルビーのコードのエラーをなおしてください。',
    'gui.stageHeader.stageSizeMiddle': 'ちゅうサイズのステージにきりかえる',
    'gui.stageHeader.saveThumbnail': 'ていしゅつサムネイルをせってい',
    'gui.stageHeader.saveThumbnailMessage': 'いまのじっこうがめんをていしゅつサムネイルにしますか？',
    'gui.stageHeader.thumbnailTooltipTitle': 'おしらせ 👋',
    'gui.stageHeader.thumbnailTooltipBody':
        '「<b>ていしゅつサムネイルをせってい</b>」がここにいどうしました。ステージのスナップショットをとって、ていしゅつときのサムネイルとしてせっていできます。',
    'gui.alerts.settingThumbnail': 'サムネイルをせっていしています…',
    'gui.alerts.thumbnailSuccess': 'サムネイルをせっていしました。',
    'gui.alerts.thumbnailError': 'サムネイルをせっていできませんでした。あとでもういちどおためしください。',

    // \u200B: 狭い画面で見出しを折り返してよい場所（koshien-test-modal.css の .title）
    'gui.koshienTestModal.title': 'スモウルビー\u200Bこうしえんの\u200BAIをためす',
    'gui.koshienTestModal.tooLong':
        'このAIは おおきすぎて、URLで ビューアに わたせません。Ruby（.rb）ファイルとして ほぞんし、ビューアから よみこんで ためしてください。',
    'gui.koshienTestModal.downloadAi': 'AIを ファイルに ほぞん',
    'gui.koshienSettingsModal.title': 'こうしえんのれんしゅうせってい',
    'gui.koshienSettingsModal.map': 'れんしゅうマップ',
    'gui.koshienSettingsModal.side': 'じぶんのプレイヤー（スタートいち）',
    'gui.koshienSettingsModal.rival': 'あいてのAI',
    'gui.koshienSettingsModal.rivalGoal': 'ゴールゆうせん',
    'gui.koshienSettingsModal.rivalItem': 'アイテムゆうせん',
    'gui.koshienSettingsModal.rivalStop': 'ていし',
    'gui.koshienSettingsModal.rivalRandom': 'ランダム',
    'gui.koshienSettingsModal.turnInterval': 'ターンかんかく(びょう)',
    'gui.koshienSettingsModal.hint': 'せっていは、つぎにAIがゲームサーバへせつぞくしたときからつかわれます。',
    'gui.koshienSettingsModal.save': 'ほぞん',
    'gui.menuBar.koshienMockPanel': 'れんしゅうゲームをだす',
    'gui.koshienMockPanel.viewAll': 'すべて',
    'gui.koshienMockPanel.viewMine': 'じぶん',
    'gui.koshienMockPanel.turn': 'ターン',
    'gui.koshienMockPanel.you': 'じぶん',
    'gui.koshienMockPanel.rival': 'あいて',
    'gui.koshienMockPanel.score': 'スコア',
    'gui.koshienMockPanel.actionsLeft': 'のこりこうどう',
    'gui.koshienMockPanel.dynamite': 'ダイナマイト',
    'gui.koshienMockPanel.bomb': 'ばくだん',
    'gui.koshienMockPanel.inWater': 'すいちゅう！',
    'gui.koshienMockPanel.journal': 'ログ',
    'gui.koshienMockPanel.statusPlaying': 'プレイちゅう',
    'gui.koshienMockPanel.statusCompleted': 'ゴール！',
    'gui.koshienMockPanel.statusTimeup': 'タイムアップ',
    'gui.koshienMockPanel.statusHalted': 'エラーでていし',
    'gui.koshienMockPanel.tipCoordinate': 'ざひょう',
    'gui.koshienMockPanel.tipMap': 'マップ',
    'gui.koshienMockPanel.tipItem': 'アイテム',
    'gui.koshienMockPanel.tipNone': 'なし',
    'gui.koshienMockPanel.tipRivalHere': 'あいて',
    'gui.koshienMockPanel.tipFiendHere': 'ぼうがいキャラクター',
    'gui.koshienMockPanel.terrainSpace': 'くうかん',
    'gui.koshienMockPanel.terrainWall': 'かべ',
    'gui.koshienMockPanel.terrainStorehouse': 'くら',
    'gui.koshienMockPanel.terrainGoal': 'ゴール',
    'gui.koshienMockPanel.terrainWater': 'みずたまり',
    'gui.koshienMockPanel.terrainBreakable': 'こわせるかべ',
    'gui.koshienMockPanel.terrainUnknown': 'みたんさく',
    'gui.koshienMockPanel.itemTea': 'おちゃ',
    'gui.koshienMockPanel.itemSweets': 'わがし',
    'gui.koshienMockPanel.itemCoin': 'ちょうぎん',
    'gui.koshienMockPanel.itemDolphin': 'シロイルカ',
    'gui.koshienMockPanel.itemSword': 'くさなぎのつるぎ',
    'gui.koshienMockPanel.itemPoison': 'どくキノコ',
    'gui.koshienMockPanel.itemSnake': 'へび',
    'gui.koshienMockPanel.itemTrap': 'トラバサミ',
    'gui.koshienMockPanel.itemBomb': 'ばくだん',
    'gui.googleDriveLoader.pickerTitle': 'Google ドライブから Scratch 3.0 プロジェクト (.sb3) をせんたく',
    'gui.googleDriveSaveDialog.title': 'Googleドライブにコピーをほぞん',
    'gui.googleDriveSaveDialog.filenameLabel': 'なまえをつけてほぞん:',
    'gui.googleDriveSaveDialog.whereLabel': 'フォルダ:',
    'gui.googleDriveSaveDialog.myDrive': 'マイドライブ',
    'gui.googleDriveSaveDialog.selectFolder': 'フォルダをせんたくする...',
    'gui.googleDriveSaveDialog.selectedFolder': 'せんたく: {folderName}',
    'gui.googleDriveSaveDialog.cancel': 'キャンセル',
    'gui.googleDriveSaveDialog.reset': 'リセット',
    'gui.googleDriveSaveDialog.save': 'ほぞん',
    'gui.googleDriveSaveDialog.folderPickerTitle': 'Google ドライブでフォルダをせんたく',
    'gui.googleDriveAlerts.notConfigured':
        'Googleドライブが\u3000せっていされていないため、つかえません。かんりしゃに\u3000れんらくしてください。',
    'gui.googleDriveAlerts.openFailed':
        'Googleドライブを\u3000ひらけませんでした。ネットワークを\u3000たしかめて、もういちど\u3000ためしてください。',
    'gui.googleDriveAlerts.downloadFailed':
        'Googleドライブから\u3000さくひんを\u3000よみこめませんでした。ネットワークを\u3000たしかめて、もういちど\u3000よみこんでください。',
    'gui.googleDriveAlerts.invalidFile':
        'このファイルを\u3000さくひんとして\u3000よみこめませんでした。スモウルビーの\u3000さくひんの\u3000ファイル（.sb3）を\u3000えらんでください。',
    'gui.googleDriveAlerts.saveFailed':
        'Googleドライブに\u3000ほぞんできませんでした。ネットワークを\u3000たしかめて、もういちど\u3000ほぞんしてください。',
    'gui.googleDriveAlerts.filenameRequired':
        'ファイルめいが\u3000からなので、ほぞんできません。ファイルめいを\u3000にゅうりょくしてください。',
    'gui.menuBar.cannotSwitchToV1':
        'moduleや\u3000classを\u3000つかっているため、Rubyの\u3000バージョンを\u3000v1に\u3000きりかえられません。さきに、moduleと\u3000classの\u3000ていぎを\u3000すべて\u3000けしてください。',
    'gui.googleAdminPolicyNotice.title': 'がっこうのせんせいへ',
    'gui.googleAdminPolicyNotice.student': 'せいとのみなさんへ: このがめんをせんせいにみせて、しらせてください。',
    'gui.googleAdminPolicyNotice.lead':
        'がっこうのGoogleアカウントでは、いまスモウルビーをつかえないようせいげんされています。',
    'gui.googleAdminPolicyNotice.benefit':
        'がっこうのGoogle Workspaceのかんりしゃが、スモウルビーへのアクセスをきょかすると、スモウルビーをもっとべんりにつかえます（Googleドライブへのほぞん・よみこみ、Google Classroomとのれんけい）。',
    'gui.googleAdminPolicyNotice.ask':
        'がっこうでおつかいであれば、かんりしているかたに、つぎのじょうほうをつたえてアクセスのきょかをたのんでください。',
    'gui.googleAdminPolicyNotice.info': 'かんりしゃにわたすじょうほう',
    'gui.googleAdminPolicyNotice.copy': 'コピー',
    'gui.googleAdminPolicyNotice.copied': 'コピーしました',
    'gui.googleAdminPolicyNotice.copyFailed': 'コピーできませんでした。ぶんをえらんでコピーしてください。',
    'gui.googleAdminPolicyNotice.close': 'とじる',
    'gui.googleAdminPolicyNotice.request':
        'スモウルビー（Smalruby）をがっこうのGoogleアカウントでつかえるよう、アクセスのきょかをおねがいします。',
    'gui.googleAdminPolicyNotice.appName': 'アプリのなまえ: Smalruby（スモウルビー）',
    'gui.googleAdminPolicyNotice.url': 'URL: {url}',
    'gui.googleAdminPolicyNotice.clientId': 'クライアントID: {clientId}',
    'gui.googleAdminPolicyNotice.scopes': 'スコープ:',
    'gui.googleAdminPolicyNotice.steps':
        'かんりコンソール: セキュリティ → アクセスとデータ管理 → APIの制御 → アプリのアクセス制御で、うえのクライアントIDのアプリを「信頼できる」にする',
    'gui.googleAuthError.adminPolicy':
        'このGoogleアカウントでは、がっこうのかんりしゃがスモウルビーをきょかしていません。がっこうのかんりしゃに、スモウルビーをきょかしてもらってください。',
    'gui.googleAuthError.popupBlocked':
        'Googleのログインのがめんをひらけませんでした。このサイトのポップアップをきょかしてから、もういちどためしてください。',
    'gui.googleAuthError.other':
        'Googleにログインできませんでした。Googleアカウントの「サードパーティせいのアプリとサービス」（{url}）でSmalrubyへのアクセスをはずしてから、もういちどためしてください。',
    'gui.urlLoader.loadError': 'プロジェクトURLのよみこみにしっぱいしました。',
    'gui.urlLoader.invalidUrl': 'ゆうこうなScratchプロジェクトURLまたはGoogle DriveのURLをにゅうりょくしてください。',
    'gui.urlLoader.projectNotFound':
        'プロジェクトがみつかりません。きょうゆうがかいじょされたか、URLがまちがっているかもしれません。',
    'gui.urlLoader.projectAccessDenied': 'このプロジェクトにはアクセスできません。',
    'gui.urlLoader.serverError':
        'Scratchサーバーがわでエラーがはっせいしました。しばらくたってからもういちどおためしください。',
    'gui.urlLoader.networkError':
        'ネットワークエラーがはっせいしました。インターネットせつぞくをかくにんしてください。',
    'gui.urlLoader.projectLoadFailed':
        'プロジェクトをよみこめませんでした。たいおうしていないブロックやきのうがふくまれているかもしれません。' +
        'ちょくぜんのプロジェクトはそのままのこしています。',
    'gui.urlLoader.loading': 'よみこみちゅう…',
    'gui.urlLoader.title': 'Scratchからよみこむ',
    'gui.urlLoader.urlPlaceholder': 'プロジェクトのURLをにゅうりょく...',
    'gui.urlLoader.openButton': 'ひらく',
    'gui.urlLoader.cancelButton': 'キャンセル',
    'gui.urlLoader.urlExamplesTitle': 'URLのれい',
    'gui.urlLoader.urlExampleScratch': 'https://scratch.mit.edu/projects/1234567/',
    'gui.menuBar.seeProjectPage': 'プロジェクトページをみる',
    'gui.loader.creating': 'プロジェクトをさくせいちゅう...',
    'gui.smalruby3.crashMessage.description':
        'もうしわけありません。スモウルビーがクラッシュしたようです。このバグはじどうてきにスモウルビーチームにほうこくされました。ページをさいよみこみしてください。',
    'gui.smalruby3.gui.defaultProjectTitle': 'スモウルビーのプロジェクト',
    'gui.smalruby3.gui.rubyTab': 'ルビー',
    'gui.smalruby3.gui.japaneseTab': 'にほんご',
    'gui.smalruby3.gui.japaneseTabTitle': 'プログラムを にほんご（きょうつうテストようプログラムひょうき）で かく',
    'gui.smalruby3.gui.japaneseTabLockedInLesson': 'このレッスンでは にほんごタブを つかえません',
    'gui.smalruby3.gui.japaneseTabLockedInStuduinoMode':
        '「かきこんでうごかす」の あいだは にほんごタブを つかえません',
    'gui.rubyTab.japaneseLanguageBand': 'にほんご（きょうつうテストようプログラムひょうき）',
    'gui.smalruby3.SpriteInfo.sizeIcon': 'おおきさ（%）',
    'gui.smalruby3.SpriteInfo.directionIcon': 'むき（ど）',
    'gui.smalruby3.previewInfo.betawelcome': 'スモウルビー3.0 ベータばんにようこそ!',
    'gui.smalruby3.previewInfo.label': 'スモウルビー3.0をためしてみる',
    'gui.smalruby3.previewInfo.invitation':
        'わたしたちはじせだいのスモウルビーをかいはつちゅうです。おためしください!',
    'gui.smalruby3.previewInfo.welcome': 'スモウルビー3.0 プレビューばんにようこそ!',
    'gui.smalruby3.menuBar.downloadRubyCodeToComputer': 'コンピュータにルビーをほぞんする',
    'gui.smalruby3.menuBar.generateRubyFromCode': 'コードからルビーにへんかんします',
    'gui.smalruby3.unsupportedBrowser.notRecommended':
        'もうしわけありません。スモウルビー3.0はおつかいのバージョンのブラウザをサポートしていません。グーグル クローム、モジラ ファイアーフォックス、マイクロソフト エッジ、アップル サファリのようなサポートしているさいしんのバージョンにアップデートすることをおすすめします。',
    'gui.smalruby3.unsupportedBrowser.description':
        'もうしわけありません。スモウルビー3.0はインターネットエクスプローラ、ビヴァルディ、オペラ、シルクをサポートしていません。グーグル クローム、モジラ ファイアーフォックス、マイクロソフト エッジのようなあたらしいブラウザのりようをおすすめします。',
    'gui.smalruby3.unsupportedBrowser.previewfaq':
        'スモウルビーは スクラッチ 3.0をベースにかいはつしていますので、くわしくしりたいばあいは スクラッチ の {previewFaqLink} をごらんください。',
    'gui.smalruby3.webglModal.description':
        'ざんねんながら、ブラウザーやコンピューターが{webGlLink}ようです。このぎじゅつはスモウルビー3.0のじっこうにひっすです。',
    'gui.smalruby3.alerts.convertRubyToBlocksError':
        'ルビーからコードにへんかんできませんでした。ルビーをなおしてください！',
    'gui.smalruby3.alerts.convertJapaneseError':
        'にほんごのプログラムによめないぎょうがあります。しるしのあるぎょうをなおしてください！',
    'gui.alerts.cannotExecuteLine': 'このぎょうはじっこうできません。',
    'gui.smalruby3.telemetryOptIn.label': 'スモウルビーをかいぜんするためのりようじょうきょうのほうこく',
    'gui.smalruby3.telemetryOptIn.body1':
        'スモウルビーのかいはつしゃはせかいじゅうでスモウルビーがどのようにつかわれているのかをりかいしたいとかんがえています。そのてだすけのために、みなさんのスモウルビーのりようじょうきょうをスモウルビーのかいはつしゃにていきょうしていただけないでしょうか。',
    'gui.smalruby3.telemetryOptIn.body2':
        'ていきょうしていただくじょうほうにはどのげんごをせんたくしたか、どのブロックをつかったか、ほぞん・よみこみ・プロジェクトのアップロードなどのイベントをふくみます。ただし、ユーザめいなどのこじんてきなじょうほうはいっさいふくみません。',
    'gui.telemetryOptIn.buttonTextNo': 'いいえ、けっこうです。',
    'gui.smalruby3.rubyToBlocksConverter.couldNotConvertPrimitive':
        '「{ SOURCE }」はブロックにへんかんできません。\nつづりをかくにんするか、たいおうしているあたいをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.wrongInstruction':
        '「{ SOURCE }」はめいれいがまちがっています。\nつづりをかくにんするか、たいおうしているブロックをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.withScreenRefreshOutsideLoop':
        'with_screen_refresh do ... end は、until / while のなかにそれだけをかいたときにしかつかえません。\nuntil ... / while ... のなかにそれだけをかくか、10.times.with_screen_refresh do / loop.with_screen_refresh do をつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.randomLiteralDecimal':
        'rand({ N }) はスモウルビーではつかえません。\nrand(n) の n は 1 いじょうのせいすうにします（Ruby の rand({ N }) は 0 いじょう 1 みまんのしょうすう）。\nしょうすうがほしいときは rand とかきます。',
    'gui.smalruby3.rubyToBlocksConverter.randomLiteralZero':
        'rand({ N }) はスモウルビーではつかえません。\nrand(n) の n は 1 いじょうのせいすうにします（Ruby の rand({ N }) はいつも 0）。',
    'gui.smalruby3.rubyToBlocksConverter.randomLiteralPair':
        'rand({ N }) はスモウルビーではつかえません。\nrand(n) の n は 1 いじょうのせいすうにします（Ruby の rand({ N }) は 0 か 1 のせいすう）。',
    'gui.smalruby3.rubyToBlocksConverter.randomLiteralInteger':
        'rand({ N }) はスモウルビーではつかえません。\nrand(n) の n は 1 いじょうのせいすうにします（Ruby の rand({ N }) は 0 から { TO } までのせいすう）。',
    'gui.smalruby3.rubyToBlocksConverter.arrayLiteralReceiver':
        'はいれつ（[...]）にちょくせつ「{ METHOD }」はつかえません。\nさきにはいれつをへんすうにいれてから（れい: a = [1, 2]）、a.{ METHOD } のようにつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.hashValueNotSupported':
        '「{ SOURCE }」はハッシュのあたいにできません。\nハッシュのあたいにできるのは、かず・もじれつ・シンボル・しき（れい: @x や 1 + 2）です。\nハッシュ・はいれつ・nil はハッシュのなかにいれられません。',
    'gui.smalruby3.rubyToBlocksConverter.hashKeyNotSupported':
        '「{ SOURCE }」はハッシュのキーにできません。\nハッシュのキーは、シンボル（れい: :a）かもじれつ（れい: "a"）にしてください。',
    'gui.smalruby3.rubyToBlocksConverter.stringMethodHasNoBlock':
        'もじれつ（テキスト）の「{ METHOD }」はブロックにできません。\nリストにつかうか、ほかのブロックでかきかえてください。',
    'gui.smalruby3.rubyToBlocksConverter.hashLiteralReceiver':
        'ハッシュにちょくせつ「{ METHOD }」はつかえません。\nさきにハッシュをへんすう（れい: @h）にいれてから、@h.{ METHOD } のようにつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.hashDelete':
        '「{ SOURCE }」はスモウルビーではつかえません。\nハッシュのキーを 1 つだけけすかきかたはありません。ぜんぶをけすときは { EMPTY } とかきます。',
    'gui.smalruby3.rubyToBlocksConverter.hashClear':
        '「{ SOURCE }」はスモウルビーではつかえません。\nハッシュのなかみをぜんぶけすときは { EMPTY } とかきます。',
    'gui.smalruby3.rubyToBlocksConverter.hashAdd':
        '「{ SOURCE }」はスモウルビーではつかえません。\nハッシュにキーとあたいをたすときは { NAME }[:b] = 2 のようにかきます。',
    'gui.smalruby3.rubyToBlocksConverter.hashFind':
        '「{ SOURCE }」はスモウルビーではつかえません。\nハッシュにキーがあるかをしらべるときは { NAME }.key?(:a) のようにかきます。',
    'gui.smalruby3.rubyToBlocksConverter.hashItems':
        '「{ SOURCE }」はスモウルビーではつかえません。\nハッシュは、キーだけかあたいだけにしてつかいます（れい: { NAME }.keys.{ CALL } や { NAME }.values.{ CALL }）。',
    'gui.smalruby3.rubyToBlocksConverter.hashValue':
        '「{ SOURCE }」はスモウルビーではつかえません。\nハッシュのあたいを 1 つとりだしてつかいます（れい: { NAME }[:a].{ CALL }）。',
    'gui.smalruby3.rubyToBlocksConverter.hashKeyRead':
        '「{ SOURCE }」はスモウルビーではつかえません。\n[ ] のなかにかけるキーは、:a や "a" のようにちょくせつかいたものだけです（れい: { NAME }[:a]）。\nぜんぶをじゅんにみるときは、{ NAME }.each do |k, v| をつかいます（k がキー、v があたい）。',
    'gui.smalruby3.rubyToBlocksConverter.hashKeyWrite':
        '「{ SOURCE }」はスモウルビーではつかえません。\n[ ] のなかにかけるキーは、:a や "a" のようにちょくせつかいたものだけです（れい: { NAME }[:a] = 1）。',
    'gui.smalruby3.rubyToBlocksConverter.hashOther':
        '「{ SOURCE }」はスモウルビーではつかえません。\nハッシュでつかえるのは、{ NAME }[:a]、{ NAME }[:a] = 1、{ NAME }.keys、{ NAME }.values、{ NAME }.length、{ NAME }.empty?、{ NAME }.key?(:a)、{ NAME }.each do |k, v| です。',
    'gui.smalruby3.rubyToBlocksConverter.arrayResultItem':
        '「{ SOURCE }」はスモウルビーではつかえません。\nとりだせるのは { ARRAY }.first と { ARRAY }.last です。ほかのようそもみるときは、{ ARRAY }.each do |x| とかきます。',
    'gui.smalruby3.rubyToBlocksConverter.arrayResultEach':
        '「{ SOURCE }」はスモウルビーではつかえません。\nようそをじゅんにみるときは、{ ARRAY }.each do |x| とかきます。',
    'gui.smalruby3.rubyToBlocksConverter.arrayResultValue':
        '「{ SOURCE }」はスモウルビーではつかえません。\nはいれつのようそを 1 つとりだしてつかいます（れい: { ARRAY }.first.{ CALL }）。',
    'gui.smalruby3.rubyToBlocksConverter.arrayResultCalculate':
        '「{ SOURCE }」はスモウルビーではつかえません。\nはいれつは、まるごとたしたり、かけたりできません。\nもじれつにしてつなぐときは、{ ARRAY }.join(",") をつかいます。はいれつにまとめるときは、さきに { NEW } = [] とかき、{ ARRAY }.each do |x| のなかに { NEW }.push(x) とかきます。',
    'gui.smalruby3.rubyToBlocksConverter.arrayDelete':
        '「{ SOURCE }」はスモウルビーではつかえません。\nはいれつから、あたいをきめてけすかきかたはありません。ばんごうでけすときは { NAME }.delete_at(0) のようにかきます。',
    'gui.smalruby3.rubyToBlocksConverter.arrayValue':
        '「{ SOURCE }」はスモウルビーではつかえません。\nはいれつのようそを 1 つとりだしてつかいます（れい: { NAME }[0].{ CALL }）。',
    'gui.smalruby3.rubyToBlocksConverter.arrayKeys':
        '「{ SOURCE }」はスモウルビーではつかえません。\nkeys と values はハッシュでつかいます。はいれつのようそをじゅんにみるときは { NAME }.each do |x| をつかいます。',
    'gui.smalruby3.rubyToBlocksConverter.compareNil':
        '「{ SOURCE }」はスモウルビーではつかえません。\nnil かどうかをしらべるときは、{ NAME } == nil のようにかきます。',
    'gui.smalruby3.rubyToBlocksConverter.compareWhole':
        '「{ SOURCE }」はスモウルビーではつかえません。\nはいれつやハッシュは、まるごとくらべられません。なかみを 1 つずつくらべるか（れい: @a[0] == 1、@h[:a] == 1）、からかどうかをしらべます（れい: @a.empty?、@h.empty?）。',
    'gui.smalruby3.rubyToBlocksConverter.compareOther':
        '「{ SOURCE }」はスモウルビーではつかえません。\nくらべられるのは、かず・もじれつ・へんすう・しきです（れい: @x == 1）。',
    'gui.smalruby3.rubyToBlocksConverter.instead':
        '「{ SOURCE }」はスモウルビーではつかえません。\nかわりに { EXAMPLE } とかきます。',
    'gui.smalruby3.rubyToBlocksConverter.hashEach':
        '「{ SOURCE }」はスモウルビーではつかえません。\nハッシュをじゅんにみるときは、{ NAME }.each do |k, v| とかきます（k がキー、v があたい）。',
    'gui.smalruby3.rubyToBlocksConverter.arrayTakeOut':
        '「{ SOURCE }」はスモウルビーではつかえません。\nようそを 1 つけすときは { DELETE } とかきます。けすまえのあたいをつかうときは、さきに { READ } をへんすうにいれておきます。',
    'gui.smalruby3.rubyToBlocksConverter.arrayAddOneByOne':
        '「{ SOURCE }」はスモウルビーではつかえません。\nはいれつにたすときは、ようそを 1 つずつたします（れい: { EXAMPLE }）。',
    'gui.smalruby3.rubyToBlocksConverter.arrayEachIndex':
        '「{ SOURCE }」はスモウルビーではつかえません。\nばんごうをつかってじゅんにみるときは、{ NAME }.length.times do |i| とかきます。ようそは { NAME }[i] で、ばんごうは 0 からです。',
    'gui.smalruby3.rubyToBlocksConverter.arrayOther':
        '「{ SOURCE }」はスモウルビーではつかえません。\nはいれつでつかえるのは、{ NAME }[0]、{ NAME }[0] = 1、{ NAME }.length、{ NAME }.push(1)、{ NAME }.insert(0, 1)、{ NAME }.delete_at(0)、{ NAME }.clear、{ NAME }.empty?、{ NAME }.include?(1)、{ NAME }.index(1)、{ NAME }.first、{ NAME }.last、{ NAME }.max、{ NAME }.min、{ NAME }.sort、{ NAME }.reverse、{ NAME }.join(",")、{ NAME }.each do |x| です。',
    'gui.smalruby3.rubyToBlocksConverter.hashList':
        '「{ SOURCE }」はスモウルビーではつかえません。\nキーとあたいをじゅんにみるときは、{ NAME }.each do |k, v| とかきます（k がキー、v があたい）。\nはいれつにするときは、さきに { ARRAY } = [] とかき、{ NAME }.each do |k, v| のなかに { ARRAY }.push({ ITEM }) とかきます。',
    'gui.smalruby3.rubyToBlocksConverter.hashListInVariable':
        '「{ SOURCE }」はスモウルビーではつかえません。\n{ ASSIGN } とかいても、はいれつにはなりません。\nかわりに { ARRAY } = [] とかき、{ NAME }.each do |k, v| のなかに { ARRAY }.push({ ITEM }) とかいて、はいれつにいれます（k がキー、v があたい）。',
    'gui.smalruby3.rubyToBlocksConverter.returnValue':
        '「{ SOURCE }」はスモウルビーではつかえません。\n{ NAME } がかえすあたいはかずかもじれつで、はいれつやハッシュにはなりません。\nつかえるのは { NAME }[0]、{ NAME }.length、{ NAME }.include?("a")、{ NAME }.empty? などです。',
    'gui.smalruby3.rubyToBlocksConverter.whenValue':
        '「{ SOURCE }」はスモウルビーではつかえません。\nwhen にかけるのは、かず・もじれつ・へんすう・しきを 1 つだけです。ほかのわけかたをするときは、if と elsif をつかいます（れい: if { NAME } == 1 || { NAME } == 2）。',
    'gui.smalruby3.rubyToBlocksConverter.wrongInstructionInClass':
        '「{ SOURCE }」はclassていぎのなかにちょくせつおくことはできません。\nイベントブロック（れい: when_flag_clicked）やメソッドていぎ（def）のなかでつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.cannotChangeVariableScope':
        '「{VARIABLE}」、へんすうのスコープはへんこうできません。\nへんすうをいったんさくじょしてから、ただしいスコープでつくりなおしてください。',
    'gui.smalruby3.rubyToBlocksConverter.variableAndListSameName':
        '「{NAME}」は {LIST_LINE} ぎょうめではリスト、{VARIABLE_LINE} ぎょうめではへんすうとしてつかわれています。\nRuby ではおなじなまえをへんすうとリストのりょうほうにはつかえません。どちらかのなまえをかえてください。',
    'gui.smalruby3.rubyToBlocksConverter.alreadyDefinedMyBlock':
        '「{NAME}」というブロックていぎはすでにそんざいしています。\nべつのなまえをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.costumeDoesNotExist':
        'コスチューム「{NAME}」はそんざいしません。\nなまえをかくにんするか、さきにコスチュームをついかしてください。',
    'gui.smalruby3.rubyToBlocksConverter.backdropDoesNotExist':
        'はいけい「{NAME}」はそんざいしません。\nなまえをかくにんするか、さきにはいけいをついかしてください。',
    'gui.smalruby3.rubyToBlocksConverter.soundDoesNotExist':
        'おと「{NAME}」はそんざいしません。\nなまえをかくにんするか、さきにおとをついかしてください。',
    'gui.smalruby3.rubyToBlocksConverter.stageNoMotionBlocks':
        'ステージがせんたくされています：うごきブロックはつかえません。\nスプライトをせんたくしてからつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.conditionIsNotBoolean':
        '「{SOURCE}」はじょうけんにつかえません。\nじょうけんには、「はい」か「いいえ」でこたえられるしきをかいてください（れい: x > 3、x == 1）。',
    'gui.smalruby3.rubyToBlocksConverter.includeNotStatementBlocks':
        '「{ SOURCE }」はめいれいではないので、ここにはかけません。\nめいれい（れい: move(10)）にかきかえるか、このぎょうをけしてください。',
    'gui.smalruby3.rubyToBlocksConverter.eventInsideBlock':
        '「{ SOURCE }」はイベントなので、ほかのブロックのなかにはかけません。\nブロックのそとにだして、そこからはじまるスクリプトにしてください。',
    'gui.smalruby3.rubyToBlocksConverter.defInsideBlock':
        '「{ SOURCE }」はメソッドのていぎなので、ブロックやメソッドのなかにはかけません。\n「{ SOURCE }」から、たいおうする「end」までをまとめて、ブロックやメソッドのそとにだしてください。',
    'gui.smalruby3.rubyToBlocksConverter.visibilityNotSupported':
        '「{ NAME }」にはスモウルビーはたいおうしていないので、つかえません。\n「{ SOURCE }」をけしてください。',
    'gui.smalruby3.rubyToBlocksConverter.visibilityDefNotSupported':
        '「{ NAME }」にはスモウルビーはたいおうしていないので、つかえません。\n「{ NAME }」をけしてください。けすと「{ DEF }」から「end」までを、メソッドとしてつかえます。',
    'gui.smalruby3.rubyToBlocksConverter.valueAsStatement':
        '「{ SOURCE }」はあたいなので、それだけをめいれいとしてかくことはできません。\nめいれいのなかでつかう（れい: say({ SOURCE })）か、へんすうにいれてください。',
    'gui.smalruby3.rubyToBlocksConverter.cannotReturnValue':
        '「{ SOURCE }」はブロックにできないあたいなので、メソッドからかえせません。\nすうち、もじれつ、true / false、へんすうのどれかをかえしてください。',
    'gui.smalruby3.rubyToBlocksConverter.superNotSupportedInV1':
        'superはルビーバージョン1ではつかえません。\nせっていメニューからルビーバージョン2にきりかえてください。',
    'gui.smalruby3.rubyToBlocksConverter.superOutsideMethod':
        'superはメソッドのていぎ（def）のなかでだけつかえます。',
    'gui.smalruby3.rubyToBlocksConverter.superWithoutModuleMethod':
        '「{ METHOD }」のなかのsuperには、includeしたモジュールにおなじなまえのメソッドがひつようです。\nモジュールに「{ METHOD }」をていぎして、クラスでincludeしてください。',
    'gui.smalruby3.rubyToBlocksConverter.superWithoutReturnValue':
        '「{ SOURCE }」をあたいとしてつかっていますが、{ MODULE } の「{ METHOD }」はあたいをかえしません。\n{ MODULE } の「{ METHOD }」であたいをかえす（れい: return a）か、「{ SOURCE }」だけを 1 ぎょうにかいてください。',
    'gui.smalruby3.rubyToBlocksConverter.superTwiceInLine':
        '1 ぎょうのなかで super のあたいを 2 かいいじょうつかっています。\nブロックでは、さきの super のあたいがつぎの super でうわがきされてしまいます。\nさきにあたいをへんすうにいれて（れい: x = super）、そのへんすうをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.cannotReturnList':
        '「{ SOURCE }」はリストなので、メソッドからかえせません。\nリストのなかのあたい（れい: return { SOURCE }[0]）かへんすうをかえしてください。',
    'gui.smalruby3.rubyToBlocksConverter.recursiveCallAfterSavedValue':
        '「{ SOURCE }」は、「{ NAME }」のなかで、おなじぎょうのほかのメソッドのよびだしのあとに「{ NAME }」をよんでいます。\nブロックでは、さきによんだメソッドのもどりちがこのよびだしでうわがきされてしまいます。\n1 ぎょうで「{ NAME }」をよぶのは 1 かいだけにして、ほかのメソッドよりさきによんでください。',
    'gui.smalruby3.rubyToBlocksConverter.returnMultipleValues':
        '「{ SOURCE }」はあたいを2つ以上かえしていますが、メソッドがかえせるあたいは1つだけです。\nかえすあたいを1つにしてください（れい: return { FIRST }）。',
    'gui.smalruby3.rubyToBlocksConverter.breakNotSupported':
        '「{ SOURCE }」はブロックにできません。break（くりかえしのとちゅうでぬける）にあたるブロックがないためです。\nくりかえしは「〜までくりかえす」のじょうけんでとめてください（れい: until x > 3 ... end）。',
    'gui.smalruby3.rubyToBlocksConverter.nextNotSupported':
        '「{ SOURCE }」はブロックにできません。next（くりかえしののこりをとばす）にあたるブロックがないためです。\nのこりのめいれいを「もし〜なら」（if）でかこんで、うごかすときだけうごくようにしてください（れい: if x <= 3 ... end）。',
    'gui.smalruby3.rubyToBlocksConverter.redoNotSupported':
        '「{ SOURCE }」はブロックにできません。redo（くりかえしのおなじかいをやりなおす）にあたるブロックがないためです。\nredo をけして、「〜までくりかえす」のじょうけんでめいれいをくりかえしてください（れい: until x > 3 ... end）。',
    'gui.smalruby3.rubyToBlocksConverter.retryNotSupported':
        '「{ SOURCE }」はブロックにできません。retry（rescue のあとで begin をやりなおす）にあたるブロックがないためです。\nretry をけして、「〜までくりかえす」のじょうけんでめいれいをくりかえしてください（れい: until x > 3 ... end）。',
    'gui.smalruby3.rubyToBlocksConverter.exceptionHandlingNotSupported':
        '「{ SOURCE }」はブロックにできません。れいがいしょり（rescue / else / ensure）にあたるブロックがないためです。\nrescue / else / ensure とそのあとのめいれいをけして、うまくいったときにうごかすめいれいだけをかいてください。',
    'gui.smalruby3.rubyToBlocksConverter.beginLoopBodyNeverEnds':
        '「{ SOURCE }」はブロックにできません。begin と end のあいだのめいれいが、あとになにもつづけられないめいれい（loop do ... end・return・stop など）でおわっていて、じょうけんがたしかめられることがないためです。\nbegin ... end と end のあとのじょうけんをけして、めいれいだけをかいてください。',
    'gui.smalruby3.rubyToBlocksConverter.listArgumentNotArray':
        '「{NAME}」の{INDEX}ばんめのひきすうには、ほかのよびだしではいれつをわたしています。\nここでも、はいれつをいれたへんすうをわたしてください。',
    'gui.smalruby3.rubyToBlocksConverter.invalidMyBlockArgumentType':
        'ブロックていぎ「{NAME}」のひきすう#{INDEX}のかたがまちがっています。\nすうち、もじれつ、または「はい」か「いいえ」でこたえられるしき（れい: x > 3）をつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.listPlusAssign':
        '「{SOURCE}」では、リストにリストをたせません。\nリストにようそをたすときは、push で 1 つずつたしてください（れい: {SUGGESTION}）。',
    'gui.smalruby3.rubyToBlocksConverter.cannotChangeArgument':
        '「{NAME}」はひきすうなので、あたいをかえられません。\nべつのへんすうにうつしてから、そのへんすうをかえてください（れい: {COPY} = {NAME}）。',
    'gui.smalruby3.rubyToBlocksConverter.spriteAndCostumesSoundsExclusive':
        'set_spriteとset_costumes/set_soundsはどうじにつかえません。\nset_spriteかset_costumes/set_soundsのどちらかをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.invalidSpriteName':
        'スプライト「{ NAME }」はスプライトライブラリにそんざいしません。\nなまえをかくにんするか、ただしいスプライトめいをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.invalidCostumeName':
        'コスチューム「{ NAME }」はコスチュームライブラリにそんざいしません。\nなまえをかくにんするか、ただしいコスチュームめいをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.invalidSoundName':
        'おと「{ NAME }」はおとライブラリにそんざいしません。\nなまえをかくにんするか、ただしいおとのなまえをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.invalidBackdropName':
        'はいけい「{ NAME }」ははいけいライブラリにそんざいしません。\nなまえをかくにんするか、ただしいはいけいめいをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.spriteMethodInStageClass':
        '「{ METHOD }」はclass Stageではつかえません。\nこのメソッドはスプライトせんようです。',
    'gui.smalruby3.rubyToBlocksConverter.stageMethodInSpriteClass':
        '「{ METHOD }」はスプライトのclassではつかえません。\nこのメソッドはclass Stageせんようです。',
    'gui.smalruby3.rubyToBlocksConverter.koshien.invalidPosition':
        '「{ POSITION }」はざひょうがまちがっています。\nざひょうは "x:y" のかたちで、x と y は 0 から 16 のせいすうにしてください。',
    'gui.smalruby3.rubyToBlocksConverter.koshien.invalidCoordinate':
        '「{ COORDINATE }」はざひょうがまちがっています。\n0 から 16 のせいすうにしてください。',
    'gui.smalruby3.rubyToBlocksConverter.arraySyntaxNotAvailableInV1':
        'はいれつのかきかたはルビーバージョン2でのみつかえます。\nせっていメニューからルビーバージョン2にきりかえるか、\nlist()のかきかたをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.listSyntaxNotAvailableInV2':
        'list()のかきかたはルビーバージョン1でのみつかえます。\nはいれつのかきかた（$a.push()、$a[0]など）をつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.arrayLiteralNotAvailableInV1':
        'はいれつリテラルのかきかたはルビーバージョン2でのみつかえます。\nせっていメニューからルビーバージョン2にきりかえてください。',
    'gui.smalruby3.rubyToBlocksConverter.hashSyntaxNotAvailableInV1':
        'ハッシュのかきかたはルビーバージョン2でのみつかえます。\nせっていメニューからルビーバージョン2にきりかえてください。',
    'gui.smalruby3.rubyToBlocksConverter.classNotSupportedInV1':
        'classのていぎはルビーバージョン1ではつかえません。\nせっていメニューからルビーバージョン2にきりかえてください。',
    'gui.smalruby3.rubyToBlocksConverter.invalidStageSuperclass':
        'Stageクラスは ::Smalruby3::Stage または Smalruby3::Stage のみけいしょうできます。',
    'gui.smalruby3.rubyToBlocksConverter.moduleNotSupportedInV1':
        'moduleのていぎはルビーバージョン1ではつかえません。\nせっていメニューからルビーバージョン2にきりかえてください。',
    'gui.smalruby3.rubyToBlocksConverter.nestedModuleNotSupported':
        'moduleのなかにmoduleをていぎすることはできません。',
    'gui.smalruby3.rubyToBlocksConverter.onlyMethodsInModule':
        'moduleのなかにはメソッドていぎ（def）だけをおくことができます。',
    'gui.smalruby3.rubyToBlocksConverter.undefinedModule': 'モジュール「{ NAME }」はていぎされていません。',
    'gui.smalruby3.rubyToBlocksConverter.moduleFunctionNotSupported':
        'module_functionはスモウルビーではつかえません。',
    'gui.smalruby3.rubyToBlocksConverter.extendNotSupported': 'extendはスモウルビーではつかえません。',
    'gui.smalruby3.rubyToBlocksConverter.moduleNotSupportedInStage':
        'moduleはステージではつかえません。\nモジュールはスプライトのクラスでのみつかえます。',
    'gui.smalruby3.rubyToBlocksConverter.includeNotSupportedInStage':
        'includeはclass Stageではつかえません。\nモジュールはスプライトのクラスでのみとりこめます。',
    'gui.smalruby3.rubyToBlocksConverter.moduleImportFailed':
        'モジュール「{ NAME }」をほかのスプライトからとりこめませんでした。',
    'gui.smalruby3.rubyToBlocksConverter.setVariablesListsNotSupported':
        '「{ METHOD }」はルビーバージョン2ではつかえません。\nへんすうやリストのしょきちはdef initializeでせっていしてください。',
    'gui.smalruby3.rubyToBlocksConverter.invalidInitializeBody':
        '「{ SOURCE }」はdef initializeのなかにおくことはできません。\nへんすうやリストのだいにゅうのみつかえます。',
    'gui.smalruby3.rubyToBlocksConverter.wrongVariableScopeInInitialize':
        '「{ SOURCE }」はこのクラスではつかえないへんすうのスコープです。\n{ CLASS_TYPE }クラスでは{ PREFIX }へんすうをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.initializeOutsideClass':
        'def initializeはクラスていぎのなかでのみつかえます。\nclass（れい: class Sprite1 ... end）のなかでつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.symbolNeedsToS':
        '「{ SOURCE }」— シンボルには .to_s をつけてください。\n{ SUGGESTION } とかいてください。',
    'gui.smalruby3.rubyToBlocksConverter.symbolCannotArithmetic':
        '「{ SOURCE }」— シンボルは +、-、*、/ などのけいさんにはつかえません。\n{ SUGGESTION } のように .to_s するとけいさんにつかえます。',
    'gui.smalruby3.rubyToBlocksConverter.symbolCannotCompare':
        '「{ SOURCE }」— シンボルは == と != でだけくらべられます。\nおおきさ（>、<、>=、<=）をくらべるときは、かずをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoDeclarationOnlyInStage':
        'studuino do ... end（スタディーノのポートのせってい）はステージにだけかけます。\nステージのスクリプトのせんとうにうつしてください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoDeclarationDuplicated':
        'studuino do ... end は 1 つだけかけます。\nぶひんはすべて 1 つの studuino do ... end にまとめてください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoDeclarationNotAtTop':
        'studuino do ... end は、class・メソッド・ブロックのなかではなく、ステージのスクリプトのせんとうにかいてください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoWrongDeclaration':
        '「{ SOURCE }」はぶひんのせんげんではありません。\nぶひんとポートをかいてください（れい: light_sensor :A6）。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoUnknownPart':
        '「{ SOURCE }」: スタディーノのぶひんではありません。\nつぎのどれかをつかってください: { PARTS }',
    'gui.smalruby3.rubyToBlocksConverter.studuinoUnknownPort':
        '「{ PORT }」はスタディーノのポートではありません。\nD2・D4・D7〜D12・M1・M2・A0〜A7 のどれかをつかってください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoPartNotForPort':
        '{ PART }はポート { PORT } につなげません。\nそのぶひんをつなげるポートをえらんでください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoPortDuplicated':
        'ポート { PORT } を 2 かいせんげんしています。\n1 つのポートにつなげるぶひんは 1 つだけです。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoNoCalibration':
        '{ PART }にはほせいちがありません。\ncalibration: をかけるのは dc_motor と servo_motor だけです。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoBadCalibration':
        '{ PART }のほせいちは { MIN } から { MAX } までのせいすうにしてください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoPartNotDeclared':
        '「{ SOURCE }」: ポート { PORT } に{ PART }をつないでいません。\nstuduino do ... end に { DECLARATION } とかくか、にゅうしゅつりょくのせっていでぶひんをえらんでください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoPartNotConnected':
        '「{ SOURCE }」: { PART }をつないでいません。\nstuduino do ... end に { RUBY_PART } とポートをかくか、にゅうしゅつりょくのせっていでぶひんをえらんでください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoNormalPartPorts':
        '「{ SOURCE }」: つないでうごかすとき（つうじょうモード）は、{ PART }は { PORTS } だけにつないでいます。\n{ EXAMPLE } のようにかいてください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoNormalPartUnavailable':
        '「{ SOURCE }」: つないでうごかすとき（つうじょうモード）は、{ PART }をつかえません。\nつかうときは、「かきこんでうごかす」（スタディーノモード）にしてください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoPortNeeded':
        '「{ SOURCE }」: { PART }は { PORTS } につないでいます。\n{ EXAMPLE } のようにポートをかいてください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoPortNotSymbol':
        '「{ SOURCE }」: ポートは { EXAMPLE } のようにシンボルでかいてください。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoNormalModeCall':
        '「{ SOURCE }」はつないでうごかすときのブロックなので、スタディーノモードではつかえません。\nstuduino do ... end でせんげんしたぶひんをつかってください（れい: studuino.dc_motor(:M1).forward）。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoRecursiveCall':
        '「{ SOURCE }」: 「{ NAME }」がじぶんをよんでいます（ほかのブロックていぎをとおしてよぶときもおなじです）。\nスタディーノモードでは、ブロックていぎからじぶんをよぶことはできません（きばんのメモリがたりなくなるため）。',
    'gui.smalruby3.rubyToBlocksConverter.studuinoStringArgument':
        '「{ SOURCE }」: 「{ NAME }」のひきすうにもじがはいっています。\nスタディーノモードでは、ブロックていぎのひきすうにはかずか、しんぎ（true / false）だけをいれてください。',
    'gui.smalruby3.prismError.expectedCloseArgs': '`)` がたりません。\n`)` をついかしてひきすうをとじてください。',
    'gui.smalruby3.prismError.expectedCloseArray': '`]` がたりません。\n`]` をついかしてはいれつをとじてください。',
    'gui.smalruby3.prismError.expectedCloseHash': '`}` がたりません。\n`}` をついかしてハッシュをとじてください。',
    'gui.smalruby3.prismError.expectedBlockEndBrace':
        '`}` がたりません。\n`{` ではじまるブロックを `}` でとじてください。',
    'gui.smalruby3.prismError.expectedBlockEndDo':
        '`end` がたりません。\n`do` ではじまるブロックを `end` でとじてください。',
    'gui.smalruby3.prismError.expectedEndForDef':
        '`end` がたりません。\n`def` にたいおうする `end` をついかしてください。',
    'gui.smalruby3.prismError.expectedEndForClass':
        '`end` がたりません。\n`class` にたいおうする `end` をついかしてください。',
    'gui.smalruby3.prismError.expectedEndForWhile':
        '`end` がたりません。\n`while` にたいおうする `end` をついかしてください。',
    'gui.smalruby3.prismError.expectedEndForUntil':
        '`end` がたりません。\n`until` にたいおうする `end` をついかしてください。',
    'gui.smalruby3.prismError.expectedEndForCase':
        '`end` がたりません。\n`case` にたいおうする `end` をついかしてください。',
    'gui.smalruby3.prismError.expectedEndForBegin':
        '`end` がたりません。\n`begin` にたいおうする `end` をついかしてください。',
    'gui.smalruby3.prismError.expectedEndForModule':
        '`end` がたりません。\n`module` にたいおうする `end` をついかしてください。',
    'gui.smalruby3.prismError.expectedEndForConditional':
        '`end` がたりません。\nじょうけんぶんき（if/unless）を `end` でとじてください。',
    'gui.smalruby3.prismError.expectedEndForElse':
        '`end` がたりません。\n`else` にたいおうする `end` をついかしてください。',
    'gui.smalruby3.prismError.unterminatedString':
        'もじれつがとじられていません。\n`"` か `\'` をついかしてもじれつをとじてください。',
    'gui.smalruby3.prismError.unexpectedEndOfInput':
        'コードがとちゅうでおわっています。\n`end`、`)`、`]`、`}` がたりないかかくにんしてください。',
    'gui.smalruby3.prismError.unexpectedEnd':
        'よぶんな `end` があります。\nけすまえに、うえのぎょうに `do` や `if` のかきわすれがないかかくにんしてください（れい: `5.times do`）。かきわすれがなければ、いらない `end` をけしてください。',
    'gui.smalruby3.prismError.cannotParseExpression':
        'このしきをりかいできません。\nつづりやぶんぽうをかくにんしてください。',
    'gui.smalruby3.prismError.expectedHashRocket':
        'ハッシュのキーとあたいのあいだに `=>` がありません。\n`=>` をついかするか、`キー:` のかきかたをつかってください。',
    'gui.smalruby3.prismError.expectedThenOrSemicolon':
        '`then`、`;`、またはかいぎょうがありません。\n`then` をついかするか、ほんたいをつぎのぎょうにかいてください。',
    'gui.smalruby3.prismError.expectedBlockParamPipe':
        '`|` がたりません。\n`|` をついかしてブロックのひきすうをとじてください。',
    'gui.smalruby3.prismError.expectedCloseParams':
        '`)` がたりません。\n`)` をついかしてひきすうのていぎをとじてください。',
    'gui.smalruby3.prismError.missingEndAt':
        '{ LINE } ぎょうめの `{ KEYWORD }` にあう `end` がありません。\nなかのめいれいのあとに、`{ KEYWORD }` のぎょうとおなじだけひだりをあけて `end` をかきましょう。',
    'gui.smalruby3.prismError.missingQuoteAt':
        '{ LINE } ぎょうめのもじれつがとじられていません。\n`{ EXAMPLE }` のように、もじれつのまえとあとのりょうほうに `{ QUOTE }` をかいてください。',
    'gui.smalruby3.prismError.missingCommaInArray':
        '`{ TOKEN }` のまえに `,` がありません。\nはいれつのあたいは、`[1, 2]` のように `,` でくぎってください。',
    'gui.smalruby3.prismError.missingCommaInArgs':
        '`{ TOKEN }` のまえに `,` がありません。\n`(` と `)` のなかのあたいは `,` でくぎってください。つなげるときは、あいだに `+` をかいてください。',
    'gui.smalruby3.prismError.missingDoAt':
        '{ LINE } ぎょうめのさいごに `do` がありません。\n`{ EXAMPLE }` のように、`do` をかいてください。',
    'gui.smalruby3.prismError.missingIfAt':
        '{ LINE } ぎょうめのはじめに `if` がありません。\n`{ EXAMPLE }` のように、じょうけんのまえに `if` をかいてください。',
    'gui.smalruby3.prismError.clauseWithoutOpener':
        'この `{ TOKEN }` にあう `{ OPENER }` がありません。\nうえのぎょうに `{ OPENER }` のかきわすれがないか、`{ TOKEN }` のまえによぶんな `end` がないかかくにんしてください。',
    'gui.smalruby3.prismError.unexpectedLocalVariableOrMethod':
        'コードがおわるべきばしょに、へんすうやメソッドがあります。\n`end` のふそくや、よぶんなめいれいがないかかくにんしてください。',
    'gui.smalruby3.prismError.invalidSymbol':
        '`:` のつかいかたがただしくありません。\n`:` をもじれつとしてつかうときは、`":"` のように `"` でかこんでください。',
    'gui.smalruby3.prismError.unterminatedSymbol':
        '`:` のあとのもじれつがとじられていません。\n`:` をもじれつとしてつかうときは、`":"` のように `:` のまえとあとに `"` をかいてください。',
    'gui.smalruby3.prismError.unterminatedInterpolatedString':
        'もじれつがとじられていません。\nもじれつは `"` でかこんで、なかの `{ OPEN }` は `}` でとじてください（れい: `{ EXAMPLE }`）。',
    'gui.smalruby3.prismError.unclosedInterpolation':
        '`}` がたりません。\nもじれつのなかの `{ OPEN }` は `}` でとじてください（れい: `{ EXAMPLE }`）。',
    'gui.smalruby3.prismError.unexpectedToken':
        'ここに `{ TOKEN }` をかくことはできません。\nそのまえに `}`、`"`、`(` などのかきわすれがないか、よぶんな `{ TOKEN }` がないかかくにんしてください。',
    'gui.smalruby3.prismError.unexpectedValue':
        'ここにつづけてかくことはできません。\nそのまえに `}`、`"`、`+` などのかきわすれがないかかくにんしてください。',
    'gui.smalruby3.prismError.missingValue':
        'ここにはいるあたい（かずやもじれつなど）がありません。\nきごうをもじれつとしてつかうときは、`","` のように `"` でかこんでください。',
    'gui.smalruby3.prismError.missingMethodName':
        '`.` のあとにめいれいがありません。\n`.` のあとにめいれいをかいてください。`.` をもじれつとしてつかうときは、`"."` のように `"` でかこんでください。',
    'gui.smalruby3.prismError.cannotAssign':
        'へんすうにあたいをいれるかきかたがただしくありません。\n`=` や `,` をもじれつとしてつかうときは、`"="` のように `"` でかこんでください。',
    'gui.smalruby3.prismError.expectedCloseBracket':
        '`{ CLOSE }` がたりません。\n`{ OPEN }` を `{ CLOSE }` でとじてください。',
    'gui.smalruby3.prismError.unterminatedRegexp':
        '`/` がとじられていません。\n`/` をもじれつとしてつかうときは、`"/"` のように `"` でかこんでください。',
    'gui.smalruby3.prismError.unfinishedBefore':
        '`{ TOKEN }` のまえが、かきかけになっています。\n`}`、`"`、`)` などのかきわすれがないかかくにんしてください。',
    'gui.smalruby3.prismError.invalidBreak':
        '`break` はくりかえしのなかでしかつかえません。また、break にあたるブロックはありません。\nくりかえしは「〜までくりかえす」のじょうけんでとめてください（れい: until x > 3 ... end）。',
    'gui.smalruby3.prismError.invalidNext':
        '`next` はくりかえしのなかでしかつかえません。また、next にあたるブロックはありません。\nめいれいを「もし〜なら」（if）でかこんで、うごかすときだけうごくようにしてください（れい: if x <= 3 ... end）。',
    'gui.smalruby3.prismError.invalidRedo':
        '`redo` はくりかえしのなかでしかつかえません。また、redo にあたるブロックはありません。\nredo をけして、「〜までくりかえす」のじょうけんでめいれいをくりかえしてください（れい: until x > 3 ... end）。',
    'gui.smalruby3.prismError.invalidRetry':
        '`retry` は rescue のなかでしかつかえません。また、retry にあたるブロックはありません。\nretry をけして、「〜までくりかえす」のじょうけんでめいれいをくりかえしてください（れい: until x > 3 ... end）。',
    'gui.smalruby3.telemetryOptIn.buttonTextYes': 'はい、スモウルビーのかいぜんにきょうりょくします。',
    'gui.smalruby3.extension.mesh.description': 'ネットワークじょうでユーザーかんのやりとりを おこなう。',
    'mesh.sensorValue': '[NAME] センサーのあたい',
    'mesh.broadcastWithValue': '[BROADCAST_INPUT] といっしょに [VALUE] をおくる',
    'mesh.broadcastWithValueDefault': 'こんにちは',
    'mesh.messageValue': 'メッセージのあたい',
    'gui.smalruby3.extension.mesh.connectingMessage': 'メッシュのネットワークにせつぞくしています',
    'meshV2.categoryName': 'メッシュ',
    'gui.smalruby3.extension.meshV2.name': 'メッシュ',
    'mesh.notConnected': 'メッシュにせつぞくしていません',
    'mesh.registeredHost': 'ホストとしてメッシュにとうろくしました 【{ MESH_ID }】',
    'mesh.joinedMesh': 'メッシュにさんかしました 【{ MESH_ID }】',
    'mesh.notConnectedMenu': '！せつぞくしていません',
    'mesh.registeredHostMenu': '✔【{ MESH_ID }】 ⏳️{ EXPIRES_AT }まで',
    'mesh.joinedMeshMenu': '✔【{ MESH_ID }】 ⏳️{ EXPIRES_AT }まで',
    'mesh.domain': 'ドメイン: {domain}',
    'mesh.domainNotSet': 'みせってい',
    'mesh.domainLabel': 'ドメイン: {domain}',
    'mesh.groupLabel': 'グループ: {group}',
    'mesh.expiresLabel': 'せつぞくきげん: {time}',
    'mesh.notJoined': '!さんかしていません',
    'mesh.domainModalTitle': 'meshV2 ドメインせってい',
    'mesh.domainPlaceholder': 'ドメインめいをにゅうりょく...',
    'mesh.domainSaveButton': 'ほぞん',
    'mesh.domainCancelButton': 'キャンセル',
    'mesh.domainConnectedAlert':
        'meshV2がせつぞくちゅうです。ドメインをへんかんするには、まずせつぞくをきってください。',
    'mesh.domainInvalidError': 'ドメインめいに つかえない もじが ふくまれています。',
    'mesh.domainTooLongError': 'ドメインめいが ながすぎます（さいだい256もじ）。',
    'mesh.domainDescription':
        'ホストが ひょうじされない ばあいは ドメインを せっていしてください。がっこうなどの しせつの ゆうびんばんごうが さいてきです 。',
    'mesh.domainExampleTitle': 'れい',
    'mesh.domainExample': '100-0014',
    'gui.extension.faceSensing.name': 'かおにんしき',
    'gui.extension.faceSensing.description': 'カメラでかおをにんしきします。',
    'faceSensing.categoryName': 'かおにんしき',
    'faceSensing.goToPart': '[PART] へいく',
    'faceSensing.pointInFaceTiltDirection': 'かおのかたむきのほうこうをむく',
    'faceSensing.setSizeToFaceSize': 'おおきさをかおのおおきさにする',
    'faceSensing.whenTilted': 'かおが [DIRECTION] にかたむいたとき',
    'faceSensing.whenSpriteTouchesPart': 'このスプライトが [PART] にふれたとき',
    'faceSensing.whenFaceDetected': 'かおがみつかったとき',
    'faceSensing.faceDetected': 'かおがみつかった',
    'faceSensing.faceTilt': 'かおのかたむき',
    'faceSensing.faceSize': 'かおのおおきさ',
    'faceSensing.nose': 'はな',
    'faceSensing.mouth': 'くち',
    'faceSensing.leftEye': 'ひだりめ',
    'faceSensing.rightEye': 'みぎめ',
    'faceSensing.betweenEyes': 'りょうめのあいだ',
    'faceSensing.leftEar': 'ひだりみみ',
    'faceSensing.rightEar': 'みぎみみ',
    'faceSensing.topOfHead': 'あたまのてっぺん',
    'faceSensing.left': 'ひだり',
    'faceSensing.right': 'みぎ',
    'gui.smalruby3.extension.smalrubotS1.name': 'アーテックロボ',
    'gui.smalruby3.extension.smalrubotS1.description':
        'アーテックロボの Studuino® (スタディーノ) きばんをうごかす。アーテックロボはかぶしきがいしゃアーテックのせいひんで、Studuino® はどうしゃのとうろくしょうひょうです。',
    'gui.smalruby3.extension.smalrubotS1.connectingMessage': 'スタディーノにせつぞくしています。',
    'smalrubotS1.categoryName': 'アーテックロボ',
    'smalrubotS1.action': '[ACTION] (M1, M2)',
    'smalrubotS1.actionAndStopAfter': '[SECS] びょう [ACTION] (M1, M2)',
    'smalrubotS1.bendArm': '[SECS] びょうでアーム（サーボモーター D10）を [DEGREE] どにまげる',
    'smalrubotS1.getSensorValue': '[POSITION] のあたい',
    'smalrubotS1.turnLedOn': '[POSITION] のLED (ひだり:A0, みぎ:A1) をオンにする',
    'smalrubotS1.turnLedOff': '[POSITION] のLED (ひだり:A0, みぎ:A1) をオフにする',
    'smalrubotS1.getMotorSpeed': '[POSITION] のDCモーター (ひだり:M1, みぎ:M2) のそくど (%)',
    'smalrubotS1.setMotorSpeed': '[POSITION] のDCモーター (ひだり:M1, みぎ:M2) のそくどを [SPEED] (%) にする',
    'smalrubotS1.controlMotor': 'DCモーター [MOTOR] を [DIRECTION]',
    'smalrubotS1.controlMotorAndStopAfter': '[SECS] びょう DCモーター [MOTOR] を [DIRECTION]',
    'smalrubotS1.motorDirectionsMenu.normal': 'せいてんさせる',
    'smalrubotS1.motorDirectionsMenu.reverse': 'ぎゃくてんさせる',
    'smalrubotS1.motorDirectionsMenu.stop': 'とめる',
    'smalrubotS1.setArmCalibration': 'アーム（サーボモーター D10）を [DEGREE] どちょうせいする',
    // Studuino モードの部品のブロック（#2216）
    'smalrubotS1.studuino.part.servoMotor': 'サーボモーター',
    'smalrubotS1.studuino.part.dcMotor': 'DCモーター',
    'smalrubotS1.studuino.part.led': 'LED',
    'smalrubotS1.studuino.part.buzzer': 'ブザー',
    'smalrubotS1.studuino.part.lightSensor': 'ひかりセンサー',
    'smalrubotS1.studuino.part.soundSensor': 'おとセンサー',
    'smalrubotS1.studuino.part.irPhotoreflector': 'せきがいせんセンサー',
    'smalrubotS1.studuino.part.temperatureSensor': 'おんどセンサー',
    'smalrubotS1.studuino.part.touchSensor': 'タッチセンサー',
    'smalrubotS1.studuino.part.pushSwitch': 'ボタン',
    'smalrubotS1.studuino.dcMotorSpeed': '[PORT] のはやさを [SPEED] (%) にする',
    'smalrubotS1.studuino.dcMotorDirection': '[PORT] を [DIRECTION] でまわす',
    'smalrubotS1.studuino.dcMotorStop': '[PORT] を [MODE] でとめる',
    'smalrubotS1.studuino.servo': '[PORT] を [ANGLE] どにする',
    'smalrubotS1.studuino.servoReserve': '[PORT] を [ANGLE] どに よやくする',
    'smalrubotS1.studuino.servoMoveReserved': 'よやくした サーボモーターを うごかす',
    'smalrubotS1.studuino.servoMoveReservedIn': '[SECS] びょうで よやくした サーボモーターを うごかす',
    'smalrubotS1.studuino.led': '[PORT] を [STATE] にする',
    'smalrubotS1.studuino.buzzerOn': '[PORT] を [PITCH] Hz (ヘルツ) でならす',
    'smalrubotS1.studuino.buzzerOff': '[PORT] をとめる',
    'smalrubotS1.studuino.lightSensor': '[PORT]',
    'smalrubotS1.studuino.soundSensor': '[PORT]',
    'smalrubotS1.studuino.irPhotoreflector': '[PORT]',
    'smalrubotS1.studuino.temperatureSensor': '[PORT]',
    'smalrubotS1.studuino.touchSensorPressed': '[PORT] がおされた',
    'smalrubotS1.studuino.buttonPressed': '[PORT] がおされた',
    'smalrubotS1.studuino.direction.normal': 'せいてん',
    'smalrubotS1.studuino.direction.reverse': 'ぎゃくてん',
    'smalrubotS1.studuino.stop.brake': 'ブレーキ',
    'smalrubotS1.studuino.stop.coast': 'だせい',
    'smalrubotS1.studuino.led.on': 'オン',
    'smalrubotS1.studuino.led.off': 'オフ',
    'smalrubotS1.actionMenu.forward': 'すすめる',
    'smalrubotS1.actionMenu.backward': 'バックさせる',
    'smalrubotS1.actionMenu.turnLeft': 'ひだりにまげる',
    'smalrubotS1.actionMenu.turnRight': 'みぎにまげる',
    'smalrubotS1.actionMenu.stop': 'とめる',
    'smalrubotS1.positionsMenu.left': 'ひだり',
    'smalrubotS1.positionsMenu.right': 'みぎ',
    'smalrubotS1.sensorPositionsMenu.left': 'ひだりのセンサー (A4)',
    'smalrubotS1.sensorPositionsMenu.right': 'みぎのセンサー (A5)',
    'smalrubotS1.sensorPositionsMenu.touch': 'タッチセンサー (A2)',
    'smalrubotS1.sensorPositionsMenu.light': 'ひかりセンサー (A6)',
    'smalrubotS1.sensorPositionsMenu.sound': 'おとセンサー (A7)',
    'smalrubotS1.sensorPositionsMenu.irA4': 'せきがいせんセンサー (A4)',
    'smalrubotS1.sensorPositionsMenu.irA5': 'せきがいせんセンサー (A5)',
    'gui.smalruby3.extension.smalrubotS1Legacy.name': 'スモウルボットS1 (エス1)',
    'gui.smalruby3.extension.smalrubotS1Legacy.description':
        'アーテックロボ のまえのなまえです。えらぶと、アーテックロボ がつかえます。',
    'gui.smalruby3.alerts.studuinoJapaneseUnavailable':
        '「かきこんでうごかす」では にほんごモードを つかえません。にほんごモードを やめたので、コードタブで つづけてください。',
    'gui.smalruby3.alerts.smalrubotS1Renamed':
        'スモウルボットS1 (エス1) は「アーテックロボ」になまえがかわりました。なかみはおなじです。これからは「アーテックロボ」をえらんでください。',
    'gui.smalruby3.blockDisplayModal.title': 'ブロックひょうじせってい',
    'gui.smalruby3.blockDisplayModal.selectAll': 'すべてせんたく',
    'gui.smalruby3.blockDisplayModal.selectNone': 'すべてせんたくかいじょ',
    'gui.smalruby3.blockDisplayModal.alwaysVisible': 'つねにひょうじ',
    'gui.smalruby3.blockDisplayModal.extensions': 'かくちょうきのう',
    'gui.smalruby3.blockDisplayModal.categoriesTitle': 'カテゴリ:',
    'gui.smalruby3.blockDisplayModal.alwaysVisibleTitle': 'つねにひょうじ:',
    'gui.smalruby3.blockDisplayModal.blocksSubtitle': 'ブロック',
    'gui.smalruby3.blockDisplayModal.copyUrl': 'URLのこぴー',
    'gui.smalruby3.blockDisplayModal.saveToFile': 'ふぁいるにせってい',
    'gui.menuBar.blockDisplay': 'ブロックひょうじ...',
    'gui.menuBar.learn': 'まなぶ',

    'gui.smalruby3.gui.privacyPolicy': 'プライバシーポリシー',
    'gui.smalruby3.gui.feedback': 'フィードバックをそうしん',

    // Bug Report (program bug report with attached project)
    'gui.smalruby3.gui.bugReport': 'ふぐあいをほうこく',
    'gui.bugReportModal.title': 'ふぐあいをほうこくする',
    'gui.bugReportModal.loginIntro':
        'ログインすると、さくひんをそえておくれます。なおったときにおしらせするためにもつかいます。',
    'gui.bugReportModal.loginGoogle': 'Googleでログイン',
    'gui.bugReportModal.loginMicrosoft': 'Microsoftでログイン',
    'gui.bugReportModal.descriptionLabel':
        'どんなふぐあいですか？（なにをしたか・どうなったか・どうなってほしかったか）',
    'gui.bugReportModal.descriptionPlaceholder': 'れい：みどりのはたをおしたら、スプライトがきえてしまいました。',
    'gui.bugReportModal.attachmentNote':
        'いまへんしゅうしているさくひんとブロックのスクリーンショットがじどうでそえられます。',
    'gui.bugReportModal.submit': 'ほうこくをおくる',
    'gui.bugReportModal.sending': 'そうしんちゅう…',
    'gui.bugReportModal.successTitle': 'ありがとうございます！ほうこくをおくりました。',
    'gui.bugReportModal.successBody':
        'かいはつしゃがかくにんします。へんじは「わたしのふぐあいほうこく」からあとでかくにんできます。',
    'gui.bugReportModal.viewMyReports': 'わたしのふぐあいほうこく',
    'gui.bugReportModal.backToForm': 'べつのふぐあいをほうこくする',
    'gui.bugReportModal.close': 'とじる',
    'gui.bugReportModal.noReports': 'まだふぐあいをほうこくしていません。',
    'gui.bugReportModal.reportsLoading': 'よみこみちゅう…',
    'gui.bugReportModal.replyLabel': 'かいはつしゃからのへんじ：',
    'gui.bugReportModal.statusOpen': 'うけつけました',
    'gui.bugReportModal.statusInProgress': 'たいおうちゅう',
    'gui.bugReportModal.statusResolved': 'なおりました',
    'gui.bugReportModal.statusWontFix': 'たいおうしゅうりょう',
    'gui.bugReportModal.hideButton': 'いちらんから かくす',
    'gui.bugReportModal.hideToast':
        'いちらんから かくしました。けす わけ では ないので、かいはつしゃには とどいた ままです。',
    'gui.bugReportModal.undo': 'もとに もどす',
    'gui.bugReportModal.errorLogin': 'ログインにしっぱいしました。もういちどおためしください。',
    'gui.bugReportModal.errorReauth': 'ログインのゆうこうきげんがきれました。もういちどログインしてください。',
    'gui.bugReportModal.errorFileTooLarge': 'さくひんがおおきすぎておくれません（さいだい10MB）。',
    'gui.bugReportModal.errorGeneric': 'もんだいがおきました。しばらくしてからもういちどおためしください。',
    'gui.bugReportConsent.title': 'ふぐあいをほうこくするまえに',
    'gui.bugReportConsent.intro':
        'ふぐあいをなおすために、いまへんしゅうしているさくひんがかいはつしゃにきょうゆうされます。',
    'gui.bugReportConsent.pointShared': 'おくったさくひんをみられるのは、あなたとかいはつしゃだけです。',
    'gui.bugReportConsent.pointLogin': 'なおったときにおしらせできるように、GoogleまたはMicrosoftでログインします。',
    'gui.bugReportConsent.pointNoPersonalInfo':
        'せつめいにはこじんじょうほう（なまえ・じゅうしょなど）をかかないでください。',
    'gui.bugReportConsent.pointPublished':
        'せつめいのようてん（こじんじょうほうをのぞいたもの）を、かいはつのきろくとしてこうかいすることがあります。',
    'gui.bugReportConsent.guardianNote':
        'ほごしゃのかたへ：おくられたさくひん・サムネイル・スクリーンショット・せつめい・アカウントのメールアドレスはあんぜんにほかんされ、スモウルビーのかいはつしゃのみがあつかいます。ふぐあいのないようは、こじんがわからないかたちで、こうかいのかいはつのきろくにかくことがあります。ほうこくはかいけつしてから30にちで、てんぷはおくってから180にちでさくじょされます。',
    'gui.bugReportConsent.privacyLink': 'プライバシーポリシー',
    'gui.bugReportConsent.cancel': 'いまはやめる',
    'gui.bugReportConsent.accept': 'OK',

    // Block Display Modal - Block Messages (Hiragana)
    // Motion blocks
    'gui.smalruby3.blockDisplayModal.motion_movesteps': '(10) ほうごかす',
    'gui.smalruby3.blockDisplayModal.motion_turnright': '↻ (15) どまわす',
    'gui.smalruby3.blockDisplayModal.motion_turnleft': '↺ (15) どまわす',
    'gui.smalruby3.blockDisplayModal.motion_goto': '(どこかのばしょ▼) へいく',
    'gui.smalruby3.blockDisplayModal.motion_gotoxy': 'xざひょうを (0) 、yざひょうを (0) にする',
    'gui.smalruby3.blockDisplayModal.motion_glideto': '(1) びょうで (どこかのばしょ▼) へすべるようにいどうする',
    'gui.smalruby3.blockDisplayModal.motion_glidesecstoxy':
        '(1) びょうでxざひょうを (0) 、yざひょうを (0) へすべるようにいどうする',
    'gui.smalruby3.blockDisplayModal.motion_pointindirection': '(90) どにむける',
    'gui.smalruby3.blockDisplayModal.motion_pointtowards': '(マウスのポインター▼) へむける',
    'gui.smalruby3.blockDisplayModal.motion_changexby': 'xざひょうを (10) ずつかえる',
    'gui.smalruby3.blockDisplayModal.motion_setx': 'xざひょうを (0) にする',
    'gui.smalruby3.blockDisplayModal.motion_changeyby': 'yざひょうを (10) ずつかえる',
    'gui.smalruby3.blockDisplayModal.motion_sety': 'yざひょうを (0) にする',
    'gui.smalruby3.blockDisplayModal.motion_ifonedgebounce': 'もしはしについたら、はねかえる',
    'gui.smalruby3.blockDisplayModal.motion_setrotationstyle': 'かいてんほうほうを [ひだりみぎのみ▼] にする',

    // Looks blocks
    'gui.smalruby3.blockDisplayModal.looks_sayforsecs': '(こんにちは) と (2) びょういう',
    'gui.smalruby3.blockDisplayModal.looks_say': '(こんにちは) という',
    'gui.smalruby3.blockDisplayModal.looks_thinkforsecs': '(うーん...) と (2) びょうかんがえる',
    'gui.smalruby3.blockDisplayModal.looks_think': '(うーん...) とかんがえる',
    'gui.smalruby3.blockDisplayModal.looks_switchbackdropto': 'はいけいを (はいけい1) にする',
    'gui.smalruby3.blockDisplayModal.looks_switchbackdroptoandwait': '【すてーじ】はいけいを (はいけい1) にしてまつ',
    'gui.smalruby3.blockDisplayModal.looks_nextbackdrop': 'つぎのはいけいにする',
    'gui.smalruby3.blockDisplayModal.looks_switchcostumeto': 'コスチュームを (コスチューム1▼) にする',
    'gui.smalruby3.blockDisplayModal.looks_nextcostume': 'つぎのコスチュームにする',
    'gui.smalruby3.blockDisplayModal.looks_changesizeby': 'おおきさを (10) ずつかえる',
    'gui.smalruby3.blockDisplayModal.looks_setsizeto': 'おおきさを (100) ％にする',
    'gui.smalruby3.blockDisplayModal.looks_changeeffectby': '[いろ▼] のこうかを (25) ずつかえる',
    'gui.smalruby3.blockDisplayModal.looks_seteffectto': '[いろ▼] のこうかを (0) にする',
    'gui.smalruby3.blockDisplayModal.looks_cleargraphiceffects': 'がぞうこうかをなくす',
    'gui.smalruby3.blockDisplayModal.looks_show': 'ひょうじする',
    'gui.smalruby3.blockDisplayModal.looks_hide': 'かくす',
    'gui.smalruby3.blockDisplayModal.looks_gotofrontback': '[さいぜんめん▼] へいどうする',
    'gui.smalruby3.blockDisplayModal.looks_goforwardbackwardlayers': '(1) そう [てまえにだす▼]',
    'gui.smalruby3.blockDisplayModal.looks_costumenumbername': 'コスチュームの [ばんごう▼]',
    'gui.smalruby3.blockDisplayModal.looks_backdropnumbername': 'はいけいの [ばんごう▼]',
    'gui.smalruby3.blockDisplayModal.looks_size': 'おおきさ',

    // Sound blocks
    'gui.smalruby3.blockDisplayModal.sound_playuntildone': 'おわるまで (Meow▼) のおとをならす',
    'gui.smalruby3.blockDisplayModal.sound_play': '(Meow▼) のおとをならす',
    'gui.smalruby3.blockDisplayModal.sound_stopallsounds': 'すべてのおとをとめる',
    'gui.smalruby3.blockDisplayModal.sound_changeeffectby': '[ピッチ▼] のこうかを (10) ずつかえる',
    'gui.smalruby3.blockDisplayModal.sound_seteffectto': '[ピッチ▼] のこうかを (100) にする',
    'gui.smalruby3.blockDisplayModal.sound_cleareffects': 'おとのこうかをなくす',
    'gui.smalruby3.blockDisplayModal.sound_changevolumeby': 'おんりょうを (-10) ずつかえる',
    'gui.smalruby3.blockDisplayModal.sound_setvolumeto': 'おんりょうを (100) ％にする',

    // Event blocks
    'gui.smalruby3.blockDisplayModal.event_whenflagclicked': '🏁 がおされたとき',
    'gui.smalruby3.blockDisplayModal.event_whenkeypressed': '[スペース▼] キーがおされたとき',
    'gui.smalruby3.blockDisplayModal.event_whenthisspriteclicked': 'このスプライトがおされたとき',
    'gui.smalruby3.blockDisplayModal.event_whenbackdropswitchesto': 'はいけいが [はいけい1] になったとき',
    'gui.smalruby3.blockDisplayModal.event_whengreaterthan': '[おんりょう▼] > (10) のとき',
    'gui.smalruby3.blockDisplayModal.event_whenbroadcastreceived': '[メッセージ1▼] をうけとったとき',
    'gui.smalruby3.blockDisplayModal.event_broadcast': '(メッセージ1▼) をおくる',
    'gui.smalruby3.blockDisplayModal.event_broadcastandwait': '(メッセージ1▼) をおくってまつ',

    // Control blocks
    'gui.smalruby3.blockDisplayModal.control_wait': '(1) びょうまつ',
    'gui.smalruby3.blockDisplayModal.control_repeat': '(10) かいくりかえす',
    'gui.smalruby3.blockDisplayModal.control_forever': 'ずっと',
    'gui.smalruby3.blockDisplayModal.control_if': 'もし 〔　〕 なら',
    'gui.smalruby3.blockDisplayModal.control_if_else': 'もし 〔　〕 なら',
    'gui.smalruby3.blockDisplayModal.control_wait_until': '〔　〕 までまつ',
    'gui.smalruby3.blockDisplayModal.control_repeat_until': '〔　〕 までくりかえす',
    'gui.smalruby3.blockDisplayModal.control_stop': 'すべてをとめる',
    'gui.smalruby3.blockDisplayModal.control_start_as_clone': 'クローンされたとき',
    'gui.smalruby3.blockDisplayModal.control_create_clone_of': '(じぶんじしん▼) のクローンをつくる',
    'gui.smalruby3.blockDisplayModal.control_delete_this_clone': 'このクローンをさくじょする',

    // Sensing blocks
    'gui.smalruby3.blockDisplayModal.sensing_touchingobject': '(マウスのポインター▼) にさわった',
    'gui.smalruby3.blockDisplayModal.sensing_touchingcolor': 'いろ 🎨 にさわった',
    'gui.smalruby3.blockDisplayModal.sensing_coloristouchingcolor': 'いろ 🎨 がいろ 🎨 にさわった',
    'gui.smalruby3.blockDisplayModal.sensing_distanceto': '(マウスのポインター▼) までのきょり',
    'gui.smalruby3.blockDisplayModal.sensing_askandwait': '(あなたのなまえはなんですか？) ときいてまつ',
    'gui.smalruby3.blockDisplayModal.sensing_answer': 'こたえ',
    'gui.smalruby3.blockDisplayModal.sensing_keypressed': '(スペース▼) キーがおされた',
    'gui.smalruby3.blockDisplayModal.sensing_mousedown': 'マウスがおされた',
    'gui.smalruby3.blockDisplayModal.sensing_mousex': 'マウスのxざひょう',
    'gui.smalruby3.blockDisplayModal.sensing_mousey': 'マウスのyざひょう',
    'gui.smalruby3.blockDisplayModal.sensing_setdragmode': 'ドラッグモードを [できる▼] にする',
    'gui.smalruby3.blockDisplayModal.sensing_loudness': 'おとのおおきさ',
    'gui.smalruby3.blockDisplayModal.sensing_timer': 'タイマー',
    'gui.smalruby3.blockDisplayModal.sensing_resettimer': 'タイマーをリセット',
    'gui.smalruby3.blockDisplayModal.sensing_of': '(ステージ▼) の [はいけい#▼]',
    'gui.smalruby3.blockDisplayModal.sensing_current': 'げんざいの [ねん▼]',
    'gui.smalruby3.blockDisplayModal.sensing_dayssince2000': '2000ねんからのにっすう',
    'gui.smalruby3.blockDisplayModal.sensing_online': 'オンライン',
    'gui.smalruby3.blockDisplayModal.sensing_username': 'ユーザーめい',

    // Operator blocks
    'gui.smalruby3.blockDisplayModal.operator_add': '(　) + (　)',
    'gui.smalruby3.blockDisplayModal.operator_subtract': '(　) - (　)',
    'gui.smalruby3.blockDisplayModal.operator_multiply': '(　) × (　)',
    'gui.smalruby3.blockDisplayModal.operator_divide': '(　) ÷ (　)',
    'gui.smalruby3.blockDisplayModal.operator_random': '(1) から (10) までのらんすう',
    'gui.smalruby3.blockDisplayModal.operator_gt': '(　) > (50)',
    'gui.smalruby3.blockDisplayModal.operator_lt': '(　) < (50)',
    'gui.smalruby3.blockDisplayModal.operator_equals': '(　) = (50)',
    'gui.smalruby3.blockDisplayModal.operator_and': '〔　〕 かつ 〔　〕',
    'gui.smalruby3.blockDisplayModal.operator_or': '〔　〕 または 〔　〕',
    'gui.smalruby3.blockDisplayModal.operator_not': '〔　〕 ではない',
    'gui.smalruby3.blockDisplayModal.operator_join': '(りんご) と (バナナ) をつなげる',
    'gui.smalruby3.blockDisplayModal.operator_letter_of': '(りんご) の (1) ばんめのもじ',
    'gui.smalruby3.blockDisplayModal.operator_length': '(りんご) のながさ',
    'gui.smalruby3.blockDisplayModal.operator_contains': '(りんご) に (り) がふくまれる',
    'gui.smalruby3.blockDisplayModal.operator_mod': '(　) を (　) でわったあまり',
    'gui.smalruby3.blockDisplayModal.operator_round': '(　) をししゃごにゅう',
    'gui.smalruby3.blockDisplayModal.operator_mathop': '(　) の [ぜったいち▼]',
    // 折り返しの目印（\u200B）は extension-library.css の .title と .show-all-extensions-text が使う。見出しは上流の訳に足したもの
    'gui.extensionLibrary.chooseAnExtension': 'かくちょう\u200Bきのうを\u200Bえらぶ',
    'gui.extensionLibrary.showAllExtensions': 'すべての\u200Bかくちょうきのうを\u200Bひょうじ',

    // MicroBit More - Tilt gesture labels (override to match microbit extension)
    'mbitMore.gesturesMenu.tiltUp': 'うえにかたむいた',
    'mbitMore.gesturesMenu.tiltDown': 'したにかたむいた',
    'mbitMore.gesturesMenu.tiltLeft': 'ひだりにかたむいた',
    'mbitMore.gesturesMenu.tiltRight': 'みぎにかたむいた',
    'gui.connection.updatePeripheral.doNotDisconnect': 'アップデートちゅうはmicro:bitをはずさないでください。',
    'gui.connection.scanning.updatePeripheralPrompt':
        'micro:bitをさいしんのファームウェアにアップデートしてください。',
    'gui.connection.updatePeripheral.microbitMoreUpdateSuccessful': 'MicrobitMoreのアップデートにせいこうしました！',
    'gui.connection.updatePeripheral.microbitMoreTiltToLightUp':
        'micro:bitをかたむけて25このLEDをすべててんとうさせるとかんりょうです。',
    'gui.connection.scanning.updatePeripheralButton': 'アップデート',
    'gui.connection.auto-scanning.updatePeripheralButton': 'アップデート',
    'gui.connection.error.updatePeripheralButton': 'アップデート',
    'gui.connection.unavailable.updatePeripheralButton': 'アップデート',
    'gui.connection.scanning.backButton': 'もどる',
    'gui.connection.networkFiltered.message':
        'あたらしいメッシュきのうがつかえません。{br}ネットワークかんりしゃにせいげんのかいじょをごいらいください。',
    'gui.connection.networkFiltered.copied': 'コピーしました！',
    'gui.connection.networkFiltered.copyButton': 'クリップボードにコピー',
    'gui.connection.networkFiltered.tryagainbutton': 'もういちどためす',

    // MeshV2 Initial Step messages
    'gui.connection.meshV2Seat.pickTitle': 'いっしょに つながる ひとの ばんごうを えらぼう',
    'gui.connection.meshV2Seat.absent': 'けっせき',
    'gui.connection.meshV2Seat.busy': 'しようちゅう',
    'gui.connection.meshV2Seat.me': 'じぶん',
    'gui.connection.meshV2Seat.limit': '{limit}にんまで',
    'gui.connection.meshV2Seat.selectAll': 'ぜんいんを えらぶ',
    'gui.connection.meshV2Seat.summary': 'えらんだひと: {seats} ／ ホスト: {host}ばん',
    'gui.connection.meshV2Seat.connect': 'つなぐ',
    'gui.connection.meshV2Seat.joinBusyConfirm':
        '{seat}ばんさんは べつの グループに さんかちゅう です。その グループに はいりますか？',
    'gui.connection.meshV2Seat.join': 'はいる',
    'gui.connection.meshV2Seat.cancel': 'やめる',
    'gui.connection.meshV2Seat.pickNote': 'あなたは {seat}ばんです。じぶんの ばんごうは はずせません。',
    'gui.connection.meshV2Seat.back': 'もどる',
    'gui.connection.meshV2Seat.waitTitle': '「{seats}ばんの グループ」',
    'gui.connection.meshV2Seat.autoStart': 'ぜんいん そろったら じどうで はじまります。',
    'gui.connection.meshV2Seat.waitingHost': 'ホストの {host}ばんさんを まっています',
    'gui.connection.meshV2Seat.statusMe': 'あなた',
    'gui.connection.meshV2Seat.statusMeHost': 'あなた（ホスト）',
    'gui.connection.meshV2Seat.statusJoined': 'さんかしました',
    'gui.connection.meshV2Seat.statusWaiting': 'まっています',
    'gui.connection.meshV2Seat.statusAbsent': 'けっせきのため まちません',
    'gui.connection.meshV2Seat.statusElsewhere': 'べつの グループに います',
    'gui.connection.meshV2Seat.elsewhereWarning':
        '⚠ {seat}ばんさんは「{seats}ばんの グループ」に います。ばんごうの えらびかたが ちがうかもしれません。',
    'gui.connection.meshV2Seat.removeSeat': '{seat}ばんさんを はずす',
    'gui.connection.meshV2Seat.rechoose': 'ばんごうを えらびなおす',
    'gui.connection.meshV2Seat.keepWaiting': 'このまま まつ',
    'gui.connection.meshV2Seat.allArrived': 'そろいました！',
    'gui.connection.meshV2Seat.aloneConfirm': 'えらんだ ひとは ぜんいん けっせきです。ひとりで はじめますか？',
    'gui.connection.meshV2Seat.startAlone': 'ひとりで はじめる',
    'gui.connection.meshV2Seat.startNow': 'またずに はじめる',
    'gui.connection.meshV2Seat.error': 'つなげませんでした。',
    'gui.connection.meshV2Seat.retry': 'もういちど ためす',
    'gui.connection.meshV2Seat.entryTitle': 'しゅっせきばんごうで つながる',
    'gui.connection.meshV2Seat.entryDescription': 'いっしょに つながる ひとの ばんごうを えらぶだけ',
    'gui.connection.meshV2Seat.teacherTitle': 'せんせいの グループに はいる',
    'gui.connection.meshV2Seat.teacherDescription': 'クラスの みんなと つながる',
    'gui.connection.meshV2Seat.classNote': 'クラス「{className}」に さんかちゅう（しゅっせきばんごう {seat}ばん）',
    'gui.connection.meshV2Seat.progress': 'そろいぐあい',
    'gui.connection.meshV2Seat.progressAbsent': 'けっせき',
    'gui.connection.meshV2Seat.classicToggle': 'じゅうらいの ほうほうで つなぐ（ホストになる / グループに さんか）',
    'gui.connection.meshV2Seat.classicOpen': '▾ ひらく',
    'gui.connection.meshV2Seat.classicClose': '▴ とじる',
    'gui.connection.meshV2Seat.classicNote': 'クラスの そとや、せんせいに いわれた ときだけ つかいます。',
    'gui.connection.meshV2Seat.inviteTitle': '{host}ばんさんの グループに よばれています',
    'gui.connection.meshV2Seat.inviteDescription':
        'あなた（{seat}ばん）を まっていました。はいると、すぐに いっしょに うごかせます。',
    'gui.connection.meshV2Seat.inviteGroup': '「{seats}ばんの グループ」',
    'gui.connection.meshV2Seat.inviteStatusHost': 'ホスト・さんかちゅう',
    'gui.connection.meshV2Seat.inviteStatusMe': 'あなた（まだ はいっていません）',
    'gui.connection.meshV2Seat.inviteStatusJoined': 'さんかちゅう',
    'gui.connection.meshV2Seat.inviteStatusWaiting': 'まだ きていません',
    'gui.connection.meshV2Seat.inviteStatusAbsent': 'けっせき',
    'gui.connection.meshV2Seat.inviteStatusElsewhere': 'べつの グループに います',
    'gui.connection.meshV2Seat.inviteJoin': 'グループに はいる',
    'gui.connection.meshV2Seat.inviteSkip': 'はいらずに、ほかの ほうほうで つなぐ',
    'gui.connection.meshV2Initial.domainPlaceholder': 'ドメインめいをにゅうりょく...',
    'gui.connection.meshV2Initial.createGroup': 'メッシュのホストになる',
    'gui.connection.meshV2Initial.createGroupDescription': 'グループのさくせい',
    'gui.connection.meshV2Initial.joinGroup': 'メッシュにさんかする',
    'gui.connection.meshV2Initial.joinGroupDescription': 'グループにさんか',
    'gui.connection.meshV2Initial.domainHelp':
        'ホストがいちらんにひょうじされないばあいはドメインをせっていしてください。{br}がっこうなどのしせつのゆうびんばんごうがさいてきです。',
    'gui.connection.meshV2Initial.domainLockedHelp':
        'クラスにさんかしているため、ドメインはさんかコードにこていされています。クラスからぬけるとドメインをへんこうできます。',
    'gui.connection.meshV2Initial.domainInvalidError': 'ドメインめいにむこうなもじがふくまれています。',
    'gui.connection.meshV2Initial.domainTooLongError': 'ドメインめいがながすぎます（さいだい256もじ）。',

    // SmalrubotS1 dedicated flow messages
    'gui.connection.smalrubotS1Initial.intro':
        'スタディーノを USB ケーブルでつないで、［せつぞくする］をおしてください。',
    'gui.connection.smalrubotS1Initial.connect': 'せつぞくする（せいとよう）',
    'gui.connection.smalrubotS1Initial.connectDescription':
        'ファームウェアがかきこまれているスタディーノにせつぞくします。',
    'gui.connection.smalrubotS1Initial.flashFirmware': 'ファームウェアをかきこむ（せんせいよう）',
    'gui.connection.smalrubotS1Initial.flashFirmwareDescription':
        'あたらしいスタディーノと、スタディーノモードでかきこんだあとにおこないます。',
    'gui.connection.smalrubotS1Initial.practice': 'アーテックロボ（スタディーノ）がないひとはこちら',
    'gui.connection.smalrubotS1Initial.practiceDescription':
        'このがめんをとじて、コードエリアのみぎうえにでるれんしゅうようのきばんですすめます。',
    'gui.connection.smalrubotS1Initial.helpButton': 'ヘルプ',
    'gui.connection.smalrubotS1Unsupported.title': 'WebSerial にたいおうしていません',
    'gui.connection.smalrubotS1Unsupported.description':
        'スタディーノをつかうには WebSerial API にたいおうしたブラウザがひつようです。' +
        'Google Chrome、Microsoft Edge、または Opera のデスクトップばんをおつかいください。',
    'gui.connection.smalrubotS1Unsupported.helpButton': 'ヘルプ',
    'gui.connection.smalrubotS1Connecting.title': 'せつぞくちゅう...',
    'gui.connection.smalrubotS1Connecting.description':
        'シリアルポートせんたくダイアログで、おつかいのスタディーノをえらんでください。' +
        'ダイアログがひょうじされないばあいは「もどる」をおしてやりなおしてください。',
    'gui.connection.smalrubotS1Connected.title': 'せつぞくしました',
    'gui.connection.smalrubotS1Connected.description': 'スタディーノをつかうじゅんびができました。',
    'gui.connection.smalrubotS1Connected.disconnectButton': 'せつだんする',
    'gui.connection.smalrubotS1Connected.goToEditorButton': 'エディターにもどる',
    'gui.connection.smalrubotS1Error.title': 'せつぞくにしっぱいしました',
    'gui.connection.smalrubotS1Error.description':
        'スタディーノにせつぞくできませんでした。デバイスがせつぞくされていることをかくにんして、もういちどおためしください。',
    'gui.connection.smalrubotS1Error.teacherHint':
        'なんどもしっぱいするときは、せんせいにつたえて、ファームウェアをかきこんでもらってください。',
    'gui.connection.smalrubotS1Error.retryButton': 'もういちどためす',
    'gui.connection.smalrubotS1.backButton': 'もどる',

    // MeshV2 Scanning Step messages
    'gui.connection.meshV2Scanning.lookingForHosts': 'ホストをたんさくちゅう',
    'gui.connection.meshV2Scanning.noHostsFound': 'ホストがみつかりませんでした',
    'gui.connection.meshV2Scanning.instructions': 'うえのリストからホストをえらんでください。',
    'gui.connection.meshV2Scanning.nameSearchLabel': 'なまえでさがす',
    'gui.connection.meshV2Scanning.seatsGroup': '{seats}ばんのグループ（{label}）',
    'gui.connection.meshV2Scanning.hostSeatGroup': '{host}ばんがホストのグループ（{label}）',
    'gui.connection.meshV2Scanning.teacherGroup': 'せんせいのグループ（{label}）',
    'gui.connection.meshV2Scanning.notChosenConfirm':
        'このグループは　{seats}ばんようです。あなた（{mySeat}ばん）は　えらばれていません。つないで　よいか、せんせいに　たしかめて　ください。',
    'gui.connection.meshV2Scanning.notChosenConnect': 'つなぐ',
    'gui.connection.scanning.nameSearching': 'けんさくちゅう...',
    'gui.connection.scanning.nameSearchNoResults': 'グループがみつかりませんでした',

    // Ruby Toolbar messages
    'gui.rubyToolbar.executeLine': 'カーソルぎょうをじっこう',
    'gui.rubyToolbar.executeAll': 'すべてじっこう',
    'gui.rubyToolbar.modeFurigana': 'Rubyふりがなモード',
    'gui.rubyToolbar.modeFuriganaLine1': 'ルビー',
    'gui.rubyToolbar.modeFuriganaLine2': 'Ruby',
    'gui.rubyToolbar.modeRuby': 'Rubyモード',
    'gui.rubyToolbar.stopExecution': 'じっこうをていし',
    'gui.rubyToolbar.search': 'けんさく',
    'gui.rubyToolbar.keyboardShow': 'キーボードをひょうじ',
    'gui.rubyToolbar.keyboardHide': 'キーボードをかくす',
    'gui.rubyToolbar.prevSprite': 'まえのスプライト',
    'gui.rubyToolbar.nextSprite': 'つぎのスプライト',
    'gui.rubyToolbar.undo': 'もとにもどす',
    'gui.rubyToolbar.redo': 'やりなおす',
    'gui.rubyToolbar.commandPlaceholder': 'スプライトをなまえでけんさく',
    'gui.rubyToolbar.download': 'ルビースクリプトをダウンロード',
    'gui.rubyToolbar.stage': 'ステージ',
    'gui.rubyToolbar.furiganaOn': 'ふりがなをかくす',
    'gui.rubyToolbar.furiganaOff': 'ふりがなをみせる',
    'gui.rubyToolbar.autoCorrectOn': 'じどうちかんをオフにする',
    'gui.rubyToolbar.autoCorrectOff': 'じどうちかんをオンにする',
    'gui.rubyToolbar.moreOptions': 'そのたのオプション',
    'gui.rubyToolbar.autoCorrectSettings': 'じどうちかんせってい',
    'gui.rubyToolbar.saveRubyScript': 'ルビースクリプトをほぞん',
    'gui.rubyToolbar.insertClass': 'クラスをそうにゅう',
    'gui.rubyToolbar.previewRubyScript': 'ルビースクリプトをかくにん',
    'gui.rubyScriptPreview.title': 'ルビースクリプトをかくにん',
    'gui.rubyScriptPreview.copy': 'クリップボードにコピー',
    'gui.rubyScriptPreview.copied': 'コピーしました！',
    'gui.rubyScriptPreview.shrink': 'しゅくしょう',
    'gui.rubyScriptPreview.expand': 'かくだい',
    'gui.rubyScriptPreview.close': 'とじる',
    'gui.autoCorrectModal.title': 'じどうちかんせってい',
    'gui.autoCorrectModal.fullwidthNumbers': 'ぜんかくすうじ → はんかくすうじ',
    'gui.autoCorrectModal.fullwidthAlpha': 'ぜんかくアルファベット → はんかくアルファベット',
    'gui.autoCorrectModal.fullwidthSymbols': 'ぜんかくきごう → はんかくきごう',
    'gui.autoCorrectModal.fullwidthSpace': 'ぜんかくスペース → はんかくスペース',

    ...lessonsMessages,
    ...activityDiagramMessages,
    ...koshienPracticeDifferencesMessages,
    'gui.lessonTaskBar.ariaLabel': 'レッスンのかだい',
    'gui.lessonTaskBar.position': '{number} / {count}',
    'gui.lessonTaskBar.hint': 'ヒント',
    'gui.lessonTaskBar.another': 'ほかのチャレンジへ',
    'gui.lessonTaskBar.end': 'レッスンをおえる',
    'gui.lessonTaskBar.partNames': 'ガイド',
    'gui.lessonPartNames.taskBar': 'かだいバー',
    'gui.lessonPartNames.hint': 'ヒント',
    'gui.lessonPartNames.codeTab': 'コードタブ',
    'gui.lessonPartNames.costumesTab': 'コスチュームタブ',
    'gui.lessonPartNames.soundsTab': 'おとタブ',
    'gui.lessonPartNames.rubyTab': 'ルビータブ',
    'gui.lessonPartNames.greenFlag': 'みどりのはた',
    'gui.lessonPartNames.stop': 'ていしボタン',
    'gui.lessonPartNames.palette': 'ブロックパレット',
    'gui.lessonPartNames.codeArea': 'スクリプトエリア',
    'gui.lessonPartNames.stage': 'ステージ',
    'gui.lessonPartNames.spriteList': 'スプライトペイン（スプライトをえらぶところ）',
    'gui.lessonPartNames.backdrop': 'はいけい',
    'gui.lessonPartQuiz.title': 'どこでしょう？ {number} / {count}',
    'gui.lessonPartQuiz.question': '「{name}」は どこ？ クリックしよう',
    'gui.lessonPartQuiz.correct': 'せいかい！',
    'gui.lessonPartQuiz.wrong': 'ちがうよ。ひかっている ところを みて、もう いちど',
    'gui.lessonPartQuiz.lineTitle': 'なんぎょうめでしょう？ {number} / {count}',
    'gui.lessonPartQuiz.lineQuestion':
        '「{name}」は なんぎょうめ？ ルビータブの エディタで、その ぎょうを クリックしよう',
    'gui.lessonPartQuiz.done': '{count} もん ぜんぶ せいかい！',
    'gui.lessonPartQuiz.part.taskBar': 'かだいバー',
    'gui.lessonPartQuiz.part.hint': 'ヒント',
    'gui.lessonPartQuiz.part.codeTab': 'コードタブ',
    'gui.lessonPartQuiz.part.costumesTab': 'コスチュームタブ',
    'gui.lessonPartQuiz.part.soundsTab': 'おとタブ',
    'gui.lessonPartQuiz.part.rubyTab': 'ルビータブ',
    'gui.lessonPartQuiz.part.greenFlag': 'みどりのはた',
    'gui.lessonPartQuiz.part.stop': 'ていしボタン',
    'gui.lessonPartQuiz.part.palette': 'ブロックパレット',
    'gui.lessonPartQuiz.part.codeArea': 'スクリプトエリア',
    'gui.lessonPartQuiz.part.stage': 'ステージ',
    'gui.lessonPartQuiz.part.spriteList': 'スプライトペイン',
    'gui.lessonPartQuiz.part.backdrop': 'はいけい',
    'gui.lessonTaskBar.readDiagram': 'よんでつくる',
    'gui.lessonTaskBar.role': 'あなたの やく',
    'gui.lessonTaskBar.roleShimaraby': 'シマラビの やく',
    'gui.lessonTaskBar.roleShimacat': 'シマネコの やく',
    'gui.lessonTaskBar.roleRemembered': 'まえは {role}',
    'gui.lessonTaskBar.roleSeat': 'しゅっせきばんごうで きめた やく',
    'gui.lessonPracticePartner.title': 'れんしゅうあいて: {name}',
    'gui.lessonPracticePartner.note': 'ペアでやるときは、とじて ほんもののメッシュで つなごう。',
    'gui.lessonPracticePartner.close': 'れんしゅうあいてを とじる',
    'gui.lessonPracticePartner.received': '{name}に とどいた: {what}',
    'gui.lessonPracticePartner.sendHeading': '{name}から おくる',
    'gui.lessonPracticePartner.receivedHeading': '{name}に とどいた',
    'gui.lessonPracticePartner.variableName': '← {name}',
    'gui.lessonPracticePartner.nothingReceived': '（まだ なにも とどいていない）',
    'gui.lessonPracticePartner.missingVariable': '「{name}」が まだ から。さきに みどりのはたを おして いれよう。',
    'gui.lessonPracticePartner.open': 'れんしゅうあいて',
    'gui.studuinoPracticeBoard.practiceTitle': 'れんしゅうようのきばん',
    'gui.studuinoPracticeBoard.practiceNote':
        'じっきがつながっていないので、ブロックはこのれんしゅうようのきばんでうごきます。',
    'gui.studuinoPracticeBoard.deviceTitle': 'じっき（スタディーノ）',
    'gui.studuinoPracticeBoard.deviceNote':
        'ブロックはじっきでうごきます。せつぞくをきると、れんしゅうようのきばんにもどります。',
    'gui.studuinoPracticeBoard.close': 'れんしゅうようのきばんをたたむ',
    'gui.studuinoPracticeBoard.open': 'れんしゅうようのきばん',
    'gui.studuinoPracticeBoard.openDevice': 'スタディーノ: じっき',
    'gui.studuinoPracticeBoard.sensorsHeading': 'センサー',
    'gui.studuinoPracticeBoard.outputsHeading': 'しごとをおこなうぶぶん',
    'gui.studuinoPracticeBoard.sensorLight': 'ひかりセンサー ({port})',
    'gui.studuinoPracticeBoard.sensorInfrared': 'せきがいせんセンサー ({port})',
    'gui.studuinoPracticeBoard.sensorSound': 'おとセンサー ({port})',
    'gui.studuinoPracticeBoard.sensorTouch': 'タッチセンサー ({port})',
    'gui.studuinoPracticeBoard.touchPress': 'おす',
    'gui.studuinoPracticeBoard.touchPressed': 'おしている',
    'gui.studuinoPracticeBoard.touchReleased': 'おしていない',
    'gui.studuinoPracticeBoard.led': 'LED ({port})',
    'gui.studuinoPracticeBoard.ledOn': 'オン',
    'gui.studuinoPracticeBoard.ledOff': 'オフ',
    'gui.studuinoPracticeBoard.motor': 'DCモーター ({port})',
    'gui.studuinoPracticeBoard.motorNormal': 'せいてん {speed}%',
    'gui.studuinoPracticeBoard.motorReverse': 'ぎゃくてん {speed}%',
    'gui.studuinoPracticeBoard.motorStop': 'ていし',
    'gui.studuinoPracticeBoard.servo': 'サーボモーター ({port})',
    'gui.studuinoPracticeBoard.servoDegree': '{degree}ど',
    'gui.studuinoModePracticeBoard.title': 'れんしゅうようのきばん',
    'gui.studuinoModePracticeBoard.lead': 'はたをおすと、このきばんでためせます',
    'gui.studuinoModePracticeBoard.footer': 'スタディーノにかきこむと、ほんもののきばんでうごきます。',
    'gui.studuinoModePracticeBoard.empty': 'にゅうしゅつりょくのせっていでぶひんをえらぶと、ここにでます。',
    'gui.studuinoModePracticeBoard.sensorsHeading': 'センサー',
    'gui.studuinoModePracticeBoard.outputsHeading': 'しごとをおこなうぶぶん',
    'gui.studuinoModePracticeBoard.partWithPort': '{part} ({port})',
    'gui.studuinoModePracticeBoard.press': 'おす',
    'gui.studuinoModePracticeBoard.on': 'オン',
    'gui.studuinoModePracticeBoard.off': 'オフ',
    'gui.studuinoModePracticeBoard.motorNormal': 'せいてん・はやさ {speed}%',
    'gui.studuinoModePracticeBoard.motorReverse': 'ぎゃくてん・はやさ {speed}%',
    'gui.studuinoModePracticeBoard.motorStop': 'とまっている',
    'gui.studuinoModePracticeBoard.servoDegree': '{degree}°',
    'gui.studuinoModePracticeBoard.servoReserved': '{degree}°（よやく {reserved}°）',
    'gui.studuinoModePracticeBoard.buzzerOn': '{pitch} Hz でなっている',
    'gui.studuinoModePracticeBoard.buzzerOff': 'なっていない',
    'gui.studuinoRightColumn.hidden': '{name}・ステージはかくれています。',
    'gui.studuinoRightColumn.hiddenStage': 'ステージはかくれています。',
    'gui.studuinoRightColumn.showTargets': 'スプライトとはいけいをみる',
    'gui.studuinoRightColumn.shown': 'ステージとスプライトをだしています。',
    'gui.studuinoRightColumn.backToBoard': 'れんしゅうようのきばんにもどす',
    'gui.koshienRightColumn.hidden': '{name}・ステージはかくれています。',
    'gui.koshienRightColumn.hiddenStage': 'ステージはかくれています。',
    'gui.koshienRightColumn.showTargets': 'スプライトとはいけいをみる',
    'gui.koshienPracticeGame.title': 'れんしゅうゲーム',
    'gui.koshienPracticeGame.notStarted': 'まだはじめていません',
    'gui.koshienPracticeGame.playing': 'たいせんちゅう',
    'gui.koshienPracticeGame.goal': 'ゴール！',
    'gui.koshienPracticeGame.stopped': 'とめました',
    'gui.koshienPracticeGame.howToStart':
        'みどりのはたをおすと、れんしゅうゲームがはじまります。（「ゲームサーバへせつぞくする」のブロックからうごきます）',
    'gui.koshienPracticeGame.wideJournal': 'ひろいログ',
    'gui.koshienPracticeGame.wideJournalTitle': 'ON にすると、ログのらんをたてにひろげます',
    'gui.koshienPracticeGameButton.show': 'れんしゅうゲームをだす',
    'gui.koshienPracticeGameButton.shown': 'れんしゅうゲームをだしています',
    'gui.lessonHint.ariaLabel': 'ヒント',
    'gui.lessonHint.position': 'ヒント {number} / {count}',
    'gui.lessonHint.prev': 'もどる',
    'gui.lessonHint.next': 'すすめる',
    'gui.lessonHint.minimize': 'ヒントをちいさくする',
    'gui.lessonHint.minimizedPosition': 'ヒント {number}/{count}',
    'gui.lessonHint.restore': 'ヒントをもういちどみる',
    'gui.lessonHint.nudge': 'ヒントをみてみよう',
    'gui.lessonHint.debugTitle': 'うまくうごかないときは',
    'gui.lessonHint.checkAnswer': 'せいかいのプログラムをかくにんする',
    'gui.lessonHint.checkAnswerConfirm':
        'せいかいのプログラムでおきかえますか？あなたがつくったプログラムはきえます。',
    'gui.lessonHint.checkAnswerReplace': 'せいかいのプログラムにする',
    'gui.lessonHint.checkAnswerCancel': 'やめる',
    'gui.lessonHint.finish': 'おわり',
    'gui.lessonHint.dragLabel': 'ドラッグでうごかせます',
    'gui.lessonHint.insertCodeError': 'まだプログラムをいれられないよ。さきにヒントのとおりにたそう。',
    'gui.lessonHint.blocksError': '（このブロックはかけませんでした）',
    'gui.lessonHint.readDiagram.answerAtEnd':
        'ずとせつめいをよんで、じぶんでプログラムをつくろう。こたえはヒントのさいごのページにあるよ。',
    'gui.lessonHint.readDiagram.try':
        'できたら、うごかしてためそう。ずのとおりにうごくかな？ ちがったら、ずをもういちどよんでなおそう。こたえはつぎのページでみられるよ。',
    'gui.lessonHint.readDiagram.answerOf': '{name}のプログラム',
    'gui.lessonHint.readDiagram.answer':
        'これがこたえのプログラムだよ。じぶんのプログラムとみくらべよう。あなたのプログラムはそのままだよ。',
    'gui.menuBar.lessons': 'レッスン',
    'gui.lessonsLibrary.categoryNav': 'ジャンル',
    'gui.lessonsLibrary.title': 'レッスンをえらぶ',
    'gui.lessonsLibrary.search': 'けんさく',
    'gui.lessonsLibrary.noMatch': '「{query}」にあうチャレンジはありません',
    'gui.lessonsLibrary.tab.blocks': 'ブロック',
    'gui.lessonsLibrary.tab.ruby': 'Ruby',
    'gui.lessonsLibrary.tab.dncl': 'にほんご',
    'gui.lessonsLibrary.lessonNumber': 'レッスン {number}',
    'gui.lessonsLibrary.courseProgress': '{completed} / {total}',
    'gui.lessonsLibrary.lessonProgress': '{completed} / {total}',
    'gui.lessonsLibrary.openLesson': 'チャレンジを みる',
    'gui.lessonsLibrary.closeLesson': 'チャレンジを しまう',
    'gui.lessonsLibrary.openCourse': 'レッスンを みる',
    'gui.lessonsLibrary.closeCourse': 'レッスンを しまう',
    'gui.lessonsLibrary.done': 'できた',
    'gui.lessonsLibrary.next': 'つぎはこれ！',
    'gui.lessonsLibrary.current': 'いま やっている',
    'gui.lessonsLibrary.announcements': 'おしらせ',
    'gui.lessonsLibrary.recommended': 'おすすめ',
    'gui.lessonsLibrary.advanced': 'はってん',
    'gui.lessonsLibrary.required': 'ひっす',
    'gui.classroom.studentStatus.lessonProgress': 'すすみぐあい',
    'gui.classroom.studentStatus.continueLesson': 'レッスンを つづける',
    'gui.menuBar.classroomLessonNotStarted': 'レッスン: まだ はじめていない',
    'gui.menuBar.classroomLessonInProgress': 'レッスン: {total} こ のうち {done} こ できた',
    'gui.menuBar.classroomLessonCleared': 'レッスン: かだいクリア',
    'gui.lessonsLibrary.category.motion': 'うごき',
    'gui.lessonsLibrary.category.looks': 'みため',
    'gui.lessonsLibrary.category.sound': 'おと',
    'gui.lessonsLibrary.category.events': 'イベント',
    'gui.lessonsLibrary.category.control': 'せいぎょ',
    'gui.lessonsLibrary.category.sensing': 'しらべる',
    'gui.lessonsLibrary.category.operators': 'えんざん',
    'gui.lessonsLibrary.category.variables': 'へんすう',
    'gui.lessonsLibrary.category.lists': 'リスト',
    'gui.lessonsLibrary.category.extensions': 'かくちょうきのう',
    // Mesh tag
    'gui.libraryTags.mesh': 'メッシュ',
    'gui.libraryTags.ruby': 'ルビー',
    'gui.libraryTags.firstTime': 'はじめて',
    'gui.libraryCategories.gettingStarted': 'はじめましょう',
    'gui.menuBar.updateTooltip': 'あたらしいスモウルビーをつかってみよう！',
    'gui.welcomeTooltip.label': 'スモウルビーへようこそ',
    'gui.aria.clearButton': 'クリア',
    'gui.dnclModeNotice.message': 'にほんごタブでかいています：ブロックがせいげんされています',
    'gui.dnclModeNotice.exitButton': 'すべてのブロックをつかう',
    'gui.dnclModeNotice.exitConfirm':
        'にほんごに　できない　ブロックと　かくちょうきのうも、つかえるように　しますか？\n（にほんごタブに　もどると、また　せいげんされます）',
    'gui.dnclModeNotice.exitCancel': 'やめる',
    'gui.dnclCodeTabProblem.headingOne': 'にほんごにできないブロックがあります',
    'gui.dnclCodeTabProblem.headingMany': 'にほんごにできないブロックが {count} こあります（{index} / {count}）',
    'gui.dnclCodeTabProblem.alone': '「{name}」のブロックが、それだけでおかれています。',
    'gui.dnclCodeTabProblem.aloneValue': 'あたいのブロックが、それだけでおかれています。',
    'gui.dnclCodeTabProblem.aloneVariable': 'へんすう「{name}」のブロックが、それだけでおかれています。',
    'gui.dnclCodeTabProblem.useVariable':
        '「({name}) をひょうじする」のように、ほかのブロックのなかでつかってください。つかわないならけしてください。',
    'gui.dnclCodeTabProblem.argumentOutside':
        'ひきすう「{name}」のブロックが、かんすうのていぎのそとにおかれています。',
    'gui.dnclCodeTabProblem.useArgument':
        'そのかんすうのていぎのしたのブロックのなかでつかってください。つかわないならけしてください。',
    'gui.dnclCodeTabProblem.callWithoutDefinition': 'かんすう「{name}」がていぎされていません。',
    'gui.dnclCodeTabProblem.defineFunction':
        '「ブロックをつくる」で「{name}」をつくりなおすか、このブロックをけしてください。',
    'gui.dnclCodeTabProblem.inputNotKept': '「{name}」のブロックが、へんすうにいれずにつかわれています。',
    'gui.dnclCodeTabProblem.keepInput':
        '「(へんすう) を ({name}) にする」のように、へんすうにいれてつかってください。つかわないならけしてください。',
    'gui.dnclCodeTabProblem.useValue':
        'けいさんしたあたいは、へんすうにいれるか「ひょうじする」でつかってください。つかわないならけしてください。',
    'gui.dnclCodeTabProblem.input': 'にゅうりょくする',
    'gui.dnclCodeTabProblem.inputInteger': 'せいすうをにゅうりょくする',
    'gui.dnclCodeTabProblem.next': 'つぎへ',
    'gui.rubyTab.dnclDoubleSlashHint':
        'スモウルビーでは // はコメントではありません（せいすうのわりざんです）。コメントには # をつかってください。',
    'gui.rubyTab.unassignedVariableHint':
        '{name}: {name} にはいちどもだいにゅうしていません。なまえをまちがえていませんか。スモウルビーの Ruby では、だいにゅうしていないへんすうは 0（リストはから）としてよみます。',
    'gui.rubyTab.unassignedOperatorWriteHint':
        '{name}: {name} には {operator} のまえにいちどもだいにゅうしていません。なまえをまちがえていませんか。スモウルビーの Ruby では、だいにゅうしていないへんすうは 0 からけいさんします。',
    'gui.rubyTab.dnclStringArithmeticHint':
        'もじれつと - * / をつかうと、ひだりからじゅんにけいさんされます。"a" + x - 1 は、もじれつ "a" + x から 1 をひきます。かずのけいさんは "a" + (x - 1) のようにかっこでかこんでください。',
    'gui.rubyTab.dnclArrayIndexHint':
        '{access} ははいれつのはんいがいになります。スモウルビーのにほんごでは、はいれつのそえじは 0 からはじまります（さいしょのようそは {array}[0]、さいごのようそは {array}[{last}]）。もんだいぶんでそえじが 1 からはじまるときは、{fixed} のようにそえじを 1 ずらしてかくか、プログラムのはじめに「すべての配列の添字は 1 から始まる。」とかいてください（メニューの「そえじが 1 からはじまるもんだい」でかけます）。',
    'gui.rubyToolbar.copyProblemForm': 'ぎょうばんごうとけいせんつきでコピー',
    'gui.rubyToolbar.changeProblemSettings': 'もんだいのやくそくをかえる…',
    'gui.rubyToolbar.autoCorrectSwitch': 'じどうちかん',
    'gui.rubyToolbar.rulesSwitch': 'ぎょうばんごうとけいせん',
    'gui.rubyToolbar.rulesSwitchTitle': 'ぎょうばんごうとけいせんをひょうじして、もんだいとおなじかたちでよむ',
    'gui.confirmNotice.cancel': 'やめる',
    'gui.problemSettingsModal.title': 'もんだいのやくそく',
    'gui.problemSettingsModal.explanation':
        'きょうつうテストのもんだいは、はじめにやくそく（はいれつのそえじが 0 からはじまるか 1 からはじまるか など）をかきます。とくもんだいのやくそくにあわせてえらんでください。',
    'gui.problemSettingsModal.patternExample': 'れいじのかたち（そえじは 0 から）',
    'gui.problemSettingsModal.patternIndexFromOne': 'そえじが 1 からはじまるもんだい',
    'gui.problemSettingsModal.example': '{array} のとき {item} は {value}',
    'gui.problemSettingsModal.sentencesLabel': 'プログラムのせんとうにはいるぶん:',
    'gui.problemSettingsModal.noSentences': '（なにもはいりません。いまのやくそくのぶんはきえます）',
    'gui.problemSettingsModal.othersKept': 'ほかのコメントはそのままのこります。',
    'gui.problemSettingsModal.request': 'ほかのやくそくをたのむ',
    'gui.problemSettingsModal.requestConfirm':
        'やくそくは、じぶんでは　たせません。フィードバックの　フォームで、たしてほしい　やくそくを、スモウルビーの　かいはつしゃに　たのめます。',
    'gui.problemSettingsModal.requestOpen': 'フォームを　ひらく',
    'gui.problemSettingsModal.requestContent':
        'にほんごモードのもんだいのやくそくをたしてほしい。\nたしたいやくそくのぶん:\n',
    'gui.problemSettingsModal.cancel': 'キャンセル',
    'gui.problemSettingsModal.ok': 'けってい',
    'gui.problemSettingsBand.label': 'もんだいのやくそく: {rules}',
    'gui.problemSettingsBand.example': 'そえじは 0 から',
    'gui.problemSettingsBand.indexFromOne': 'そえじは 1 から',
    'gui.problemSettingsBand.other': 'そのほか',
    'gui.problemSettingsBand.change': 'かえる',
    'gui.rubyToolbar.previewRubyOfJapanese': 'ルビーになおしたものをかくにん',
    'gui.rubyToolbar.saveJapaneseProgram': 'にほんごのプログラムをほぞん（.txt）',
    'gui.rubyTab.dnclBlankError': '□ のところにかいてください（□ をけして、あたいやなまえ、しきをかきます）',
    'gui.rubyTab.dnclForbiddenPrefixError': 'にほんごタブでは、へんすうに「{name}」はつかえません',
    'gui.rubyTab.dnclPostTestLoopError':
        'あとではんていするくりかえし（さきに 1 かいうごかしてからじょうけんをたしかめるくりかえし）は、にほんごではかけません。さいしょの 1 かいをループのまえにかいてから、「〜のあいだくりかえす」にしてください。ルビータブではかけます。',
    'gui.rubyTab.dnclStageVariableError':
        'ステージのへんすう（{name}）は、にほんごタブではかけません。ルビータブではかけます。',
    'gui.rubyTab.dnclUndefinedFunctionError':
        '「{name}」は、ていぎされていないかんすうです。「関数 {name}(…):」でていぎしてください。',
    'gui.rubyTab.dnclStringPlusNumberError':
        'もじれつとかずを「+」でつなぐときは、かずを「文字列({number})」のようにもじれつにしてください（れい: {fixed}）。かずを「{inline}」のようにもじれつのなかにかいてもかまいません。',
    'gui.rubyTab.dnclRandomLiteralError':
        '乱数({n}) は つかえません。乱数(n) の n は 1 いじょうの せいすうに します。{decimal, select, yes {しょうすうが ほしい ときは 乱数() と かきます。} other {}}',
    'gui.rubyTab.dnclListPlusAssignError':
        '「+=」では、はいれつにはいれつをたせません。ようそをたすときは、「を追加する」で 1 つずつたしてください（れい: {example}）。',
    'gui.rubyTab.dnclArrayAddError':
        '「{name}」ははいれつなので、「+」や「+=」ではようそをたせません。「を追加する」で 1 つずつたしてください（れい: {example}）。',
    'gui.rubyTab.dnclVariableAndArrayError':
        '「{name}」は {arrayLine} ぎょうめでははいれつ、{variableLine} ぎょうめではへんすうとしてつかわれています。\nおなじなまえをはいれつとへんすうのりょうほうにはつかえません。どちらかのなまえをかえてください。',
    'gui.rubyTab.dnclWholeArrayError':
        'はいれつは、まるごとけいさんしたりくらべたりできません。A[i] のように、ようそを 1 つずつつかってください。',
    'gui.rubyTab.dnclElementCalculateError': 'ようそのあたいをかえるときは、{example} とかいてください。',
    'gui.rubyTab.dnclMultipleAssignmentError':
        '「,」でくぎって、いくつかのへんすうにまとめてだいにゅうすることはできません。1 つずつだいにゅうしてください（れい: {example}）。',
    'gui.rubyTab.dnclMultipleAssignmentErrorNoExample':
        '「,」でくぎって、いくつかのへんすうにまとめてだいにゅうすることはできません。1 つずつだいにゅうしてください。',
    'gui.rubyTab.dnclSayBlockError':
        '「いう」は、にほんごタブではつかえないブロックです。コンソールの「(…) をひょうじする」をつかってください。',
    'gui.rubyTab.dnclAskBlockError':
        '「きいてまつ」と「こたえ」は、にほんごタブではつかえないブロックです。コンソールの「にゅうりょくする」をつかってください。',
    'gui.rubyTab.dnclUnsupportedCommandError':
        '「{name}」は、にほんごタブではかけないめいれいです。ルビータブではかけます。',
    'gui.rubyTab.dnclUnsupportedNotationError': '「{name}」は、にほんごタブではかけません。ルビータブではかけます。',
    'gui.rubyTab.dnclUnsupportedNumberError':
        '「{name}」は、にほんごタブではかけないかずのかきかたです（16 しんすう、_ のくぎり、しすうひょうきなど）。「1000」「0.5」のようにかいてください。ルビータブではかけます。',
    'gui.rubyTab.dnclValidationError':
        'にほんごタブではたいおうしていないきじゅつです。\nたいおうしているめいれいのみにしてから、にほんごタブをひらいてください。',
    'gui.mobile.drawer.title': 'メニュー',
    'gui.mobile.sideRail.backpack': 'バックパック',
    'gui.mobile.drawer.section.file': 'ファイル',
    'gui.mobile.drawer.section.edit': 'へんしゅう',
    'gui.mobile.drawer.section.settings': 'せってい',
    'gui.mobile.drawer.file.new': 'しんきさくせい...',
    'gui.mobile.drawer.file.openFrom': 'つぎからひらく',
    'gui.mobile.drawer.file.openFrom.googleDrive': 'Google ドライブ',
    'gui.mobile.drawer.file.openFrom.device': 'デバイス',
    'gui.mobile.drawer.file.openFrom.scratch': 'Scratch',
    'gui.mobile.drawer.file.save': 'ほぞん',
    'gui.mobile.drawer.file.saveAs': 'なまえをつけてほぞん...',
    'gui.mobile.drawer.edit.turboMode': 'ターボモード',
    'gui.mobile.drawer.classroom': 'クラス',
    'gui.mobile.drawer.mesh': 'メッシュ',
    'gui.mobile.drawer.settings.language': 'げんご',
    'gui.mobile.drawer.settings.ruby': 'ルビー',
    'gui.mobile.drawer.settings.ruby.v1': 'バージョン 1',
    'gui.mobile.drawer.settings.ruby.v2': 'バージョン 2',
    'gui.mobile.drawer.switchToDesktop': 'パソコンモードにきりかえる',
    'gui.menuBar.displayMode': 'ひょうじモード',
    'gui.displayMode.auto': 'じどう',
    'gui.displayMode.desktop': 'パソコンモード',
    'gui.displayMode.mobile': 'スマホモード',
    'gui.mobile.modeNotice.body': 'いまはスマホようのがめんです（パソコンとはひょうじがちがいます）。',
    'gui.mobile.modeNotice.dismiss': 'とじる',
    'gui.mobile.modeNotice.close': 'あんないをとじる',
    // 旧キー (互換のため残す)
    'gui.mobile.drawer.section.tools': 'ツール',
    'gui.mobile.drawer.section.rubyVersion': 'ルビー バージョン',
    'gui.mobile.drawer.section.language': 'げんご',
    'gui.mobile.drawer.close': 'メニューをとじる',
    'gui.mobile.drawer.reload': 'さいよみこみ',
    'gui.mobile.orientation.title': 'よこむきにしてください',
    'gui.mobile.orientation.body': 'スマホでは よこむきで つかってください。',
    'gui.mobile.orientation.iosNote':
        'iPhone のばあいは、コントロールセンターから「がめんのむきロック」を かいじょしてから よこにしてください。',
    'gui.mobile.orientation.dismiss': 'このまま つかう',
    'gui.imageViewer.label': 'がぞうビューア',
    'gui.imageViewer.viewport':
        '{name}。+ と - でおおきく・ちいさく、やじるしキーでいどう、0 でぜんたいをひょうじします。',
    'gui.imageViewer.zoomIn': 'おおきくする',
    'gui.imageViewer.zoomOut': 'ちいさくする',
    'gui.imageViewer.fit': 'ぜんたいをひょうじ',
    'gui.imageViewer.actualSize': '100%',
    'gui.imageViewer.previous': 'まえのがぞう',
    'gui.imageViewer.next': 'つぎのがぞう',
    // generative AI consultation (#1279)
    'gui.genaiConcierge.title': 'せいせいAI にそうだん',
    'gui.genaiConcierge.close': 'とじる',
    'gui.genaiConcierge.stepTrouble': 'こまりごと',
    'gui.genaiConcierge.stepCopy': 'コピーしてそうだん',
    'gui.genaiConcierge.stepPaste': 'こたえをブロックに',
    'gui.genaiConcierge.stepPasteCode': 'こたえをコードに',
    'gui.genaiConcierge.nudgeText': 'てがとまっているみたい。せいせいAI にそうだんしてみる？',
    'gui.genaiConcierge.nudgeOpen': 'そうだんする',
    'gui.genaiConcierge.nudgeLater': 'あとで',
    'gui.genaiConcierge.nudgeOff': 'きょうはださない',
    'gui.genaiConcierge.faceLabel': 'AI に そうだん',
    'gui.genaiConcierge.faceLabelShort': 'AI',
    'gui.genaiConcierge.troubleQuestion': 'どんなことでこまっている？',
    'gui.genaiConcierge.makePrompt': 'そうだんぶんをつくる',
    'gui.genaiConcierge.kind.notWorking': 'おもったとおりにうごかない',
    'gui.genaiConcierge.starter.notWorking': '〜してほしいのに、〜してしまう',
    'gui.genaiConcierge.kind.error': 'エラーがでる',
    'gui.genaiConcierge.starter.error': '〜をすると、〜というエラーがでる',
    'gui.genaiConcierge.kind.next': 'つぎになにをつくればいいかわからない',
    'gui.genaiConcierge.starter.next': '〜まではできた。つぎに〜したい',
    'gui.genaiConcierge.kind.how': 'ブロックのつかいかたがわからない',
    'gui.genaiConcierge.starter.how': '〜するには、どのブロックをつかえばいい？',
    'gui.genaiConcierge.kind.howCommand': 'めいれいのかきかたがわからない',
    'gui.genaiConcierge.starter.howCommand': '〜するには、どうかけばいい？',
    'gui.genaiConcierge.kind.moreFun': 'もっとおもしろくしたい',
    'gui.genaiConcierge.starter.moreFun': '〜を、もっと〜にしたい',
    'gui.genaiConcierge.serviceQuestion': 'がっこうでつかっているせいせいAI はどれ？',
    'gui.genaiConcierge.serviceUrlPlaceholder': 'ほかのせいせいAI の URL（https://…）',
    'gui.genaiConcierge.serviceUse': 'これにする',
    'gui.genaiConcierge.serviceChange': 'そうだんさきをかえる',
    'gui.genaiConcierge.copyOpen': 'コピーして {name} をひらく',
    'gui.genaiConcierge.partsLabel': '{count} こにわけたよ。1 つずつじゅんばんにはりつけておくってね。',
    'gui.genaiConcierge.copyPart': '{number} ばんめをコピー',
    'gui.genaiConcierge.charCount': '{count} もじ',
    'gui.genaiConcierge.split': 'ながすぎるといわれた・はれなかった',
    'gui.genaiConcierge.copied': 'コピーしました。せいせいAI のにゅうりょくらんにはりつけて（Ctrl+V）おくってね。',
    'gui.genaiConcierge.copiedGoBack':
        'コピーしました。せいせいAI のタブにもどって、にゅうりょくらんにはりつけて（Ctrl+V）おくってね。',
    'gui.genaiConcierge.copyOnly': 'コピーする',
    'gui.genaiConcierge.reopen': '{name} をもういちどひらく（タブをとじてしまったとき）',
    'gui.genaiConcierge.copyFailed': 'コピーできませんでした。したのぶんをぜんぶえらんで、Ctrl+C でコピーしてね。',
    'gui.genaiConcierge.back': 'もどる',
    'gui.genaiConcierge.toPaste': 'こたえがきたらつぎへ',
    'gui.genaiConcierge.copyReady': 'そうだんぶんができたよ。コピーして {name} におくろう',
    'gui.genaiConcierge.checkCopy': 'コピーして {name} をひらく',
    'gui.genaiConcierge.checkPaste': '{name} のにゅうりょくらんにはりつけておくる（Ctrl+V）',
    'gui.genaiConcierge.checkNext': 'こたえがきたら「つぎへ」',
    'gui.genaiConcierge.promptCount': 'そうだんぶん {count} もじ',
    'gui.genaiConcierge.promptShow': 'なかみをみる・なおす',
    'gui.genaiConcierge.promptHide': 'なかみをとじる',
    'gui.genaiConcierge.pasteQuestion': '{name} のこたえを、まるごとはりつけよう',
    'gui.genaiConcierge.convert': 'ブロックにできるかしらべる',
    'gui.genaiConcierge.convertCode': 'プログラムをたしかめる',
    'gui.genaiConcierge.answerShow': 'こたえをみる',
    'gui.genaiConcierge.answerHide': 'こたえをとじる',
    'gui.genaiConcierge.backTo': '「{step}」にもどる',
    'gui.genaiConcierge.checking': 'ブロックにできるかしらべています…',
    'gui.genaiConcierge.checkingCode': 'プログラムをたしかめています…',
    'gui.genaiConcierge.convertOk': 'ブロックにできます',
    'gui.genaiConcierge.convertNg': 'このままではブロックにできません',
    'gui.genaiConcierge.convertOkCode': 'もんだいはみつかりませんでした（このままうごかせます）',
    'gui.genaiConcierge.convertNgCode': 'このプログラムにはもんだいがあります',
    'gui.genaiConcierge.fixesTitle': 'スモウルビーがなおしたところ:',
    'gui.genaiConcierge.indexHintsTitle':
        'ちゅうい: そえじが 1 からはじまっているかもしれません。スモウルビーのにほんごでは、はいれつのそえじは 0 からはじまります。',
    'gui.genaiConcierge.indexHint':
        '{access} ははいれつのはんいがいになります（さいごのようそは {array}[{last}]）。もんだいぶんでそえじが 1 からはじまるときは、{fixed} のようにそえじを 1 ずらしてかくか、プログラムのはじめに「すべての配列の添字は 1 から始まる。」とかいてください（メニューの「そえじが 1 からはじまるもんだい」でかけます）。',
    'gui.genaiConcierge.lineOf': '{line} ぎょうめ',
    'gui.genaiConcierge.spriteLineOf': '「{sprite}」の {line} ぎょうめ',
    'gui.genaiConcierge.spriteOf': '「{sprite}」',
    'gui.genaiConcierge.noProgramRetry':
        'こたえにプログラムがないときは、もういちどおくってみよう。［もどる］でそうだんぶんをコピーしなおせます（おなじそうだんぶんでも、こたえがでることがあります）',
    'gui.genaiConcierge.problemNoProgram': 'はりつけたぶんにプログラムがみつかりませんでした',
    'gui.genaiConcierge.problemMissingSound': 'おと「{name}」はありません（つかえるおと: {names}）',
    'gui.genaiConcierge.problemMissingSoundNone': 'おと「{name}」はありません（このスプライトにはおとがありません）',
    'gui.genaiConcierge.problemMissingCostume': 'コスチューム「{name}」はありません（つかえるコスチューム: {names}）',
    'gui.genaiConcierge.problemMissingCostumeNone': 'コスチューム「{name}」はありません',
    'gui.genaiConcierge.problemOtherSprite':
        '「{sprite}」のプログラムまでなおしています。「{only}」のぶんだけにしてもらおう',
    'gui.genaiConcierge.problemClassDef': 'クラスのていぎ（{source}）はブロックにできません',
    'gui.genaiConcierge.problemRaw': '{count} かしょが、ふつうのブロックになりません',
    'gui.genaiConcierge.problemClassDefCode': 'クラスのていぎ（{source}）は、スモウルビーではつかえません',
    'gui.genaiConcierge.problemRawCode': '{count} かしょに、スモウルビーでつかえないかきかたがあります',
    'gui.genaiConcierge.rubyShow': 'Ruby をみる',
    'gui.genaiConcierge.rubyHide': 'Ruby をかくす',
    'gui.genaiConcierge.kind.wrongAnswer': 'こたえがあわない',
    'gui.genaiConcierge.starter.wrongAnswer': '〜になるはずなのに、〜とひょうじされる',
    'gui.genaiConcierge.kind.howWrite': 'どうかけばいいかわからない',
    'gui.genaiConcierge.starter.howWrite': '〜するには、どうかけばいい？',
    'gui.genaiConcierge.kind.howThink': 'もんだいのかんがえかたがわからない',
    'gui.genaiConcierge.starter.howThink': '〜をもとめるもんだいで、どうかんがえればいいかわからない',
    'gui.genaiConcierge.kind.examPractice': 'しけんにちかいもんだいでれんしゅうしたい',
    'gui.genaiConcierge.starter.examPractice': 'きょうつうテストの〜のようなもんだいでれんしゅうしたい',
    'gui.genaiConcierge.programShow': 'プログラムをみる',
    'gui.genaiConcierge.programHide': 'プログラムをかくす',
    'gui.genaiConcierge.reflectionLabel': 'どこがかわるのか、じぶんのことばで 1 ぎょうかこう（ひっす）',
    'gui.genaiConcierge.reflectionHint': 'あと {count} もじかくと、［このブロックをいれる］をおせます',
    'gui.genaiConcierge.reflectionHintCode': 'あと {count} もじかくと、［このコードにする］をおせます',
    'gui.genaiConcierge.applyReplaces': 'いれると、{names}のブロックがおきかわります。',
    'gui.genaiConcierge.apply': 'このブロックをいれる',
    'gui.genaiConcierge.self': 'じぶんでくむ',
    'gui.genaiConcierge.applyReplacesCode':
        'エディタの{names}のコードがおきかわります（Ctrl+Z でもとにもどせます）。',
    'gui.genaiConcierge.applyCode': 'このコードにする',
    'gui.genaiConcierge.selfCode': 'じぶんでかく',
    'gui.genaiConcierge.nextAnswerLabel':
        '［かきなおしのおねがいをコピー］して {name} におくろう。{name} がこたえなおしたら、あたらしいこたえをここにはりつけよう',
    'gui.genaiConcierge.nextAnswerPlaceholder': '{name} のあたらしいこたえを、ここにはりつけ（Ctrl+V）',
    'gui.genaiConcierge.copyRewrite': 'かきなおしのおねがいをコピー',
    'gui.genaiConcierge.takeover': 'ルビティーにまかせる',
    'gui.genaiConcierge.takeoverRunning':
        'ルビティー（AI）がプログラムをかきなおしています（{count} / {max} かいめ）。1〜2 ふんかかることがあります。',
    'gui.genaiConcierge.takeoverCancel': 'やめる',
    'gui.genaiConcierge.takeoverBy': 'ルビティー（AI）がつくったあんです。やりたいことになっているか、たしかめよう。',
    'gui.genaiConcierge.takeoverFailed':
        'ルビティーが {count} かいかきなおしても、ブロックにできませんでした。じぶんでくむか、もういちどそうだんしてみよう。',
    'gui.genaiConcierge.takeoverFailedCode':
        'ルビティーが {count} かいかきなおしても、もんだいがのこりました。じぶんでかくか、もういちどそうだんしてみよう。',
    'gui.genaiConcierge.takeoverErrorRate':
        'ルビティーをつかえるかいすうをこえました。{minutes} ふんほどまってから、もういちどためしてね。',
    'gui.genaiConcierge.takeoverErrorTooLong': 'さくひんがながすぎて、ルビティーにまかせられません。',
    'gui.genaiConcierge.takeoverErrorInput': 'ルビティーにおくれないことばが、さくひんにはいっていました。',
    'gui.genaiConcierge.takeoverError': 'ルビティーにつながりませんでした。すこしまってから、もういちどためしてね。',
    'gui.genaiConcierge.switchBefore': 'もとのプログラム',
    'gui.genaiConcierge.switchAfter': 'せいせいAI のあん',
    'gui.genaiConcierge.switchState':
        'いまは {side} がはいっています（{names}）。はたをおして、うごきをくらべてみよう。',
    'gui.genaiConcierge.switchKeep': 'きりかえても、それぞれでじぶんがかえたところはのこります。',
    'gui.genaiConcierge.memo': 'あなたのメモ: {text}',
    'gui.genaiConcierge.changesTitle': 'せいせいAI のあんでふえる・かわるブロック',
    'gui.genaiConcierge.changesNone': 'ふえる・かわるブロックはありません。',
    'gui.genaiConcierge.changesLegend':
        'ピンクのわくのブロックがふえたブロック、てんせんのわくがかわったブロックです。ぎょうをおすと、そのブロックへいどうします。',
    'gui.genaiConcierge.linesTitle': 'せいせいAI のあんでふえる・かわる・なくなるぎょう',
    'gui.genaiConcierge.linesCount': '{added} ぎょうふえる・{changed} ぎょうかわる・{removed} ぎょうなくなる',
    'gui.genaiConcierge.linesNone': 'ふえる・かわる・なくなるぎょうはありません。',
    'gui.genaiConcierge.linesDone': '{added} ぎょうふえた・{changed} ぎょうかわった',
    'gui.genaiConcierge.linesLegend':
        'ぎょうばんごうのよこにせんのあるぎょうがふえたぎょう、てんせんのあるぎょうがかわったぎょうです。なくなったぎょうにはしるしはありません。',
    'gui.genaiConcierge.changeAdded': '「{block}」がふえます',
    'gui.genaiConcierge.changeAddedIn': '「{script}」のなかに「{block}」がふえます',
    'gui.genaiConcierge.changeChanged': '「{before}」が「{block}」にかわります',
    'gui.genaiConcierge.changeRemoved': '「{block}」がなくなります',
    'gui.genaiConcierge.changesMore': 'ほかに {count} かしょ',
    'gui.genaiConcierge.again': 'もういちどそうだんする',
    'gui.genaiConcierge.finish': 'これでとじる',
    // Mesh status and history window (#1844)
    'gui.meshStatus.title': 'メッシュ',
    'gui.meshStatus.close': 'とじる',
    'gui.meshStatus.tabStatus': 'じょうたい',
    'gui.meshStatus.tabHistory': 'りれき',
    'gui.meshStatus.connectedWebSocket': 'つながっています（WebSocket）',
    'gui.meshStatus.connectedPolling': 'つながっています（ポーリング・さいだい 2 びょうおくれます）',
    'gui.meshStatus.notConnected': 'つながっていません',
    'gui.meshStatus.connect': 'つなぐ…',
    'gui.meshStatus.connection': 'せつぞく',
    'gui.meshStatus.group': 'グループ',
    'gui.meshStatus.people': 'つないでいるにんずう',
    'gui.meshStatus.peopleCount': '{count} にん',
    'gui.meshStatus.self': 'あなた',
    'gui.meshStatus.peer': 'あいて {number}',
    'gui.meshStatus.peerUnknown': 'あいて',
    'gui.meshStatus.seat': '{seat} ばん',
    'gui.meshStatus.seatSelf': '{seat} ばん（あなた）',
    'gui.meshStatus.lastData': 'さいごにとどいたじこく {time}',
    'gui.meshStatus.noVariables': 'へんすうはまだとどいていません',
    'gui.meshStatus.noHistory': 'まだメッセージはありません',
    'gui.meshStatus.sent': 'おくった',
    'gui.meshStatus.received': 'うけとった',
    'gui.meshStatus.showMore': 'もっとみる（50 けんまで）',
    'gui.meshStatus.showLess': 'たたむ',
    'gui.meshStatus.noValue': '（あたいなし）',
    'gui.meshStatus.tabPractice': 'れんしゅうあいて',
    'gui.meshStatus.practicing': 'つながっていません（れんしゅうあいてとれんしゅうちゅう）',
    'gui.meshStatus.practicePeer': 'あいて（れんしゅうあいて）',
    'gui.meshPractice.use': 'れんしゅうあいてをつかう',
    'gui.meshPractice.note':
        'メッシュにつないでいないときだけうごきます。サーバーにはなにもおくりません。せっていはさくひんではなく、このブラウザにおぼえます。',
    'gui.meshPractice.paused': 'メッシュにつないでいるあいだ、れんしゅうあいてはやすみます。',
    'gui.meshPractice.sendTitle': 'メッセージをおくる',
    'gui.meshPractice.valuePlaceholder': 'あたい（なくてもよい）',
    'gui.meshPractice.send': 'おくる',
    'gui.meshPractice.sendLabel': '{name} をおくる',
    'gui.meshPractice.noMessages': 'さくひんにメッセージがまだありません。',
    'gui.meshPractice.variablesTitle': 'あいてのへんすう',
    'gui.meshPractice.set': 'いれる',
    'gui.meshPractice.setLabel': '{name} にあたいをいれる',
    'gui.meshPractice.notSet': 'まだあたいなし',
    'gui.meshPractice.remove': '{name} をけす',
    'gui.meshPractice.newVariable': 'あたらしいへんすうのなまえ',
    'gui.meshPractice.addVariable': 'つくる',
    'gui.meshPractice.createdHint': 'ここでつくったへんすうは「センサーのあたい」のブロックでえらべます。',
    'gui.meshPractice.repliesTitle': 'じどうのへんじ',
    'gui.meshPractice.reply': '{on} をうけとったら {send} をおくりかえす',
    'gui.meshPractice.replyWithValue': '{on} をうけとったら {send}（あたい {value}）をおくりかえす',
    'gui.meshPractice.replyOn': 'うけとったら',
    'gui.meshPractice.replySend': 'おくりかえす',
    'gui.meshPractice.addReply': 'たす',
    'gui.meshPractice.noReplies': 'じどうのへんじはまだありません。',
    'gui.meshStatus.buttonPracticing': 'メッシュのじょうたいとりれき（れんしゅうあいてとれんしゅうちゅう）',
    'gui.meshStatus.practiceBadge': 'れんしゅう',
    'gui.meshStatus.practicingShort': 'れんしゅうちゅう',
    'gui.meshPractice.blocked': 'レッスンのれんしゅうあいてがうごいているので、このれんしゅうあいてはやすみます。',
    'gui.meshPractice.activeLabel': 'れんしゅうちゅう',
    'gui.smalrubyConsole.title': 'コンソール',
    'gui.smalrubyConsole.clear': 'けす',
    'gui.smalrubyConsole.close': 'ステージにもどる',
    'gui.smalrubyConsole.inputLabel': 'こたえをにゅうりょくして Enter キーをおす',
    'gui.smalrubyConsole.empty': 'プログラムがひょうじしたものが、ここにでます。',
    'gui.smalrubyConsole.showButton': 'コンソールをだす',
    'gui.smalrubyConsole.hideButton': 'コンソールをかくす',
    'gui.smalrubyConsole.warning': 'ちゅうい',
    'gui.smalrubyConsole.warningCount': '（{count} かい）',
    'gui.smalrubyConsole.goToLine': '{label} のぎょうへ うつる',
    'gui.dnclRuntimeWarning.indexOutOfRange':
        '{expression}: そえじ {index} は はんいの そとです。{kind, select, string {{name} は {length} もじなので、} other {{name} は ようそが {length} こなので、}}{empty, select, yes {つかえる そえじは ありません。} other {そえじは {first} から {last} までです。}}{stopped, select, yes {ここで とめました。} other {{operation, select, read {{kind, select, string {からの もじ} other {からの あたい}}として つづけます。} other {なにも せずに つづけます。}}}}',
    'gui.dnclRuntimeWarning.indexNotInteger':
        '{expression}: そえじ {index} は {reason, select, notNumber {かずでは ありません。} other {せいすうでは ありません。}}{stopped, select, yes {ここで とめました。} other {{reason, select, notNumber {0 として よみ、} other {しょうすうてんより したを きりすてて、}}そえじ {used} として つづけます。}}',
    'gui.dnclRuntimeWarning.listLimit':
        '{expression}: はいれつの ようそは {limit} こまでです。{name} は もう {length} こ{stopped, select, yes {です。ここで とめました。} other {なので、{result, select, add {ついか せずに つづけます。} item {そうにゅう せずに つづけます。} other {そうにゅうして、さいごの ようそを けして つづけます。}}}}',
    'gui.dnclRuntimeWarning.divisionByZero':
        '{expression}: {operation, select, mod {0 で わった あまりは もとめられません。} other {0 で わる ことは できません。}}{stopped, select, yes {ここで とめました。} other {けっかを {result} として つづけます。}}',
    'gui.dnclRuntimeWarning.textInCalculation':
        '{expression}: {count, select, two {{first} と {second} は} other {{first} は}} かずでは ありません。{stopped, select, yes {ここで とめました。} other {0 として けいさんして つづけます。}}',
    'gui.dnclRuntimeWarning.textToInteger':
        '{expression}: {source, select, input {にゅうりょく された {value} は せいすうとして よめません。} other {{value} は かずでは ありません。}}{stopped, select, yes {ここで とめました。} other {0 として つづけます。}}',
    'gui.dnclRuntimeWarning.sqrtOfNegative':
        '{expression}: ふの かず {value} の へいほうこんは もとめられません。{stopped, select, yes {ここで とめました。} other {{result} として つづけます。}}',
    'gui.dnclRuntimeWarning.randomBelowOne':
        '{expression}: 乱数(n) の n は 1 いじょうの せいすうに します。n が {n} なので、{stopped, select, yes {ここで とめました。} other {{range, select, pair {-1 か 0 の どちらか} integer {{to} から 0 までの どれかの せいすう} upper {0 から {to} までの しょうすう} other {{to} から 0 までの しょうすう}}に して つづけます。}}',
    'gui.dnclRuntimeWarning.cloneLimit':
        'クローンは {limit} こまでです。もう {limit} こ あるので、{stopped, select, yes {ここで とめました。} other {クローンを つくらずに つづけます。}}',
    'gui.dnclRuntimeWarning.nameNotFound':
        '{kind, select, message {メッセージ {name} を うけとる スクリプトが ありません。} costume {コスチューム {name} は ありません。} backdrop {はいけい {name} は ありません。} sound {おと {name} は ありません。} other {スプライト {name} は ありません。}}{stopped, select, yes {ここで とめました。} other {{result, select, none {なにも せずに つづけます。} other {{value} として つづけます。}}}}',
    'gui.dnclRuntimeWarning.aString': 'もじれつ',
    'gui.rubyRuntimeWarning.indexOutOfRange':
        '{expression}: そえじ {index} は はんいの そとです。{kind, select, string {{name} は {length} もじなので、} other {{name} は ようそが {length} こなので、}}{empty, select, yes {つかえる そえじは ありません。} other {そえじは {first} から {last} までです。}}{stopped, select, yes {ここで とめました。} other {{operation, select, read {{kind, select, string {からの もじ} other {からの あたい}}として つづけます。} other {なにも せずに つづけます。}}}}',
    'gui.rubyRuntimeWarning.indexNotInteger':
        '{expression}: そえじ {index} は {stopped, select, yes {{reason, select, notNumber {かずでは ありません。} other {せいすうでは ありません。}}ここで とめました。} other {{reason, select, notNumber {かずでは ありません。0 として よみ、} other {せいすうでは ありません。しょうすうてんより したを きりすてて、}}そえじ {used} として つづけます。}}',
    'gui.rubyRuntimeWarning.listLimit':
        '{expression}: はいれつの ようそは {limit} こまでです。{name} は もう {length} こなので、{stopped, select, yes {ここで とめました。} other {{result, select, add {ついか せずに つづけます。} item {そうにゅう せずに つづけます。} other {そうにゅうして、さいごの ようそを けして つづけます。}}}}',
    'gui.rubyRuntimeWarning.divisionByZero':
        '{expression}: {decimal, select, yes {{operation, select, mod {0 で わった あまりは {result} です。} other {0 で わったので、けっかは {result} です。}}{stopped, select, yes {ここで とめました。} other {}}} other {{operation, select, mod {0 で わった あまりは もとめられません。} other {0 で わる ことは できません。}}{stopped, select, yes {ここで とめました。} other {けっかを {result} として つづけます。}}}}',
    'gui.rubyRuntimeWarning.textInCalculation':
        '{expression}: {count, select, two {{first} と {second} は} other {{first} は}} かずでは ありません。{stopped, select, yes {ここで とめました。} other {0 として けいさんして つづけます。}}',
    'gui.rubyRuntimeWarning.textToInteger':
        '{expression}: {source, select, input {にゅうりょく された {value} は せいすうとして よめません。} other {{value} は かずでは ありません。}}{stopped, select, yes {ここで とめました。} other {0 として つづけます。}}',
    'gui.rubyRuntimeWarning.sqrtOfNegative':
        '{expression}: ふの かず {value} の へいほうこんは もとめられません。{stopped, select, yes {ここで とめました。} other {{result} として つづけます。}}',
    'gui.rubyRuntimeWarning.randomBelowOne':
        '{expression}: スモウルビーでは rand(n) の n は 1 いじょうの せいすうに します。n が {n} なので、{stopped, select, yes {ここで とめました。} other {{range, select, pair {-1 か 0 の どちらか} integer {{to} から 0 までの どれかの せいすう} upper {0 から {to} までの しょうすう} other {{to} から 0 までの しょうすう}}に して つづけます。}}',
    'gui.rubyRuntimeWarning.cloneLimit':
        '{expression}: クローンは {limit} こまでです。もう {limit} こ あるので、{stopped, select, yes {ここで とめました。} other {クローンを つくらずに つづけます。}}',
    'gui.rubyRuntimeWarning.nameNotFound':
        '{expression}: {kind, select, message {メッセージ {name} を うけとる スクリプトが ありません。} costume {コスチューム {name} は ありません。} backdrop {はいけい {name} は ありません。} sound {おと {name} は ありません。} other {スプライト {name} は ありません。}}{stopped, select, yes {ここで とめました。} other {{result, select, none {なにも せずに つづけます。} other {{value} として つづけます。}}}}',
    'gui.rubyRuntimeWarning.hashKeyNotFound':
        '{expression}: {name} に {key} の キーは ありません。{stopped, select, yes {ここで とめました。} other {からの あたいとして つづけます。}}',
    'gui.rubyRuntimeWarning.notAHash':
        '{expression}: {name} には ハッシュが はいって いません（{name} = {example} のように いれます）。{stopped, select, yes {ここで とめました。} other {からの あたいとして つづけます。}}',
    'gui.rubyRuntimeWarning.hashLimit':
        '{expression}: ハッシュの キーは {limit} こまでです。{name} は もう {length} こなので、{stopped, select, yes {ここで とめました。} other {{key} を たさずに つづけます。}}',
    'gui.rubyRuntimeWarning.withNote': '{warning}{note}',
    'gui.rubyRuntimeWarnings.title': 'じっこうじの けいこく',
    'gui.rubyRuntimeWarnings.none': 'けいこくは ありません',
    'gui.rubyRuntimeWarnings.line': '{line} ぎょう',
    'gui.rubyRuntimeWarnings.stage': 'ステージ',
    'gui.rubyRuntimeWarnings.goTo': '{sprite} の {line} ぎょうへ うつる',
    'gui.rubyRuntimeWarnings.showValues': 'そのときの あたい',
    'gui.rubyRuntimeWarnings.hideValues': 'あたいを かくす',
    'gui.rubyRuntimeWarnings.callers': 'よびだしもと（うえが うちがわ）',
    'gui.rubyRuntimeWarnings.listLength': '{value}（{count} こ）',
    'gui.rubyRuntimeWarnings.callerAt': '{code}　{line} ぎょう',
    'gui.rubyRuntimeWarnings.callersOmitted': '… ほかに {count} かいの よびだし',
    'gui.rubyRuntimeWarnings.badge': 'じっこうじの けいこく {count} かい',
    'gui.rubyRuntimeWarning.aString': 'もじれつ',
    'gui.rubyRuntimeWarning.rubyNegativeIndex':
        'Ruby では ふの そえじは うしろから かぞえます（{example} は さいごの {kind, select, string {もじ} other {ようそ}}）が、スモウルビーでは うしろから かぞえません。',
    'gui.rubyRuntimeWarning.rubyNil': 'Ruby では nil に なります。',
    'gui.rubyRuntimeWarning.rubyGrow': 'Ruby では、あいだを nil で うめて はいれつを ひろげます。',
    'gui.rubyRuntimeWarning.rubyIndexTypeError': 'Ruby では TypeError で とまります。',
    'gui.rubyRuntimeWarning.rubyIndexError': 'Ruby では IndexError で とまります。',
    'gui.rubyRuntimeWarning.rubyIndexTruncate':
        'Ruby では しょうすうの そえじは 0 の ほうへ きりすてるので、{name}[{index}] に なります。',
    'gui.rubyRuntimeWarning.rubyNoLimit': 'Ruby の はいれつには、この じょうげんは ありません。',
    'gui.rubyRuntimeWarning.rubyNotAHash':
        'Ruby では、ハッシュで ない あたい（はいれつ・かず・nil など）に キーを つかうと、TypeError か NoMethodError で とまります。',
    'gui.rubyRuntimeWarning.rubyStringKey':
        'Ruby では、もじれつに もじれつの キーを つかうと、その もじが はいって いれば その もじに、なければ nil に なります。',
    'gui.rubyRuntimeWarning.rubyHashNoLimit': 'Ruby の ハッシュには、この じょうげんは ありません。',
    'gui.rubyRuntimeWarning.rubyZeroDivisionError':
        'Ruby では、せいすうを 0 で {operation, select, mod {わった あまり（%）} other {わる（/）}}と ZeroDivisionError で とまります。',
    'gui.rubyRuntimeWarning.rubyDecimalDivision':
        'Ruby でも、しょうすうが はいって いれば、0 で {operation, select, mod {わった あまり（%）は} other {わる（/）と}} {result} に なります。',
    'gui.rubyRuntimeWarning.rubyTextNotNumber':
        'Ruby では もじれつを かずとして よみません。.to_i や .to_f で かずに してから けいさんします。',
    'gui.rubyRuntimeWarning.rubyTextNoMethodError':
        'Ruby では もじれつに {method} は なく、NoMethodError で とまります。けいさんする ときは .to_i や .to_f で かずに します。',
    'gui.rubyRuntimeWarning.rubyTextResult':
        'Ruby では もじれつの {operation, select, multiply {* は もじれつを くりかえすので、{ruby} に なります。} mod {% は もじれつに あたいを {known, select, yes {はめこむので、{ruby} に なります。} other {はめこみます。}}} other {+ は もじれつを つなぐので、{ruby} に なります。}}けいさんする ときは .to_i や .to_f で かずに します。',
    'gui.rubyRuntimeWarning.rubyTextRepeatError':
        'Ruby では もじれつを {count} かい くりかえせず、{exception} で とまります。けいさんする ときは .to_i や .to_f で かずに します。',
    'gui.rubyRuntimeWarning.rubyToI': 'Ruby では せんとうの すうじを よんで {ruby} に なります。',
    'gui.rubyRuntimeWarning.rubyNoMethodError':
        'Ruby では もじれつに {method} は なく、NoMethodError で とまります。',
    'gui.rubyRuntimeWarning.rubyBooleanNoMethodError':
        'Ruby では {value} に {method} は なく、NoMethodError で とまります。',
    'gui.rubyRuntimeWarning.rubyBooleanTypeError': 'Ruby では かずを {value} で われず、TypeError で とまります。',
    'gui.rubyRuntimeWarning.rubyDomainError': 'Ruby では Math::DomainError で とまります。',
    'gui.rubyRuntimeWarning.rubyRandom':
        'Ruby では rand({n}) は {kind, select, decimal {0 いじょう 1 みまんの しょうすうに なります。} zero {0 に なります。} pair {0 か 1 の せいすうに なります。} other {0 から {to} までの せいすうに なります。}}',
    'gui.rubyRuntimeWarning.stoppedRubyGoesOn':
        'とめたのは ルビーの タブで じっこうしたからで、Ruby では ここで とまりません。',
    'gui.rubyRuntimeWarning.stoppedIndexError':
        'IndexError は、Ruby の fetch で はんいの そとを さしたときの れいがいです。',
    'gui.rubyRuntimeWarning.stoppedKeyError': 'KeyError は、Ruby の fetch で ない キーを さしたときの れいがいです。',
    'gui.japaneseRightColumn.program': '{name} のプログラム',
    'gui.japaneseRightColumn.stage': 'ステージ',
    'gui.japaneseRightColumn.showTargets': 'スプライトとはいけいをみる',
    'gui.japaneseRightColumn.hideTargets': 'スプライトとはいけいをかくす',
    'gui.meshStatus.button': 'メッシュのじょうたいとりれき',
    'gui.menuBar.meshV2Status': 'じょうたいとりれきをみる',
    'gui.connection.meshV2.openStatus': 'じょうたいとりれき',
    'gui.mobile.drawer.meshStatus': 'メッシュのじょうたいとりれき',
    'gui.rubyToolbar.commandList': 'めいれいいちらん',
    'gui.rubyToolbar.commandListTitle': 'エディタのひだりにめいれいのいちらんをだす',
    'gui.rubyToolbar.step': '1ぎょうずつ',
    'gui.rubyToolbar.stepTitle': '1ぎょうだけすすめてとめる',
    'gui.rubyToolbar.continueRun': 'つづける',
    'gui.rubyToolbar.continueRunTitle': 'とめたところからつづける',
    'gui.rubyRuntimeStop.where': '（{stage, select, yes {ステージ} other {{sprite}}}・{line} ぎょう）',
    'gui.commandList.title': 'めいれいいちらん',
    'gui.commandList.search': 'めいれいをさがす（れい: くりかえす、ひょうじ）',
    'gui.commandList.empty': 'あうめいれいがありません。ほかのことばでさがしてください。',
    'gui.commandList.statement': 'ぶん',
    'gui.commandList.value': 'あたい',
    'gui.commandList.category.control': 'せいぎょ',
    'gui.commandList.category.operators': 'えんざん',
    'gui.commandList.category.variables': 'へんすう',
    'gui.commandList.category.lists': 'はいれつ',
    'gui.commandList.category.functions': 'かんすう',
    'gui.commandList.category.console': 'ひょうじとにゅうりょく',
    'gui.commandList.category.motion': 'うごき',
    'gui.commandList.category.looks': 'みため',
    'gui.commandList.category.sound': 'おと',
    'gui.commandList.category.events': 'イベント',
    'gui.commandList.category.sensing': 'しらべる',
    'gui.commandList.lessonNote': 'このチャレンジでつかうめいれいだけをだしています。',
    'gui.commandList.category.koshien': 'スモウルビーこうしえん',
    'gui.classroom.stepBand.chooseAssignment': '③ かだいを えらぶ',
    'gui.classroom.classAssignments.status.todo': 'まだ',
    'gui.classroom.classAssignments.status.inProgress': 'とりくみちゅう',
    'gui.classroom.classAssignments.status.submitted': 'ていしゅつずみ',
    'gui.classroom.classAssignments.status.returned': 'へんきゃく',
    'gui.classroom.classAssignments.noTopic': 'トピックなし',
    'gui.classroom.classAssignments.confirm.title': '「{name}」へ うつりますか？',
    'gui.classroom.classAssignments.confirm.body':
        '「{name}」の さくひんは まだ ていしゅつしていません。うつると、いまの さくひんは とじます。',
    'gui.classroom.classAssignments.confirm.bodySubmitted':
        '「{name}」の さくひんは、ていしゅつしたあとに かえたところを まだ ていしゅつしていません。うつると、いまの さくひんは とじます。',
    'gui.classroom.classAssignments.confirm.bodyExpired':
        '「{name}」は ほぞんきげんが すぎたので、ていしゅつできません。さくひんを のこしたいときは、うつるまえに［ファイル］→［コンピューターにほぞんする］で ほぞんしてください。うつると、いまの さくひんは とじます。',
    'gui.classroom.classAssignments.confirm.bodyExpiredMobile':
        '「{name}」は ほぞんきげんが すぎたので、ていしゅつできません。さくひんを のこしたいときは、うつるまえに［ファイル］→［なまえをつけてほぞん...］で ほぞんしてください。うつると、いまの さくひんは とじます。',
    'gui.classroom.classAssignments.confirm.move': 'うつる',
    'gui.classroom.classAssignments.currentExpired':
        'いまの かだい「{name}」は ほぞんきげんが すぎました。ほかの かだいを えらんでください。',
    'gui.classroom.classAssignments.currentExpiredNoName':
        'いまの かだいは ほぞんきげんが すぎました。ほかの かだいを えらんでください。',
    'gui.classroom.classAssignments.confirm.cancel': 'やめる',
    'gui.classroom.classAssignments.confirm.withoutSubmit': 'ていしゅつしないで うつる',
    'gui.classroom.classAssignments.confirm.submitThenSwitch': 'ていしゅつしてから うつる',
    'gui.classroom.classAssignments.seat': 'しゅっせきばんごう{seat}',
    'gui.classroom.classAssignments.kickPending':
        '「{name}」の しゅっせきばんごう{seat}の せきを、せんせいが よういしています。まつあいだも、いまの かだいを つづけられます。',
    'gui.classroom.classAssignments.todayPinned': 'せんせいが きめた きょうの かだい',
    'gui.classroom.classAssignments.today': 'きょうの かだい',
    'gui.classroom.classAssignments.todayCurrent': 'いま とりくんでいます',
    'gui.classroom.classAssignments.todayOpen': 'この かだいに とりくむ',
    'gui.classroom.classAssignments.legend': 'じぶんの じょうたい:',
    'gui.classroom.classAssignments.legendPin': '📌 = せんせいが きめた きょうの かだい',
    'gui.classroom.classAssignments.back': 'もどる',
    'gui.classroom.classAssignments.lessonDate': 'じゅぎょうび {date}',
    'gui.classroom.classAssignments.lessonDateUndecided': 'じゅぎょうび みてい',
    'gui.classroom.classAssignments.past': 'これまでの かだい（{count}）',
    'gui.classroom.classAssignments.later': 'これからの かだい（{count}）',
    'gui.classroom.classAssignments.noSeat':
        'この かだいには しゅっせきばんごう{seat}の せきが ありません。せんせいに つたえてください。',
    'gui.classroom.classAssignments.kickPendingCall':
        'てをあげて、せんせいを よんでください。「{name}」の しゅっせきばんごう{seat}の せきを まっています。',
    'gui.classroom.classAssignments.kickStop': 'まつのを やめる',
    'gui.classroom.classAssignments.kickRejected':
        'せんせいが、しゅっせきばんごう{seat}の せきを よういしませんでした。せんせいに こえを かけてください。',
    'gui.classroom.classAssignments.open': 'かだいの いちらん',
    'gui.classroom.stream.today': 'きょうの かだい',
    'gui.classroom.stream.kindNew': 'あたらしい かだい',
    'gui.classroom.stream.kindContinue': 'ぜんかいの つづき',
    'gui.classroom.stream.start': 'はじめる',
    'gui.classroom.stream.previous': 'ぜんかい',
    'gui.classroom.stream.previousWithDate': 'ぜんかい {date}',
    'gui.classroom.stream.current': 'いまの かだい',
    'gui.classroom.stream.currentWithDate': 'いまの かだい {date}',
    'gui.classroom.stream.continueLesson': 'レッスンを つづける',
    'gui.classroom.stream.submitPrevious': 'ぜんかいの さくひんを だす',
    'gui.classroom.stream.continueAsIs': 'このまま つづける',
    'gui.classroom.stream.submitCurrent': 'この さくひんを だす',
    'gui.commandList.category.music': 'おんがく',
    'gui.commandList.category.pen': 'ペン',
    'gui.dnclPasteReport.heading': 'はりつけたプログラムを、うまくよめませんでした。',
    'gui.dnclPasteReport.text':
        'このれいを、スモウルビーをよくするためにほうこくしてもいいですか？おくるまえになかみをみられます。',
    'gui.dnclPasteReport.yes': 'はい、なかみをみる',
    'gui.dnclPasteReport.no': 'いいえ',
    'gui.dnclPasteReport.link': 'このはりつけをスモウルビーにほうこくする',
    'gui.dnclPasteReport.descriptionIntro': 'にほんごタブにはりつけたプログラムをよめませんでした。',
    'gui.dnclPasteReport.descriptionPasted': 'はりつけたもじ',
    'gui.dnclPasteReport.descriptionErrors': 'あやまり',
    'gui.dnclPasteReport.descriptionSettings': 'にほんごモードのせってい',
    'gui.dnclPasteReport.descriptionBrowser': 'ブラウザ',
    'gui.dnclPasteReport.descriptionOmitted': '（いかりゃく）',
    'gui.dnclPasteReport.descriptionLine': '{line} ぎょうめ',
    'gui.dnclPasteReport.patternExample': 'れいじのやくそく',
    'gui.dnclPasteReport.patternIndexFromOne': 'はいれつのそえじは 1 から',
    'gui.dnclPasteReport.patternOther': 'そのほかのやくそく',
    'gui.dnclPasteReport.autoCorrectOn': 'じどうちかん：オン',
    'gui.dnclPasteReport.autoCorrectOff': 'じどうちかん：オフ',
};
