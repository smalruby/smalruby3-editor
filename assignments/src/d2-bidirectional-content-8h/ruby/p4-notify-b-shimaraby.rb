when_receive("シマラビのメッセージ") do
  say(mesh.sensor_value("シマラビのメッセージ"))
  play("pop")
end

when_clicked do
  broadcast("シマネコがよんだ")
end
