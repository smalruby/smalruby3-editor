# frozen_string_literal: true

module Smalruby3
  module Extension
    # The console extension: `puts` / `gets` of a script are the output and the input of the terminal.
    #
    # The runtime runs every script in one thread, so waiting for a line in a script would stop
    # the whole stage. A line is read in another thread, and the script waits frame by frame.
    class Console
      # A line typed in the terminal. `to_i` reads full-width digits too, as the console of the
      # editor does (`toInteger` in scratch-vm): they are often typed with the IME on.
      class Answer < String
        FULL_WIDTH = "０-９＋．　－ー−"
        HALF_WIDTH = "0-9+. -"

        def to_i(base = 10)
          tr(FULL_WIDTH, HALF_WIDTH).to_i(base)
        end

        # `gets.chomp.to_i` is the same as `gets.to_i`
        def chomp(*)
          Answer.new(super)
        end
      end

      def initialize(runtime)
        @runtime = runtime
        @waiting = []
        @reader = nil
      end

      def puts(*values)
        $stdout.puts(*values)
        # Show the line now even when the output is a pipe or a file
        $stdout.flush
      end

      # Waits for a line and returns it without the newline ("" at the end of the input).
      def gets
        wait_for_turn
        @reader ||= start_reader
        Fiber.yield while @reader.alive?
        line = @reader.value
        @reader = nil
        @waiting.shift
        @runtime.answer = Answer.new(line)
      end

      private

      # Scripts are answered in the order they asked. A script stopped while waiting never
      # comes back to leave the queue, so it is dropped here; the next one takes its line.
      # A script that stopped itself (it deleted its own clone) drops itself and never comes back.
      def wait_for_turn
        script = @runtime.sequencer.current_script
        @waiting << script
        loop do
          @waiting.shift while @waiting.first&.done?
          break if @waiting.first.equal?(script)
          Fiber.yield
        end
      end

      def start_reader
        input = $stdin
        Thread.new do
          line = (input.gets || "").chomp
          # Without a locale (LANG is empty) Ruby reads the terminal as US-ASCII, a subset of UTF-8
          line.force_encoding(Encoding::UTF_8) if line.encoding == Encoding::US_ASCII
          line.encode(Encoding::UTF_8, invalid: :replace, undef: :replace)
        rescue IOError, SystemCallError
          "" # The terminal is closed or cannot be read
        end
      end
    end
  end
end
