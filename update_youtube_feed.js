const channelIds = [
  'UCMmVPVb0BwSIOWVeDwlPocQ' // Replace with your target channel IDs
];

async function fetchYouTubeFeeds() {
  const metas = [];

  for (const id of channelIds) {
    try {
      const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`);
      const xml = await response.text();

      // Extract entry blocks
      const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
      let entryMatch;

      while ((entryMatch = entryRegex.exec(xml)) !== null) {
        const entry = entryMatch[1];
        
        const titleMatch = entry.match(/<title>(.*?)<\/title>/);
        const linkMatch = entry.match(/<yt:videoId>(.*?)<\/yt:videoId>/);

        if (titleMatch && linkMatch) {
          const videoTitle = titleMatch[1]
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>');
          const videoId = linkMatch[1];

          metas.push({
            id: `yt_${videoId}`,
            name: videoTitle,
            type: 'other',
            poster: `https://i3.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            posterShape: 'landscape'
          });
        }
      }
    } catch (err) {
      console.error(`Error fetching channel ${id}:`, err);
    }
  }

  return JSON.stringify({ metas }, null, 2);
}

// Log output to be saved as your JSON file
fetchYouTubeFeeds().then(data => console.log(data));
