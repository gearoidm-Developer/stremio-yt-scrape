const VIDEO_PREFIX = 'yt_id:';
const LEGACY_VIDEO_PREFIX = 'ytvideo:';
const CHANNEL_PREFIX = 'ytchannel:';

function dublinDateKey(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Dublin', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}


function createHandlers({ channels, getChannelData, getLiveUpcoming, thumbnailBaseUrl = '', now = () => new Date() }) {
  if (!Array.isArray(channels) || channels.length === 0) throw new TypeError('At least one channel is required.');
  if (typeof getChannelData !== 'function' || typeof getLiveUpcoming !== 'function') {
    throw new TypeError('getChannelData and getLiveUpcoming must be functions.');
  }

  const enabledChannels = channels.filter(channel => channel.enabled && channel.browseEnabled);
  const channelBySlug = new Map(enabledChannels.map(channel => [channel.slug, channel]));

  const channelById = new Map(enabledChannels.map(channel => [channel.id, channel]));

  function videoResourceId(video) {
    return video.channelId ? `${VIDEO_PREFIX}${video.channelId}:${video.id}` : `${LEGACY_VIDEO_PREFIX}${video.id}`;
  }

  function parseVideoResourceId(id) {
    if (typeof id !== 'string') return null;
    if (id.startsWith(VIDEO_PREFIX)) {
      const value = id.slice(VIDEO_PREFIX.length);
      const separator = value.indexOf(':');
      if (separator <= 0) return null;
      return { channelId: value.slice(0, separator), videoId: value.slice(separator + 1) };
    }
    if (id.startsWith(LEGACY_VIDEO_PREFIX)) return { channelId: null, videoId: id.slice(LEGACY_VIDEO_PREFIX.length) };
    return null;
  }

  function videoStream(video) {
    return [{ ytId: video.id, title: 'YouTube video', name: 'YouTube' }];
  }

  function videoMeta(video, { broadcast = false } = {}) {
    const live = video.status === 'LIVE NOW';
    const statusPrefix = broadcast ? (live ? '🔴 LIVE · ' : video.status === 'UPCOMING' ? '🟡 UPCOMING · ' : '') : '';
    const statusInfo = live
      ? 'LIVE NOW'
      : video.status === 'UPCOMING' && video.scheduledStartTime
        ? `UPCOMING · ${new Date(video.scheduledStartTime).toLocaleString('en-IE', { timeZone: 'Europe/Dublin' })}`
        : video.publishedAt ? new Date(video.publishedAt).toISOString().slice(0, 10) : undefined;
    return {
      id: videoResourceId(video),
      type: 'movie',
      name: `${statusPrefix}${video.title}`,
      poster: video.thumbnail || undefined,
      posterShape: 'landscape',
      description: video.description || '',
      releaseInfo: statusInfo,
      genres: broadcast ? [live ? 'LIVE' : 'UPCOMING'] : undefined,
      links: [{ name: video.channelTitle || 'YouTube channel', category: 'channel', url: `https://www.youtube.com/channel/${video.channelId}` }]
    };
  }

  async function catalogHandler(args = {}) {
    if (args.type === 'movie' && args.id === 'youtube_live_upcoming') {
      const currentTime = new Date(now()).getTime();
      const cutoffTime = currentTime + 48 * 60 * 60 * 1000;
      const broadcasts = await getLiveUpcoming(channels).catch(error => {
        console.warn(`Live / Scheduled lookup unavailable: ${error.message}`);
        return [];
      });
      const filtered = broadcasts.filter(video => {
        if (video.status === 'LIVE NOW') return true;
        if (video.status !== 'UPCOMING' || !video.scheduledStartTime) return false;
        const scheduledTime = new Date(video.scheduledStartTime).getTime();
        return Number.isFinite(scheduledTime) && scheduledTime >= currentTime && scheduledTime <= cutoffTime;
      });
      return { metas: filtered.map(video => videoMeta(video, { broadcast: true })) };
    }
    if (args.type === 'movie' && args.id === 'youtube_todays_uploads') {
      const today = dublinDateKey(now());
      // Refresh live status first. Its batched channels.list call also primes
      // channel metadata, avoiding a second channels.list call per channel below.
      const broadcasts = await getLiveUpcoming(channels).catch(error => {
        console.warn(`Live status lookup unavailable while building today's uploads: ${error.message}`);
        return [];
      });
      const channelFeeds = await Promise.all(enabledChannels.map(async channel => {
        try {
          return await getChannelData(channel, { includePlaylists: false });
        } catch (error) {
          console.warn(`Today's uploads unavailable for ${channel.name}: ${error.message}`);
          return { videos: [] };
        }
      }));
      const broadcastIds = new Set(broadcasts.map(video => video.id));
      const uploads = channelFeeds.flatMap(data => data.videos || [])
        .filter(video => dublinDateKey(video.publishedAt) === today && !broadcastIds.has(video.id))
        .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
      const unique = [...new Map(uploads.map(video => [video.id, video])).values()];
      return { metas: unique.map(video => videoMeta(video)) };
    }
    if (args.type === 'channel' && args.id === 'youtube_channels') {
      const metas = await Promise.all(enabledChannels.map(async channel => {
        let data = null;
        try {
          data = await getChannelData(channel, { includePlaylists: false });
        } catch (error) {
          console.warn(`Channel metadata unavailable for ${channel.name}: ${error.message}`);
        }
        return {
          id: `${CHANNEL_PREFIX}${channel.slug}`,
          type: 'channel',
          name: channel.name,
          poster: channel.poster || data?.channel?.thumbnail || undefined,
          posterShape: 'square',
          background: channel.background || data?.channel?.thumbnail || undefined,
          description: data?.channel?.description || `Browse ${channel.name} videos and playlists.`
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
      let data;
      try {
        data = await getChannelData(channel);
      } catch (error) {
        console.warn(`Channel detail unavailable for ${channel.name}: ${error.message}`);
        return { meta: { id: args.id, type: 'channel', name: channel.name, poster: channel.poster || undefined, posterShape: 'square', description: `YouTube data is temporarily unavailable for ${channel.name}.`, videos: [] } };
      }
      return {
        meta: {
          id: args.id,
          type: 'channel',
          name: channel.name,
          description: data.channel.description || `Browse ${channel.name} videos and playlists.`,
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
            id: videoResourceId(video),
            title: video.title,
            released: video.publishedAt || undefined,
            thumbnail: video.thumbnail || undefined,
            overview: video.description || undefined,
            // Embed the same YouTube stream descriptor used by the stream handler.
            // This lets clients consume playback directly from the channel metadata.
            streams: videoStream(video)
          }))
        }
      };
    }

    if (args.type === 'movie' && typeof args.id === 'string' && args.id.startsWith(VIDEO_PREFIX)) {
      const parsedVideo = parseVideoResourceId(args.id);
      if (!parsedVideo?.videoId) return { meta: null };
      const { videoId, channelId } = parsedVideo;
      const candidateChannels = channelId && channelById.has(channelId)
        ? [channelById.get(channelId)]
        : enabledChannels;
      for (const channel of candidateChannels) {
        try {
          const data = await getChannelData(channel, { includePlaylists: false });
          const video = (data.videos || []).find(item => item.id === videoId);
          if (video) {
            return { meta: {
            ...videoMeta(video),
            background: video.thumbnail || undefined,
            website: video.url,
            // Movie metadata normally implies one video with the same ID as the
            // meta item. Supplying its stream explicitly avoids relying only on
            // a follow-up stream-resource lookup on clients with limited support.
            videos: [{ id: args.id, title: video.title, released: video.publishedAt || undefined, thumbnail: video.thumbnail || undefined, overview: video.description || undefined, streams: videoStream(video) }],
            behaviorHints: { defaultVideoId: videoId }
          } };
          }
        } catch (error) {
          console.warn(`Video metadata lookup failed for ${channel.name}: ${error.message}`);
        }
      }
      try {
        const broadcasts = await getLiveUpcoming(channels);
        const broadcast = broadcasts.find(item => item.id === videoId);
        if (broadcast) {
          return { meta: {
            ...videoMeta(broadcast, { broadcast: true }),
            background: broadcast.thumbnail || undefined,
            website: broadcast.url,
            videos: [{ id: args.id, title: broadcast.title, released: broadcast.publishedAt || undefined, thumbnail: broadcast.thumbnail || undefined, overview: broadcast.description || undefined, streams: videoStream(broadcast) }],
            behaviorHints: { defaultVideoId: videoId }
          } };
        }
      } catch (error) {
        console.warn(`Broadcast metadata lookup failed for ${videoId}: ${error.message}`);
      }
      // Preserve the playable YouTube identifier even if metadata APIs temporarily fail.
      if (/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
        return { meta: {
          id: args.id,
          type: 'movie',
          name: 'YouTube video',
          posterShape: 'landscape',
          videos: [{ id: args.id, title: 'YouTube video', streams: [{ ytId: videoId, title: 'YouTube video', name: 'YouTube' }] }],
          behaviorHints: { defaultVideoId: videoId }
        } };
      }
      return { meta: null };
    }
    return { meta: null };
  }

  async function streamHandler(args = {}) {
    if (!['movie', 'channel'].includes(args.type) || typeof args.id !== 'string' || !args.id.startsWith(VIDEO_PREFIX)) return { streams: [] };
    const videoId = args.id.slice(VIDEO_PREFIX.length);
    if (!videoId) return { streams: [] };
    // Stremio's YouTube resolver only needs the canonical 11-character video ID.
    // Avoid re-querying every channel and the live index during playback: the catalog
    // and metadata handlers already provide the display title, while these lookups can
    // exhaust Cloudflare's per-invocation subrequest budget and block playback.
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return { streams: [] };
    return { streams: [{ ytId: videoId, title: 'YouTube video', name: 'YouTube' }] };
  }

  return { catalogHandler, metaHandler, streamHandler };
}

module.exports = { createHandlers, VIDEO_PREFIX, LEGACY_VIDEO_PREFIX, CHANNEL_PREFIX, dublinDateKey };
