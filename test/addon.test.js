const test = require('node:test');
const assert = require('node:assert/strict');
const registry = require('../channel_registry.json');
const { createHandlers, VIDEO_PREFIX, LEGACY_VIDEO_PREFIX, CHANNEL_PREFIX } = require('../addon_handlers');

const channels = registry.channels;
const united = channels[0];
const whyFiles = channels[1];
const unitedVideos = [
  { id: 'abc12300001', channelId: united.id, title: 'Latest United Stand video', description: 'United update', publishedAt: '2026-12-26T18:30:00.000Z', thumbnail: 'https://img.example/abc12300001.jpg', url: 'https://www.youtube.com/watch?v=abc12300001' },
  { id: 'def45600001', channelId: united.id, title: 'Previous United Stand video', description: 'Previous update', publishedAt: '2026-12-25T12:00:00.000Z', thumbnail: 'https://img.example/def45600001.jpg', url: 'https://www.youtube.com/watch?v=def45600001' }
];
const whyFilesVideos = [
  { id: 'xyz78900001', channelId: whyFiles.id, title: 'The Why Files episode', description: 'A mystery', publishedAt: '2026-12-24T12:00:00.000Z', thumbnail: 'https://img.example/xyz78900001.jpg', url: 'https://www.youtube.com/watch?v=xyz78900001' }
];
const channelData = new Map([
  [united.id, { channel: { id: united.id, title: united.name, description: 'United channel', url: 'https://youtube.com/@theunitedstand' }, videos: unitedVideos, playlists: [{ id: 'pl1', title: 'United playlists', itemCount: 4, url: 'https://www.youtube.com/playlist?list=pl1' }] }],
  [whyFiles.id, { channel: { id: whyFiles.id, title: whyFiles.name, description: 'Mystery channel', url: 'https://youtube.com/@thewhyfiles' }, videos: whyFilesVideos, playlists: [{ id: 'pl2', title: 'Why Files playlists', itemCount: 8, url: 'https://www.youtube.com/playlist?list=pl2' }] }]
]);
const broadcasts = [
  { id: 'live0000001', title: 'United Stand live now', status: 'LIVE NOW', channelId: united.id, channelTitle: united.name, thumbnail: 'https://img.example/live.jpg', url: 'https://youtube.com/watch?v=live0000001' },
  { id: 'up001000001', title: 'Why Files premiere', status: 'UPCOMING', channelId: whyFiles.id, channelTitle: whyFiles.name, scheduledStartTime: '2026-12-28T19:00:00.000Z', thumbnail: 'https://img.example/up.jpg', url: 'https://youtube.com/watch?v=up001000001' },
  { id: 'nextweek001', title: 'Beyond 48 hours', status: 'UPCOMING', channelId: whyFiles.id, channelTitle: whyFiles.name, scheduledStartTime: '2026-12-31T19:00:00.000Z', thumbnail: 'https://img.example/next.jpg', url: 'https://youtube.com/watch?v=nextweek001' }
];

function makeHandlers() {
  let feedCalls = 0;
  let liveCalls = 0;
  const handlers = createHandlers({
    channels,
    thumbnailBaseUrl: 'https://staging.example.workers.dev',
    getChannelData: async channel => { feedCalls += 1; return channelData.get(channel.id) || { channel: { id: channel.id, title: channel.name, description: channel.name, url: 'https://youtube.com/channel/' + channel.id }, videos: [], playlists: [] }; },
    getLiveUpcoming: async () => { liveCalls += 1; return broadcasts; },
    now: () => new Date('2026-12-28T12:00:00.000Z')
  });
  return { ...handlers, counts: () => ({ feedCalls, liveCalls }) };
}

test('registry contains the configured enabled channels', () => {
  assert.equal(channels.length, 16);
  assert.deepEqual(channels.slice(0, 2).map(channel => channel.name), ['The United Stand', 'The Why Files']);
  assert.ok(channels.every(channel => channel.enabled && channel.browseEnabled && channel.monitorLive));
});

test('Live & Scheduled includes active streams and scheduled items within 48 hours only, with original thumbnails', async () => {
  const handlers = makeHandlers();
  const result = await handlers.catalogHandler({ type: 'movie', id: 'youtube_live_upcoming' });
  assert.equal(result.metas.length, 2);
  assert.equal(result.metas.some(meta => meta.id === `${VIDEO_PREFIX}${whyFiles.id}:nextweek001`), false);
  assert.equal(result.metas[0].name.startsWith('🔴 LIVE · '), true);
  assert.equal(result.metas[0].name.includes('United Stand live now'), true);
  assert.equal(result.metas[0].id, `${VIDEO_PREFIX}${united.id}:live0000001`);
  assert.equal(result.metas[1].id, `${VIDEO_PREFIX}${whyFiles.id}:up001000001`);
  assert.equal(result.metas[1].releaseInfo.startsWith('UPCOMING'), true);
  assert.equal(result.metas[0].poster, 'https://img.example/live.jpg');
  assert.equal(result.metas[1].poster, 'https://img.example/up.jpg');
  assert.equal(handlers.counts().liveCalls, 1);
});

test('YouTube Channels is one channel catalogue, not one catalogue per channel', async () => {
  const handlers = makeHandlers();
  const result = await handlers.catalogHandler({ type: 'channel', id: 'youtube_channels' });
  assert.equal(result.metas.length, 16);
  assert.deepEqual(result.metas.slice(0, 2).map(meta => meta.id), [`${CHANNEL_PREFIX}the-united-stand`, `${CHANNEL_PREFIX}the-why-files`]);
  assert.ok(result.metas.every(meta => meta.type === 'channel'));
  assert.deepEqual(result.metas.slice(0, 2).map(meta => meta.name), ['The United Stand', 'The Why Files']);
});

test('channel detail includes description, playlist links and recent upload videos', async () => {
  const handlers = makeHandlers();
  const result = await handlers.metaHandler({ type: 'channel', id: `${CHANNEL_PREFIX}the-why-files` });
  assert.equal(result.meta.name, 'The Why Files');
  assert.equal(result.meta.description, 'Mystery channel');
  assert.equal(result.meta.links.some(link => link.category === 'Playlists'), true);
  assert.equal(result.meta.videos.length, 1);
  assert.equal(result.meta.videos[0].id, `${LEGACY_VIDEO_PREFIX}xyz78900001`);
  assert.equal(result.meta.videos[0].title, 'The Why Files episode');
  assert.deepEqual(result.meta.videos[0].streams, [{ ytId: 'xyz78900001', title: 'YouTube video', name: 'YouTube' }]);
  const embeddedVideoStream = await handlers.streamHandler({ type: 'channel', id: `${LEGACY_VIDEO_PREFIX}xyz78900001` });
  assert.deepEqual(embeddedVideoStream.streams, [{ ytId: 'xyz78900001', title: 'YouTube video', name: 'YouTube' }]);
});

test('recent uploads from both channels resolve to the correct playable video', async () => {
  const handlers = makeHandlers();
  const result = await handlers.metaHandler({ type: 'movie', id: `${VIDEO_PREFIX}${whyFiles.id}:xyz78900001` });
  assert.equal(result.meta.name, 'The Why Files episode');
  const stream = await handlers.streamHandler({ type: 'movie', id: `${VIDEO_PREFIX}${whyFiles.id}:xyz78900001` });
  assert.deepEqual(stream.streams, [{ ytId: 'xyz78900001', title: 'YouTube video', name: 'YouTube' }]);
});

test('live and upcoming items resolve metadata and stream identifiers', async () => {
  const handlers = makeHandlers();
  const liveMeta = await handlers.metaHandler({ type: 'movie', id: `${VIDEO_PREFIX}${united.id}:live0000001` });
  assert.equal(liveMeta.meta.name, '🔴 LIVE · United Stand live now');
  assert.deepEqual(liveMeta.meta.videos[0].streams, [{ ytId: 'live0000001', title: 'YouTube video', name: 'YouTube' }]);
  assert.equal(liveMeta.meta.behaviorHints.defaultVideoId, `${VIDEO_PREFIX}${united.id}:live0000001`);
  const upcomingMeta = await handlers.metaHandler({ type: 'movie', id: `${VIDEO_PREFIX}${whyFiles.id}:up001000001` });
  assert.deepEqual(upcomingMeta.meta.videos[0].streams, [{ ytId: 'up001000001', title: 'YouTube video', name: 'YouTube' }]);
  assert.equal(upcomingMeta.meta.behaviorHints.defaultVideoId, `${VIDEO_PREFIX}${whyFiles.id}:up001000001`);
  const upcomingStream = await handlers.streamHandler({ type: 'movie', id: `${VIDEO_PREFIX}${whyFiles.id}:up001000001` });
  assert.deepEqual(upcomingStream.streams, [{ ytId: 'up001000001', title: 'YouTube video', name: 'YouTube' }]);
});


test("Today's Uploads aggregates only videos published on the Dublin calendar day, excludes all scheduled/live broadcasts, newest first", async () => {
  const today = new Date('2026-12-27T12:00:00.000Z');
  const handlers = createHandlers({
    channels,
    now: () => today,
    getChannelData: async channel => {
      const base = channelData.get(channel.id) || { channel: { id: channel.id, title: channel.name }, videos: [], playlists: [] };
      if (channel.id === united.id) return { ...base, videos: [
        ...base.videos,
        { id: 'live0000001', title: 'Active stream replay placeholder', publishedAt: '2026-12-27T11:30:00.000Z' },
        { id: 'up001000001', title: 'Scheduled premiere placeholder', publishedAt: '2026-12-27T11:45:00.000Z' },
        { id: 'today-later', title: 'Later today', publishedAt: '2026-12-27T11:00:00.000Z' },
        { id: 'today-early', title: 'Earlier today', publishedAt: '2026-12-27T08:00:00.000Z' }
      ]};
      return { ...base, videos: [
        ...base.videos,
        { id: 'todaywhy001', title: 'Why Files today', publishedAt: '2026-12-27T09:00:00.000Z' }
      ]};
    },
    getLiveUpcoming: async () => broadcasts
  });
  const result = await handlers.catalogHandler({ type: 'movie', id: 'youtube_todays_uploads' });
  assert.ok(result.metas.every(meta => typeof meta.name === 'string' && meta.name.length > 0));
  assert.deepEqual(result.metas.map(meta => meta.id), [
    `${LEGACY_VIDEO_PREFIX}today-later`,
    `${LEGACY_VIDEO_PREFIX}todaywhy001`,
    `${LEGACY_VIDEO_PREFIX}today-early`
  ]);
});

test("Today's Uploads remains available when an individual channel feed fails", async () => {
  const handlers = createHandlers({
    channels,
    now: () => new Date('2026-12-27T12:00:00.000Z'),
    getChannelData: async channel => {
      if (channel.id === united.id) throw new Error('simulated channel API failure');
      return { channel: { id: channel.id, title: channel.name }, videos: [
        { id: 'surviving-upload', title: 'Available upload', publishedAt: '2026-12-27T10:00:00.000Z' }
      ], playlists: [] };
    },
    getLiveUpcoming: async () => []
  });
  const result = await handlers.catalogHandler({ type: 'movie', id: 'youtube_todays_uploads' });
  assert.ok(result.metas.some(meta => meta.id === `${LEGACY_VIDEO_PREFIX}surviving-upload`));
});

test('unknown catalogues, channels and malformed IDs safely return empty results', async () => {
  const handlers = makeHandlers();
  assert.deepEqual(await handlers.catalogHandler({ type: 'movie', id: 'unknown' }), { metas: [] });
  assert.deepEqual(await handlers.catalogHandler({ type: 'channel', id: 'unknown' }), { metas: [] });
  assert.deepEqual(await handlers.metaHandler({ type: 'channel', id: `${CHANNEL_PREFIX}missing` }), { meta: null });
  assert.deepEqual(await handlers.metaHandler({ type: 'movie', id: 42 }), { meta: null });
  assert.deepEqual(await handlers.streamHandler({ type: 'movie', id: 'ytvideo:' }), { streams: [] });
});

test('valid YouTube IDs remain playable when live and channel lookups fail', async () => {
  const handlers = createHandlers({
    channels,
    getChannelData: async () => { throw new Error('YouTube API unavailable'); },
    getLiveUpcoming: async () => { throw new Error('YouTube API unavailable'); }
  });
  const stream = await handlers.streamHandler({ type: 'movie', id: `${VIDEO_PREFIX}${united.id}:abcdefghijk` });
  assert.deepEqual(stream.streams, [{ ytId: 'abcdefghijk', title: 'YouTube video', name: 'YouTube' }]);
  const meta = await handlers.metaHandler({ type: 'movie', id: `${VIDEO_PREFIX}${united.id}:abcdefghijk` });
  assert.equal(meta.meta.behaviorHints.defaultVideoId, `${VIDEO_PREFIX}${united.id}:abcdefghijk`);
  assert.equal(meta.meta.videos[0].id, meta.meta.behaviorHints.defaultVideoId);
});

test("Today's Uploads cold request stays below the Worker subrequest ceiling", async () => {
  const { createYouTubeClient } = require('../youtube');
  const originalFetch = global.fetch;
  const calls = [];
  let playlistBatch = 0;
  global.fetch = async url => {
    const parsed = new URL(url);
    const resource = parsed.pathname.split('/').pop();
    calls.push({ resource, params: parsed.searchParams });
    let items = [];
    if (resource === 'channels') {
      items = channels.map(channel => ({
        id: channel.id,
        snippet: { title: channel.name },
        contentDetails: { relatedPlaylists: { uploads: `uploads-${channel.id}` } }
      }));
    } else if (resource === 'playlistItems') {
      const batch = ++playlistBatch;
      items = Array.from({ length: 20 }, (_, index) => {
        const videoId = `vid${String(batch * 20 + index).padStart(8, '0')}`;
        return {
          contentDetails: { videoId, videoPublishedAt: '2026-12-27T10:00:00Z' },
          snippet: { title: `Upload ${videoId}`, publishedAt: '2026-12-27T10:00:00Z', resourceId: { videoId } }
        };
      });
    }
    return new Response(JSON.stringify({ items }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const client = createYouTubeClient('test-key');
    const handlers = createHandlers({
      channels,
      getChannelData: client.getChannelData,
      getLiveUpcoming: client.getLiveUpcoming,
      now: () => new Date('2026-12-27T12:00:00.000Z')
    });
    await handlers.catalogHandler({ type: 'movie', id: 'youtube_todays_uploads' });
    assert.equal(calls.filter(call => call.resource === 'channels').length, 1);
    assert.equal(calls.filter(call => call.resource === 'playlistItems').length, 32);
    assert.equal(calls.filter(call => call.resource === 'videos').length, 7);
    assert.equal(calls.length, 40);
  } finally {
    global.fetch = originalFetch;
  }
});

test('live monitor batches channel discovery and limits candidates to 20 per channel', async () => {
  const { createYouTubeClient } = require('../youtube');
  const originalFetch = global.fetch;
  const calls = [];
  let playlistBatch = 0;
  global.fetch = async url => {
    const parsed = new URL(url);
    const resource = parsed.pathname.split('/').pop();
    calls.push({ resource, params: parsed.searchParams });
    let items = [];
    if (resource === 'channels') {
      items = channels.map(channel => ({
        id: channel.id,
        snippet: { title: channel.name },
        contentDetails: { relatedPlaylists: { uploads: `uploads-${channel.id}` } }
      }));
    } else if (resource === 'playlistItems') {
      const suffix = ++playlistBatch;
      items = Array.from({ length: 20 }, (_, index) => {
        const numeric = String(suffix * 20 + index).padStart(8, '0');
        const videoId = `vid${numeric}`;
        return {
          contentDetails: { videoId, videoPublishedAt: '2026-12-27T10:00:00Z' },
          snippet: { title: `Candidate ${videoId}`, resourceId: { videoId } }
        };
      });
    }
    return new Response(JSON.stringify({ items }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const client = createYouTubeClient('test-key');
    await client.fetchLiveUpcoming(channels);
    assert.equal(calls.filter(call => call.resource === 'channels').length, 1);
    assert.equal(calls.filter(call => call.resource === 'playlistItems').length, 16);
    assert.equal(calls.filter(call => call.resource === 'videos').length, 7);
    assert.equal(calls.length, 24);
    assert.ok(calls.filter(call => call.resource === 'playlistItems').every(call => call.params.get('maxResults') === '20'));
  } finally {
    global.fetch = originalFetch;
  }
});

test('live lookup can derive broadcasts from upload playlist entries without search.list', async () => {
  const { createYouTubeClient } = require('../youtube');
  const originalFetch = global.fetch;
  const calls = [];
  const channel = channels[0];
  global.fetch = async url => {
    const parsed = new URL(url);
    const resource = parsed.pathname.split('/').pop();
    calls.push({ resource, params: parsed.searchParams });
    let payload;
    if (resource === 'channels') {
      payload = { items: [{
        id: channel.id,
        snippet: { title: channel.name },
        contentDetails: { relatedPlaylists: { uploads: 'uploads001' } }
      }] };
    } else if (resource === 'playlistItems') {
      payload = { items: [{
        contentDetails: { videoId: 'live0000001', videoPublishedAt: '2026-12-27T10:00:00Z' },
        snippet: { title: 'Live from playlist', resourceId: { videoId: 'live0000001' } }
      }] };
    } else if (resource === 'playlists') {
      payload = { items: [] };
    } else if (resource === 'videos') {
      payload = { items: [{
        id: 'live0000001',
        snippet: { title: 'Live from playlist', channelId: channel.id, channelTitle: channel.name, liveBroadcastContent: 'live', thumbnails: {} },
        liveStreamingDetails: { actualStartTime: '2026-12-27T10:00:00Z' }
      }] };
    } else {
      throw new Error('Unexpected YouTube API resource: ' + parsed.pathname);
    }
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const client = createYouTubeClient('test-key');
    const result = await client.fetchLiveUpcoming([channel]);
    assert.equal(result.length, 1);
    assert.equal(result[0].status, 'LIVE NOW');
    assert.equal(calls.some(call => call.resource === 'search'), false);
    assert.ok(calls.some(call => call.resource === 'playlistItems'));
    assert.ok(calls.some(call => call.resource === 'videos'));
    assert.equal(calls.some(call => call.resource === 'playlists'), false);
    assert.equal(calls.length, 3);
  } finally {
    global.fetch = originalFetch;
  }
});
