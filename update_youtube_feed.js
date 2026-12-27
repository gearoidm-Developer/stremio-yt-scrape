const fs = require('fs');
const xml2js = require('xml2js');

const channelIds = [
  'UCMmVpVB0BwSIOWVedWlPocQ' // Replace with your target channel IDs
];

async function fetchYouTubeFeeds() {
  const metas = [];
  const parser = new xml2js.Parser({ explicitArray: false });

  for (const id of channelIds) {
    try {
      const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; GitHubActions/2.0; +https://github.com/actions)'
        }
      });
      const xml = await response.text();
      const result = await parser.parseStringPromise(xml);
      
      console.log('Parsed XML structure:', JSON.stringify(result, null, 2));

      if (result && result.feed && result.feed.entry) {
        const entries = Array.isArray(result.feed.entry) ? result.feed.entry : [result.feed.entry];

        for (const entry of entries) {
          const videoTitle = entry.title;
          const videoId = entry['yt:videoId'] || (entry.id && entry.id.replace('yt:video:', ''));

          if (videoTitle && videoId) {
            metas.push({
              id: `yt_${videoId}`,
              name: videoTitle,
              type: 'other',
              poster: `https://i3.ytimg.com/vi/${videoId}/hqdefault.jpg`,
              posterShape: 'landscape'
            });
          }
        }
      }
    } catch (err) {
      console.error(`Error fetching channel ${id}:`, err);
    }
  }

  const output = JSON.stringify({ metas }, null, 2);
  fs.writeFileSync('youtube_feed.json', output);
}

fetchYouTubeFeeds();
