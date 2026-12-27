const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const { createYouTubeClient } = require('./youtube');
const { createHandlers } = require('./addon_handlers');
const registry = require('./channel_registry.json');

const channels = registry.channels || [];
if (!channels.some(channel => channel.enabled && channel.browseEnabled)) {
  throw new Error('No enabled browse channels are configured.');
}

const youtube = createYouTubeClient(process.env.YOUTUBEV3, {
  cacheTtlMs: Number(process.env.YOUTUBE_CACHE_TTL_MS || 3600000),
  liveCacheTtlMs: Number(process.env.YOUTUBE_LIVE_CACHE_TTL_MS || 3600000)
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
  getLiveUpcoming: youtube.getLiveUpcoming
});
addon.defineCatalogHandler(handlers.catalogHandler);
addon.defineMetaHandler(handlers.metaHandler);
addon.defineStreamHandler(handlers.streamHandler);

const port = Number(process.env.PORT || 7000);
serveHTTP(addon.getInterface(), { port });
console.log(`YouTube Channels Stremio add-on listening on port ${port}`);
