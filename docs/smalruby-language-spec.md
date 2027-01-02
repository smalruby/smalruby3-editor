# Smalruby Language Specification

This document defines the Ruby syntax and methods supported by Smalruby.
Based on `packages/scratch-gui/src/lib/ruby-to-blocks-converter/` (Ruby → Blocks) and `packages/scratch-gui/src/lib/ruby-generator/` (Blocks → Ruby).

- Japanese version: [smalruby-language-spec.ja.md](./smalruby-language-spec.ja.md)
- Extension methods: [smalruby-language-spec-extensions.md](./smalruby-language-spec-extensions.md)
- Version 1 API differences: [smalruby-language-spec-v1-diff.md](./smalruby-language-spec-v1-diff.md)

> **Note**: This document describes the **Version 2** API. For Version 1 differences, see the [v1 diff](./smalruby-language-spec-v1-diff.md).

## 1. Overview

Smalruby is a Ruby subset with methods corresponding to MIT Scratch 3.0 visual programming blocks. Ruby code is converted to Scratch blocks for execution, so only supported methods and syntax can be used.

### Key Differences from Standard Ruby

- Class definitions are limited (only for sprite configuration)
- **`module` and `include` ARE supported** — use to share `def` methods across sprites
- Loops use `loop do...end`, `N.times do...end`, `while...end`, `until...end`, and `each do |x|...end` on a variable that holds an array or a hash (no `for`)
- Variables: instance (`@score`), global (`$score`), local (`score`)
- String interpolation (`"#{x}:#{y}"`) becomes the "join" blocks (see "String interpolation and split")
- `require`, exception handling (`begin/rescue`) are NOT supported
- `puts`/`print`/`p` become the "say (value) for 1 second" block (in a project with the console extension, `puts` / `gets` are the output and input of the console)
- Compound assignment operators `+=`, `-=`, `*=`, `/=`, `%=` ARE supported
- Recursion (a method that calls itself) has limits (see "Return Values")

### Differences from Ruby (Caution)

"Key Differences from Standard Ruby" above lists syntax that cannot be written. This section lists code that **can be written but gives a different result from Ruby**. The code is converted to blocks, and the value comes from the Scratch block's calculation.

| Code | Smalruby | Ruby | Why |
|---|---|---|---|
| `/` between integers | `7 / 2` → `3.5`, `-7 / 2` → `-3.5` | `3`, `-4` (integer division) | It becomes the "( ) / ( )" block, which is ordinary division. For the integer quotient, write `(7 / 2).to_i` |
| `.to_i` on a negative number | `(-3.5).to_i` → `-4`, `(-7 / 2.0).to_i` → `-4` | `-3`, `-3` (truncates toward zero) | It becomes the "floor" block, which goes to the smaller integer |
| `.to_i` on a string with non-number characters | `"12abc".to_i` → `0` | `12` (reads the leading digits) | A string that cannot be read as a whole number becomes 0 |
| `.round` on a negative half | `(-2.5).round` → `-2` | `-3` (away from zero) | The "round" block rounds halves up (`2.5.round` is `3`, the same as Ruby) |
| `Math.sin` / `Math.cos` / `Math.tan` and `Math.asin` / `Math.acos` / `Math.atan` | Angles in degrees (`Math.sin(90)` → `1`, `Math.atan(1)` → `45`) | Radians (`Math.sin(90)` → `0.893...`, `Math.atan(1)` → `0.785...`) | The Scratch "sin" and other blocks calculate in degrees |
| `==` / `<` / `>` between strings | `"a" == "A"` → `true`, `"10" < "9"` → `false` | `false`, `true` | The "=", "<" and ">" blocks ignore upper/lower case and compare strings that read as numbers as numbers (`"1" == 1` is also `true`) |
| `/` by zero | `1 / 0` → `Infinity` | An error (`ZeroDivisionError`) | The "( ) / ( )" block does not raise an error |
| `%` by zero | `7 % 0` → `NaN` | An error (`ZeroDivisionError`) | The "( ) mod ( )" block does not raise an error |
| Calculating with a string that is not a number | `"abc" - 1` → `-1`, `"abc" * 2` → `0` (the string is read as 0) | An error (`NoMethodError`), `"abcabc"` | The "+", "-", "*", "/" and "mod" blocks read a value that is not a number as 0 |
| `Math.sqrt` of a negative number | `Math.sqrt(-4)` → `NaN` | An error (`Math::DomainError`) | The "sqrt" block does not raise an error |
| `rand(n)` with n below 1 (n is a variable or an expression) | `rand(@n)` with `@n` of 0 → `-1` or `0` | `rand(0)` is a float from 0 up to 1, `rand(-5)` is 0 to 4 | It becomes the "pick random (0) to (n - 1)" block |
| Reading with an index out of range (strings and arrays) | `"abc"[5]` → `""`, `[1, 2][5]` → `""` (an empty value) | `nil` | The "letter ( ) of ( )" and "item ( ) of (list)" blocks give an empty value out of range |
| A negative index | `"abc"[-1]` → `""`, `a[-1]` → `""` (an empty value) | `"c"`, the last item (counted from the end) | The Scratch blocks do not count from the end |
| An index that is not an integer | `a[1.5]` is `a[1]`, `a[-0.5]` → `""` (rounded down) | `a[1]`, `a[0]` (rounded toward zero) | The blocks with an index round it down |
| The most items of an array | Up to 200000. `push` on a full array does nothing, and `insert` removes the last item to make room | No limit | A Scratch list has up to 200000 items |
| Replacing, deleting or inserting with an index out of range | `a[5] = 1`, `a.delete_at(5)` and `a.insert(5, 1)` do nothing | Replacing and inserting grow the array, filling the gap with `nil` | The "replace", "delete" and "insert" blocks do nothing out of range |

`%` gives the same value as Ruby, even with negative numbers (`-7 % 2` → `1`, `7 % -2` → `-1`).

In the Japanese mode, an operation that silently gives a wrong result, such as an index out of range, a division by zero or a calculation with a string that is not a number, is told on the console and with a wavy line in the editor when the program runs (see "実行時の警告" in [`docs/smalruby-dncl-spec.ja.md`](smalruby-dncl-spec.ja.md)). The Ruby mode does not tell it (it works as in the table above).

## 2. Program Structure

### Top-Level Structure

Smalruby programs can be written in two forms.

#### Form 1: Without class (recommended, simple form)

```ruby
# Event handlers and method definitions at top-level
# Internally wrapped in class Sprite1 ... end

self.rotation_style = "left-right"

when_flag_clicked do
  loop do
    move(10)
    bounce_if_on_edge
  end
end

def my_method(a, b)
  a + b
end
```

#### Form 2: With class definition

```ruby
class Cat
  set_name "Cat"
  set_x 100
  set_y -50

  when_flag_clicked do
    move(10)
  end
end
```

### Class Definition Restrictions

- Namespaced class names are not allowed (`Foo::Bar` is invalid)
- Class inheritance (`class Foo < Bar`) is syntactically accepted but the superclass is ignored
- Only **event handlers** (`when_xxx`), **method definitions** (`def`), **`include`**, **`attr_accessor` / `attr_reader` / `attr_writer`**, and **`set_xxx`** (see "Class-Only Configuration Methods") are allowed at the class top-level

### What Cannot Be Written Inside a Block

The following cannot be written there. Writing one is an error that points to the line (it is never dropped silently).

- An **event handler** (`when_xxx do ... end`) cannot be written inside a block such as `do ... end`, `if` or `loop`, nor inside a method definition (`def`). Move it out of the block (to the top level or directly in the class definition) so that it starts a script of its own
- A **line with only a value** (just `x`, just `1 + 2`) cannot be written inside a block such as `do ... end`, `if` or `loop`. Use it in a command such as `say(x)`, or set it to a variable. Directly in a method definition (`def`), it cannot be written before the last line either (the value on the last line is the return value, see [Return Values](#return-values))
- A **line with only a symbol** (just `:a`) is not a command, so it cannot be written inside a block, nor in a method definition before the last line
- A **line with only a value that no block can hold** (just `self`, a hash `{a: 1}`, a constant `Foo`, or a regular expression `/a/`) is not a command either, so it cannot be written inside a block, at the top level, nor in a method definition before the last line (a line with only an array `[1]` can still be written inside a block and at the top level)
- A **method definition** (`def ... end`) cannot be written inside a block such as `do ... end`, `if` or `loop`, nor inside another method definition, on any line. Move the whole method, from `def` to its `end`, out of the block (to the top level, or directly in the class or module definition). Directly in a class or module definition, methods (including `def initialize`) and events can be written as before

```ruby
when_flag_clicked do
  move(10)
  when_clicked do   # error: it is an event, so it cannot be placed inside another block
    move(5)
  end
  def my_proc       # error: it defines a method, so it cannot be written inside a block
    move(1)
  end
end
```

### Module and Include

Define a `module` and `include` it in a class to share methods across sprites.

```ruby
module Utils
  def add(a, b)
    a + b
  end
end

class Sprite1
  include Utils

  when_flag_clicked do
    say(add(1, 5))
  end
end
```

**Restrictions**:
- Only `def` methods are allowed inside `module` (no variables, no nested modules)
- `module_function` and `extend` are not supported
- `module` and `include` are not available on Stage

### Class-Only Configuration Methods

The following `set_xxx` methods can only be used at the **class definition top-level** (not inside event handlers).

#### For Sprites (`class Sprite1` / `class Cat` etc.)

| Method | Description | Default |
|---|---|---|
| `set_name "name"` | Set sprite name | - |
| `set_sprite "name"` | Load from sprite library | - |
| `set_x value` | Set X coordinate | 0 |
| `set_y value` | Set Y coordinate | 0 |
| `set_direction value` | Set direction | 90 |
| `set_visible true/false` | Set visibility | true |
| `set_size value` | Set size (%) | 100 |
| `set_current_costume value` | Set costume number | 0 |
| `set_rotation_style "style"` | Set rotation style | "all around" |
| `set_costumes ["name1", "name2"]` | Set costumes from library | - |
| `set_sounds ["name1", "name2"]` | Set sounds from library | - |

#### For Stage (`class Stage`)

| Method | Description | Default |
|---|---|---|
| `set_name "name"` | Set stage name | - |
| `set_current_backdrop value` | Set current backdrop number | 0 |
| `set_backdrops ["name1", "name2"]` | Set backdrops from library | - |
| `set_sounds ["name1", "name2"]` | Set sounds from library | - |

**Notes**:
- Sprite-only methods (`set_x`, `set_y`, etc.) cannot be used in `class Stage`.
- Stage-only methods (`set_current_backdrop`, `set_backdrops`) cannot be used in sprite classes.
- In top-level form (without class), use `self.attribute = value` instead (e.g., `self.rotation_style = "left-right"`).

### Stage Class Definition

The stage can be configured using `class Stage`.

```ruby
class Stage
  set_current_backdrop 1
  set_backdrops ["Arctic", "Blue Sky"]
  set_sounds ["pop"]

  when_flag_clicked do
    switch_backdrop("Blue Sky")
  end
end
```

**Note**: If `class Stage` is omitted, it is automatically added on file save.

## 3. Supported Ruby Syntax

### Literals

| Syntax | Example | Notes |
|---|---|---|
| Integer | `42`, `-5`, `0` | |
| Float | `3.14`, `1.0` | |
| String | `"hello"`, `"#{@x}:#{@y}"` | **Double quotes only**. Interpolation (`#{}`) becomes the "join" blocks |
| Symbol | `:symbol` | Limited use (hash keys, symbol list storage) |
| Array | `[1, 2, 3]`, `[x, y]` | Used for coordinates in `go_to`, variable storage |
| Hash | `{key: val}` | Used for keyword arguments and hash variable storage. Calling a method directly on a hash literal, such as `{a: 1}.keys`, `{a: 1}.values` or `{a: 1}.each do \|k, v\|`, is an error that shows the line when converting to blocks. Put the hash in a variable first: `@h = {a: 1}` → `@h.keys` |
| Range | `1..10`, `1...10` | Used in `rand()` etc. |
| true / false | `true`, `false` | In blocks, `true` becomes "(1) = (1)" and `false` becomes "(0) < (0)". A `false` in a Boolean hole (the condition of `if` / `unless` / `until` / `while` / `wait until`, inside `&&` / `\|\|` / `!`, or a Boolean argument of a custom block) becomes an **empty hole** instead (blocks → Ruby writes an empty hole as `false`, so the round trip is stable) |
| nil | `nil` | |
| Regexp | `/^hello/i` | Used with `=~`/`!~` operators and variable assignment |

### Variables

| Type | Notation | Description |
|---|---|---|
| Instance variable | `@score` | Sprite variable (per-sprite) |
| Global variable | `$global_score` | Stage variable (shared across sprites) |
| Local variable | `score` | Local scope variable |

```ruby
# Instance variable (sprite variable)
@score = 0
@score += 1
@score -= 1
@score *= 2
@score /= 2
@score %= 3

# Global variable (stage variable)
$high_score = 100

# Local variable
count = 0
count += 1

# String variable concatenation
@name = "He"
@name += "llo"  # @name becomes "Hello"
```

### Assignment Operators

| Operator | Example | Notes |
|---|---|---|
| `=` | `@score = 10` | Assign value to variable. A string of digits (`@a = "12"`) becomes "set (a) to (12)" and is still `@a = "12"` when converted back to Ruby |
| `+=` | `@score += 1` | Increment for numbers, concatenate for strings |
| `-=` | `@score -= 1` | Decrease variable value |
| `*=` | `@score *= 2` | Multiply variable value |
| `/=` | `@score /= 2` | Divide variable value |
| `%=` | `@score %= 3` | Modulo of variable value |

### Conditionals

```ruby
# if statement
if x > 10
  say("big")
end

# if-else
if touching?("_edge_")
  bounce_if_on_edge
else
  move(10)
end

# if-elsif-else
if x > 100
  say("very big")
elsif x > 50
  say("big")
else
  say("small")
end

# unless
unless touching?("_edge_")
  move(10)
end

# case-when
case @direction
when 1
  move(10)
when 2
  turn_right(90)
else
  say("unknown")
end

# Modifier if / unless
move(10) if keyboard.pressed?("space")
say("safe") unless touching?("_edge_")
```

A condition can be a variable alone (`if @flag`, `while a < 3 && @x`, `until @done || a > 3`, `!@x` and so on). As in Ruby, the variable is false only when it is `false`; `0` and an empty string are true (but Scratch's `=` compares text ignoring case, so the text `"false"` / `"FALSE"` is false too). The blocks make "not ((variable) = (false))", and the "not" block has a comment marker (`@ruby:variable_condition`); blocks → Ruby gives back the variable alone, so it round-trips as written.

The methods of the subject of `case` (`case "ab".reverse`, `case foo(1)`) are called once, as in Ruby, and come back as written (when a line for a value of a `when` would change the order of the calls, or when the value can change before a "return value" block put after the `case` reads it, they come back as the line `@_ret1 = @x.reverse` and `case @_ret1`). Unlike Ruby, the methods in the values of all the `when`s are called before the `case`. `when "x".upcase` comes back as the line `@_ret1 = "x".upcase` and `when @_ret1` (`when foo("x".upcase)` becomes `when foo(@_ret1)`, and `when foo(1)` comes back as written). Joining a string, as in `when "x".upcase + "b"`, comes back as `when @_ret1 + "b"`.

### Loops

```ruby
# Forever loop
loop do
  move(1)
end

# Repeat N times
10.times do
  move(10)
  turn_right(36)
end

# Each item of a variable that holds an array or a hash
@items = ["apple", "banana"]
@items.each do |item|
  say(item)
end

@scores = {a: 1, b: 2}
@scores.each do |key, value|
  say(key)
end

# While loop
i = 0
while i < 5
  move(5)
  i += 1
end

# Until loop
until touching?("_edge_")
  move(5)
end
```

`begin ... end while condition` / `begin ... end until condition` (run once before the condition is checked) can be used too. The blocks put the commands once before the loop and then repeat them with "repeat until", so the first run happens whatever the condition is, as in Ruby. The commands before the loop have a comment marker (`@ruby:begin_loop_body`) and the loop has `@ruby:syntax:begin_end`; blocks → Ruby does not write the commands before the loop and gives back `begin ... end while condition`. When the commands before the loop and in the loop become different on the blocks screen, the commands before the loop are written as they are and the loop is written as a plain `while` / `until`. When the commands end with a command that nothing can follow (e.g. `loop do ... end` or `return`), it is an error on the line of the condition.

A loop with nothing in it: `wait until condition` and `until condition` / `end` (without `do`) become "wait until"; `until condition do` / `end` (or `until condition` with only `with_screen_refresh do` / `end` in it) becomes an empty "repeat until", and blocks → Ruby writes an empty "repeat until" that way, so the round trip keeps the kind of block. The same goes for `while`. `wait` in the body of `until` / `while` ... `end` (also inside `with_screen_refresh do ... end`) stays: the loop gets the comment marker `@ruby:method:wait` (with `@ruby:method:with_screen_refresh` when both are written) and blocks → Ruby writes `wait` back at the end of the body.

**Note**: `for` loops are NOT supported. `each` can be used on a variable that holds an array or a hash (calling it directly on an array literal, such as `[1, 2].each`, is an error; put the array in a variable first).

**Important — Loop auto-wait**: `loop do...end`, `N.times do...end`, `while...end`, and `until...end` automatically wait 1 frame (~33ms, 30fps) at each iteration end. Do NOT add `sleep()` for animation speed control. Only use `sleep()` for explicit long waits (0.5s or more).

### Logical Operators

| Operator | Example | Notes |
|---|---|---|
| `&&` / `and` | `a && b` | AND |
| `\|\|` / `or` | `a \|\| b` | OR |
| `!` | `!touching?("_edge_")` | NOT |

### Regex Match Operators

| Operator | Example | Notes |
|---|---|---|
| `=~` | `"hello" =~ /^he/` | True if matches |
| `!~` | `"hello" !~ /world/` | True if does not match |

Regex literals can also be assigned to variables.

```ruby
r = /^hello/i
if @name =~ r
  say("matched!")
end
```

**Supported flags**: `i` (case-insensitive), `m` (multiline), `x` (extended)

**Note**: Internally, `=~`/`!~` are converted to `operator_contains` blocks. When `STRING2` contains a `/pattern/` format string, the VM interprets it as a regular expression.

### Comparison Operators

| Operator | Example |
|---|---|
| `==` | `@score == 10` |
| `!=` | `@score != 0` |
| `>` | `x > 100` |
| `<` | `x < -100` |
| `>=` | `@score >= 100` |
| `<=` | `timer.value <= 0` |

### Arithmetic Operators

| Operator | Example |
|---|---|
| `+` | `@score + 1` |
| `-` | `x - 10` |
| `*` | `@speed * 2` |
| `/` | `360 / 10` (a decimal even between integers; see [Differences from Ruby (Caution)](#differences-from-ruby-caution)) |
| `%` | `@count % 2` |
| `**` | `10 ** 2` (power) |
| `-` (unary) | `-@x`, `-(@x + 1)` (becomes the "(0) - (X)" block; a number like `-1` stays a number) |

### Method Definition

```ruby
# Method definition
def greet(name)
  say(name)
end

# Method call
greet("hello")
```

**Restrictions**:
- Only plain arguments (`def foo(a, b)`) are supported. Keyword arguments (`def foo(name:)`), default values (`def foo(a = 1)`), `*args`, `**opts`, `&blk` and `...` are errors (the error tells the line)
- Arguments cannot be assigned to (`name = "x"` and `name += 1` are errors; copy the argument to another variable and change that one)
- Class methods (`def self.method`) cannot be defined
- `attr_accessor`/`attr_reader`/`attr_writer` can be used in a class definition (after `attr_accessor :hp`, read it with `hp`, set it with `self.hp = 1` and change it with `self.hp += 1`)
- Method overloading is not supported
- Recursion (a method that calls itself) has limits (see "Return Values" below)

**Run without screen refresh**: "Run without screen refresh" of a custom block is written `without_screen_refresh` before `def` (the same form as `private def foo`). Without it, the custom block refreshes the screen as usual.

```ruby
without_screen_refresh def learn(n)
  n.times do
    @length += 1
  end
end
```

**Custom block names that cannot be method names**: a name that starts with a digit ("1 pick letter") or is a reserved word of Ruby (`end`, `if`, ...) gets `_` in front in Ruby (`def _1_pick_letter`, called as `_1_pick_letter`). Back in the blocks the `_` is taken off ("1_pick_letter"). `_1` to `_9` are the numbered parameters of Ruby blocks, so a name that is one digit gets `__` ("1" is `__1`). A name of the same form that already starts with `_` ("_1x", "_end") gets one more `_` (`__1x`, `__end`). A space in a name becomes `_` (it stays `_` in the blocks).

### Return Values

```ruby
def add(a, b)
  a + b  # Last expression is the return value (implicit return)
end

def check(x)
  return true if x > 0  # Explicit return
  false
end
```

A trailing `true` / `false` is returned as the "(1) = (1)" / "(0) < (0)" block, the same as `return true`, so it comes back as `true` / `false` (not the string `"true"`).

`nil` and a symbol (`:a`) have no block of their own, so the blocks return them as the strings `""` / `"a"`. The block's comment keeps the original (`@ruby:nil` / `@ruby:symbol:a`), so both a trailing value and `return nil` / `return :a` come back as `nil` / `:a` after a round trip (if you change the text in the blocks, the changed text is used).

A `return` without a value also returns the string `""` in the blocks. A comment marker (`@ruby:return-bare`) brings it back as `return` (not `return ""`) after a round trip.

A value that no block can hold (`self`, an array `[1, 2]`, a hash, a constant, or a regular expression) cannot be returned, with `return` or on the last line, so that line is an error (return a number, a string, `true` / `false`, or a variable instead). Written by itself on a line before the last one, it is not a command, so that line is an error too. `return "a", "b"` cannot return more than one value either, so it is an error (return one value).

A list (such as `@a` after `@a = []`) has no block that returns it as a list either, so `return @a` and `@a` on the last line are errors (return an item of the list instead, such as `return @a[0]`).

A call of a method that returns a value (`return bar`, `return bar(1) + 1`, `return fact(n - 1) * n`) returns the value after the block that calls the method, as `say(bar)` does, so it comes back as written after a round trip. A call of a method that returns no value (one whose last line is a command), or of a method defined after the `return`, cannot be returned, so it is an error.

A call of a method that returns a value in the condition of a loop (`while bar(a) < 3`, `until bar(a) == 0`, `wait until bar(a) == 0`) is put as a "call the method" block both before the loop and at the end of its body, so that the method is called before every check of the condition, as in Ruby. The call at the end of the body has a comment marker (`@ruby:loop_condition_call`) and is not written by blocks → Ruby, so the round trip gives back the code as written.

In a method, a call of the method itself after another method call in the same line (`return fib(n - 1) + fib(n - 2)`, or `return g(n) + f(n - 1)` in `f`) is an error. The blocks keep the return value of the earlier call in a variable of the sprite, and the same line run in the call of the method itself would overwrite it, so the value would differ from Ruby (a single call, as in `return fact(n - 1) * n`, can be written, and so can a call of the method itself that comes first, as in `return f(n - 1) + g(n)`). It is the same error when the method comes back to itself through another one (`return g(n) + h(n - 1)` in `f`, when `h` calls `f`). When it does not, a later method may call the earlier one (`g(1) + h(2)`, when `h` calls `g`): the value is that of Ruby. When the value of the earlier call is used only in the argument of the method itself (`return f(g(n))`, `return f(f(n - 1))`), it is read before the call, so it can be written. `case f(n - 1)` with `when f(n - 2)` calls them one after the other, so it is the same error.

In a method, a line that uses the value of the method itself (`x = f(n - 1)`, `if f(n - 1) == 1`, `case f(n - 1)`) can come before the `return` with a value or the value of the last line. Using the value of a method that returns no value is an error (`"f" is a method that does not return a value.`), so write a `return` with a value in that method, as in `return 1` (the same goes for a use outside the method, such as `@r = foo` or `say(foo)`). When the last line is only a random number or a value of a sensor (`rand(1..6)`, `x`, `answer`, ...), the line that uses the value of the method itself is an error too, so write `return`, as in `return rand(1..6)`.

When a method calls itself twice, keeping the first value in a local variable gives a value that differs from Ruby (`a = fib(n - 1)`, then `b = fib(n - 2)` and `return a + b`). A local variable is a variable of the sprite too, so the second call overwrites `a`. The values of the parameters are separate in each call, so they do not change.

The value of a string, array or hash method (`"ab".reverse`, `"ab" * 3`, `@a.sort`, ...) is read on the blocks by a "return value" block after the method block. The "return value" block gives the value of the method that ran last, so a statement that uses the values of two or more methods (`say(("ab" * 3).length + "cd".reverse.length)`) first saves each value in a variable of the sprite, `@_ret1`, `@_ret2`, ..., and uses the variables. Back in Ruby, they are written as these assignments (in the condition of `while` / `until`, they are written both before the loop and at the end of its body, so they are saved again for every check; in `begin ... end while` they are written only at the end of the body, and `wait until` becomes `until ... end`):

### String interpolation and split

- Interpolation `"#{@x}:#{@y}"` becomes "join" blocks nested to the right (`@x` joined with `":"` joined with `@y`). Back to Ruby, it is the interpolation as written.
  `#{ }` holds one value (two statements such as `#{@a; @b}` are an error on the line). A number alone (`"#{1}"`) becomes the string `"1"` (`"#{1.0}"` is `"1.0"`). To put `#{` in a text without interpolation, write `"\#{a}"`: it stays `\#` back in Ruby.
  Interpolation in a symbol `:"a#{@x}"`, a regular expression `/a#{@x}/` and a command `` `a#{@x}` `` stays an error on the line.
- `"8:9".split(":")` becomes the "method" block of a string of the Ruby extension (`split`), read with the "return value" block. Write one separator (`split` alone is an error).
  `[0]` of what it gives (`"10:3".split(":")[0]` is `"10"`) becomes the "method" block `[]` of an array: it takes the n-th item, not the n-th letter.
  `"8:9".split(":")[1].to_i` comes back as written.
  It splits as Ruby does: the empty items at the end are dropped (`"a:b::".split(":")` gives 2), and `" "` splits at the runs of white space.
- Put in a variable (`@b = "8:9".split(":")`), it is an array, as in Ruby. In blocks it is the "method" block and the block "set list [b] to return value", and `b` is a list: `@b[0]` is `"8"` and `@b.length` is 2.
  The other methods that return an array are the same: `sort`, `reverse` (of an array), `lines`, `keys` and `values`.
  - When the code also sets the variable to a string or a number (both `@b = ""` and `@b = "8:9".split(":")`), it is a variable with the items joined with a space (`"8 9"`).
  - A variable `b` that was there before is deleted when no block uses it. When another sprite or so uses it, it stays, and the list is `@_b_list_` in Ruby. `@_b_list_ = ...` never deletes the variable `b`.
  - It is a list, so it has the limits of a variable set to an array literal: returning it from a method, or adding a string to it (`@b + "x"`), is an error (an item, `@b[0]`, is fine). The mesh shares variables only, so `$b` is not sent to the other projects (an item put in a variable, `$x = $b[0]`, is).
  - Ruby version 1 has no array, so the variable is a string. The block is written `list("@b").replace("8:9".split(":"))`.

```ruby
say(("ab" * 3).length + "cd".reverse.length)
# converted to blocks and back to Ruby
@_ret1 = "ab" * 3
@_ret2 = "cd".reverse
say(@_ret1.length + @_ret2.length)
```

A value used once (`say("ab".reverse)`, `say("ab".reverse.upcase)`) comes back as written, and so does one in the argument of a method of the program (`foo("ab".reverse.length) + 1`). An element of an array or a hash can be a call too (`@a = [foo(1), foo(2)]`, `@h = {a: "ab".reverse}`); two or more methods of a string and so on (`@a = ["ab".reverse, "cd".reverse]`) are saved as above, giving `@a = [@_ret1, @_ret2]`. When the statement uses the value of another method after that call (`@r = foo("ab".reverse.length) + "abc".reverse.length`), the value in the argument is saved: `@_ret1 = "ab".reverse` and `@r = foo(@_ret1.length) + "abc".reverse.length`. When a method of the program is called before one of these lines (`@y = @x.reverse.length + foo(0) + @x.upcase.length`), its value is saved in a line too (`@_ret3 = foo(0)`), so the methods are still called in the same order. A name `@_retN` that the program already uses is skipped, and the next number is used. A variable of the stage is a variable of all sprites, so the stage skips the names of the variables of the sprites (and a sprite skips the names of the stage). When the statement calls a method of the program after saving a value (`say("ab".reverse.length + foo)`), its numbers are used by no other statement, so the statements in the method do not overwrite them. A call of the method itself there (`return "ab".reverse.length + f(n - 1)`) is an error. When only the argument of that call uses the saved values (`return f("ab".reverse.length + "cd".reverse.length)`), it can be written, as they are read before the call.

A value in parentheses, as in `return (x + 1)`, returns the value in them. A comment marker (`@ruby:return-paren`) brings the parentheses back as `return (x + 1)` after a round trip (`return(1)` becomes `return (1)`, and `return ((1))` becomes `return (1)`). Two or more lines in the parentheses (`(move(10); 1)`) or nothing in them (`()`) is an error.

### super

When a class `include`s a module and overrides a same-named method, `super` calls the module's version of that method.

```ruby
module Utils
  def greet
    say("hello")
  end
end

class Sprite1
  include Utils

  def greet
    super        # Calls Utils' greet (forwards arguments)
    say("goodbye")
  end

  when_flag_clicked do
    greet
  end
end
```

`super(args)` can also pass arguments explicitly. An argument can be the value of a method, as in `super(foo(1))` or `super("ab".reverse.length)`. An array, a symbol or `nil` cannot be passed, nor more arguments than the module's method takes (both are errors). When the module's argument is a Boolean (used as in `if n`), only a Boolean such as `super(n > 1)` or `super(true)` can be passed, as for any other method call (`super(5)` is an error).

```ruby
module Utils
  def add(a, b)
    a + b
  end
end

class Sprite1
  include Utils

  def add(a, b)
    result = super(a, b)  # Calls Utils' add
    result * 2
  end
end
```

The value of `super` can be used like any other value, as in `return super`, `return super + 1` or `say(super(a))`. With blocks, the call of the module's method comes first, and then its return value is used (the same form as `return bar + 1`).

**Restrictions**:
- `super` can only be used inside a `def` method
- A same-named method must exist in an included module
- To use `super` as a value, the module's method must return a value
- The value of `super` can be used only once in a line (`return super + super` is an error; save it in a variable first, as in `x = super`)
- Not available on Stage (`class Stage`)

## 4. Available Methods

### Motion

| Method | Description | Example |
|---|---|---|
| `move(steps)` | Move forward | `move(10)` |
| `turn_right(degrees)` | Rotate clockwise | `turn_right(15)` |
| `turn_left(degrees)` | Rotate counter-clockwise | `turn_left(15)` |
| `go_to("target")` | Move to target | `go_to("_mouse_")`, `go_to("_random_")` |
| `go_to([x, y])` | Move to coordinates | `go_to([0, 0])` |
| `glide("target", secs: n)` | Glide to target | `glide("_mouse_", secs: 1)` |
| `glide([x, y], secs: n)` | Glide to coordinates | `glide([100, 50], secs: 2)` |
| `point_towards("target")` | Point towards target | `point_towards("_mouse_")` |
| `bounce_if_on_edge` | Bounce off edges | `bounce_if_on_edge` |
| `self.direction = degrees` | Set direction | `self.direction = 90` |
| `self.x = value` | Set X coordinate | `self.x = 0` |
| `self.y = value` | Set Y coordinate | `self.y = 0` |
| `self.x += value` | Change X coordinate | `self.x += 10` |
| `self.y += value` | Change Y coordinate | `self.y += -10` |
| `self.rotation_style = "style"` | Set rotation style | `self.rotation_style = "left-right"` |
| `x` | Get X coordinate | `x` |
| `y` | Get Y coordinate | `y` |
| `direction` | Get direction | `direction` |

**Target names for go_to / point_towards**: `"_mouse_"` (mouse pointer), `"_random_"` (random position)

**Rotation style values**: `"all around"`, `"left-right"`, `"don't rotate"`

### Looks

| Method | Description | Example |
|---|---|---|
| `say(message)` | Speech bubble | `say("hello")` |
| `say(message, seconds)` | Speech bubble for seconds | `say("hi", 2)` |
| `puts(value)` / `print(value)` / `p(value)` | Same as "say (value) for 1 second". Back in Ruby, the method name comes back. In a project with the console extension, `puts(value)` prints a line in the console | `puts(1)` |
| `think(message)` | Thought bubble | `think("hmm")` |
| `think(message, seconds)` | Thought bubble for seconds | `think("hmm", 2)` |
| `switch_costume("name")` | Switch costume | `switch_costume("costume2")` |
| `next_costume` | Next costume | `next_costume` |
| `switch_backdrop("name")` | Switch backdrop | `switch_backdrop("backdrop2")` |
| `switch_backdrop_and_wait("name")` | Switch backdrop and wait | `switch_backdrop_and_wait("backdrop2")` |
| `next_backdrop` | Next backdrop | `next_backdrop` |
| `self.size = percent` | Set size | `self.size = 200` |
| `self.size += amount` | Change size | `self.size += 10` |
| `set_effect("effect", value)` | Set graphic effect | `set_effect("color", 25)` |
| `change_effect_by("effect", amount)` | Change graphic effect | `change_effect_by("color", 10)` |
| `clear_graphic_effects` | Clear all graphic effects | `clear_graphic_effects` |
| `show` | Show sprite | `show` |
| `hide` | Hide sprite | `hide` |
| `go_to_layer("front")` | Go to front layer | `go_to_layer("front")` |
| `go_to_layer("back")` | Go to back layer | `go_to_layer("back")` |
| `go_layers(n, "forward")` | Go forward n layers | `go_layers(1, "forward")` |
| `go_layers(n, "backward")` | Go backward n layers | `go_layers(1, "backward")` |
| `costume_number` | Get costume number | `costume_number` |
| `costume_name` | Get costume name | `costume_name` |
| `backdrop_number` | Get backdrop number | `backdrop_number` |
| `backdrop_name` | Get backdrop name | `backdrop_name` |
| `size` | Get size (%) | `size` |

**Graphic effect names**: `"color"`, `"fisheye"`, `"whirl"`, `"pixelate"`, `"mosaic"`, `"brightness"`, `"ghost"`

### Sound

| Method | Description | Example |
|---|---|---|
| `play("sound name")` | Play sound (non-blocking) | `play("Meow")` |
| `play_until_done("sound name")` | Play sound until done | `play_until_done("Meow")` |
| `stop_all_sounds` | Stop all sounds | `stop_all_sounds` |
| `change_sound_effect_by("effect", amount)` | Change sound effect | `change_sound_effect_by("PITCH", 10)` |
| `set_sound_effect("effect", value)` | Set sound effect | `set_sound_effect("PITCH", 100)` |
| `clear_sound_effects` | Clear sound effects | `clear_sound_effects` |
| `self.volume = value` | Set volume | `self.volume = 50` |
| `self.volume += amount` | Change volume | `self.volume += -10` |
| `volume` | Get volume | `volume` |

**Sound effect names**: `"PITCH"`, `"PAN"`

### Events

| Method | Description | Example |
|---|---|---|
| `when_flag_clicked do...end` | When green flag clicked | `when_flag_clicked do ... end` |
| `when_key_pressed("key") do...end` | When key pressed | `when_key_pressed("space") do ... end` |
| `when_clicked do...end` | When sprite clicked | `when_clicked do ... end` |
| `when_backdrop_switches("name") do...end` | When backdrop switches | `when_backdrop_switches("backdrop2") do ... end` |
| `when_greater_than("type", value) do...end` | When value exceeded | `when_greater_than("LOUDNESS", 10) do ... end` |
| `when_receive("message") do...end` | When message received | `when_receive("start") do ... end` |
| `broadcast("message")` | Broadcast message | `broadcast("start")` |
| `broadcast_and_wait("message")` | Broadcast and wait | `broadcast_and_wait("start")` |

**Key names**: `"space"`, `"left arrow"`, `"right arrow"`, `"up arrow"`, `"down arrow"`, `"any"`, `"a"`–`"z"`, `"0"`–`"9"`

**when_greater_than types**: `"LOUDNESS"`, `"TIMER"`

### Control

| Method | Description | Example |
|---|---|---|
| `sleep(seconds)` | Wait | `sleep(1)` |
| `loop do...end` | Repeat forever | `loop do ... end` |
| `N.times do...end` | Repeat N times | `10.times do ... end` |
| `if condition...end` | If then | `if x > 0 ... end` |
| `if condition...else...end` | If then else | `if x > 0 ... else ... end` |
| `until condition do...end` | Repeat until | `until touching?("_edge_") do ... end` |
| `while condition do...end` | Repeat while | `while @score < 100 ... end` |
| `stop("target")` | Stop execution | `stop("all")` |
| `create_clone("target")` | Create clone | `create_clone("_myself_")` |
| `delete_this_clone` | Delete this clone | `delete_this_clone` |
| `when_start_as_a_clone do...end` | When cloned | `when_start_as_a_clone do ... end` |

**Stop targets**: `"all"`, `"this script"`, `"other scripts in sprite"`

**Clone targets**: `"_myself_"`, sprite name

### Sensing

| Method | Description | Example |
|---|---|---|
| `touching?("target")` | Touching target? | `touching?("_mouse_")`, `touching?("_edge_")` |
| `touching_color?("color")` | Touching color? | `touching_color?("#ff0000")` |
| `color_is_touching_color?("c1", "c2")` | Color touching color? | `color_is_touching_color?("#ff0000", "#00ff00")` |
| `distance("target")` | Distance to target | `distance("_mouse_")` |
| `ask("question")` | Ask and wait | `ask("What's your name?")` |
| `answer` | Get answer | `answer` |
| `keyboard.pressed?("key")` | Key pressed? | `keyboard.pressed?("space")` |
| `mouse.down?` | Mouse down? | `mouse.down?` |
| `mouse.x` | Mouse X | `mouse.x` |
| `mouse.y` | Mouse Y | `mouse.y` |
| `self.drag_mode = "mode"` | Set drag mode | `self.drag_mode = "draggable"` |
| `loudness` | Microphone loudness | `loudness` |
| `timer.value` | Timer value | `timer.value` |
| `timer.reset` | Reset timer | `timer.reset` |
| `Time.now.year` | Current year | `Time.now.year` |
| `Time.now.month` | Current month | `Time.now.month` |
| `Time.now.day` | Current day | `Time.now.day` |
| `Time.now.hour` | Current hour | `Time.now.hour` |
| `Time.now.min` | Current minute | `Time.now.min` |
| `Time.now.sec` | Current second | `Time.now.sec` |
| `Time.now.wday + 1` | Day of week (1=Sun–7=Sat) | `Time.now.wday + 1` |
| `days_since_2000` | Days since 2000 | `days_since_2000` |
| `user_name` | Username | `user_name` |

**Touching targets**: `"_mouse_"` (mouse), `"_edge_"` (edge), sprite name

**Getting other sprite/stage info**:

```ruby
sprite("Sprite2").x
sprite("Sprite2").direction
sprite("Sprite2").costume_number
sprite("Sprite2").variable("@score")

stage.backdrop_number
stage.backdrop_name
stage.variable("$var")
```

### Operators

| Method | Description | Example |
|---|---|---|
| `rand(range)` | Random number | `rand(1..10)` |
| `rand(n)` | Random integer from 0 to n - 1 (n is an integer of 1 or more; the block is "pick random 0 to n - 1". When n is a variable or an expression, "pick random 0 to (n - 1)") | `rand(10)`, `rand(@n)` |
| `rand` | Random float from 0 up to (not including) 1 (the block is "pick random 0 to 1.0") | `rand` |
| `value.round` | Round | `3.7.round` |
| `value.abs` | Absolute value | `(-5).abs` |
| `value.floor` | Floor | `3.7.floor` |
| `value.ceil` | Ceiling | `3.2.ceil` |
| `Math.sqrt(value)` | Square root | `Math.sqrt(9)` |
| `Math.sin(value)` | Sine | `Math.sin(90)` |
| `Math.cos(value)` | Cosine | `Math.cos(0)` |
| `Math.tan(value)` | Tangent | `Math.tan(45)` |
| `Math.asin(value)` | Arcsine | `Math.asin(1)` |
| `Math.acos(value)` | Arccosine | `Math.acos(0)` |
| `Math.atan(value)` | Arctangent | `Math.atan(1)` |
| `Math.log(value)` | Natural log | `Math.log(10)` |
| `Math.log10(value)` | Common log | `Math.log10(100)` |
| `Math::E ** value` | e to the power | `Math::E ** 2` |
| `10 ** value` | 10 to the power | `10 ** 3` |
| `string.length` | String length. It can follow the value of a method of the program too (`foo("qa").length`, `foo("qa")[0]`, `foo("qa").include?("q")`). Using the value of a method as an array or a hash (`foo("qa").push("b")`, `foo("qa")["a"]`) is an error | `"hello".length` |
| `string.include?(substring)` | String contains? | `"hello".include?("ell")` |
| `string[index]` | Character at index (counted from 0; a variable or an expression also works. The block is "letter (index + 1) of") | `"hello"[0]`, `"hello"[i]` |
| `string1 + string2` | String concatenation. `"ab".reverse + "cd".reverse`, a variable set only to strings and its copy (`@b = @a`) are joined too. The value of a method of the program (`foo("q") + "-"`) and a variable set to one (`@w + "-"`, `@w += "-"` after `@w = foo("q")`) are joined only when a string (one with `#{...}` too, as `"#{@x}-"`) is written on the right; any other `+` with them adds numbers. Unlike Ruby, two values both made from `gets` or `answer` (`gets.split(" ")[0] + gets.split(" ")[1]`) are added as numbers | `"hello" + " world"` |
| `string =~ /regexp/` | Regex match | `"hello" =~ /^he/` |
| `/regexp/ =~ string` | Regex match (reversed) | `/^he/ =~ "hello"` |
| `string !~ /regexp/` | Regex not match | `"hello" !~ /world/` |
| `/regexp/ !~ string` | Regex not match (reversed) | `/world/ !~ "hello"` |

### Variables / Lists (Data)

#### Variables

```ruby
# Sprite variable (instance variable)
@score = 0
@score += 1      # Increment
@score -= 1      # Decrement
@score *= 2      # Multiply
@score /= 2      # Divide
@score %= 3      # Modulo

# Stage variable (global variable)
$high_score = 100

# Local variable
count = 0

# String concatenation
@greeting = "He"
@greeting += "llo"  # Becomes "Hello"

# Show/hide variables
show_variable("@score")
hide_variable("@score")
```

#### Lists (Arrays)

```ruby
# Initialize with array literal
@items = ["apple", "banana", "cherry"]

# Operations (0-indexed)
@items.push("apple")           # Add to end
@items.delete_at(0)            # Delete at index (0-indexed)
@items.delete_at(-1)           # Delete last
@items.clear                   # Delete all
@items.insert(0, "banana")     # Insert at index (0-indexed)
@items[0] = "orange"           # Replace at index (0-indexed)
@items[0]                      # Get at index (0-indexed)
@items.index("apple")          # Search (returns 0-based index, 0 if not found)
@items.length                  # Length
@items.include?("apple")       # Contains?
@items.empty?                  # Empty?
show_list("@items")            # Show list
hide_list("@items")            # Hide list
say(@items)                    # Pass the list itself (the list reporter block) as a value
```

A number counted from 1 in the blocks ("item (k) of (list)", "letter (k) of (string)") is written `@items[@k - 1]` / `@s[@k - 1]` in Ruby. When the index is `expression - 1` (the integer `1` subtracted from an expression), it comes back to the blocks as "item (expression) of" (`@items[@k - 1]` is "item (k)", `@items[rand(1..@n) - 1]` is "item (pick random 1 to n)"). It is the same for `[]` / `[]=` / `insert` / `delete_at`. Other indexes (`@items[@k]`, `@items[@k - 2]`, `@items[3 - 1]`) become "item (index + 1)".

One name cannot be both a variable and a list (Scratch can have a variable and a list of the same name, but Ruby has one `@a`). Using a name as both, like `@a = 0` and `@a = []`, is an error that tells the lines when the code is turned into blocks. Only reading a list as a value (`say(@a)` after `@a = []`) is not an error. `length` / `include?` / `empty?` / `[i]` of a variable set to a string become string blocks and make no list. `index` has no string block, so `@a.index("x")` of a name set only to strings is an error that tells the line and says a string has no block for it (not the list error). When the code is rewritten from a list to a variable (`@a = []` → `@a = 0`), the list that the sprite (or the stage) already has stays, and the variable is made beside it: a list that this code does not use is not an error.

## 5. Unsupported Ruby Syntax

The following Ruby syntax is **NOT supported** in Smalruby:

- `for` loops
- Methods called directly on an array literal (calling `each` / `first` / `last` / `max` / `min` / `sort` / `reverse` / `join` directly on an array literal, such as `[1, 2].each do |i|` or `[1, 2].first`, is an error that shows the line when converting to blocks. Put the array in a variable first: `@a = [1, 2]` → `@a.first`, `@a.each do |i|`)
- `rescue` / `else` / `ensure` (exception handling, including `def ... rescue ... end`, `do ... rescue ... end` and the modifier `x rescue y`. It is an error that shows the line of the clause when converting to blocks. `begin ... end` with no clause, and `begin ... end while`, can be used)
- `module_function`, `extend` (`module` and `include` are supported)
- `private` / `protected` / `public` (including `private :foo` and `private def foo ... end`; they are an error wherever they are written, so delete them. For `private def foo ... end`, delete `private` and `def foo ... end` can be used. Calling a method you defined yourself as `def private ... end` is not an error)
- `require` / `require_relative`
- Multiple assignment (`a, b = 1, 2`)
- Arguments other than plain ones (a default value of `def foo(a = 1)`, `*args`, keyword arguments `a:` / `a: 1`, `**opts`, `&blk`, `...`, `3.times do |i = 1|` and `do |i; j|`; converting to blocks gives an error that tells the line)
- A number of block parameters the call does not take (`when_key_pressed("a") do |k|`, `loop do |x|`, `3.times do |i, j|`, ...; a hat and `loop` take none, `N.times` and `each` of an array take none or one, `each` of a hash takes none or two (`do |k, v|`; `do` repeats as many times as the hash has pairs, and `@h.each do |k|` is an error), and a call of a My Block takes no block; converting to blocks gives an error that tells the line)
- A call that passes a value with `&` instead of a block (`@a.each(&:x)`, `@a.each(&blk)`, `3.times(&blk)`, ...; converting to blocks gives an error that tells the line. Write the block with `do ... end`, as in `@a.each do |x|`)
- A range whose end is not a number or a value (`rand(self..2)`, `rand(1..:a)`, `rand("a".."z")`, ...; converting to blocks gives an error that tells the line. To use `gets` or a method that returns a value as an end, put it in a variable first: `@n = gets.to_i` → `rand(1..@n)`)
- Iterators with a block other than `each` (`map` / `select` / `each_with_index`, ...; `each` and `N.times do |i|` can be used)
- Procs / Lambdas
- `yield`
- `open` / File I/O

## 6. Common Mistakes

```ruby
# ❌ set_x / change_x do not exist
set_x(100)
change_x(10)

# ✅ Use self.x = / self.x +=
self.x = 100
self.x += 10
```

```ruby
# ⚠️ Without self., x = / y = means different things depending on the right-hand side
x = 100        # only a number or a variable → sets the x position (same as self.x = 100)
x = bar(1)     # a method call, super, or a calculation → assigns a local variable x
x = 1 + bar(1) #   (the x position does not change)
x = super

# ✅ To change the position, always write self.x = / self.y =
self.x = bar(1)
self.y = super

# ✅ Use a name other than x / y for a temporary variable
v = bar(1)
return v
```

The same applies to other attributes you can set with `self.name =`, such as `direction` and `size`. To avoid confusion, add `self.` when you change an attribute, and do not give a temporary variable the same name as an attribute.

```ruby
# ❌ Wrong method names
mouse_x
key_pressed?("space")
timer
reset_timer

# ✅ Correct method names
mouse.x
keyboard.pressed?("space")
timer.value
timer.reset
```

```ruby
# ❌ Wrong target name
touching?("_mouse_pointer_")

# ✅ Use "_mouse_"
touching?("_mouse_")
```

```ruby
# ❌ Wrong argument order for glide
glide(1, 100, 50)

# ✅ Array for coordinates, keyword for seconds
glide([100, 50], secs: 1)
```

```ruby
# ❌ Wrong method names
play_sound("Meow")
stop_sounds

# ✅ Correct method names
play("Meow")
stop_all_sounds
```

```ruby
# ❌ set_size / change_size do not exist (outside class definition)
set_size(200)
change_size(10)

# ✅ Use self.size = / self.size +=
self.size = 200
self.size += 10
```

```ruby
# ❌ each cannot be used directly on an array literal
[1, 2, 3].each do |n|
  say(n)
end

# ✅ Put the array in a variable first, then use each
@numbers = [1, 2, 3]
@numbers.each do |n|
  say(n)
end
```
