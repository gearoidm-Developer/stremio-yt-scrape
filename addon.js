const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const { getChannelFeed } = require('./youtube');
const { createHandlers } = require('./addon_handlers');
const registry = require('./channel_registry.json');

const channel = registry.channels.find(item => item.enabled && item.browseEnabled);
if (!channel) throw new Error('No enabled browse channel is configured.');

const addon = new addonBuilder({
  id: 'com.gearoidm.youtubechannels',
  version: '0.1.0',
  name: 'YouTube Channels',
  description: 'Browse selected YouTube channels and play their latest uploads.',
  resources: ['catalog', 'meta', 'stream'],
  types: ['movie'],
  idPrefixes: ['ustand:'],
  catalogs: [{
    type: 'movie',
    id: channel.catalogId,
    name: 'The United Stand — Latest Uploads'
  }]
});

const handlers = createHandlers({ channel, getChannelFeed });
addon.defineCatalogHandler(handlers.catalogHandler);
addon.defineMetaHandler(handlers.metaHandler);
addon.defineStreamHandler(handlers.streamHandler);

const port = Number(process.env.PORT || 7000);
serveHTTP(addon.getInterface(), { port });
console.log(`YouTube Channels Stremio add-on listening on port ${port}`);
