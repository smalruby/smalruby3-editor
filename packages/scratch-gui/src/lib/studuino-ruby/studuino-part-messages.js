// Studuino の部品の名前（画面に出す名前）。入出力の設定の画面・練習用の基板のパネルと、
// Ruby の変換のエラーの文（#3174）が使う。
// キーは部品の内部の名前（Ruby の名前。studuino-ruby.js の PART_KINDS）。
import { defineMessages } from 'react-intl';

const partMessages = defineMessages({
    servo_motor: {
        defaultMessage: 'Servo motor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.servoMotor',
    },
    dc_motor: {
        defaultMessage: 'DC motor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.dcMotor',
    },
    led: { defaultMessage: 'LED', description: 'Studuino part name', id: 'gui.studuinoPortSettings.part.led' },
    buzzer: {
        defaultMessage: 'Buzzer',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.buzzer',
    },
    light_sensor: {
        defaultMessage: 'Light sensor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.lightSensor',
    },
    sound_sensor: {
        defaultMessage: 'Sound sensor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.soundSensor',
    },
    ir_photoreflector: {
        defaultMessage: 'Infrared sensor (photoreflector)',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.irPhotoreflector',
    },
    temperature_sensor: {
        defaultMessage: 'Temperature sensor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.temperatureSensor',
    },
    touch_sensor: {
        defaultMessage: 'Touch sensor',
        description: 'Studuino part name',
        id: 'gui.studuinoPortSettings.part.touchSensor',
    },
    push_switch: {
        defaultMessage: 'Button',
        description: 'Studuino part name (the cross buttons on the board)',
        id: 'gui.studuinoPortSettings.part.pushSwitch',
    },
});

export { partMessages };
