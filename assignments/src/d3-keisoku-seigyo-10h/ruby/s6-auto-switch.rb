when_flag_clicked do
  loop do
    $明るさ = studuino.sensor_value("light")
    if $明るさ < 500
      studuino.bend_arm(90, 1)
    else
      studuino.bend_arm(0, 1)
    end
  end
end
