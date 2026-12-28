// ---------- Twitch: clips and past streams ----------
module.exports = {
  key: 'twitch', name: 'Twitch', color: '#9146ff',
  plays: 'clips and past streams',
  hosts: ['twitch.tv'],
  same: [
    [/^https:\/\/(?:www\.|m\.)?twitch\.tv\/(?:\w+\/)?clip\/([\w-]+)$/, 'https://clips.twitch.tv/$1'],
    [/^https:\/\/(?:www\.|m\.)?twitch\.tv\/(?:videos|\w+\/v(?:ideo)?)\/(\d+)$/, 'https://www.twitch.tv/videos/$1'],
  ],
  links: [{ link: /^https:\/\/clips\.twitch\.tv\/[\w-]+$/, reads: 'twitch:clips' }, { link: /^https:\/\/www\.twitch\.tv\/videos\/\d+$/, reads: 'twitch:vod' }],
  nothing: 'Livestreams aren\'t supported',
  logo: '<path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/>',
};
