import assert from 'node:assert/strict';
import test from 'node:test';
import {createAudioHandoff} from './audio-handoff.mjs';

test('radio yields to audible video and returns after a short silence', () => {
  const transitions = [];
  const gate = createAudioHandoff(active => transitions.push(active));
  gate.sample(0, true, 0);
  gate.sample(0.2, true, 100);
  gate.sample(0, true, 500);
  gate.sample(0.2, true, 600);
  gate.sample(0, true, 1499);
  assert.deepEqual(transitions, [true, false]);
});

test('mute and close each release the radio immediately', () => {
  const transitions = [];
  const gate = createAudioHandoff(active => transitions.push(active));
  gate.sample(0.3, true, 100);
  gate.sample(0.3, false, 101);
  gate.sample(0, true, 102);
  gate.sample(0.2, true, 103);
  gate.stop();
  gate.stop();
  assert.deepEqual(transitions, [true, false, true, false]);
});
