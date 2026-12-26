# frozen_string_literal: true

require "test_helper"

class ConsoleTest < Minitest::Test
  def setup
    @runtime = Smalruby3::Runtime.instance
    @sequencer = @runtime.sequencer
    @sequencer.stop_all
    @runtime.instance_variable_set(:@console, Smalruby3::Extension::Console.new(@runtime))
    @target = Smalruby3::Target.new(@runtime)
    @original_stdin = $stdin
    @original_stdout = $stdout
    $stdin, @keys = ::IO.pipe(Encoding::UTF_8)
    $stdout = StringIO.new
  end

  def teardown
    @sequencer.stop_all
    @keys.close unless @keys.closed?
    $stdin = @original_stdin
    $stdout = @original_stdout
  end

  def script(&block)
    @sequencer.start_script(@target, &block)
  end

  # Runs frames until the condition is met, as the main loop does.
  def step_until(timeout: 5)
    deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + timeout
    until yield
      flunk "timed out" if Process.clock_gettime(Process::CLOCK_MONOTONIC) > deadline
      @sequencer.step_fibers
      sleep 0.001
    end
  end

  # --- puts ---

  def test_puts_prints_a_line_for_each_value
    script do
      puts("こんにちは")
      puts(1, "a")
    end
    @sequencer.step_fibers
    assert_equal "こんにちは\n1\na\n", $stdout.string
  end

  def test_puts_prints_a_list_in_one_line
    script { puts(Smalruby3::List.new([1, 2, 3])) }
    @sequencer.step_fibers
    assert_equal "1 2 3\n", $stdout.string
  end

  def test_console_puts_prints_a_line
    script { console.puts("a") }
    @sequencer.step_fibers
    assert_equal "a\n", $stdout.string
  end

  # The output reaches a pipe or a file at once, not when the program ends.
  def test_puts_flushes_the_output
    flushed = false
    $stdout.define_singleton_method(:flush) { flushed = true }
    script { puts("a") }
    @sequencer.step_fibers
    assert flushed
  end

  # --- gets ---

  def test_gets_does_not_stop_other_scripts
    line = nil
    frames = 0
    script { line = gets }
    script do
      loop do
        frames += 1
        Fiber.yield
      end
    end

    5.times { @sequencer.step_fibers }
    assert_nil line
    assert_equal 5, frames

    @keys.puts "太郎"
    step_until { line }
    assert_equal "太郎", line
  end

  def test_gets_accepts_chomp_and_sets_answer
    line = nil
    @keys.puts "abc"
    script { line = gets(chomp: true) }
    step_until { line }
    assert_equal "abc", line
    assert_equal "abc", @runtime.answer
  end

  def test_console_gets_returns_the_line
    line = nil
    @keys.puts "abc"
    script { line = console.gets }
    step_until { line }
    assert_equal "abc", line
  end

  def test_gets_answers_scripts_in_the_order_they_asked
    lines = []
    script do
      lines << [:a, gets]
      lines << [:a, gets]
    end
    script { lines << [:b, gets] }
    @keys.puts "1", "2", "3"
    step_until { lines.size == 3 }
    assert_equal [[:a, "1"], [:b, "2"], [:a, "3"]], lines
  end

  def test_gets_skips_a_script_stopped_while_waiting
    line = nil
    stopped = script { gets }
    @sequencer.step_fibers
    stopped.stop

    script { line = gets }
    @keys.puts "next"
    step_until { line }
    assert_equal "next", line
  end

  def test_gets_works_after_stopping_the_other_scripts_of_the_sprite
    line = nil
    other = script { loop { Fiber.yield } }
    script do
      stop("other scripts in sprite")
      line = gets
    end
    @keys.puts "abc"
    step_until { line }
    assert_equal "abc", line
    assert other.done?
  end

  # A script that deleted its own clone runs on until it waits, and is not answered.
  def test_gets_of_a_script_stopped_before_it_asked_takes_no_line
    lines = []
    script do
      @runtime.sequencer.stop_target_scripts(self)
      lines << [:stopped, gets]
    end
    @sequencer.step_fibers
    script { lines << [:next, gets] }
    @keys.puts "abc"
    step_until { lines.any? }
    assert_equal [[:next, "abc"]], lines
  end

  def test_gets_returns_an_empty_text_at_the_end_of_the_input
    line = nil
    @keys.close
    script { line = gets }
    step_until { line }
    assert_equal "", line
  end

  def test_gets_replaces_broken_bytes
    line = nil
    @keys.write "a\xFF1\n".b
    script { line = gets }
    step_until { line }
    assert line.valid_encoding?
    assert_equal 0, line.to_i
  end

  # The same as `toInteger` of the console extension of scratch-vm.
  def test_gets_to_i_reads_full_width_digits
    expected = {
      "41" => 41, "41.9" => 41, "41abc" => 41, "abc" => 0, "" => 0,
      "４１" => 41, "　４１" => 41, "＋５" => 5, "－５" => -5, "ー５" => -5, "−５" => -5, "４．９" => 4
    }
    values = []
    script { expected.size.times { values << gets.to_i } }
    @keys.puts(*expected.keys)
    step_until { values.size == expected.size }
    assert_equal expected.values, values
  end

  def test_gets_chomp_to_i_reads_full_width_digits
    values = []
    script { 2.times { values << gets.chomp.to_i } }
    @keys.puts "４１", "abc"
    step_until { values.size == 2 }
    assert_equal [41, 0], values
  end

  # Ruby reads the terminal as US-ASCII when no locale is set (LANG is empty).
  def test_gets_reads_utf8_without_a_locale
    line = nil
    $stdin.set_encoding(Encoding::US_ASCII)
    @keys.puts "太郎"
    script { line = gets }
    step_until { line }
    assert_equal "太郎", line
  end

  def test_gets_keeps_the_text_as_typed
    line = nil
    @keys.puts "４１"
    script { line = gets }
    step_until { line }
    assert_equal "４１", line
  end
end
