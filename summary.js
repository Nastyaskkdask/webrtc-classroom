// Содержание конференции: DeepSeek Flash анализирует расшифровку и изображения.
// Без DEEPSEEK_API_KEY файл всё равно создаётся: хронология с расшифровкой и скриншотами.
const MODEL = process.env.SUMMARY_MODEL || 'deepseek-flash';
const API_URL = process.env.DEEPSEEK_API_URL || 'https://api.deepseek.com';
const MAX_IMAGES = 20;
const MAX_TRANSCRIPT_CHARS = 150000;

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clock = (t) => new Date(t).toLocaleTimeString('ru-RU', { timeZone: process.env.TZ || 'Asia/Yekaterinburg' });

const SYSTEM = `Ты составляешь краткое содержание онлайн-конференции строго по предоставленным материалам: расшифровке речи и скриншотам демонстраций экрана. Сопоставляй каждый скриншот с репликами, которые звучали рядом по времени; описывай показанное изображение и связь с разговором, не додумывая отсутствующие факты.
Правила:
- Используй только то, что есть в расшифровке и на скриншотах. Ничего не добавляй от себя: ни фактов, ни оценок, ни советов, ни выводов, которых не говорили.
- Не меняй смысл сказанного. Расшифровка сделана программой и содержит ошибки распознавания: если слово или фраза непонятны, не додумывай, а пиши «(неразборчиво)» или опусти деталь.
- Пиши по-русски, ясно и кратко, по порядку обсуждения. Указывай, кто что сообщил, если это важно (по именам из расшифровки).
- Скриншоты используй, чтобы понять, о чём говорят во время показа экрана. Если нужно показать скриншот в содержании, вставь на отдельной строке маркер вида [[img:N]], где N — номер скриншота. Вставляй только действительно полезные.
- Формат: заголовки второго уровня (## Тема), под ними абзацы или списки через «- ». Если были решения, договорённости или задачи, и только если они прозвучали, выдели их отдельным разделом.
- Не пиши вступлений и заключений вроде «вот содержание».`;

// Равномерно выбирает не больше max скриншотов
function pickShots(shots, max = MAX_IMAGES) {
  if (shots.length <= max) return shots;
  return Array.from({ length: max }, (_, i) => shots[Math.round((i * (shots.length - 1)) / (max - 1))]);
}

async function askModel({ transcriptText, shots }) {
  const content = [{ type: 'text', text: `Расшифровка конференции (временные отметки нужны для сопоставления со скриншотами):\n\n${transcriptText}` }];
  shots.forEach((shot, i) => {
    content.push({ type: 'text', text: `Скриншот ${i + 1}, ${clock(shot.time)}, демонстрацию показывает ${shot.name}. Свяжи изображение с относящимися к нему репликами:` });
    content.push({ type: 'image_url', image_url: { url: shot.data, detail: 'low' } });
  });
  content.push({ type: 'text', text: 'Составь краткое содержание по этим материалам.' });

  const response = await fetch(`${API_URL}/chat/completions`, {
    signal: AbortSignal.timeout(90000), // не оставляем конференцию в состоянии pending бесконечно
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4096,
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }],
    }),
  });
  if (!response.ok) throw new Error(`DeepSeek ответил ошибкой ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const data = await response.json();
  return data.choices?.[0]?.message?.content?.trim() || '';
}

// Очень простой разбор разметки ответа: заголовки, списки, абзацы, скриншоты. Весь текст экранируется
function renderMarkdown(text, shots) {
  const html = [];
  let list = false;
  const closeList = () => { if (list) { html.push('</ul>'); list = false; } };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const image = line.match(/^\[\[img:(\d+)\]\]$/);
    if (image) {
      closeList();
      const shot = shots[Number(image[1]) - 1];
      if (shot) html.push(`<figure><img src="${shot.data}" alt=""><figcaption>${esc(clock(shot.time))} · ${esc(shot.name)}</figcaption></figure>`);
    } else if (/^#{1,6}\s/.test(line)) {
      closeList();
      html.push(`<h3>${esc(line.replace(/^#+\s*/, '').replace(/\*\*/g, ''))}</h3>`);
    } else if (/^[-*•]\s+/.test(line)) {
      if (!list) { html.push('<ul>'); list = true; }
      html.push(`<li>${esc(line.replace(/^[-*•]\s+/, '').replace(/\*\*/g, ''))}</li>`);
    } else if (line) {
      closeList();
      html.push(`<p>${esc(line.replace(/\*\*/g, ''))}</p>`);
    } else closeList();
  }
  closeList();
  return html.join('\n');
}

// Хронология: подряд идущие реплики одного участника объединяются.
// Имя повторяется только после смены говорящего; временные метки реплик скрыты.
function renderTimeline(transcript, shots) {
  const events = [
    ...transcript.map((line) => ({ time: line.time, line })),
    ...shots.map((shot) => ({ time: shot.time, shot })),
  ].sort((a, b) => a.time - b.time);
  const html = [];
  let current = null;
  const flush = () => {
    if (!current) return;
    html.push(`<div class="line"><b>${esc(current.name)}:</b> ${current.parts.join(' ')}</div>`);
    current = null;
  };
  for (const event of events) {
    if (event.line) {
      const line = event.line;
      if (!current || current.author !== line.author) {
        flush();
        current = { author: line.author, name: line.name, parts: [] };
      }
      current.parts.push(esc(line.text));
      continue;
    }
    // Кадр не является сменой говорящего: оставляем имя до следующего участника.
    const shot = event.shot;
    const figure = `<figure><img src="${shot.data}" alt=""><figcaption>Экран: ${esc(shot.name)}</figcaption></figure>`;
    if (current) current.parts.push(figure);
    else html.push(figure);
  }
  flush();
  return html.join('\n');
}

async function build({ roomId, startedAt, endedAt, transcript, shots, participants }) {
  const chosen = pickShots(shots);
  let summaryHtml;
  let note = '';
  const turns = [];
  for (const line of [...transcript].sort((a, b) => a.time - b.time)) {
    const last = turns[turns.length - 1];
    if (last && last.author === line.author) last.texts.push(line.text);
    else turns.push({ author: line.author, name: line.name, texts: [line.text] });
  }
  // Для модели тоже одна подпись на непрерывный ход речи; секунды не засоряют текст.
  const transcriptText = turns.map((turn) => `${turn.name}: ${turn.texts.join(' ')}`).join('\n').slice(-MAX_TRANSCRIPT_CHARS);

  if (!transcript.length && !chosen.length) {
    note = 'В конференции не было распознанной речи и демонстраций экрана, поэтому содержание пустое.';
  } else if (!process.env.DEEPSEEK_API_KEY) {
    note = 'Краткое содержание от ИИ не создано: на сервере не задан ключ DEEPSEEK_API_KEY. Ниже полная хронология с расшифровкой и скриншотами.';
  } else {
    try {
      const text = await askModel({ transcriptText, shots: chosen });
      summaryHtml = renderMarkdown(text, chosen);
    } catch (error) {
      console.error('Содержание не создано:', error.message);
      note = 'Не удалось получить краткое содержание от ИИ. Ниже полная хронология с расшифровкой и скриншотами.';
    }
  }

  const when = new Date(startedAt).toLocaleString('ru-RU', { timeZone: process.env.TZ || 'Asia/Yekaterinburg' });
  const minutes = Math.max(1, Math.round((endedAt - startedAt) / 60000));
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Содержание конференции ${esc(roomId)}</title>
<style>
:root{color-scheme:light dark;--bg:#f4f5fa;--card:#fff;--text:#171a26;--muted:#5d6579;--accent:#4f5bf5;--line:rgba(20,24,40,.12)}
@media (prefers-color-scheme:dark){:root{--bg:#0f1117;--card:#181b24;--text:#eef0f6;--muted:#9aa1b5;--accent:#8b97ff;--line:rgba(255,255,255,.1)}}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.55 -apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:860px;margin:0 auto;padding:28px 18px 60px}
h1{font-size:1.6rem;margin:0 0 4px}h2{margin:34px 0 10px;padding-top:18px;border-top:1px solid var(--line)}h3{margin:22px 0 6px;color:var(--accent)}
.meta,.note{color:var(--muted);font-size:.9rem}.note{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:16px 0}
figure{margin:14px 0}img{max-width:100%;border-radius:10px;border:1px solid var(--line)}figcaption{font-size:.8rem;color:var(--muted);margin-top:4px}
.line{margin:6px 0}.t{color:var(--muted);font-size:.8rem;font-variant-numeric:tabular-nums}
</style></head><body><main>
<h1>Содержание конференции ${esc(roomId)}</h1>
<div class="meta">${esc(when)} · около ${minutes} мин. · участники: ${esc(participants.join(', ') || '—')}</div>
${note ? `<div class="note">${esc(note)}</div>` : ''}
${summaryHtml ? `<h2>Краткое содержание</h2><div class="note">Составлено ИИ только по расшифровке речи и скриншотам этой конференции. Расшифровка может содержать ошибки.</div>${summaryHtml}` : ''}
<h2>Хронология</h2>
${renderTimeline(transcript, chosen) || '<p class="meta">Пусто.</p>'}
</main></body></html>`;
}

module.exports = { build };
