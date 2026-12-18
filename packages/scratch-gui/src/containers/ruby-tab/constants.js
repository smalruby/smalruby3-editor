// === Smalruby: This file is Smalruby-specific (Ruby tab constants) ===

const FONT_SIZES = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48];
const DEFAULT_FONT_SIZE = 16;
const FURIGANA_ENABLED_KEY = 'smalruby:furiganaEnabled';
const AUTO_CORRECT_ENABLED_KEY = 'smalruby:autoCorrectEnabled';
const AUTO_CORRECT_SETTINGS_KEY = 'smalruby:autoCorrectSettings';
// Whether the switch 違反で停止 of the Ruby tab is on (Issue #2918). Off when it is not stored.
const RUBY_STOP_ON_VIOLATION_KEY = 'smalruby:rubyStopOnViolation';
const DNCL_MODE_KEY = 'smalruby:dnclMode';
// Monaco marker owner for the DNCL array index warnings (Issue #1357).
const DNCL_INDEX_HINT_OWNER = 'smalruby-dncl-index';
// Monaco marker owner for the code that cannot be written in DNCL, such as the
// post-test loop (Issue #1626).
const DNCL_UNSUPPORTED_OWNER = 'smalruby-dncl-unsupported';
// Monaco marker owner for the warnings on a `//` that looks like a comment
// (Issue #1711).
const DNCL_SLASH_COMMENT_OWNER = 'smalruby-dncl-slash-comment';
// Monaco marker owner for the warnings on `-` / `*` / `/` with a string
// (Issue #1465).
const DNCL_STRING_ARITHMETIC_OWNER = 'smalruby-dncl-string-arithmetic';
// Monaco marker owner for the Japanese that makes Ruby with no blocks, checked
// while the student writes in the Japanese tab (Issue #2547).
const DNCL_BLOCKS_OWNER = 'smalruby-dncl-blocks';
// Monaco marker owner for the warnings of a run of the Japanese program, such as an
// index out of range (Issue #2782).
const DNCL_RUNTIME_WARNING_OWNER = 'smalruby-dncl-runtime-warning';
// Monaco marker owner for the warnings of a run of the Ruby tab (Issue #2915).
const RUBY_RUNTIME_WARNING_OWNER = 'smalruby-ruby-runtime-warning';
// Monaco marker owner for the reads of a variable that is never assigned, checked while the
// student writes in the Ruby tab (Issue #2917).
const RUBY_UNASSIGNED_VARIABLE_OWNER = 'smalruby-ruby-unassigned-variable';
// The pale paper color of the Japanese tab's editor. The same value as the design token
// $color-japanese-paper (src/css/smalruby-tokens.css): Monaco takes its theme colors in JS.
const JAPANESE_PAPER_COLOR = '#fbf7ec';
// What the VM emits when the green flag did not start the program, because the Ruby could not be
// converted to blocks: the Ruby tab forgets the warnings of the last run (Issue #4049).
const GREEN_FLAG_NOT_STARTED = 'SMALRUBY_GREEN_FLAG_NOT_STARTED';

export {
    FONT_SIZES,
    DEFAULT_FONT_SIZE,
    FURIGANA_ENABLED_KEY,
    AUTO_CORRECT_ENABLED_KEY,
    RUBY_STOP_ON_VIOLATION_KEY,
    AUTO_CORRECT_SETTINGS_KEY,
    DNCL_MODE_KEY,
    DNCL_INDEX_HINT_OWNER,
    DNCL_UNSUPPORTED_OWNER,
    DNCL_SLASH_COMMENT_OWNER,
    DNCL_STRING_ARITHMETIC_OWNER,
    DNCL_BLOCKS_OWNER,
    DNCL_RUNTIME_WARNING_OWNER,
    RUBY_RUNTIME_WARNING_OWNER,
    RUBY_UNASSIGNED_VARIABLE_OWNER,
    JAPANESE_PAPER_COLOR,
    GREEN_FLAG_NOT_STARTED,
};
