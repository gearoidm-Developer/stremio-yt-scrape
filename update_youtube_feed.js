const fs = require('fs');

const channelIDs = [
  'UCMmvVpVB0BMS10WvwEdWLPoCQ', // Replace with your target channel IDs
];

async function fetchYouTubeFeeds() {
  const metas = [];
  const apiKey = process.env.YOUTUBEV3;

  for (const id of channelIDs) {
    try {
      console.log('API key:', apiKey);
      const searchRes = await fetch(
        `https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${id}&type=video&order=date&maxResults=50&key=${apiKey}&q=`
      );

      if (!searchRes.ok) {
        console.error(`Failed to fetch search results for ${id}: HTTP ${searchRes.status}`);
        const errorText = await searchRes.text();
        continue;
      }

      const searchData = await searchRes.json();
      const items = searchData.items || [];

      for (const item of items) {
        const snippet = item.snippet;
        const videoId = item.id?.videoId;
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
      console.error(await searchRes.text());
    }
  }

  fs.writeFileSync('youtube_feed.json', JSON.stringify(metas, null, 2));
  console.log('Successfully updated youtube_feed.json');
}

fetchYouTubeFeeds();
