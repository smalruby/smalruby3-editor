when_clicked do
  ask("メッセージを入力")
  $シマラビのメッセージ = answer
  if $NGワード.include?($シマラビのメッセージ)
    say("その言葉は おくれません")
  else
    say($シマラビのメッセージ)
  end
end
