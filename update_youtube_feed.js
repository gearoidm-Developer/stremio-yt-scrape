const fs = require('fs');

const channelIDs = [
  'UCMmVpVPvBOBMS10WvwEdWLPoCQ', // Replace with your target channel IDs
];

async function fetchYouTubeFeeds() {
  const metas = [];
  const apiKey = process.env.YOUTUBEV3;

  for (const id of channelIDs) {
    try {
      console.log('API key:', apiKey);
      
      // Fetch playlists for the channel
      const playlistRes = await fetch(
        `https://www.googleapis.com/youtube/v3/playlists?part=snippet&channelId=${id}&key=${apiKey}`
      );

      if (!playlistRes.ok) {
        console.error(`Failed to fetch playlists for ${id}: HTTP ${playlistRes.status}`);
        const errorText = await playlistRes.text();
        console.error(errorText);
        continue;
      }

      const playlistData = await playlistRes.json();
      const playlists = playlistData.items || [];

      // Iterate through each playlist to fetch its items
      for (const playlist of playlists) {
        const playlistId = playlist.id;
        let nextPageToken = '';

        do {
          const itemsRes = await fetch(
            `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${playlistId}&maxResults=50&pageToken=${nextPageToken}&key=${apiKey}`
          );

          if (!itemsRes.ok) {
            console.error(`Failed to fetch playlist items for ${playlistId}: HTTP ${itemsRes.status}`);
            break;
          }

          const itemsData = await itemsRes.json();
          const items = itemsData.items || [];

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

          nextPageToken = itemsData.nextPageToken || '';
        } while (nextPageToken);
      }

    } catch (err) {
      console.error(err);
    }
  }

  fs.writeFileSync('youtube_feed.json', JSON.stringify(metas, null, 2));
  console.log('Successfully updated youtube_feed.json');
}

fetchYouTubeFeeds();
