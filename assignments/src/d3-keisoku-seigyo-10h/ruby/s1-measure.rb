when_flag_clicked do
  loop do
    $明るさ = studuino.sensor_value("ir_a4")
    say($明るさ)
  end
end
