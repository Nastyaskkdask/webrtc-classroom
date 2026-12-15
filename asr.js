// Распознавание русской речи: модель Vosk (alphacep) на движке sherpa-onnx.
// Всё работает на вашем сервере, без платных сервисов и сторонних API.
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const MODEL_NAME = 'sherpa-onnx-streaming-zipformer-small-ru-vosk-int8-2025-08-16';
const MODEL_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${MODEL_NAME}.tar.bz2`;
const MODELS_DIR = path.join(__dirname, 'models');
const MODEL_DIR = path.join(MODELS_DIR, MODEL_NAME);
const SAMPLE_RATE = 16000;

let recognizer = null;
let loading = null;

async function downloadModel() {
  if (fs.existsSync(path.join(MODEL_DIR, 'tokens.txt'))) return;
  console.log('Скачиваю модель распознавания речи (около 25 МБ)...');
  const response = await fetch(MODEL_URL);
  if (!response.ok) throw new Error(`Не удалось скачать модель: HTTP ${response.status}`);

  // Распаковываем во временную папку, чтобы не оставить половину модели при обрыве
  const tmp = path.join(MODELS_DIR, '.download');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const archive = path.join(tmp, 'model.tar');
  await pipeline(Readable.fromWeb(response.body), require('unbzip2-stream')(), fs.createWriteStream(archive));
  await require('tar').x({ file: archive, cwd: tmp });
  fs.rmSync(MODEL_DIR, { recursive: true, force: true });
  fs.renameSync(path.join(tmp, MODEL_NAME), MODEL_DIR);
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Загружает модель один раз. Если не получилось, следующий вызов попробует снова
function load() {
  loading ||= (async () => {
    await downloadModel();
    const sherpa = require('sherpa-onnx-node');
    const file = (name) => path.join(MODEL_DIR, name);
    recognizer = new sherpa.OnlineRecognizer({
      featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
      modelConfig: {
        transducer: {
          encoder: file('encoder.int8.onnx'),
          decoder: file('decoder.onnx'),
          joiner: file('joiner.int8.onnx'),
        },
        tokens: file('tokens.txt'),
        numThreads: 1,
        provider: 'cpu',
      },
      // Фраза заканчивается после паузы или когда становится слишком длинной
      enableEndpoint: true,
      rule1MinTrailingSilence: 2.4,
      rule2MinTrailingSilence: 0.9,
      rule3MinUtteranceLength: 20,
    });
    console.log('Распознавание речи готово');
  })().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

// Распознавание речи одного участника. onPhrase получает каждую готовую фразу
function createSpeaker(onPhrase, onPartial) {
  let lastPartial = '';
  let stream = recognizer.createStream();
  let startedAt = null;

  const decode = () => {
    while (recognizer.isReady(stream)) recognizer.decode(stream);
    return recognizer.getResult(stream).text.trim();
  };

  const finish = (text) => {
    if (text) {
      onPhrase(cap(text), startedAt);
    }
    startedAt = null;
    lastPartial = '';
  };

  const cap = (text) => {
    const phrase = text.toLowerCase();
    return phrase[0].toUpperCase() + phrase.slice(1);
  };

  return {
    // pcm: Buffer с 16-битным моно-звуком, 16 кГц
    accept(pcm) {
      const samples = new Float32Array(Math.floor(pcm.length / 2));
      for (let i = 0; i < samples.length; i++) samples[i] = pcm.readInt16LE(i * 2) / 32768;
      stream.acceptWaveform({ sampleRate: SAMPLE_RATE, samples });
      const text = decode();
      if (text) startedAt ||= new Date();
      if (text && text !== lastPartial && onPartial && !recognizer.isEndpoint(stream)) {
        lastPartial = text;
        onPartial(cap(text));
      }
      if (recognizer.isEndpoint(stream)) {
        finish(text);
        recognizer.reset(stream);
      }
    },
    // Микрофон выключили или расшифровку остановили: дочитываем остаток
    flush() {
      stream.acceptWaveform({ sampleRate: SAMPLE_RATE, samples: new Float32Array(SAMPLE_RATE * 0.8) });
      finish(decode());
      stream = recognizer.createStream();
    },
  };
}

module.exports = { load, createSpeaker, isReady: () => Boolean(recognizer), SAMPLE_RATE };
