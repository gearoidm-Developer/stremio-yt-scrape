const fs = require('fs');
const xml2js = require('xml2js');

const channelIds = [
  'UCMmVpVB0BMSlOWvwEDWLPoCQ' // Replace with your target channel IDs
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

      if (!response.ok) {
        console.error(`Failed to fetch channel ${id}: HTTP ${response.status} - ${response.statusText}`);
        const errorText = await response.text();
        console.error('Response body:', errorText.substring(0, 500));
        continue;
      }

      const xml = await response.text();
      console.log('--- Raw XML Start ---');
      console.log(xml.substring(0, 1000));
      console.log('--- Raw XML End ---');

      const result = await parser.parseStringPromise(xml);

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
      console.error(`Error processing channel ${id}:`, err);
    }
  }

  const output = JSON.stringify(metas, null, 2);
  fs.writeFileSync('youtube_feed.json', output);
}

fetchYouTubeFeeds();
