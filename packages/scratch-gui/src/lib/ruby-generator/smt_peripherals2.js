/**
 * Define Ruby code generator for Sample Blocks
 * @param {RubyGenerator} Generator The RubyGenerator
 * @return {RubyGenerator} same as param.
 */
export default function (Generator) {

    Generator.peripherals2_lcdspi_init = function (block){
        const instance0 =
	      (Generator.valueToCode(block, 'INSTANCE0', Generator.ORDER_NONE)).replace(/"/g, '') || null;
	const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        return (
	    `${instance} = LCDSPI.new( ${instance0}, cs_pin: 14, dc_pin: 27, rst_pin: 33, bl_pin: 32, rotation: 1)\n`
	);
    };

    Generator.peripherals2_lcdspi_clear = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
	const color = Generator.getFieldValue(block, 'COLOR', Generator.ORDER_NONE);
        return (
	    `${instance}.clear(color: ${color})\n` 
	);
    };

    Generator.peripherals2_lcdspi_rect = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
	const pos1  = Generator.valueToCode(block, "POS1", Generator.ORDER_NONE) || null;
	const pos2  = Generator.valueToCode(block, "POS2", Generator.ORDER_NONE) || null;
	const size1 = Generator.valueToCode(block, "SIZE1", Generator.ORDER_NONE) || null;
	const size2 = Generator.valueToCode(block, "SIZE2", Generator.ORDER_NONE) || null;
	const color = Generator.getFieldValue(block, 'COLOR', Generator.ORDER_NONE);
	const fill  = Generator.getFieldValue(block, 'FILL', Generator.ORDER_NONE);
        return (
	    `${instance}.rect(pos: [${pos1}, ${pos2}], size: [${size1}, ${size2}], color: ${color}, fill: ${fill})\n` 
	);
    };

    Generator.peripherals2_lcdspi_circle = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
	const pos1  = Generator.valueToCode(block, "POS1", Generator.ORDER_NONE) || null;
	const pos2  = Generator.valueToCode(block, "POS2", Generator.ORDER_NONE) || null;
	const radius= Generator.valueToCode(block, "RADIUS", Generator.ORDER_NONE) || null;
	const color = Generator.getFieldValue(block, 'COLOR', Generator.ORDER_NONE);
	const fill  = Generator.getFieldValue(block, 'FILL', Generator.ORDER_NONE);
        return (
	    `${instance}.circle(pos: [${pos1}, ${pos2}], radius: ${radius}, color: ${color}, fill: ${fill})\n` 
	);
    };
    
    Generator.peripherals2_lcdspi_line = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
	const pos1  = Generator.valueToCode(block, "POS1", Generator.ORDER_NONE) || null;
	const pos2  = Generator.valueToCode(block, "POS2", Generator.ORDER_NONE) || null;
	const pos3  = Generator.valueToCode(block, "POS3", Generator.ORDER_NONE) || null;
	const pos4  = Generator.valueToCode(block, "POS4", Generator.ORDER_NONE) || null;
	const width = Generator.valueToCode(block, "WIDTH",Generator.ORDER_NONE) || null;
	const color = Generator.getFieldValue(block, 'COLOR', Generator.ORDER_NONE);
        return (
	    `${instance}.line(pos_start: [${pos1}, ${pos2}], pos_end: [${pos3},${pos4}], width: ${width}, color: ${color})\n` 
	);
    };

    Generator.peripherals2_lcdspi_text = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
	const text  = Generator.valueToCode(block, "TEXT", Generator.ORDER_NONE) || null;
	const pos1  = Generator.valueToCode(block, "POS1", Generator.ORDER_NONE) || null;
	const pos2  = Generator.valueToCode(block, "POS2", Generator.ORDER_NONE) || null;
	const size  = Generator.valueToCode(block, "SIZE",Generator.ORDER_NONE) || null;
	const color = Generator.getFieldValue(block, 'COLOR', Generator.ORDER_NONE);
	const color2= Generator.getFieldValue(block, 'COLOR2', Generator.ORDER_NONE);
        return (
	    `${instance}.text(${text}, pos: [${pos1}, ${pos2}], pointsize: ${size}, color: ${color}, background: ${color2})\n` 
	);
    };

    //
    // I2C Sensors
    //
    Generator.peripherals2_i2c_sensor_init = function (block) {
        const instance0 =
	      (Generator.valueToCode(block, 'INSTANCE0', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;	
        const sensor = Generator.getFieldValue(block, 'SENSOR') || null;
        return `${instance} = ${sensor}.new( ${instance0} )\n`;
    };

    Generator.peripherals2_i2c_sensor_read = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        return `${instance}.read\n`;
    };

    Generator.peripherals2_i2c_sensor_read2 = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        return `${instance}.read\n`;
    };
    
    Generator.peripherals2_i2c_sensor_value = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const target = Generator.getFieldValue(block, 'TARGET') || null;
        return [`${instance}.${target}`, Generator.ORDER_ATOMIC];
   };

    //
    // LCD
    //
    Generator.peripherals2_lcd_init = function (block) {
        const instance0 =
	      (Generator.valueToCode(block, 'INSTANCE0', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const sensor = Generator.getFieldValue(block, 'SENSOR') || null;
        return `${instance} = ${sensor}.new( ${instance0} )\n`;
    };

    Generator.peripherals2_lcd_cursor = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const line = Generator.valueToCode(block, 'LINE', Generator.ORDER_NONE) || 1;
        return (
	    `${instance}.cursor(line: ${line})\n`
	);
    };

    Generator.peripherals2_lcd_puts = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const text = Generator.valueToCode(block, 'TEXT', Generator.ORDER_NONE) || null;
        return (
	    `${instance}.puts(${text})\n`
	);
    };

    Generator.peripherals2_lcd_clear = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        return (
	    `${instance}.clear\n`
	);
    };

    //
    // Time
    //
    Generator.peripherals2_time_sync_ntp = function (block) {
        const ntp = Generator.valueToCode(block, 'NTP', Generator.ORDER_NONE) || null;
        return `Time.sync_ntp(${ntp})\n`;
    };

    Generator.peripherals2_time_mktime = function (block) {
	const year = Generator.valueToCode(block, 'YEAR', Generator.ORDER_NONE) || 'nil';
	const mon  = Generator.valueToCode(block, 'MON',  Generator.ORDER_NONE) || 'nil';
	const day  = Generator.valueToCode(block, 'DAY',  Generator.ORDER_NONE) || 'nil';
	const hour = Generator.valueToCode(block, 'HOUR', Generator.ORDER_NONE) || 'nil';
	const min  = Generator.valueToCode(block, 'MIN',  Generator.ORDER_NONE) || 'nil';
	const sec  = Generator.valueToCode(block, 'SEC',  Generator.ORDER_NONE) || 'nil';
        return (
	    `Time.mktime( ${year}, ${mon}, ${day}, ${hour}, ${min}, ${sec} )\n`
	);
    };
    
    Generator.peripherals2_time_now = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        return (
	    `${instance} = Time.now\n`
	);
    };

    Generator.peripherals2_time_value = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const target = Generator.getFieldValue(block, 'TARGET') || null;
        return [`${instance}.${target}`, Generator.ORDER_ATOMIC];
    };

    //
    // Wi-Fi
    //
    Generator.peripherals2_wifi_init = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        return (
	    `${instance} = WLAN.new()\n`
	);
    };

    Generator.peripherals2_wifi_connect = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const ssid = Generator.valueToCode(block, 'SSID', Generator.ORDER_NONE);
        const pass = Generator.valueToCode(block, 'PASS', Generator.ORDER_NONE);
        return (
	    `${instance}.connect(${ssid}, ${pass}) \n`
	);
    };

    Generator.peripherals2_wifi_connected = function (block) {
	const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        return [`${instance}.connected?`, Generator.ORDER_ATOMIC];
    };
    
    Generator.peripherals2_http_get = function (block) {
        const url = Generator.valueToCode(block, 'URL', Generator.ORDER_NONE) || null;
        return [`HTTP.get( ${url} )`, Generator.ORDER_ATOMIC]
    };

    Generator.peripherals2_http_post = function (block) {
        const url  = Generator.valueToCode(block, 'URL',  Generator.ORDER_NONE) || null;
        const data = Generator.valueToCode(block, 'DATA', Generator.ORDER_NONE) || null;
        return [`HTTP.post( ${url}, ${data} )`, Generator.ORDER_ATOMIC];
    };

    //
    // SD
    //
    Generator.peripherals2_sd_init = function (block) {
        const instance0 =
	      (Generator.valueToCode(block, 'INSTANCE0', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const pin = Generator.valueToCode(block, 'PIN', Generator.ORDER_NONE) || null;
	const dir = Generator.valueToCode(block, 'DIR', Generator.ORDER_NONE) || null;
        return (
  	    `${instance} = SDSPI.new(${instance0}, cs_pin:${pin}, mount_point:${dir})\n` 
	);
    };

    Generator.peripherals2_sd_open = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const file = Generator.valueToCode(block, 'FILE', Generator.ORDER_NONE) || null;
        const mode = Generator.getFieldValue(block, 'MODE') || null;
        return (
	    `${instance} = File.open(${file}, "${mode}")\n`
	);
    };

    Generator.peripherals2_sd_puts = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const text = Generator.valueToCode(block, 'TEXT', Generator.ORDER_NONE) || null;
        return (
	    `${instance}.puts(${text})\n`
	);
    };

    Generator.peripherals2_sd_gets = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        const mode = Generator.getFieldValue(block, 'MODE') || null;
        return [`${instance}.${mode}`, Generator.ORDER_ATOMIC];
    };
    
    Generator.peripherals2_sd_close = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        return (
	    `${instance}.close\n`
	);
    };

    Generator.peripherals2_sd_umount = function (block) {
        const instance =
	      (Generator.valueToCode(block, 'INSTANCE', Generator.ORDER_NONE)).replace(/"/g, '') || null;
        return (
	    `${instance}.umount\n`
	);
    };

}

