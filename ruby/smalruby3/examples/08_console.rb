# frozen_string_literal: true

# コンソール: puts / gets で、ターミナルに表示し、ターミナルから答えを受け取る
# 答えを待っているあいだも、スプライトは動き続ける

require "smalruby3"

class Player < Smalruby3::Sprite
  set_sprite "Shimaraby"

  when_flag_clicked do
    loop.with_screen_refresh do
      move(2)
      bounce_if_on_edge
    end
  end

  when_flag_clicked do
    puts("名前を入力してください")
    @name = gets
    puts("年齢を入力してください")
    @age = gets.to_i
    puts("#{@name}さんは、来年 #{@age + 1} 才です")
    say("こんにちは、#{@name}さん", 2)
  end
end
