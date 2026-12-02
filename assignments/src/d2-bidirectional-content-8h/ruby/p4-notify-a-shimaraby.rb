when_flag_clicked do
  ask("メッセージを入力")
  $シマラビのメッセージ = answer
  broadcast("シマラビのメッセージ")
end

when_receive("シマネコがよんだ") do
  say("既読")
end
