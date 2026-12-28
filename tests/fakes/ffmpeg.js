// ---------- Stand-in for ffmpeg ----------
const fs = require('fs');
const args = process.argv.slice(2);
if (args[0] === '-version') { console.log('ffmpeg version 7.1-test'); process.exit(0); }
if (process.env.COUCHWAVE_FAKE_HANG === 'ffmpeg') setTimeout(() => process.exit(1), 20000);
else if (fs.existsSync('slow-split') && args.some(a => a.endsWith('.silent.mp4'))) { fs.appendFileSync('splitting.log', process.pid + '\n'); setTimeout(() => {}, 20000); }
else {
  if (args.includes('-format_whitelist')) fs.appendFileSync('converts.log', args.join(' ') + '\n');
  if (args.includes('-format_whitelist') && args.includes('copy') && /won't copy/.test(fs.readFileSync(args[args.indexOf('-i') + 1], 'latin1'))) { console.error('Could not write header'); process.exit(1); }
  if (args.includes('-progress') && /slow convert/.test(fs.readFileSync(args[args.indexOf('-i') + 1], 'latin1'))) { console.log('out_time_us=21000000\nprogress=continue'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2500); }
  if (args.includes('copy')) fs.writeFileSync(args.find(a => a.endsWith('.m4a')), Buffer.alloc(8 * 1024, 3));
  const silent = args.find(a => a.endsWith('.silent.mp4'));
  if (silent) fs.writeFileSync(silent, Buffer.alloc(48 * 1024, 5));
  const measured = () => console.error('[Parsed_ebur128_0] Summary:\n\n  Integrated loudness:\n    I:          -8.0 LUFS\n    Threshold: -18.0 LUFS');
  if (args.includes('-af') && args.includes('copy')) measured();
  else if (args.includes('-af')) {
    const mine = 'measuring-' + process.pid;
    fs.appendFileSync('measures.log', fs.readdirSync('.').filter(f => f.startsWith('measuring-')).length + '\n');
    fs.writeFileSync(mine, '');
    setTimeout(() => { fs.rmSync(mine, { force: true }); measured(); }, 300);
  }
}
