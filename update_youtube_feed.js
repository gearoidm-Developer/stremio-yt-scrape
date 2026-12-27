const fs = require('node:fs/promises');
const path = require('node:path');

const API_BASE = 'https://www.googleapis.com/youtube/v3';
const CHANNEL_ID = 'UCMmVPVb0BwSIOWVeDwlPocQ';
const MAX_RESULTS = 10;
const OUTPUT_PATH = path.join(__dirname, 'youtube_feed.json');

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

async function fetchYouTubeData() {
  const apiKey = process.env.YOUTUBEV3;
  if (!apiKey) throw new Error('Missing YOUTUBEV3 environment variable.');

  // Resolve the channel's canonical uploads playlist rather than searching
  // across its public playlists, which can omit uploads or duplicate videos.
  const channelData = await youtubeGet('channels', {
    part: 'snippet,contentDetails',
    id: CHANNEL_ID,
    maxResults: 1,
  }, apiKey);

  const channel = channelData.items?.[0];
  if (!channel) throw new Error(`YouTube returned no channel for ID ${CHANNEL_ID}.`);

  const uploadsPlaylistId = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) throw new Error(`No uploads playlist was returned for channel ${CHANNEL_ID}.`);

  const playlistData = await youtubeGet('playlistItems', {
    part: 'snippet,contentDetails',
    playlistId: uploadsPlaylistId,
    maxResults: MAX_RESULTS,
  }, apiKey);

  const videos = (playlistData.items || [])
    .filter(item => item.contentDetails?.videoId || item.snippet?.resourceId?.videoId)
    .map(item => {
      const videoId = item.contentDetails?.videoId || item.snippet.resourceId.videoId;
      const thumbnails = item.snippet?.thumbnails || {};
      return {
        id: videoId,
        title: item.snippet?.title || '',
        description: item.snippet?.description || '',
        publishedAt: item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || null,
        channelId: channel.id,
        channelTitle: channel.snippet?.title || item.snippet?.channelTitle || '',
        thumbnail: thumbnails.maxres?.url || thumbnails.high?.url || thumbnails.medium?.url || thumbnails.default?.url || null,
        thumbnails,
        url: `https://www.youtube.com/watch?v=${videoId}`,
      };
    });

  const feed = {
    schemaVersion: 1,
    fetchedAt: new Date().toISOString(),
    channel: {
      id: channel.id,
      title: channel.snippet?.title || '',
      description: channel.snippet?.description || '',
      uploadsPlaylistId,
    },
    videos,
  };

  const json = `${JSON.stringify(feed, null, 2)}\n`;
  const tempPath = `${OUTPUT_PATH}.tmp`;
  await fs.writeFile(tempPath, json, 'utf8');
  await fs.rename(tempPath, OUTPUT_PATH);

  console.log(`Saved ${videos.length} recent uploads for ${feed.channel.title} to youtube_feed.json.`);
  return feed;
}

fetchYouTubeData().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
