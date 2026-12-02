when_flag_clicked do
  loop do
    if mesh.sensor_value("あかるさ") > 250
      studuino.led("left", true)
    else
      studuino.led("left", false)
    end
  end
end
