const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const { getChannelData, getLiveUpcoming } = require('./youtube');
const { createHandlers } = require('./addon_handlers');
const registry = require('./channel_registry.json');

const channels = registry.channels || [];
if (!channels.some(channel => channel.enabled && channel.browseEnabled)) {
  throw new Error('No enabled browse channels are configured.');
}

const addon = new addonBuilder({
  id: 'com.gearoidm.youtubechannels',
  version: '0.2.0',
  name: 'YouTube Channels',
  description: 'Browse live broadcasts, upcoming streams, YouTube channels and their uploads.',
  resources: [
    { name: 'catalog', types: ['movie', 'channel'] },
    { name: 'meta', types: ['movie', 'channel'], idPrefixes: ['ytvideo:', 'ytchannel:'] },
    { name: 'stream', types: ['movie'], idPrefixes: ['ytvideo:'] }
  ],
  types: ['movie', 'channel'],
  idPrefixes: ['ytvideo:', 'ytchannel:'],
  catalogs: [
    { type: 'movie', id: 'youtube_live_upcoming', name: 'Live & Upcoming' },
    { type: 'channel', id: 'youtube_channels', name: 'YouTube Channels' }
  ]
});

const handlers = createHandlers({ channels, getChannelData, getLiveUpcoming });
addon.defineCatalogHandler(handlers.catalogHandler);
addon.defineMetaHandler(handlers.metaHandler);
addon.defineStreamHandler(handlers.streamHandler);

const port = Number(process.env.PORT || 7000);
serveHTTP(addon.getInterface(), { port });
console.log(`YouTube Channels Stremio add-on listening on port ${port}`);
