const test = require('node:test');
const assert = require('node:assert/strict');
const registry = require('../channel_registry.json');
const { createHandlers } = require('../addon_handlers');

const channel = { ...registry.channels[0], maxVideos: 2 };
const videos = [
  {
    id: 'abc123',
    title: 'Latest United Stand video',
    description: 'A sample description',
    publishedAt: '2026-12-26T18:30:00.000Z',
    thumbnail: 'https://img.example/abc123.jpg',
    url: 'https://www.youtube.com/watch?v=abc123'
  },
  {
    id: 'def456',
    title: 'Previous United Stand video',
    description: 'Another description',
    publishedAt: '2026-12-25T12:00:00.000Z',
    thumbnail: 'https://img.example/def456.jpg',
    url: 'https://www.youtube.com/watch?v=def456'
  },
  {
    id: 'ghi789',
    title: 'Older video',
    description: '',
    publishedAt: null,
    thumbnail: null,
    url: 'https://www.youtube.com/watch?v=ghi789'
  }
];

function makeHandlers(feed = { videos }) {
  let calls = 0;
  const handlers = createHandlers({
    channel,
    getChannelFeed: async () => {
      calls += 1;
      return feed;
    }
  });
  return { ...handlers, getFeedCallCount: () => calls };
}

test('registry starts with The United Stand only', () => {
  assert.equal(registry.channels.length, 1);
  assert.equal(registry.channels[0].name, 'The United Stand');
  assert.equal(registry.channels[0].id, 'UCMmVPVb0BwSIOWVeDwlPocQ');
});

test('channel has independent browse and live monitoring switches', () => {
  const configuredChannel = registry.channels[0];
  assert.equal(typeof configuredChannel.browseEnabled, 'boolean');
  assert.equal(typeof configuredChannel.monitorLive, 'boolean');
  assert.equal(typeof configuredChannel.priority, 'number');
});

test('catalogue returns correctly shaped previews and respects maxVideos', async () => {
  const handlers = makeHandlers();
  const result = await handlers.catalogHandler({ type: 'movie', id: channel.catalogId });
  assert.equal(result.metas.length, 2);
  assert.equal(result.metas[0].id, 'ustand:abc123');
  assert.equal(result.metas[0].type, 'movie');
  assert.equal(result.metas[0].name, 'Latest United Stand video');
  assert.equal(result.metas[0].poster, 'https://img.example/abc123.jpg');
  assert.equal(result.metas[0].releaseInfo, '2026-12-26');
  assert.equal(handlers.getFeedCallCount(), 1);
});

test('unknown catalogue is empty and does not fetch the feed', async () => {
  const handlers = makeHandlers();
  assert.deepEqual(await handlers.catalogHandler({ type: 'movie', id: 'wrong-catalogue' }), { metas: [] });
  assert.deepEqual(await handlers.catalogHandler({ type: 'series', id: channel.catalogId }), { metas: [] });
  assert.equal(handlers.getFeedCallCount(), 0);
});

test('metadata handler returns the selected video metadata', async () => {
  const handlers = makeHandlers();
  const result = await handlers.metaHandler({ type: 'movie', id: 'ustand:abc123' });
  assert.equal(result.meta.id, 'ustand:abc123');
  assert.equal(result.meta.name, 'Latest United Stand video');
  assert.equal(result.meta.background, 'https://img.example/abc123.jpg');
  assert.equal(result.meta.website, 'https://www.youtube.com/watch?v=abc123');
  assert.equal(result.meta.behaviorHints.defaultVideoId, 'abc123');
});

test('unknown and malformed metadata requests safely return null', async () => {
  const handlers = makeHandlers();
  for (const args of [
    { type: 'movie', id: 'ustand:missing' },
    { type: 'movie' },
    { type: 'movie', id: 42 },
    { type: 'series', id: 'ustand:abc123' },
    {}
  ]) {
    assert.deepEqual(await handlers.metaHandler(args), { meta: null });
  }
});

test('stream handler returns the YouTube stream identifier for a known video', async () => {
  const handlers = makeHandlers();
  const result = await handlers.streamHandler({ type: 'movie', id: 'ustand:abc123' });
  assert.deepEqual(result, {
    streams: [{ ytId: 'abc123', title: 'Latest United Stand video', name: 'YouTube' }]
  });
});

test('unknown and malformed stream requests safely return no streams', async () => {
  const handlers = makeHandlers();
  for (const args of [
    { type: 'movie', id: 'ustand:missing' },
    { type: 'movie' },
    { type: 'movie', id: 42 },
    { type: 'series', id: 'ustand:abc123' },
    {}
  ]) {
    assert.deepEqual(await handlers.streamHandler(args), { streams: [] });
  }
});
