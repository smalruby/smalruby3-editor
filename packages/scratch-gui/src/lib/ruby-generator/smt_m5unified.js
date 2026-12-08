/**
 * Define Ruby code generator for I2C_UART Blocks
 * @param {RubyGenerator} Generator The RubyGenerator
 * @return {RubyGenerator} same as param.
 */
export default function (Generator) {

    Generator.m5unified_init = function (block){
        return (
	    `m5unified = M5Unified.new()\n` 
	);
    };

    Generator.m5unified_board = function (block) {
        return [`m5unified.board`, Generator.ORDER_ATOMIC];
    };

    Generator.m5unified_read = function (block){
        return(
	    `m5unified.read\n`
	);
    };

    Generator.m5unified_lcd_rotation = function (block) {
	const rotation =
	      Generator.getFieldValue(block, 'ROTATION', Generator.ORDER_NONE);	
        return (
	    `m5unified.lcd_rotation(rotation: ${rotation})\n` 
	);
    };

    Generator.m5unified_lcd_clear = function (block) {
	const color = Generator.getFieldValue(block, 'COLOR', Generator.ORDER_NONE);
        return (
	    `m5unified.lcd_clear(color: ${color})\n` 
	);
    };

    Generator.m5unified_lcd_rect = function (block) {
	const pos1  = Generator.valueToCode(block, "POS1", Generator.ORDER_NONE) || null;
	const pos2  = Generator.valueToCode(block, "POS2", Generator.ORDER_NONE) || null;
	const size1 = Generator.valueToCode(block, "SIZE1", Generator.ORDER_NONE) || null;
	const size2 = Generator.valueToCode(block, "SIZE2", Generator.ORDER_NONE) || null;
	const color = Generator.getFieldValue(block, 'COLOR', Generator.ORDER_NONE);
	const fill  = Generator.getFieldValue(block, 'FILL', Generator.ORDER_NONE);
        return (
	    `m5unified.lcd_rect(pos: [${pos1}, ${pos2}], size: [${size1}, ${size2}], color: ${color}, fill: ${fill})\n` 
	);
    };

    Generator.m5unified_lcd_circle = function (block) {
	const pos1  = Generator.valueToCode(block, "POS1", Generator.ORDER_NONE) || null;
	const pos2  = Generator.valueToCode(block, "POS2", Generator.ORDER_NONE) || null;
	const radius= Generator.valueToCode(block, "RADIUS", Generator.ORDER_NONE) || null;
	const color = Generator.getFieldValue(block, 'COLOR', Generator.ORDER_NONE);
	const fill  = Generator.getFieldValue(block, 'FILL', Generator.ORDER_NONE);
        return (
	    `m5unified.lcd_circle(pos: [${pos1}, ${pos2}], radius: ${radius}, color: ${color}, fill: ${fill})\n` 
	);
    };
    
    Generator.m5unified_lcd_line = function (block) {
	const pos1  = Generator.valueToCode(block, "POS1", Generator.ORDER_NONE) || null;
	const pos2  = Generator.valueToCode(block, "POS2", Generator.ORDER_NONE) || null;
	const pos3  = Generator.valueToCode(block, "POS3", Generator.ORDER_NONE) || null;
	const pos4  = Generator.valueToCode(block, "POS4", Generator.ORDER_NONE) || null;
	const width = Generator.valueToCode(block, "WIDTH",Generator.ORDER_NONE) || null;
	const color = Generator.getFieldValue(block, 'COLOR', Generator.ORDER_NONE);
        return (
	    `m5unified.lcd_line(pos_start: [${pos1}, ${pos2}], pos_end: [${pos3},${pos4}], width: ${width}, color: ${color})\n` 
	);
    };

    Generator.m5unified_lcd_text = function (block) {
	const text  = Generator.valueToCode(block, "TEXT", Generator.ORDER_NONE) || null;
	const pos1  = Generator.valueToCode(block, "POS1", Generator.ORDER_NONE) || null;
	const pos2  = Generator.valueToCode(block, "POS2", Generator.ORDER_NONE) || null;
	const size  = Generator.valueToCode(block, "SIZE",Generator.ORDER_NONE) || null;
	const color = Generator.getFieldValue(block, 'COLOR', Generator.ORDER_NONE);
	const color2= Generator.getFieldValue(block, 'COLOR2', Generator.ORDER_NONE);
        return (
	    `m5unified.lcd_text(${text}, pos: [${pos1}, ${pos2}], pointsize: ${size}, color: ${color}, background: ${color2})\n` 
	);
    };
    
    Generator.m5unified_lcd_pixel = function (block) {
	const pos1  = Generator.valueToCode(block, "POS1", Generator.ORDER_NONE) || null;
	const pos2  = Generator.valueToCode(block, "POS2", Generator.ORDER_NONE) || null;
	const color = Generator.getFieldValue(block, 'COLOR', Generator.ORDER_NONE);
        return (
	    `m5unified.lcd_pixel(pos: [${pos1}, ${pos2}], color: ${color})\n` 
	);
    };

    Generator.m5unified_touch_available = function (block) {
        return [`m5unified.touch_available?`, Generator.ORDER_ATOMIC];
    };

    Generator.m5unified_touch_data = function (block) {
	const axis  = Generator.getFieldValue(block, 'AXIS', Generator.ORDER_NONE);
        return [`m5unified.touch_${axis}`, Generator.ORDER_ATOMIC];
    };

    Generator.m5unified_button = function (block) {
	const button =
	      Generator.getFieldValue(block, 'BUTTON', Generator.ORDER_NONE);
	const operation =
	      Generator.getFieldValue(block, 'OPERATION', Generator.ORDER_NONE);
        return[`m5unified.button_${button}_${operation}`, Generator.ORDER_ATOMIC];
    };  

    Generator.m5unified_imu_available = function (block) {
        return [`m5unified.imu_available?`, Generator.ORDER_ATOMIC];
    };

    Generator.m5unified_imu_data = function (block) {
	const sensor= Generator.getFieldValue(block, 'SENSOR', Generator.ORDER_NONE);
	const axis  = Generator.getFieldValue(block, 'AXIS',   Generator.ORDER_NONE);
        return [`m5unified.imu_${sensor}_${axis}`, Generator.ORDER_ATOMIC];
    };

    Generator.m5unified_imu_temperature = function (block) {
        return [`m5unified.imu_temperature`, Generator.ORDER_ATOMIC];
    };

    Generator.m5unified_speaker_available = function (block) {
        return[`m5unified.speaker_available?`, Generator.ORDER_ATOMIC];
    };

    Generator.m5unified_speaker_set_volume = function (block) {
	const volume =
	      Generator.valueToCode(block, "VOLUME",Generator.ORDER_NONE) || null;
        return (
	    `m5unified.speaker_set_volume( ${volume} ) \n` 
	);
    };

    Generator.m5unified_speaker_note = function (block) {
	const note =
	      Generator.getFieldValue(block, 'NOTE', Generator.ORDER_NONE);
	const octave =
	      Generator.valueToCode(block, "OCTAVE",Generator.ORDER_NONE) || null;
	const duration =
	      Generator.valueToCode(block, "DURATION",Generator.ORDER_NONE) || null;
        return (
	    `m5unified.speaker_note( note: ${note}, octave: ${octave}, duration: ${duration} ) \n` 
	);
    };

    Generator.m5unified_speaker_stop = function (block) {
        return (
	    `m5unified.speaker_stop \n` 
	);
    };
    
    Generator.m5unified_battery_level = function (block) {
        return[`m5unified.battery_level`, Generator.ORDER_ATOMIC];
    };
    
}
