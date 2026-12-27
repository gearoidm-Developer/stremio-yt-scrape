import { addonBuilder } from 'stremio-addon-sdk';
import { createYouTubeClient } from './youtube.js';
import { createHandlers } from './addon_handlers.js';
import registry from './channel_registry.json';

const channels = registry.channels || [];

// Keep one YouTube client per warm Worker isolate. Creating it inside
// buildInterface() would reset all in-memory caches on every HTTP request.
let youtubeClient = null;
let youtubeClientConfig = null;

function getYouTubeClient(env) {
  const config = [
    env.YOUTUBEV3 || '',
    Number(env.YOUTUBE_CACHE_TTL_MS || 1800000),
    Number(env.YOUTUBE_LIVE_CACHE_TTL_MS || 60000)
  ].join(':');
  if (!youtubeClient || youtubeClientConfig !== config) {
    youtubeClient = createYouTubeClient(env.YOUTUBEV3, {
      cacheTtlMs: Number(env.YOUTUBE_CACHE_TTL_MS || 1800000),
      liveCacheTtlMs: Number(env.YOUTUBE_LIVE_CACHE_TTL_MS || 60000)
    });
    youtubeClientConfig = config;
  }
  return youtubeClient;
}

function buildInterface(env, origin) {
  const youtube = getYouTubeClient(env);
  const addon = new addonBuilder({
    id: 'com.gearoidm.youtubechannels',
    version: '0.4.0',
    name: 'YouTube',
    description: 'Browse live broadcasts, scheduled streams, YouTube channels and their uploads.',
    resources: [
      { name: 'catalog', types: ['movie', 'channel'] },
      { name: 'meta', types: ['movie', 'channel'], idPrefixes: ['yt_id:', 'ytvideo:', 'ytchannel:'] },
      { name: 'stream', types: ['movie', 'channel'], idPrefixes: ['yt_id:', 'ytvideo:'] }
    ],
    types: ['movie', 'channel'],
    idPrefixes: ['yt_id:', 'ytvideo:', 'ytchannel:'],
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
    if (url.pathname === '/badge-live.svg' || url.pathname === '/badge-upcoming.svg') {
      const live = url.pathname.endsWith('live.svg');
      const colour = live ? '#ef3340' : '#f2b632';
      const label = live ? 'LIVE' : 'UPCOMING';
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="84" viewBox="0 0 360 84">
        <rect x="2" y="2" width="356" height="80" rx="40" fill="#101216" fill-opacity="0.90" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2"/>
        <circle cx="44" cy="42" r="13" fill="${colour}"/>
        ${live ? '<circle cx="44" cy="42" r="21" fill="none" stroke="#ef3340" stroke-opacity="0.50" stroke-width="4"/>' : ''}
        <text x="76" y="53" fill="#ffffff" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="700" letter-spacing="2">${label}</text>
      </svg>`;
      return new Response(svg, { headers: {
        'content-type': 'image/svg+xml; charset=utf-8',
        'cache-control': 'public, max-age=86400',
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
