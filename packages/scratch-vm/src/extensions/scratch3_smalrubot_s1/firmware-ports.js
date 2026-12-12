/**
 * The pin numbers of the firmware (smalrubot-s1, SrStuduino.cpp) for each port name.
 * The normal blocks (index.js) and the part blocks on a connected board (studuino-parts-device.js) share them.
 */
const SERVO_PIN_BY_PORT = Object.freeze({ D2: 0, D4: 1, D7: 2, D8: 3, D9: 4, D10: 5, D11: 6, D12: 7 });
const DC_MOTOR_PIN_BY_PORT = Object.freeze({ M1: 0, M2: 1 });
const SENSOR_PIN_BY_PORT = Object.freeze({ A0: 0, A1: 1, A2: 2, A3: 3, A4: 4, A5: 5, A6: 6, A7: 7 });

// The rotation values of the dc_motor_control command (!43).
const NORMAL = 0;
const REVERSE = 1;
const BRAKE = 2;
const COAST = 3;

module.exports = {
    SERVO_PIN_BY_PORT,
    DC_MOTOR_PIN_BY_PORT,
    SENSOR_PIN_BY_PORT,
    NORMAL,
    REVERSE,
    BRAKE,
    COAST,
};
