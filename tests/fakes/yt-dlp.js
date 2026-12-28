// ---------- Stand-in for yt-dlp ----------
const fs = require('fs');
const args = process.argv.slice(2);
if (!args.includes('--ignore-config')) fs.appendFileSync('yt-dlp-own-settings.log', args.join(' ') + '\n');
let target = args[args.length - 1];
if (args.at(-2) === '-a') {
  const note = what => fs.appendFileSync('early.log', `${what}\t${process.pid}\n`);
  note('waiting');
  if (fs.existsSync('early-breaks')) process.exit(1);
  process.stderr.write('Reading URLs from STDIN - EOF (Ctrl+Z) to end:\n');
  target = fs.readFileSync(0, 'utf8').trim();
  if (!target) process.exit(2);
  note('used');
  if (/\s#|[^ -~]/.test(target)) { console.error('ERROR: garbled'); process.exit(1); }
  if (fs.existsSync('early-fails')) process.exit(1);
  target = `ytsearch5:${new URL(target).searchParams.get('search_query')}`;
}
const idOf = url => (/[?&]v=([\w-]{11})/.exec(url) || /youtu\.be\/([\w-]{11})/.exec(url) || [])[1] || 'unknownid00';
const utf8 = args[args.indexOf('--encoding') + 1] === 'utf-8' && args.includes('--encoding');
const text = t => (utf8 ? t : t.replace(/[^\x00-\x7e]/gu, '�'));

if (args.includes('--version')) { console.log('2026.10.26'); process.exit(0); }
const cookies = args.findIndex(a => a === '--cookies' || a === '--cookies-from-browser');
if (cookies >= 0) fs.appendFileSync('cookies-used.log', `${args.includes('--flat-playlist') ? 'list' : 'download'} ${args[cookies]} ${args[cookies + 1]}\n`);

const sites = args.indexOf('--use-extractors');
const js = args.indexOf('--js-runtimes');
if (!args.includes('-U')) fs.appendFileSync('yt-dlp-js.log', `${js >= 0 ? args[js + 1] : 'none'}\n`);
if (!args.includes('-U')) fs.appendFileSync('yt-dlp-sites.log', `${args.includes('--flat-playlist') ? 'list' : 'download'} ${sites >= 0 ? args[sites + 1] : 'any'}\n`);

if (args.includes('-U')) {
  for (const l of fs.existsSync('early.log') ? fs.readFileSync('early.log', 'utf8').split('\n').filter(Boolean) : []) { try { process.kill(Number(l.split('\t')[1]), 0); fs.appendFileSync('update-checks.log', 'one was still waiting\n'); } catch {} }
  fs.appendFileSync('update-checks.log', 'checked\n');
  if (fs.existsSync('yt-dlp-cant-update')) { console.error('ERROR: You installed yt-dlp with pip or using the wheel from PyPi; Use that to update'); process.exit(1); }
  if (fs.existsSync('yt-dlp-update')) console.log('Updating to stable@2026.11.01 from yt-dlp/yt-dlp ...\nUpdated yt-dlp to stable@2026.11.01 from yt-dlp/yt-dlp');
  else console.log('yt-dlp is up to date (stable@2026.10.26 from yt-dlp/yt-dlp)');
  process.exit(0);
}

if (args.includes('--flat-playlist')) {
  const mine = `reading-${process.pid}`;
  const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
  fs.appendFileSync('list-reads.log', `${fs.readdirSync('.').filter(f => f.startsWith('reading-') && alive(Number(f.slice(8)))).length}\n`);
  fs.writeFileSync(mine, '');
  process.on('exit', () => fs.rmSync(mine, { force: true }));
  const max = Number(args[args.indexOf('--playlist-end') + 1]) || Infinity;
  let rows = 0;
  const row = (id, duration, title, playlist = 'NA', live = 'NA') => { if (rows++ < max) console.log(text([id, duration, id.startsWith('noch') ? '' : `Channel ${id}`, live, title, playlist].join('\t'))); };
  const q = target.replace(/^ytsearch\d*:/, '');
  if (target.startsWith('scsearch')) {
    const sc = (id, len, title, link) => console.log(text([id, len, 'Some Band', 'NA', title, 'NA', link].join('\t')));
    sc('1', '30.0', 'Only a preview', 'https://soundcloud.com/band/preview');
    sc('2', '200.5', 'A whole song', 'https://soundcloud.com/band/whole-song');
    sc('3', '210', 'Not from there', 'http://192.168.1.1/x');
    if (/endless/.test(target)) { for (let i = 1; i <= 4; i++) sc(`e${i}`, '180', `Endless ${i}`, `https://soundcloud.com/band/endless-${i}`); setTimeout(() => {}, 20000); return; }
    process.exit(0);
  }
  setTimeout(() => {
    const mix = /[?&]list=RD([\w-]{11})/.exec(target);
    if (mix) fs.appendFileSync('mix-requests.log', `${mix[1]}\t${Date.now()}\n`);
    if (mix && mix[1].startsWith('rate')) {
      console.error('ERROR: [youtube:tab] HTTP Error 429: Too Many Requests');
      process.exit(1);
    } else if (mix && mix[1].startsWith('nomx')) {
      console.error(`WARNING: [youtube:tab] Unable to recognize playlist. Downloading just video ${mix[1]}`);
      row(mix[1], '30', `Not music ${mix[1]}`);
    } else if (mix && mix[1].startsWith('many')) {
      const hash = require('crypto').createHash('md5').update(mix[1]).digest('hex');
      for (let k = 0; k < 30; k++) row(('m' + k.toString(36).padStart(2, '0') + hash).slice(0, 11), '200', `Band ${k} - Song ${k} ${mix[1]}`);
    } else if (mix) {
      const seed = mix[1], hash = require('crypto').createHash('md5').update(seed).digest('hex'), id = n => (n + hash).slice(0, 11);
      row(seed, '200', `Song ${seed}`);
      if (seed.startsWith('brkn')) row(('fail_perm' + hash).slice(0, 11), '200', `Broken Band - Never Downloads ${seed}`);
      row(id('a'), '210', `Song ${seed} - B side`);
      row(id('b'), '190', `Other Band - Fresh Pick ${seed}`);
      row(id('c'), '3600', `Other Band - Full Album ${seed}`);
      row(id('d'), '30', `Jingle - Too Short ${seed}`);
      row(id('e'), '220', `Third Act - Another One ${seed}`);
      row(id('f'), '900', `Fourth Band - Long Song ${seed}`);
      row(id('g'), '1500', `Fifth Band - Too Long ${seed}`);
    } else if (/[?&]list=PLbig/.test(target)) {
      for (let i = 1; i <= 150; i++) row(`bigp_${String(i).padStart(6, '0')}`, '200', `Big song ${i}`, 'Big Playlist');
    } else if (/[?&]list=PLlive/.test(target)) {
      row('plive_00001', '100', 'Playlist song 1', 'Live Playlist');
      row('plive_00002', 'NA', 'Live right now', 'Live Playlist', 'is_live');
      row('plive_00003', 'NA', 'A premiere tomorrow', 'Live Playlist', 'is_upcoming');
      row('plive_00004', '130', 'A stream from last week', 'Live Playlist', 'was_live');
      row('plive_00005', 'NA', 'No length given', 'Live Playlist');
      row('plive_00006', '14400', 'Playlist song 6 (4 hours)', 'Live Playlist');
    } else if (!target.startsWith('ytsearch')) {
      row('plist_00001', '100', 'Playlist song 1', 'Test Playlist');
      row('plist_00002', '110', '[Private video]', 'Test Playlist');
      row('plist_00003', '120', 'Playlist song 3', 'Test Playlist');
      row('plist_00004', '130', 'Playlist song 4', 'Test Playlist');
      row('plist_long1', '14400', 'Playlist song 5 (4 hours)', 'Test Playlist');
    } else if (q.startsWith('ratelimit')) {
      console.error('ERROR: [youtube:search] HTTP Error 429: Too Many Requests');
      process.exit(1);
    } else if (q.startsWith('five')) {
      const tag = q.slice(4).replace(/\W/g, '').padStart(9, '0').slice(-9);
      for (let k = 1; k <= 5; k++) row(`${k}v${tag}`, '200', `${q} - result ${k}`);
    } else if (q.startsWith('toolong')) {
      row('toolong0001', '14400', `${q} (4 hours)`);
      row('toolong0002', 'NA', `${q} (live)`, 'NA', 'is_live');
    } else if (q === 'a-ha Take On Me') {
      row('aha_sun0001', '254', 'a-ha - The Sun Always Shines on T.V. (Official Video)');
      row('aha_take001', '244', 'a-ha - Take On Me (Official Video) [4K]');
      row('aha_live001', '325', 'A-ha Take On Me live 2017');
    } else if (q !== 'nothing') {
      const id = first => (first + q.replace(/\W/g, '') + '0000000000').slice(0, 11);
      row(id('L'), 'NA', `${q} (live)`);
      row(id('1'), /long/.test(q) ? '14400' : '180', `${q} - top result`);
      row(id('2'), '200', `${q} - second result`);
    }
    process.exit(0);
  }, /stuck/.test(q) ? 20000 : /slow/.test(q) ? 1500 : 0);
} else {
  const template = args[args.indexOf('-o') + 1];
  if (/%/.test(template.replace(/%%/g, ''))) { console.error('ERROR: invalid output template'); process.exit(1); }
  const out = template.replace(/%%/g, '%');
  const id = idOf(target);
  const part = out + '.part';
  try { fs.writeFileSync(part, ''); } catch {}
  if (id.startsWith('stall_')) { fs.writeFileSync(part, Buffer.alloc(1000)); setTimeout(() => process.exit(1), 20000); return; }
  if (id.startsWith('merge_')) {
    const merging = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'ignore' });
    fs.writeFileSync('merging-pid', String(merging.pid));
    setTimeout(() => process.exit(1), 20000);
    return;
  }
  if (/\/hugefile/.test(target)) { fs.writeFileSync(part, Buffer.alloc(3 * 1024 * 1024)); setTimeout(() => process.exit(1), 20000); return; }
  const says = fs.existsSync('site-says.json') && Object.entries(JSON.parse(fs.readFileSync('site-says.json', 'utf8'))).find(([end]) => target.endsWith(end));
  if (says) { fs.appendFileSync('download-tries.log', `${says[0]}\n`); fs.rmSync(part, { force: true }); console.error(`ERROR: ${says[1]}`); process.exit(1); }
  const growing = id.startsWith('slow_') && setInterval(() => { try { fs.appendFileSync(part, Buffer.alloc(1024)); } catch {} }, 100);
  if (id.startsWith('slow_')) console.log('~50 100 h264 none');
  const finish = () => {
    if (id.startsWith('slow_')) console.log('~100 100 h264 none\n~5 10 none mp4a');
    clearInterval(growing);
    fs.rmSync(part, { force: true });
    fs.appendFileSync('download-tries.log', `${id}\t${Date.now()}\n`);
    if (id.startsWith('fail_perm')) { console.error(`ERROR: [youtube] ${id}: Video unavailable`); process.exit(1); }
    if (id.startsWith('fail_sign')) { console.error(`ERROR: [youtube] ${id}: Please sign in. This helps protect our community. Use --cookies-from-browser or --cookies for the authentication.`); process.exit(1); }
    if (id.startsWith('fail_temp')) { console.error('ERROR: unable to download video data: HTTP Error 403: Forbidden'); process.exit(1); }
    if (id.startsWith('fail_503')) { console.error('ERROR: unable to download video data: HTTP Error 503: Service Unavailable'); process.exit(1); }
    if (id.startsWith('fail_format')) { console.error(`ERROR: [youtube] ${id}: Requested format is not available. Use --list-formats for a list of available formats`); process.exit(1); }
    if (id.startsWith('fail_rate')) { console.error('ERROR: unable to download video data: HTTP Error 429: Too Many Requests'); process.exit(1); }
    if (id.startsWith('fail_age')) { console.error(`ERROR: [youtube] ${id}: Sign in to confirm your age. This video may be inappropriate for some users.`); process.exit(1); }
    if (id.startsWith('fail_priv')) { console.error(`ERROR: [youtube] ${id}: Private video. Sign in if you've been granted access to this video`); process.exit(1); }
    if (id.startsWith('fail_memb')) { console.error(`ERROR: [youtube] ${id}: Join this channel to get access to members-only content like this video, and other exclusive perks.`); process.exit(1); }
    if (/soundcloud/.test(target) && fs.existsSync('soundcloud-pushes-back')) { console.error('ERROR: [soundcloud] 1: Unable to download JSON metadata: HTTP Error 429: Too Many Requests'); process.exit(1); }
    if (idOf(target) !== 'unknownid00' && fs.existsSync('youtube-pushes-back')) {
      console.error(fs.readFileSync('youtube-pushes-back', 'utf8') === 'rate' ? 'ERROR: unable to download video data: HTTP Error 429: Too Many Requests'
        : fs.readFileSync('youtube-pushes-back', 'utf8') === 'session' ? `ERROR: [youtube] ${id}: Video unavailable. This content isn't available, try again later. Your account has been rate-limited by YouTube for up to an hour.`
        : `ERROR: [youtube] ${id}: Sign in to confirm you’re not a bot. Use --cookies-from-browser or --cookies for the authentication.`);
      process.exit(1);
    }
    if (id.startsWith('live_')) process.exit(0);
    const duration = id.startsWith('shrt_') ? 3 : id.startsWith('nolen') ? 'NA' : id.startsWith('long_') ? 14400 : 200;
    const max = /^duration <=\? (\d+)$/.exec(args[args.indexOf('--break-match-filters') + 1] || '');
    if (args.includes('--break-match-filters') && max && typeof duration === 'number' && duration > +max[1]) process.exit(101);
    fs.writeFileSync(out, Buffer.alloc(64 * 1024, 7));
    const channel = id.startsWith('noch') ? '' : id.startsWith('uni_') ? 'Chaîne Café' : id.startsWith('topi') ? 'Some Artist - Topic' : `Channel ${id}`;
    console.log(text(`${duration}\t${channel}\t${id.startsWith('uni_') ? 'Café – Déjà Vu 🎵' : id.startsWith('tab_') ? 'Left\tRight' : id.startsWith('two_lines') ? 'First line\n2nd line' : `Song ${id}`}`));
    process.exit(0);
  };
  if (id.startsWith('slow_held')) { const held = setInterval(() => { if (!fs.existsSync('let-go')) return; clearInterval(held); finish(); }, 50); return; }
  setTimeout(finish, id.startsWith('slow_') ? 1500 : 50);
}
