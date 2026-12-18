import { activityPose } from '../web/animation/gestures.js';
import { fullPose, reactionPose } from '../web/animation/pose.js';
import { speechBeats, volumeAt, listenPose, speakPose, thinkPose } from '../web/animation/conversation.js';
import assert from 'node:assert/strict';
import { applyPose } from '../web/animation/bones.js';

export function checkConversation(rig, neutral, W, update) {
  assert.equal(volumeAt([0, 255, 0], 0.02), 0.5);
  assert.equal(volumeAt([0, 255, 0], 0.08), 0);
  assert.equal(volumeAt([255], 1), 0);
  assert.deepEqual(speechBeats(Array(100).fill(0)), []);
  const levels = Array(100).fill(0);
  levels[9] = 90;
  levels[12] = 240;
  levels[15] = 170;
  levels[75] = 220;
  const beats = speechBeats(levels);
  assert.deepEqual(beats.map(b => b.at), [0.48, 3]);
  const pause = structuredClone(neutral);
  speakPose(pause, 2, 1, 0, 1, beats);
  assert.deepEqual(pause.elbowPitch, neutral.elbowPitch);
  assert.deepEqual(pause.wrist, neutral.wrist);
  applyPose(rig.body, neutral);
  update();
  for (const side of [1, -1]) {
    const hand = side === 1 ? '手首L' : '手首R';
    const rest = W(hand);
    const waiting = structuredClone(neutral);
    const focused = structuredClone(neutral);
    listenPose(waiting, 1, 1, 0, side);
    listenPose(focused, 1, 1, 1, side);
    assert.ok(focused.spine[1] > waiting.spine[1]);
    assert.ok(Math.abs(focused.head[2]) < Math.abs(waiting.head[2]));
    const thought = structuredClone(neutral);
    thinkPose(thought, 1, 1, side);
    applyPose(rig.body, thought);
    update();
    assert.ok(W(hand).y > rest.y + 0.13, 'tangan naik saat berpikir');
    assert.deepEqual(thought.knee, neutral.knee);
    const settled = structuredClone(neutral);
    thinkPose(settled, 3, 1, side);
    assert.deepEqual(settled.eyes, neutral.eyes);
    const rethink = structuredClone(neutral);
    thinkPose(rethink, 4, 1, side);
    assert.ok(rethink.eyes[0] * side < -0.1 && rethink.head[1] > 0.09);
    const before = structuredClone(neutral);
    speakPose(before, 0.32, 1, 0, side, beats);
    assert.ok(before.elbowPitch[side === 1 ? 0 : 1] < -0.5);
    const second = structuredClone(neutral);
    speakPose(second, 3, 1, 0.8, side, beats);
    assert.ok(second.elbowPitch[side === 1 ? 1 : 0] < -1);
    const speaking = structuredClone(neutral);
    speakPose(speaking, 0, 1, 0.9, side);
    applyPose(rig.body, speaking);
    update();
    assert.ok(W(hand).distanceTo(rest) > 0.15, 'tangan ikut menekankan ucapan');
    assert.deepEqual(speaking.thigh, neutral.thigh);
    assert.notDeepEqual(speaking.head, neutral.head);
    applyPose(rig.body, neutral);
    update();
  }
  for (const direction of [-1, 1]) {
    const drag = structuredClone(neutral);
    reactionPose(drag, direction * 10, 0, 0);
    assert.ok(drag.spine[2] * direction > 0 && Math.abs(drag.spine[2]) < 0.15);
    assert.ok(drag.head[2] * direction < 0);
    assert.deepEqual(drag.ankle, neutral.ankle);
  }
  const pat = structuredClone(neutral);
  reactionPose(pat, 0, 1, 0.2);
  assert.ok(pat.spine[1] > 0 && pat.curl[0] < neutral.curl[0]);
  const listening = structuredClone(neutral);
  listenPose(listening, 1);
  assert.notDeepEqual(listening.head, neutral.head);
  const nod = structuredClone(neutral);
  listenPose(nod, 1, 0.29);
  assert.ok(nod.head[1] > listening.head[1] + 0.1);
  assert.deepEqual(nod.thigh, neutral.thigh);
  const settled = structuredClone(neutral);
  listenPose(settled, 1, 0.58);
  assert.deepEqual(settled, listening);
}

export function checkActivities(rig, neutral, W, update) {
  for (const kind of ['typing', 'game', 'reading']) {
    for (const age of [0, 0.9, 4]) {
      const pose = fullPose({ armDown: 0.6 });
      activityPose(pose, kind, age);
      assert.deepEqual(pose.thigh, neutral.thigh);
      assert.deepEqual(pose.knee, neutral.knee);
      if (age !== 0.9) {
        assert.deepEqual(pose, neutral, `${kind} mulai dan selesai di pose awal`);
        continue;
      }
      applyPose(rig.body, pose);
      update();
      if (kind === 'typing') {
        for (const side of ['L', 'R']) {
          const hand = W('中指１' + side);
          assert.ok(hand.z > 0.18 && Math.abs(hand.x) < 0.17, 'tangan mengetik di depan pinggang');
        }
      } else if (kind === 'game') assert.ok(W('手首L').y > W('ひじL').y, 'tangan naik menyemangati');
      else assert.ok(W('手首R').z > 0.18 && pose.head[1] > 0.1, 'menunduk memperhatikan telapak');
    }
  }
}

export function checkResponse(kind, age, side, pose, W) {
  if (kind === 'grateful' && age > 1 && age < 1.8) {
    const hand = W('手首' + side).sub(W('首'));
    assert.ok(Math.abs(hand.x) < 0.05 && hand.y < -0.07 && hand.y > -0.14);
    assert.ok(hand.z > 0.13 && hand.z < 0.2, 'telapak di depan dada');
  }
  if (kind === 'cheer' && (Math.abs(age - 0.86) < 0.04 || Math.abs(age - 1.55) < 0.04)) {
    const hand = W('手首' + side);
    assert.ok(hand.y > W('首').y && hand.z > 0.09 && hand.x * (side === 'L' ? 1 : -1) > 0.14, 'kepalan di samping wajah');
    assert.ok(pose.curl[0] > 0.9 && pose.curl[1] > 0.9);
  }
}
