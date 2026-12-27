const fs = require('fs');

const channelIds =
  [
    'UCMmVpVBOBMS10WvwEDwLPoCQ', // Replace with your target channel IDs
  ];

async function fetchYouTubeFeeds() {
  const metas = [];
  const apiKey = process.env.YOUTUBEV3;

  for (const id of channelIds) {
    try {
      // 1. Get uploads playlist ID for the channel
          console.log('API key:', apiKey);
      const channelRes = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?id=${id}&part=contentDetails&key=${apiKey}`
      );
      if (!channelRes.ok) {
        console.error(`Failed to fetch channel details for ${id}: HTTP ${channelRes.status}`)
        const errorText = await channelRes.text();
        continue;
      }
      const channelData = await channelRes.json();
      const uploadsPlaylistId = channelData.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;

      if (!uploadsPlaylistId) {
        console.error(`No uploads playlist found for channel ${id}`);
        continue;
      }

      // 2. Fetch recent videos from the uploads playlist
      const playlistRes = await fetch(
        `https://www.googleapis.com/youtube/v3/playlistItems?playlistId=${uploadsPlaylistId}&part=snippet&maxResults=10&key=${apiKey}`
      );
      if (!playlistRes.ok) {
        console.error(`Failed to fetch playlist items for ${id}: HTTP ${playlistRes.status}`);
        const errorText = await playlistRes.text();
        continue;
      }
      const playlistData = await playlistRes.json();
      const items = playlistData.items || [];
        console.log(JSOM.stringify(playlistData, null, 2));
      for (const item of items) {
        const snippet = item.snippet;
        const videoId = snippet?.resourceId?.videoId;
        const videoTitle = snippet?.title;

        if (videoTitle && videoId) {
          metas.push({
            id: `yt_${videoId}`,
            name: videoTitle,
            type: 'other',
            poster: `https://i3.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            posterShape: 'landscape',
          });
        }
      }
    } catch (err) {
      console.error(err);
    }
  }

  fs.writeFileSync('youtube_feed.json', JSON.stringify(metas, null, 2));
  console.log('Successfully updated youtube_feed.json');
}

fetchYouTubeFeeds();
