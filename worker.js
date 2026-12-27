import { addonBuilder } from 'stremio-addon-sdk';
import { createYouTubeClient } from './youtube.js';
import { createHandlers } from './addon_handlers.js';
import registry from './channel_registry.json';

const channels = registry.channels || [];

function buildInterface(env) {
  const youtube = createYouTubeClient(env.YOUTUBEV3);
  const addon = new addonBuilder({
    id: 'com.gearoidm.youtubechannels',
    version: '0.3.0',
    name: 'YouTube Channels',
    description: 'Browse live broadcasts, upcoming streams, YouTube channels and their uploads.',
    resources: [
      { name: 'catalog', types: ['movie', 'channel'] },
      { name: 'meta', types: ['movie', 'channel'], idPrefixes: ['ytvideo:', 'ytchannel:'] },
      { name: 'stream', types: ['movie', 'channel'], idPrefixes: ['ytvideo:'] }
    ],
    types: ['movie', 'channel'],
    idPrefixes: ['ytvideo:', 'ytchannel:'],
    catalogs: [
      { type: 'movie', id: 'youtube_live_upcoming', name: 'Live & Upcoming' },
      { type: 'channel', id: 'youtube_channels', name: 'YouTube Channels' }
    ]
  });
  const handlers = createHandlers({
    channels,
    getChannelData: youtube.getChannelData,
    getLiveUpcoming: youtube.getLiveUpcoming
  });
  addon.defineCatalogHandler(handlers.catalogHandler);
  addon.defineMetaHandler(handlers.metaHandler);
  addon.defineStreamHandler(handlers.streamHandler);
  return addon.getInterface();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'stremio-youtube-addon', environment: env.ENVIRONMENT || 'unknown' });
    }
    const addonInterface = buildInterface(env);
    return addonInterface(request);
  }
};
