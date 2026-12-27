import { addonBuilder } from 'stremio-addon-sdk';
import { createYouTubeClient } from './youtube.js';
import { createHandlers } from './addon_handlers.js';
import registry from './channel_registry.json';

const channels = registry.channels || [];

function buildInterface(env, origin) {
  const youtube = createYouTubeClient(env.YOUTUBEV3, {
    cacheTtlMs: Number(env.YOUTUBE_CACHE_TTL_MS || 3600000),
    liveCacheTtlMs: Number(env.YOUTUBE_LIVE_CACHE_TTL_MS || 3600000)
  });
  const addon = new addonBuilder({
    id: 'com.gearoidm.youtubechannels',
    version: '0.4.0',
    name: 'YouTube',
    description: 'Browse live broadcasts, scheduled streams, YouTube channels and their uploads.',
    resources: [
      { name: 'catalog', types: ['movie', 'channel'] },
      { name: 'meta', types: ['movie', 'channel'], idPrefixes: ['ytvideo:', 'ytchannel:'] },
      { name: 'stream', types: ['movie', 'channel'], idPrefixes: ['ytvideo:'] }
    ],
    types: ['movie', 'channel'],
    idPrefixes: ['ytvideo:', 'ytchannel:'],
    catalogs: [
      { type: 'movie', id: 'youtube_live_upcoming', name: 'YouTube - Live / Scheduled' },
      { type: 'movie', id: 'youtube_todays_uploads', name: "YouTube - Today's Uploads" },
      { type: 'channel', id: 'youtube_channels', name: 'YouTube - Channels' }
    ]
  });
  const handlers = createHandlers({
    channels,
    getChannelData: youtube.getChannelData,
    getLiveUpcoming: youtube.getLiveUpcoming,
    thumbnailBaseUrl: origin
  });
  addon.defineCatalogHandler(handlers.catalogHandler);
  addon.defineMetaHandler(handlers.metaHandler);
  addon.defineStreamHandler(handlers.streamHandler);
  return addon.getInterface();
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }
  });
}

function parseExtra(value) {
  if (!value) return {};
  return Object.fromEntries(value.split('&').filter(Boolean).map(part => {
    const [key, ...rest] = part.split('=');
    return [decodeURIComponent(key), decodeURIComponent(rest.join('='))];
  }));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, OPTIONS',
        'access-control-allow-headers': 'content-type'
      }});
    }
    if (url.pathname === '/thumbnail.svg') {
      const source = url.searchParams.get('src') || '';
      const status = url.searchParams.get('status') === 'LIVE' ? 'LIVE' : 'UPCOMING';
      const scheduled = url.searchParams.get('time') || '';
      let imageUrl;
      try {
        imageUrl = new URL(source);
      } catch {
        return json({ error: 'Invalid thumbnail source' }, 400);
      }
      if (imageUrl.protocol !== 'https:' || !['i.ytimg.com', 'yt3.ggpht.com'].includes(imageUrl.hostname)) {
        return json({ error: 'Thumbnail host is not allowed' }, 400);
      }
      const xml = value => String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
      }[char]));
      const localTime = scheduled && Number.isFinite(Date.parse(scheduled))
        ? new Intl.DateTimeFormat('en-IE', {
            timeZone: 'Europe/Dublin', day: '2-digit', month: 'short',
            hour: '2-digit', minute: '2-digit', hour12: false
          }).format(new Date(scheduled))
        : '';
      const label = status === 'LIVE' ? 'LIVE' : (localTime ? `UPCOMING · ${localTime}` : 'UPCOMING');
      const badgeWidth = Math.max(112, Math.min(390, 52 + label.length * 15));
      const colour = status === 'LIVE' ? '#ef3340' : '#f2b632';
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1280" height="720" viewBox="0 0 1280 720">
        <image href="${xml(imageUrl.href)}" xlink:href="${xml(imageUrl.href)}" width="1280" height="720" preserveAspectRatio="xMidYMid slice"/>
        <rect x="34" y="30" width="${badgeWidth}" height="58" rx="29" fill="#101216" fill-opacity="0.88" stroke="#ffffff" stroke-opacity="0.16"/>
        <circle cx="64" cy="59" r="9" fill="${colour}"/>
        ${status === 'LIVE' ? '<circle cx="64" cy="59" r="15" fill="none" stroke="#ef3340" stroke-opacity="0.45" stroke-width="3"/>' : ''}
        <text x="88" y="68" fill="#ffffff" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="700" letter-spacing="1.2">${xml(label)}</text>
      </svg>`;
      return new Response(svg, { headers: {
        'content-type': 'image/svg+xml; charset=utf-8',
        'cache-control': 'public, max-age=60',
        'access-control-allow-origin': '*'
      }});
    }
    if (url.pathname === '/health') {
      return json({ ok: true, service: 'stremio-youtube-addon', environment: env.ENVIRONMENT || 'unknown' });
    }
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

    const addon = buildInterface(env, url.origin);
    if (url.pathname === '/manifest.json') return json(addon.manifest);

    const match = url.pathname.match(/^\/(catalog|meta|stream)\/([^/]+)\/([^/]+?)(?:\/([^/]+))?\.json$/);
    if (!match) return json({ error: 'Not found' }, 404);

    const [, resource, type, rawId, rawExtra] = match;
    const id = decodeURIComponent(rawId);
    const extra = parseExtra(rawExtra);
    try {
      // stremio-addon-sdk 1.6.x expects positional arguments: get(resource, type, id, extra).
      const result = await addon.get(resource, type, id, extra);
      return json(result);
    } catch (error) {
      console.error(`Add-on request failed: ${resource}/${type}/${id}`, error);
      return json(resource === 'catalog' ? { metas: [] } : resource === 'meta' ? { meta: null } : { streams: [] });
    }
  }
};
