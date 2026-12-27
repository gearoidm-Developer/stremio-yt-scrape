const fs = require('fs');

const channelIDs = [
  'UCMmVpVpVB0BMS1OWwvEdWLPoCQ'
];

async function fetchYouTubeData() {
  const apiKey = process.env.YOUTUBEV3;
  if (!apiKey) {
    console.error('API key missing');
    return;
  }

  for (const channelId of channelIDs) {
    try {
      const channelRes = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${channelId}&key=${apiKey}`);
      if (!channelRes.ok) {
        throw new Error(`Channel fetch failed: ${await channelRes.text()}`);
      }
      const channelData = await channelRes.json();
      const uploadsPlaylistId = channelData.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;

      if (!uploadsPlaylistId) {
        console.warn(`No uploads playlist found for ${channelId}`);
        continue;
      }

      const itemsRes = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${uploadsPlaylistId}&maxResults=10&key=${apiKey}`);
      if (!itemsRes.ok) {
        throw new Error(`Playlist items fetch failed: ${await itemsRes.text()}`);
      }
      const itemsData = await itemsRes.json();
      
      const feedItems = itemsData.items.map(item => ({
        id: item.contentDetails.videoId,
        title: item.snippet.title,
        publishedAt: item.contentDetails.videoPublishedAt,
        thumbnail: item.snippet.thumbnails?.high?.url
      }));

      fs.writeFileSync('youtube_feed.json', JSON.stringify(feedItems, null, 2));
      console.log(`Successfully updated youtube_feed.json with ${feedItems.length} items.`);

    } catch (error) {
      console.error(`Error processing ${channelId}:`, error);
    }
  }
}

fetchYouTubeData();
