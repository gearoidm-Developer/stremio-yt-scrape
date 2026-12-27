function createHandlers({ channel, getChannelFeed }) {
  if (!channel || typeof channel.id !== 'string' || typeof channel.catalogId !== 'string') {
    throw new TypeError('A channel with id and catalogId is required.');
  }
  if (typeof getChannelFeed !== 'function') {
    throw new TypeError('getChannelFeed must be a function.');
  }

  function toMetaPreview(video) {
    return {
      id: `ustand:${video.id}`,
      type: 'movie',
      name: video.title,
      poster: video.thumbnail || undefined,
      posterShape: 'landscape',
      description: video.description,
      releaseInfo: video.publishedAt ? new Date(video.publishedAt).toISOString().slice(0, 10) : undefined,
      links: [{
        name: 'YouTube channel',
        category: 'channel',
        url: `https://www.youtube.com/channel/${channel.id}`
      }]
    };
  }

  async function catalogHandler(args = {}) {
    if (args.type !== 'movie' || args.id !== channel.catalogId) return { metas: [] };
    const feed = await getChannelFeed();
    const limit = Number.isInteger(channel.maxVideos) && channel.maxVideos > 0 ? channel.maxVideos : 10;
    return { metas: (feed.videos || []).slice(0, limit).map(toMetaPreview) };
  }

  async function metaHandler(args = {}) {
    if (args.type !== 'movie' || typeof args.id !== 'string' || !args.id.startsWith('ustand:')) {
      return { meta: null };
    }
    const videoId = args.id.slice('ustand:'.length);
    if (!videoId) return { meta: null };
    const feed = await getChannelFeed();
    const video = (feed.videos || []).find(item => item.id === videoId);
    if (!video) return { meta: null };

    return {
      meta: {
        ...toMetaPreview(video),
        background: video.thumbnail || undefined,
        website: video.url,
        behaviorHints: { defaultVideoId: videoId }
      }
    };
  }

  async function streamHandler(args = {}) {
    if (args.type !== 'movie' || typeof args.id !== 'string' || !args.id.startsWith('ustand:')) {
      return { streams: [] };
    }
    const videoId = args.id.slice('ustand:'.length);
    if (!videoId) return { streams: [] };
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
  }

  return { catalogHandler, metaHandler, streamHandler };
}

module.exports = { createHandlers };
