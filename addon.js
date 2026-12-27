const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const { getChannelFeed } = require('./youtube');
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

function toMetaPreview(video) {
  const id = `ustand:${video.id}`;
  return {
    id,
    type: 'movie',
    name: video.title,
    poster: video.thumbnail || undefined,
    posterShape: 'landscape',
    description: video.description,
    releaseInfo: video.publishedAt ? new Date(video.publishedAt).toISOString().slice(0, 10) : undefined,
    links: [{ name: 'YouTube channel', category: 'channel', url: `https://www.youtube.com/channel/${channel.id}` }]
  };
}

addon.defineCatalogHandler(async args => {
  if (args.type !== 'movie' || args.id !== channel.catalogId) return { metas: [] };
  const feed = await getChannelFeed();
  return { metas: (feed.videos || []).slice(0, channel.maxVideos || 10).map(toMetaPreview) };
});

addon.defineMetaHandler(async args => {
  if (args.type !== 'movie' || !args.id.startsWith('ustand:')) return { meta: null };
  const videoId = args.id.slice('ustand:'.length);
  const feed = await getChannelFeed();
  const video = (feed.videos || []).find(item => item.id === videoId);
  if (!video) return { meta: null };

  return {
    meta: {
      ...toMetaPreview(video),
      poster: video.thumbnail || undefined,
      background: video.thumbnail || undefined,
      description: video.description,
      runtime: undefined,
      website: video.url,
      behaviorHints: { defaultVideoId: videoId }
    }
  };
});

addon.defineStreamHandler(async args => {
  if (args.type !== 'movie' || !args.id.startsWith('ustand:')) return { streams: [] };
  const videoId = args.id.slice('ustand:'.length);
  const feed = await getChannelFeed();
  const video = (feed.videos || []).find(item => item.id === videoId);
  if (!video) return { streams: [] };

  return {
    streams: [{
      ytId: video.id,
      title: video.title,
      name: 'YouTube'
    }]
  };
});

const port = Number(process.env.PORT || 7000);
serveHTTP(addon.getInterface(), { port });
console.log(`YouTube Channels Stremio add-on listening on port ${port}`);
