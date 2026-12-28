// ---------- Stand-in for ffprobe ----------
if (process.argv[2] === '-version') console.log('ffprobe version 7.1-test');
else if (process.argv.includes('json')) {
  const text = require('fs').readFileSync(process.argv.at(-1), 'latin1').replace(/^[^]{4}ftyp.{4}/, '');
  require('fs').appendFileSync('converts.log', process.argv.slice(2).join(' ') + '\n');
  if (text.startsWith('not a video')) { console.error('Invalid data found when processing input'); process.exit(1); }
  const sound = { index: 1, codec_type: 'audio', codec_name: 'aac' }, picture = { index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p', width: 1280, height: 720 };
  if (text.startsWith('late sound')) sound.start_time = '1.5';
  console.log(JSON.stringify({ streams: text.startsWith('sound only') ? [sound] : [picture, sound], format: text.startsWith('no length') ? {} : { duration: text.startsWith('far too long') ? '14400' : '42' } }));
} else if (process.argv.includes('packet=pts_time')) console.log('0.0\n61.5\n60.9\nN/A');
else console.log('42');
