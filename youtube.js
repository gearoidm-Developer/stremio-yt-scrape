const API_BASE = 'https://www.googleapis.com/youtube/v3';
const CACHE_TTL_MS = 30 * 60 * 1000;
const LIVE_CACHE_TTL_MS = 60 * 1000;

function createYouTubeClient(apiKey, { cacheTtlMs = CACHE_TTL_MS, liveCacheTtlMs = LIVE_CACHE_TTL_MS, liveFeedCacheTtlMs = liveCacheTtlMs } = {}) {
  const channelCache = new Map();
  const channelInfoCache = new Map();
  const liveFeedCache = new Map();
  const liveCache = { value: null, cachedAt: 0, inFlight: null };

  async function youtubeGet(resource, params) {
    if (!apiKey) throw new Error('Missing YOUTUBEV3 environment variable.');
    const url = new URL(`${API_BASE}/${resource}`);
    for (const [key, value] of Object.entries({ ...params, key: apiKey })) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
    const response = await fetch(url);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(`YouTube API ${resource} request failed (${response.status}): ${payload?.error?.message || response.statusText}`);
    }
    return payload;
  }

  function thumbnailFrom(thumbnails = {}) {
    return thumbnails.maxres?.url || thumbnails.standard?.url || thumbnails.high?.url || thumbnails.medium?.url || thumbnails.default?.url || null;
  }

  async function fetchChannelData(channel, { includePlaylists = true } = {}) {
    let item = channelInfoCache.get(channel.id);
    if (!item) {
      const channelResponse = await youtubeGet('channels', {
        part: 'snippet,contentDetails,statistics',
        id: channel.id,
        maxResults: 1
      });
      item = channelResponse.items?.[0];
      if (!item) throw new Error(`YouTube returned no channel for ID ${channel.id}.`);
      channelInfoCache.set(channel.id, item);
    }

    const uploadsPlaylistId = item.contentDetails?.relatedPlaylists?.uploads;
    const [uploadsResponse, playlistsResponse] = await Promise.all([
      uploadsPlaylistId ? youtubeGet('playlistItems', {
        part: 'snippet,contentDetails',
        playlistId: uploadsPlaylistId,
        maxResults: channel.maxVideos || 50
      }) : Promise.resolve({ items: [] }),
      includePlaylists ? youtubeGet('playlists', {
        part: 'snippet,contentDetails',
        channelId: channel.id,
        maxResults: 50
      }) : Promise.resolve({ items: [] })
    ]);

    const videos = (uploadsResponse.items || []).map(entry => {
      const videoId = entry.contentDetails?.videoId || entry.snippet?.resourceId?.videoId;
      if (!videoId) return null;
      return {
        id: videoId,
        title: entry.snippet?.title || 'Untitled video',
        description: entry.snippet?.description || '',
        publishedAt: entry.contentDetails?.videoPublishedAt || entry.snippet?.publishedAt || null,
        thumbnail: thumbnailFrom(entry.snippet?.thumbnails),
        url: `https://www.youtube.com/watch?v=${videoId}`,
        channelId: item.id,
        channelTitle: item.snippet?.title || channel.name
      };
    }).filter(Boolean);

    const playlists = (playlistsResponse.items || []).map(playlist => ({
      id: playlist.id,
      title: playlist.snippet?.title || 'Untitled playlist',
      description: playlist.snippet?.description || '',
      thumbnail: thumbnailFrom(playlist.snippet?.thumbnails),
      itemCount: playlist.contentDetails?.itemCount || 0,
      url: `https://www.youtube.com/playlist?list=${playlist.id}`
    }));

    return {
      channel: {
        id: item.id,
        title: item.snippet?.title || channel.name,
        description: item.snippet?.description || '',
        customUrl: item.snippet?.customUrl || null,
        thumbnail: thumbnailFrom(item.snippet?.thumbnails),
        uploadsPlaylistId,
        subscriberCount: item.statistics?.subscriberCount || null,
        videoCount: item.statistics?.videoCount || null,
        url: `https://www.youtube.com/channel/${item.id}`
      },
      videos,
      playlists,
      fetchedAt: new Date().toISOString()
    };
  }

  async function getChannelData(channel, { forceRefresh = false, includePlaylists = true } = {}) {
    // Keep the light uploads cache separate from full channel-detail data.
    // Catalogue and playback lookups do not need the extra playlists.list request.
    const cacheKey = `${channel.id}:${includePlaylists ? 'full' : 'uploads'}`;
    const cached = channelCache.get(cacheKey);
    if (!forceRefresh && cached?.value && Date.now() - cached.cachedAt < cacheTtlMs) return cached.value;
    if (cached?.inFlight) return cached.inFlight;

    const entry = cached || { value: null, cachedAt: 0, inFlight: null };
    entry.inFlight = (async () => {
      try {
        const fresh = await fetchChannelData(channel, { includePlaylists });
        entry.value = fresh;
        entry.cachedAt = Date.now();
        return fresh;
      } catch (error) {
        if (entry.value) {
          console.warn(`Using cached channel data for ${channel.name}: ${error.message}`);
          return entry.value;
        }
        throw error;
      } finally {
        entry.inFlight = null;
      }
    })();
    channelCache.set(cacheKey, entry);
    return entry.inFlight;
  }

  async function fetchLiveUpcoming(channels) {
    // Live monitoring has its own short-lived feed cache. It must not depend on
    // the much longer cache used by Today's Uploads and channel Recent Uploads.
    const eligible = channels.filter(channel => channel.enabled && channel.monitorLive);
    const now = Date.now();
    const staleChannels = eligible.filter(channel => {
      const cached = liveFeedCache.get(channel.id);
      return !cached?.value || now - cached.cachedAt >= liveFeedCacheTtlMs;
    });

    // YouTube accepts up to 50 channel IDs in channels.list. Resolve all missing
    // uploads-playlist IDs in one request instead of one request per channel.
    const channelItems = new Map();
    if (staleChannels.length) {
      try {
        const response = await youtubeGet('channels', {
          part: 'snippet,contentDetails,statistics',
          id: staleChannels.map(channel => channel.id).join(','),
          maxResults: 50
        });
        for (const item of response.items || []) {
          channelItems.set(item.id, item);
          channelInfoCache.set(item.id, item);
        }
      } catch (error) {
        console.warn(`Live channel lookup failed: ${error.message}`);
      }
    }

    const channelFeeds = await Promise.all(eligible.map(async channel => {
      const cached = liveFeedCache.get(channel.id);
      if (cached?.value && now - cached.cachedAt < liveFeedCacheTtlMs) return cached.value;
      try {
        const channelItem = channelItems.get(channel.id);
        const uploadsPlaylistId = channelItem?.contentDetails?.relatedPlaylists?.uploads || cached?.uploadsPlaylistId;
        if (!uploadsPlaylistId) {
          if (cached?.value) return cached.value;
          return null;
        }
        const response = await youtubeGet('playlistItems', {
          part: 'snippet,contentDetails',
          playlistId: uploadsPlaylistId,
          maxResults: 20
        });
        const videos = (response.items || []).map(entry => {
          const videoId = entry.contentDetails?.videoId || entry.snippet?.resourceId?.videoId;
          if (!videoId) return null;
          return {
            id: videoId,
            title: entry.snippet?.title || 'Untitled video',
            description: entry.snippet?.description || '',
            publishedAt: entry.contentDetails?.videoPublishedAt || entry.snippet?.publishedAt || null,
            thumbnail: thumbnailFrom(entry.snippet?.thumbnails),
            channelId: channel.id,
            channelTitle: channelItem?.snippet?.title || channel.name
          };
        }).filter(Boolean);
        const value = { uploadsPlaylistId, videos };
        liveFeedCache.set(channel.id, { value, cachedAt: Date.now() });
        return value;
      } catch (error) {
        console.warn(`Live feed lookup failed for ${channel.name} (${channel.id}): ${error.message}`);
        return cached?.value || null;
      }
    }));

    const candidates = channelFeeds.flatMap((data, index) =>
      (data?.videos || []).map(video => ({
        ...video,
        channelId: video.channelId || eligible[index].id,
        channelTitle: video.channelTitle || eligible[index].name
      }))
    );
    const byId = new Map(candidates.map(video => [video.id, video]));
    const ids = [...byId.keys()];
    if (!ids.length) return [];

    // Batch video details in groups of 50. With 16 channels and 20 candidates
    // each, this is at most 7 videos.list calls (plus 1 channels.list and
    // 16 playlistItems.list calls) on a cold live-feed cache.
    const details = [];
    for (let offset = 0; offset < ids.length; offset += 50) {
      const batch = ids.slice(offset, offset + 50);
      try {
        const response = await youtubeGet('videos', {
          part: 'snippet,liveStreamingDetails',
          id: batch.join(','),
          maxResults: 50
        });
        details.push(...(response.items || []));
      } catch (error) {
        console.warn(`Live video details lookup failed: ${error.message}`);
      }
    }

    return details.filter(video => {
      const status = video.snippet?.liveBroadcastContent;
      return status === 'live' || status === 'upcoming' ||
        Boolean(video.liveStreamingDetails?.scheduledStartTime && !video.liveStreamingDetails?.actualEndTime);
    }).map(video => {
      const base = byId.get(video.id) || {};
      const live = video.snippet?.liveBroadcastContent === 'live' ||
        Boolean(video.liveStreamingDetails?.actualStartTime && !video.liveStreamingDetails?.actualEndTime);
      return {
        ...base,
        id: video.id,
        title: video.snippet?.title || base.title || 'Untitled broadcast',
        description: video.snippet?.description || base.description || '',
        thumbnail: thumbnailFrom(video.snippet?.thumbnails) || base.thumbnail,
        channelId: video.snippet?.channelId || base.channelId,
        channelTitle: video.snippet?.channelTitle || base.channelTitle,
        publishedAt: video.snippet?.publishedAt || base.publishedAt || null,
        scheduledStartTime: video.liveStreamingDetails?.scheduledStartTime || null,
        actualStartTime: video.liveStreamingDetails?.actualStartTime || null,
        status: live ? 'LIVE NOW' : 'UPCOMING',
        url: `https://www.youtube.com/watch?v=${video.id}`
      };
    }).sort((a, b) => {
      if (a.status !== b.status) return a.status === 'LIVE NOW' ? -1 : 1;
      return new Date(a.scheduledStartTime || a.publishedAt || 0) - new Date(b.scheduledStartTime || b.publishedAt || 0);
    });
  }

  async function getLiveUpcoming(channels, { forceRefresh = false } = {}) {
    if (!forceRefresh && liveCache.value && Date.now() - liveCache.cachedAt < liveCacheTtlMs) return liveCache.value;
    if (liveCache.inFlight) return liveCache.inFlight;
    liveCache.inFlight = (async () => {
      try {
        const fresh = await fetchLiveUpcoming(channels);
        liveCache.value = fresh;
        liveCache.cachedAt = Date.now();
        return fresh;
      } catch (error) {
        if (liveCache.value) {
          console.warn(`Using cached live/upcoming results: ${error.message}`);
          return liveCache.value;
        }
        throw error;
      } finally {
        liveCache.inFlight = null;
      }
    })();
    return liveCache.inFlight;
  }

  return { fetchChannelData, getChannelData, fetchLiveUpcoming, getLiveUpcoming };
}

module.exports = { createYouTubeClient, CACHE_TTL_MS, LIVE_CACHE_TTL_MS };
