when_receive("シマネコのメッセージ") do
  say(mesh.sensor_value("シマネコのメッセージ"))
  play("pop")
end

when_clicked do
  broadcast("シマラビがよんだ")
end
