when_flag_clicked do
  loop do
    studuino.led("left", true)
    sleep(1)
    studuino.led("left", false)
    sleep(1)
  end
end
