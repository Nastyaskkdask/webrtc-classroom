// Распознавание русской речи: модель Vosk (alphacep) на движке sherpa-onnx.
// Всё работает на вашем сервере, без платных сервисов и сторонних API.
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const MODEL_NAME = 'sherpa-onnx-streaming-zipformer-small-ru-vosk-int8-2025-08-16';
const MODEL_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${MODEL_NAME}.tar.bz2`;
// На Railway можно подключить Volume и задать MODELS_DIR=/data/models,
// чтобы не скачивать обе модели после каждого нового деплоя.
const MODELS_DIR = process.env.MODELS_DIR || path.join(__dirname, 'models');
const MODEL_DIR = path.join(MODELS_DIR, MODEL_NAME);
const SAMPLE_RATE = 16000;

// Вторая, более точная модель GigaAM (Сбер): исправляет готовую фразу после паузы.
// Быстрая потоковая модель показывает текст по ходу речи, GigaAM даёт итоговый текст.
const GIGA_NAME = 'sherpa-onnx-nemo-ctc-giga-am-v2-russian-2025-04-19';
const GIGA_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${GIGA_NAME}.tar.bz2`;
const GIGA_DIR = path.join(MODELS_DIR, GIGA_NAME);
const MAX_UTTERANCE = SAMPLE_RATE * 30;

let recognizer = null;
let accurate = null;
let loading = null;

async function downloadModel(name = MODEL_NAME, url = MODEL_URL, dir = MODEL_DIR, size = 'около 25 МБ') {
  if (fs.existsSync(path.join(dir, 'tokens.txt'))) return;
  console.log(`Скачиваю модель распознавания речи ${name} (${size})...`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Не удалось скачать модель: HTTP ${response.status}`);

  // Распаковываем во временную папку, чтобы не оставить половину модели при обрыве
  const tmp = path.join(MODELS_DIR, '.download');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const archive = path.join(tmp, 'model.tar');
  await pipeline(Readable.fromWeb(response.body), require('unbzip2-stream')(), fs.createWriteStream(archive));
  await require('tar').x({ file: archive, cwd: tmp });
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(path.join(tmp, name), dir);
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Точная модель необязательна: если не загрузилась, остаётся быстрая
async function loadAccurate(sherpa) {
  if (process.env.ASR_FAST) return;
  try {
    await downloadModel(GIGA_NAME, GIGA_URL, GIGA_DIR, 'около 170 МБ');
    accurate = new sherpa.OfflineRecognizer({
      featConfig: { sampleRate: SAMPLE_RATE, featureDim: 64 },
      modelConfig: {
        nemoCtc: { model: path.join(GIGA_DIR, 'model.int8.onnx') },
        tokens: path.join(GIGA_DIR, 'tokens.txt'),
        numThreads: 2,
        provider: 'cpu',
      },
    });
    console.log('Точная модель GigaAM готова');
  } catch (error) {
    accurate = null;
    console.error('Точная модель недоступна, работает быстрая:', error.message);
  }
}

// Загружает модель один раз. Если не получилось, следующий вызов попробует снова
function load(onReady) {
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
    onReady?.(); // субтитры работают сразу, точная модель догружается следом
    await loadAccurate(sherpa);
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
  let utterance = []; // звук текущей фразы для точной модели
  let utteranceLength = 0;
  let chain = Promise.resolve(); // фразы одного человека выдаются по порядку
  let phrase = 0; // номер фразы: чтобы уточнённый текст заменял именно свою строку

  const decode = () => {
    while (recognizer.isReady(stream)) recognizer.decode(stream);
    return recognizer.getResult(stream).text.trim();
  };

  const finish = (text) => {
    const began = startedAt;
    const audio = utterance;
    const length = utteranceLength;
    utterance = [];
    utteranceLength = 0;
    startedAt = null;
    lastPartial = '';
    if (!text) return;
    const number = phrase++;
    chain = chain.then(async () => {
      let best = text;
      // Точная модель перечитывает всю фразу целиком
      if (accurate && length > SAMPLE_RATE * 0.3) {
        try {
          const samples = new Float32Array(length);
          let offset = 0;
          for (const part of audio) { samples.set(part, offset); offset += part.length; }
          const offline = accurate.createStream();
          offline.acceptWaveform({ sampleRate: SAMPLE_RATE, samples });
          await accurate.decodeAsync(offline);
          best = accurate.getResult(offline).text.trim() || text;
        } catch (error) {
          console.error('Ошибка точной модели:', error.message);
        }
      }
      onPhrase(cap(best), began, number);
    });
  };

  const cap = (text) => {
    const lower = text.toLowerCase();
    return lower[0].toUpperCase() + lower.slice(1);
  };

  return {
    // pcm: Buffer с 16-битным моно-звуком, 16 кГц
    accept(pcm) {
      const samples = new Float32Array(Math.floor(pcm.length / 2));
      for (let i = 0; i < samples.length; i++) samples[i] = pcm.readInt16LE(i * 2) / 32768;
      stream.acceptWaveform({ sampleRate: SAMPLE_RATE, samples });
      if (accurate) {
        utterance.push(samples);
        utteranceLength += samples.length;
        // Тишину в начале отбрасываем, чтобы фраза не росла бесконечно
        while (utteranceLength > MAX_UTTERANCE && utterance.length > 1) utteranceLength -= utterance.shift().length;
      }
      const text = decode();
      if (text) startedAt ||= new Date();
      // Пока слов нет, храним только последние 2 секунды: длинная пауза перед фразой мешает точной модели
      else while (utteranceLength > SAMPLE_RATE * 2 && utterance.length > 1) utteranceLength -= utterance.shift().length;
      if (text && text !== lastPartial && onPartial && !recognizer.isEndpoint(stream)) {
        lastPartial = text;
        onPartial(cap(text), phrase);
      }
      if (recognizer.isEndpoint(stream)) {
        finish(text);
        recognizer.reset(stream);
      }
    },
    // Микрофон выключили или расшифровку остановили: дочитываем остаток
    flush() {
      // Закрываем текущую фразу тишиной, сохраняем результат и обязательно
      // создаём новый поток: старый после endpoint нельзя переиспользовать.
      stream.acceptWaveform({ sampleRate: SAMPLE_RATE, samples: new Float32Array(SAMPLE_RATE * 0.8) });
      finish(decode());
      recognizer.reset(stream);
      stream = recognizer.createStream();
      return chain;
    },
  };
}

module.exports = { load, createSpeaker, isReady: () => Boolean(recognizer), isAccurate: () => Boolean(accurate), SAMPLE_RATE };
