
const fs = require('fs');

async function fetchYouTubeData() {
  const apiKey = process.env.YOUTUBEV3;

  // Verified United Stand channel ID
  const channelId = 'UCMmVPVb0BwSIOWVeDwlPocQ';

  const playlistRes = await fetch(
    `https://www.googleapis.com/youtube/v3/playlists?part=id&channelId=${channelId}&maxResults=50&key=${apiKey}`
  );

  if (!playlistRes.ok) {
    throw new Error(
      `Failed to fetch playlists: ${await playlistRes.text()}`
    );
  }

  const playlistData = await playlistRes.json();
  const playlists = playlistData.items || [];

  const playlistPromises = playlists.map(playlist =>
    fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${playlist.id}&maxResults=50&key=${apiKey}`
    )
      .then(res => {
        if (!res.ok) {
          throw new Error(
            `Failed to fetch items for playlist ${playlist.id}`
          );
        }
        return res.json();
      })
      .then(data => data.items || [])
  );

  const nestedVideos = await Promise.all(playlistPromises);

  const flatVideos = nestedVideos.flat();

  flatVideos.sort(
    (a, b) =>
      new Date(b.snippet.publishedAt) -
      new Date(a.snippet.publishedAt)
  );

  const topTen = flatVideos.slice(0, 10);

  console.log(JSON.stringify(topTen, null, 2));

  return topTen;
}

fetchYouTubeData().catch(err => console.error(err));
