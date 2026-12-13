when_flag_clicked do
  ask("メッセージを入力")
  $シマネコのメッセージ = answer
  broadcast("シマネコのメッセージ")
end

when_receive("シマラビがよんだ") do
  say("既読")
end
