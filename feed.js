// Vercel serverless function: /api/feed?type=youtube | instagram | drive
const HANDLE_URL = 'https://www.youtube.com/@code.with_shauryas';
const dec = s => s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'");

async function youtube() {
  let id = process.env.YOUTUBE_CHANNEL_ID;
  if (!id) {
    const html = await (await fetch(HANDLE_URL, { headers: { 'accept-language': 'en' } })).text();
    const m = html.match(/"channelId":"(UC[\w-]{22})"/) || html.match(/channel\/(UC[\w-]{22})/);
    if (!m) return { items: [], message: 'Could not find the channel ID. Set YOUTUBE_CHANNEL_ID in Vercel.' };
    id = m[1];
  }
  const xml = await (await fetch('https://www.youtube.com/feeds/videos.xml?channel_id=' + id)).text();
  const items = [...xml.matchAll(/<entry>[\s\S]*?<\/entry>/g)].slice(0, 9).map(e => {
    const v = (e[0].match(/<yt:videoId>([^<]+)/) || [])[1];
    const t = (e[0].match(/<title>([^<]*)/) || [])[1] || '';
    return v && { title: dec(t), url: 'https://www.youtube.com/watch?v=' + v, thumb: 'https://i.ytimg.com/vi/' + v + '/hqdefault.jpg' };
  }).filter(Boolean);
  return { items, message: 'No videos found yet.' };
}

async function instagram() {
  const t = process.env.INSTAGRAM_ACCESS_TOKEN;
  if (!t) return { items: [], message: 'Instagram feed not connected yet. Follow on Instagram for the latest reels.' };
  const r = await (await fetch('https://graph.instagram.com/me/media?fields=caption,permalink,thumbnail_url,media_url,media_type&limit=9&access_token=' + t)).json();
  if (!r.data) return { items: [], message: 'Instagram token invalid or expired.' };
  return { items: r.data.map(m => ({ title: (m.caption || 'Instagram reel').split('\n')[0].slice(0, 90), url: m.permalink, thumb: m.thumbnail_url || (m.media_type === 'IMAGE' ? m.media_url : '') })) };
}

async function drive() {
  const { GOOGLE_API_KEY: key, DRIVE_FOLDER_ID: folder } = process.env;
  if (!key || !folder) return { items: [], message: 'Source code PDFs will appear here once Google Drive is connected.' };
  const q = encodeURIComponent(`'${folder}' in parents and mimeType='application/pdf' and trashed=false`);
  const r = await (await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=30&fields=files(id,name)&key=${key}`)).json();
  if (!r.files) return { items: [], message: 'Could not read the Drive folder. Make sure it is shared as "Anyone with the link".' };
  return { items: r.files.map(f => ({ title: f.name.replace(/\.pdf$/i, ''), url: 'https://drive.google.com/file/d/' + f.id + '/view' })) };
}

async function github() {
  const u = process.env.GITHUB_USERNAME;
  if (!u) return { items: [], message: 'Set GITHUB_USERNAME in Vercel.' };
  const h = { 'User-Agent': 'code-with-shaurya', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) h.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  const r = await (await fetch('https://api.github.com/users/' + u + '/repos?per_page=100&sort=updated', { headers: h })).json();
  if (!Array.isArray(r)) return { items: [] };
  const items = r.filter(x => !x.fork && !x.archived && x.name.toLowerCase() !== u.toLowerCase() && !(x.topics || []).includes('hide')).map(x => {
    const t = x.topics || [];
    return {
      icon: '</>',
      title: x.name.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      desc: x.description || '',
      live: /^https?:\/\//i.test(x.homepage || '') ? x.homepage : '',
      github: x.html_url,
      status: t.includes('in-development') ? 'In Development' : t.includes('planned') ? 'Planned' : ''
    };
  });
  return { items };
}

module.exports = async (req, res) => {
  const fn = { youtube, instagram, drive, github }[req.query.type];
  if (!fn) return res.status(400).json({ items: [], message: 'Invalid type' });
  try {
    res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate=3600');
    res.status(200).json(await fn());
  } catch (e) {
    res.status(200).json({ items: [], message: 'Could not load right now.' });
  }
};
