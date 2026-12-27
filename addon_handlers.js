const VIDEO_PREFIX = 'ytvideo:';
const CHANNEL_PREFIX = 'ytchannel:';

function createHandlers({ channels, getChannelData, getLiveUpcoming }) {
  if (!Array.isArray(channels) || channels.length === 0) throw new TypeError('At least one channel is required.');
  if (typeof getChannelData !== 'function' || typeof getLiveUpcoming !== 'function') {
    throw new TypeError('getChannelData and getLiveUpcoming must be functions.');
  }

  const enabledChannels = channels.filter(channel => channel.enabled && channel.browseEnabled);
  const channelById = new Map(enabledChannels.map(channel => [channel.id, channel]));
  const channelBySlug = new Map(enabledChannels.map(channel => [channel.slug, channel]));

  function videoMeta(video, { broadcast = false } = {}) {
    const live = video.status === 'LIVE NOW';
    return {
      id: `${VIDEO_PREFIX}${video.id}`,
      type: 'movie',
      name: video.title,
      poster: video.thumbnail || undefined,
      posterShape: 'landscape',
      description: video.description || '',
      releaseInfo: live ? 'LIVE NOW' : video.scheduledStartTime ? `Scheduled ${new Date(video.scheduledStartTime).toLocaleString('en-IE', { timeZone: 'Europe/Dublin' })}` : (video.publishedAt ? new Date(video.publishedAt).toISOString().slice(0, 10) : undefined),
      links: [{ name: video.channelTitle || 'YouTube channel', category: 'channel', url: `https://www.youtube.com/channel/${video.channelId}` }]
    };
  }

  async function catalogHandler(args = {}) {
    if (args.type === 'movie' && args.id === 'youtube_live_upcoming') {
      const broadcasts = await getLiveUpcoming(channels);
      return { metas: broadcasts.map(video => videoMeta(video, { broadcast: true })) };
    }
    if (args.type === 'channel' && args.id === 'youtube_channels') {
      const metas = await Promise.all(enabledChannels.map(async channel => {
        const data = await getChannelData(channel);
        return {
          id: `${CHANNEL_PREFIX}${channel.slug}`,
          type: 'channel',
          name: data.channel.title,
          poster: data.channel.thumbnail || channel.poster,
          posterShape: 'square',
          background: channel.background || data.channel.thumbnail || undefined,
          description: data.channel.description || `Browse ${channel.name} videos and playlists.`
        };
      }));
      return { metas };
    }
    return { metas: [] };
  }

  async function metaHandler(args = {}) {
    if (args.type === 'channel' && typeof args.id === 'string' && args.id.startsWith(CHANNEL_PREFIX)) {
      const slug = args.id.slice(CHANNEL_PREFIX.length);
      const channel = channelBySlug.get(slug);
      if (!channel) return { meta: null };
      const data = await getChannelData(channel);
      return {
        meta: {
          id: args.id,
          type: 'channel',
          name: data.channel.title,
          description: data.channel.description,
          poster: channel.poster || data.channel.thumbnail || undefined,
          posterShape: 'square',
          background: channel.background || data.channel.thumbnail || undefined,
          website: data.channel.url,
          links: [
            { name: 'Open YouTube channel', category: 'YouTube', url: data.channel.url },
            ...data.playlists.map(playlist => ({
              name: `${playlist.title} (${playlist.itemCount})`,
              category: 'Playlists',
              url: playlist.url
            }))
          ],
          videos: data.videos.map(video => ({
            id: `${VIDEO_PREFIX}${video.id}`,
            title: video.title,
            released: video.publishedAt || undefined,
            thumbnail: video.thumbnail || undefined,
            overview: video.description || undefined
          }))
        }
      };
    }

    if (args.type === 'movie' && typeof args.id === 'string' && args.id.startsWith(VIDEO_PREFIX)) {
      const videoId = args.id.slice(VIDEO_PREFIX.length);
      if (!videoId) return { meta: null };
      for (const channel of enabledChannels) {
        const data = await getChannelData(channel);
        const video = data.videos.find(item => item.id === videoId);
        if (video) {
          return { meta: { ...videoMeta(video), background: video.thumbnail || undefined, website: video.url, behaviorHints: { defaultVideoId: videoId } } };
        }
      }
      const broadcasts = await getLiveUpcoming(channels);
      const broadcast = broadcasts.find(item => item.id === videoId);
      if (!broadcast) return { meta: null };
      return { meta: { ...videoMeta(broadcast), background: broadcast.thumbnail || undefined, website: broadcast.url, behaviorHints: { defaultVideoId: videoId } } };
    }
    return { meta: null };
  }

  async function streamHandler(args = {}) {
    // Videos embedded in a Stremio channel detail page are requested as type=channel;
    // standalone Live & Upcoming entries are requested as type=movie.
    if (!['movie', 'channel'].includes(args.type) || typeof args.id !== 'string' || !args.id.startsWith(VIDEO_PREFIX)) return { streams: [] };
    const videoId = args.id.slice(VIDEO_PREFIX.length);
    if (!videoId) return { streams: [] };
    let video = null;
    for (const channel of enabledChannels) {
      const data = await getChannelData(channel);
      video = data.videos.find(item => item.id === videoId);
      if (video) break;
    }
    if (!video) {
      const broadcasts = await getLiveUpcoming(channels);
      video = broadcasts.find(item => item.id === videoId);
    }
    if (!video) return { streams: [] };
    return { streams: [{ ytId: video.id, title: video.title, name: video.status === 'LIVE NOW' ? 'YouTube Live' : 'YouTube' }] };
  }

  return { catalogHandler, metaHandler, streamHandler };
}

module.exports = { createHandlers, VIDEO_PREFIX, CHANNEL_PREFIX };
