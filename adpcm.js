// Распаковка IMA ADPCM. Пакет: 2 байта предсказатель, 1 байт индекс шага, 1 байт запас, дальше по 2 отсчёта в байте
const INDEX = [-1, -1, -1, -1, 2, 4, 6, 8];
const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97,
  107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963,
  1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484,
  7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const MAX_PACKET = 4 + 8000; // не больше секунды звука

function decodeAdpcm(packet) {
  if (!Buffer.isBuffer(packet) || packet.length <= 4 || packet.length > MAX_PACKET) return null;
  let predictor = packet.readInt16LE(0);
  let index = Math.min(packet[2], STEPS.length - 1);
  const pcm = Buffer.alloc((packet.length - 4) * 4);
  let offset = 0;
  for (let i = 4; i < packet.length; i++) {
    for (const code of [packet[i] & 15, packet[i] >> 4]) {
      const step = STEPS[index];
      let diff = step >> 3;
      if (code & 4) diff += step;
      if (code & 2) diff += step >> 1;
      if (code & 1) diff += step >> 2;
      predictor = Math.max(-32768, Math.min(32767, predictor + (code & 8 ? -diff : diff)));
      index = Math.max(0, Math.min(STEPS.length - 1, index + INDEX[code & 7]));
      offset = pcm.writeInt16LE(predictor, offset);
    }
  }
  return pcm;
}

module.exports = { decodeAdpcm };
