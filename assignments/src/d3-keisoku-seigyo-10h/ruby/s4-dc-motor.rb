when_flag_clicked do
  studuino.dc_motor("M1", "normal", 0.5)
  sleep(1)
  studuino.dc_motor("M1", "reverse", 0.5)
end
