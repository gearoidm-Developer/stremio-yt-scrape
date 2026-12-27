const test = require('node:test');
const assert = require('node:assert/strict');
const registry = require('../channel_registry.json');

test('registry starts with The United Stand only', () => {
  assert.equal(registry.channels.length, 1);
  assert.equal(registry.channels[0].name, 'The United Stand');
  assert.equal(registry.channels[0].id, 'UCMmVPVb0BwSIOWVeDwlPocQ');
});

test('channel has independent browse and live monitoring switches', () => {
  const channel = registry.channels[0];
  assert.equal(typeof channel.browseEnabled, 'boolean');
  assert.equal(typeof channel.monitorLive, 'boolean');
  assert.equal(typeof channel.priority, 'number');
});
