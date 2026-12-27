const test = require('node:test');
const assert = require('node:assert/strict');
const registry = require('../channel_registry.json');
const { createHandlers, VIDEO_PREFIX, CHANNEL_PREFIX } = require('../addon_handlers');

const channels = registry.channels;
const united = channels[0];
const whyFiles = channels[1];
const unitedVideos = [
  { id: 'abc123', title: 'Latest United Stand video', description: 'United update', publishedAt: '2026-12-26T18:30:00.000Z', thumbnail: 'https://img.example/abc123.jpg', url: 'https://www.youtube.com/watch?v=abc123' },
  { id: 'def456', title: 'Previous United Stand video', description: 'Previous update', publishedAt: '2026-12-25T12:00:00.000Z', thumbnail: 'https://img.example/def456.jpg', url: 'https://www.youtube.com/watch?v=def456' }
];
const whyFilesVideos = [
  { id: 'xyz789', title: 'The Why Files episode', description: 'A mystery', publishedAt: '2026-12-24T12:00:00.000Z', thumbnail: 'https://img.example/xyz789.jpg', url: 'https://www.youtube.com/watch?v=xyz789' }
];
const channelData = new Map([
  [united.id, { channel: { id: united.id, title: united.name, description: 'United channel', url: 'https://youtube.com/@theunitedstand' }, videos: unitedVideos, playlists: [{ id: 'pl1', title: 'United playlists', itemCount: 4, url: 'https://www.youtube.com/playlist?list=pl1' }] }],
  [whyFiles.id, { channel: { id: whyFiles.id, title: whyFiles.name, description: 'Mystery channel', url: 'https://youtube.com/@thewhyfiles' }, videos: whyFilesVideos, playlists: [{ id: 'pl2', title: 'Why Files playlists', itemCount: 8, url: 'https://www.youtube.com/playlist?list=pl2' }] }]
]);
const broadcasts = [
  { id: 'live001', title: 'United Stand live now', status: 'LIVE NOW', channelId: united.id, channelTitle: united.name, thumbnail: 'https://img.example/live.jpg', url: 'https://youtube.com/watch?v=live001' },
  { id: 'up001', title: 'Why Files premiere', status: 'UPCOMING', channelId: whyFiles.id, channelTitle: whyFiles.name, scheduledStartTime: '2026-12-28T19:00:00.000Z', thumbnail: 'https://img.example/up.jpg', url: 'https://youtube.com/watch?v=up001' }
];

function makeHandlers() {
  let feedCalls = 0;
  let liveCalls = 0;
  const handlers = createHandlers({
    channels,
    getChannelData: async channel => { feedCalls += 1; return channelData.get(channel.id); },
    getLiveUpcoming: async () => { liveCalls += 1; return broadcasts; }
  });
  return { ...handlers, counts: () => ({ feedCalls, liveCalls }) };
}

test('registry contains exactly the two requested enabled channels', () => {
  assert.equal(channels.length, 2);
  assert.deepEqual(channels.map(channel => channel.name), ['The United Stand', 'The Why Files']);
  assert.ok(channels.every(channel => channel.enabled && channel.browseEnabled && channel.monitorLive));
});

test('Live & Upcoming is one cross-channel movie catalogue', async () => {
  const handlers = makeHandlers();
  const result = await handlers.catalogHandler({ type: 'movie', id: 'youtube_live_upcoming' });
  assert.equal(result.metas.length, 2);
  assert.equal(result.metas[0].id, `${VIDEO_PREFIX}live001`);
  assert.equal(result.metas[1].id, `${VIDEO_PREFIX}up001`);
  assert.equal(result.metas[1].releaseInfo.startsWith('Scheduled'), true);
  assert.equal(handlers.counts().liveCalls, 1);
});

test('YouTube Channels is one channel catalogue, not one catalogue per channel', async () => {
  const handlers = makeHandlers();
  const result = await handlers.catalogHandler({ type: 'channel', id: 'youtube_channels' });
  assert.equal(result.metas.length, 2);
  assert.deepEqual(result.metas.map(meta => meta.id), [`${CHANNEL_PREFIX}the-united-stand`, `${CHANNEL_PREFIX}the-why-files`]);
  assert.ok(result.metas.every(meta => meta.type === 'channel'));
});

test('channel detail includes description, playlist links and recent upload videos', async () => {
  const handlers = makeHandlers();
  const result = await handlers.metaHandler({ type: 'channel', id: `${CHANNEL_PREFIX}the-why-files` });
  assert.equal(result.meta.name, 'The Why Files');
  assert.equal(result.meta.description, 'Mystery channel');
  assert.equal(result.meta.links.some(link => link.category === 'Playlists'), true);
  assert.equal(result.meta.videos.length, 1);
  assert.equal(result.meta.videos[0].id, `${VIDEO_PREFIX}xyz789`);
  const embeddedVideoStream = await handlers.streamHandler({ type: 'channel', id: `${VIDEO_PREFIX}xyz789` });
  assert.deepEqual(embeddedVideoStream.streams, [{ ytId: 'xyz789', title: 'The Why Files episode', name: 'YouTube' }]);
});

test('recent uploads from both channels resolve to the correct playable video', async () => {
  const handlers = makeHandlers();
  const result = await handlers.metaHandler({ type: 'movie', id: `${VIDEO_PREFIX}xyz789` });
  assert.equal(result.meta.name, 'The Why Files episode');
  const stream = await handlers.streamHandler({ type: 'movie', id: `${VIDEO_PREFIX}xyz789` });
  assert.deepEqual(stream.streams, [{ ytId: 'xyz789', title: 'The Why Files episode', name: 'YouTube' }]);
});

test('live and upcoming items resolve metadata and stream identifiers', async () => {
  const handlers = makeHandlers();
  const liveMeta = await handlers.metaHandler({ type: 'movie', id: `${VIDEO_PREFIX}live001` });
  assert.equal(liveMeta.meta.name, 'United Stand live now');
  const upcomingStream = await handlers.streamHandler({ type: 'movie', id: `${VIDEO_PREFIX}up001` });
  assert.deepEqual(upcomingStream.streams, [{ ytId: 'up001', title: 'Why Files premiere', name: 'YouTube' }]);
});

test('unknown catalogues, channels and malformed IDs safely return empty results', async () => {
  const handlers = makeHandlers();
  assert.deepEqual(await handlers.catalogHandler({ type: 'movie', id: 'unknown' }), { metas: [] });
  assert.deepEqual(await handlers.catalogHandler({ type: 'channel', id: 'unknown' }), { metas: [] });
  assert.deepEqual(await handlers.metaHandler({ type: 'channel', id: `${CHANNEL_PREFIX}missing` }), { meta: null });
  assert.deepEqual(await handlers.metaHandler({ type: 'movie', id: 42 }), { meta: null });
  assert.deepEqual(await handlers.streamHandler({ type: 'movie', id: 'ytvideo:' }), { streams: [] });
});
