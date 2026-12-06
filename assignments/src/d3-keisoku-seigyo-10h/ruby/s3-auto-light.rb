when_flag_clicked do
  loop do
    $明るさ = studuino.sensor_value("ir_a4")
    if $明るさ > 250
      studuino.led("left", true)
    else
      studuino.led("left", false)
    end
  end
end
