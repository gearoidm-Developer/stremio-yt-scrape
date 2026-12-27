const fs = require('node:fs/promises');
const path = require('node:path');

const API_BASE = 'https://www.googleapis.com/youtube/v3';
const CHANNEL_ID = 'UCMmVPVb0BwSIOWVeDwlPocQ';
const MAX_RESULTS = 10;
const OUTPUT_PATH = path.join(__dirname, 'youtube_feed.json');
const CACHE_TTL_MS = Number(process.env.YOUTUBE_CACHE_TTL_MS || 10 * 60 * 1000);

let cachedFeed = null;
let cachedAt = 0;
let inFlight = null;

async function youtubeGet(resource, params, apiKey) {
  const url = new URL(`${API_BASE}/${resource}`);
  for (const [key, value] of Object.entries({ ...params, key: apiKey })) {
    url.searchParams.set(key, String(value));
  }

  const response = await fetch(url);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = payload?.error?.message || response.statusText;
    throw new Error(`YouTube API ${resource} request failed (${response.status}): ${reason}`);
  }
  return payload;
}

async function fetchChannelFeed(apiKey = process.env.YOUTUBEV3) {
  if (!apiKey) throw new Error('Missing YOUTUBEV3 environment variable.');

  const channelData = await youtubeGet('channels', {
    part: 'snippet,contentDetails',
    id: CHANNEL_ID,
    maxResults: 1
  }, apiKey);

  const channel = channelData.items?.[0];
  if (!channel) throw new Error(`YouTube returned no channel for ID ${CHANNEL_ID}.`);

  const uploadsPlaylistId = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) throw new Error('YouTube did not return the channel uploads playlist.');

  const playlistData = await youtubeGet('playlistItems', {
    part: 'snippet,contentDetails',
    playlistId: uploadsPlaylistId,
    maxResults: MAX_RESULTS
  }, apiKey);

  const videos = (playlistData.items || [])
    .filter(item => item.contentDetails?.videoId || item.snippet?.resourceId?.videoId)
    .map(item => {
      const videoId = item.contentDetails?.videoId || item.snippet.resourceId.videoId;
      const thumbnails = item.snippet?.thumbnails || {};
      return {
        id: videoId,
        title: item.snippet?.title || 'Untitled video',
        description: item.snippet?.description || '',
        publishedAt: item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || null,
        channelId: channel.id,
        channelTitle: channel.snippet?.title || '',
        thumbnail: thumbnails.maxres?.url || thumbnails.high?.url || thumbnails.medium?.url || thumbnails.default?.url || null,
        thumbnails,
        url: `https://www.youtube.com/watch?v=${videoId}`
      };
    });

  return {
    schemaVersion: 1,
    fetchedAt: new Date().toISOString(),
    channel: {
      id: channel.id,
      title: channel.snippet?.title || 'The United Stand',
      description: channel.snippet?.description || '',
      uploadsPlaylistId
    },
    videos
  };
}

async function readSavedFeed() {
  try {
    return JSON.parse(await fs.readFile(OUTPUT_PATH, 'utf8'));
  } catch {
    return null;
  }
}

async function getChannelFeed({ forceRefresh = false } = {}) {
  if (!forceRefresh && cachedFeed && Date.now() - cachedAt < CACHE_TTL_MS) return cachedFeed;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const fresh = await fetchChannelFeed();
      cachedFeed = fresh;
      cachedAt = Date.now();
      return fresh;
    } catch (error) {
      const saved = await readSavedFeed();
      if (saved?.videos?.length) {
        cachedFeed = saved;
        cachedAt = Date.now();
        console.warn(`Using saved YouTube feed after refresh failed: ${error.message}`);
        return saved;
      }
      throw error;
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

module.exports = { fetchChannelFeed, getChannelFeed, CACHE_TTL_MS };
