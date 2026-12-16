const socket = io();
const $ = (id) => document.getElementById(id);

const joinScreen = $('join-screen');
const mainApp = $('main');
const chatPanel = $('chat-panel');
const createBtn = $('createBtn');
const joinBtn = $('joinBtn');
const nameInput = $('nameInput');
const roomCodeInput = $('roomCodeInput');
const roomCodeDisplay = $('roomCodeDisplay');
const copyLinkBtn = $('copyLinkBtn');
const grid = $('grid');
const micBtn = $('micBtn');
const screenBtn = $('screenBtn');
const recordBtn = $('recordBtn');
const chatBtn = $('chatBtn');
const leaveBtn = $('leaveBtn');
const closeChatBtn = $('closeChatBtn');
const chatInput = $('chatInput');
const sendBtn = $('sendBtn');
const chatBox = $('chat-box');
const subsPanel = $('subs-panel');
const subsBox = $('subs-box');
const subsBtn = $('subsBtn');
const photoBtn = $('photoBtn');
const photoInput = $('photoInput');
const nameError = $('nameError');
const roomError = $('roomError');
const endedScreen = $('ended-screen');
const summaryBtn = $('summaryBtn');
const hostBtn = $('hostBtn');
const hostMenu = $('host-menu');
const micSelect = $('micSelect');
const connBanner = $('conn-banner');
const kickedScreen = $('kicked-screen');
const avatarGrid = $('avatarGrid');
const avatarPreview = $('avatarPreview');

const MY_ID = 'me';

let localStream;
let screenStream = null;
let roomId = '';
let myName = '';
let joined = false;          // пользователь прошёл экран входа
let starting = false;        // защита от двойного клика по кнопкам входа
let audioContext;
let iceConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
let recording = null;        // идущая запись конференции
let unread = 0;
let toastTimer;

const users = new Map();     // id -> { name, isMuted, isSharing, watching, cell, ... }
const peers = new Map();     // id -> { pc, isOfferer, queue, candidates }

const icons = {
    micOn: '<svg viewBox="0 0 24 24"><path d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/></svg>',
    micOff: '<svg viewBox="0 0 24 24"><path d="M19 11h-1.7c0 .74-.16 1.43-.43 2.05l1.23 1.23c.56-.98.9-2.09.9-3.28zm-4.02.17c0-.06.02-.11.02-.17V5c0-1.66-1.34-3-3-3S9 3.34 9 5v.18l5.98 5.99zM4.27 3L3 4.27l6.01 6.01V11c0 1.66 1.33 3 2.99 3 .22 0 .44-.03.65-.08l1.66 1.66c-.71.33-1.5.52-2.31.52-2.76 0-5.3-2.1-5.3-5.1H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c.91-.13 1.77-.45 2.54-.9L19.73 21 21 19.73 4.27 3z"/></svg>',
    screen: '<svg viewBox="0 0 24 24"><path d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z"/></svg>',
    record: '<svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 16c-3.31 0-6-2.69-6-6s2.69-6 6-6 6 2.69 6 6-2.69 6-6 6zm0-9c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z"/></svg>',
    fullscreen: '<svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>',
    subs: '<svg viewBox="0 0 24 24"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zM4 12h4v2H4v-2zm10 6H4v-2h10v2zm6 0h-4v-2h4v2zm0-4H10v-2h10v2z"/></svg>',
    shield: '<svg viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z"/></svg>',
    fullscreenExit: '<svg viewBox="0 0 24 24"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg>'
};

micBtn.innerHTML = icons.micOff;
screenBtn.innerHTML = icons.screen;
recordBtn.innerHTML = icons.record;
chatBtn.innerHTML = icons.chat;
subsBtn.innerHTML = icons.subs;
hostBtn.innerHTML = icons.shield;

// --- ПРОФИЛЬ: имя, значок, личный код (хранятся в браузере) ---
// Значок 0 — первая буква имени, остальные — эмодзи на цветном фоне
const AVATARS = [
    null,
    ['🦊', '#ff9f0a', '#ff453a'], ['🐼', '#636366', '#1c1c1e'], ['🐯', '#ffd60a', '#ff9f0a'],
    ['🦁', '#ff9f0a', '#a2845e'], ['🐸', '#30d158', '#248a3d'], ['🐙', '#bf5af2', '#5e5ce6'],
    ['🦄', '#ff6482', '#bf5af2'], ['🐧', '#64d2ff', '#0a84ff'], ['🐨', '#98989d', '#636366'],
    ['🦉', '#a2845e', '#5e5ce6'], ['🐲', '#30d158', '#0a84ff']
];
const DEFAULT_GRADIENT = ['#6d7dff', '#a66bff'];

const store = {
    get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* хранилище недоступно */ } }
};
const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
// Личный код вкладки: в sessionStorage, поэтому две вкладки одного браузера — это два разных участника
const tabStore = {
    get(key) { try { return sessionStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) { try { sessionStorage.setItem(key, value); } catch (e) { /* хранилище недоступно */ } }
};
const clientId = tabStore.get('classroom.clientId') || randomToken();
tabStore.set('classroom.clientId', clientId);

let myAvatar = Math.min(Math.max(parseInt(store.get('classroom.avatar'), 10) || 0, 0), AVATARS.length - 1);
const savedName = store.get('classroom.name');
if (savedName) nameInput.value = savedName;

let myPhoto = store.get('classroom.photo') || null;
let usePhoto = Boolean(myPhoto) && store.get('classroom.usePhoto') === '1';

function avatarStyle(index) {
    const [, from, to] = AVATARS[index] || [null, ...DEFAULT_GRADIENT];
    return `linear-gradient(135deg, ${from}, ${to})`;
}

// Заполняет круг значком: своё фото, эмодзи или буква имени
function paintAvatar(node, index, name, photo) {
    node.classList.toggle('photo', Boolean(photo));
    node.classList.toggle('emoji', !photo && index > 0);
    if (photo) {
        node.style.backgroundImage = `url("${photo}")`;
        node.textContent = '';
    } else {
        node.style.backgroundImage = avatarStyle(index);
        node.textContent = index ? AVATARS[index][0] : (name || '?').charAt(0).toUpperCase();
    }
}

function renderAvatarPicker() {
    paintAvatar(avatarPreview, myAvatar, nameInput.value.trim() || 'Участник', usePhoto ? myPhoto : null);
    avatarGrid.innerHTML = '';
    const add = (index, photo) => {
        const option = el('button', 'avatar-option', avatarGrid);
        option.type = 'button';
        option.title = photo ? 'Моё фото' : index ? 'Значок' : 'Первая буква имени';
        paintAvatar(option, index, 'А', photo);
        option.classList.toggle('selected', photo ? usePhoto : !usePhoto && index === myAvatar);
        option.onclick = () => {
            usePhoto = Boolean(photo);
            if (!photo) myAvatar = index;
            renderAvatarPicker();
        };
    };
    add(0);
    if (myPhoto) add(0, myPhoto);
    AVATARS.forEach((_, index) => index && add(index));
}
nameInput.addEventListener('input', () => {
    nameInput.classList.remove('bad');
    nameError.classList.add('hidden');
    renderAvatarPicker();
});
roomCodeInput.addEventListener('input', () => roomError.classList.add('hidden'));

// Своё фото: обрезаем до квадрата и уменьшаем, чтобы оно легко передавалось другим
photoBtn.onclick = () => photoInput.click();
photoInput.onchange = () => {
    const file = photoInput.files[0];
    photoInput.value = '';
    if (!file) return;
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128;
        canvas.getContext('2d').drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, 128, 128);
        URL.revokeObjectURL(url);
        let quality = 0.85, data = canvas.toDataURL('image/jpeg', quality);
        while (data.length > 40000 && quality > 0.3) data = canvas.toDataURL('image/jpeg', (quality -= 0.15));
        myPhoto = data;
        usePhoto = true;
        store.set('classroom.photo', myPhoto);
        renderAvatarPicker();
    };
    image.onerror = () => { URL.revokeObjectURL(url); alert('Не удалось открыть это изображение.'); };
    image.src = url;
};
renderAvatarPicker();

// --- ВХОД ---
const urlRoom = new URLSearchParams(window.location.search).get('room');
if (urlRoom) roomCodeInput.value = urlRoom;

createBtn.onclick = () => {
    const id = Math.random().toString(36).substring(2, 8).toUpperCase();
    store.set('classroom.host.' + id, randomToken()); // по этому ключу сервер узнает ведущего
    startConference(id);
};

joinBtn.onclick = async () => {
    const code = roomCodeInput.value.trim().toUpperCase();
    if (!code) return alert('Введите код комнаты');
    const name = nameInput.value.trim() || 'Участник';
    joinBtn.disabled = true;
    try {
        const query = new URLSearchParams({ room: code, name, client: clientId });
        const { closed, taken } = await (await fetch('/check-name?' + query)).json();
        if (closed) {
            roomError.textContent = 'Эта конференция уже завершена. Войти в неё нельзя.';
            return roomError.classList.remove('hidden');
        }
        if (taken) {
            nameInput.classList.add('bad');
            nameError.classList.remove('hidden');
            return nameInput.focus();
        }
    } catch (e) { console.warn('Проверка имени не удалась:', e); }
    finally { joinBtn.disabled = false; }
    startConference(code);
};

const AUDIO_CONSTRAINTS = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };

// Enter на экране входа: по коду войти, без кода создать комнату
[nameInput, roomCodeInput].forEach((input) => input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !joinBtn.disabled) (roomCodeInput.value.trim() ? joinBtn : createBtn).click();
}));

async function startConference(id) {
    if (starting || joined) return;
    starting = true;
    myName = nameInput.value.trim().slice(0, 40) || 'Участник';
    roomId = id;
    store.set('classroom.name', myName);
    store.set('classroom.avatar', String(myAvatar));
    store.set('classroom.usePhoto', usePhoto ? '1' : '0');

    // AudioContext создаём прямо по клику, иначе Safari оставит его выключенным
    audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
    audioContext.resume();

    try {
        localStream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS });
    } catch (err) {
        console.error('Ошибка доступа к медиа:', err);
        alert('Не удалось получить доступ к микрофону. Разрешите доступ в браузере.');
        starting = false;
        return;
    }
    localStream.getAudioTracks()[0].enabled = false;
    watchMic(localStream.getAudioTracks()[0]);
    await loadIceConfig();

    joinScreen.classList.add('hidden');
    mainApp.classList.remove('hidden');
    roomCodeDisplay.textContent = roomId;
    [micBtn, screenBtn, recordBtn, chatBtn, subsBtn, chatInput, sendBtn].forEach((el) => el.disabled = false);
    window.history.pushState({}, '', '?room=' + roomId);

    addUser(MY_ID, { name: myName, isMuted: true, isSharing: false, avatar: myAvatar, avatarImg: usePhoto ? myPhoto : null });
    setupAudioAnalyser(MY_ID, localStream.getAudioTracks()[0]);
    updateMicBtn(false);
    refreshMics();

    joined = true;
    if (socket.connected) sendJoin();
}

function sendJoin() {
    socket.emit('join', {
        roomId,
        userName: myName,
        isMuted: users.get(MY_ID).isMuted,
        isSharing: Boolean(screenStream),
        isRecording: Boolean(recording),
        avatar: myAvatar,
        avatarImg: usePhoto ? myPhoto : null,
        clientId,
        hostKey: store.get('classroom.host.' + roomId) || ''
    });
    if (subsOn) socket.emit('subtitles-state', true);
}

// Первое подключение и переподключение (обрыв сети, перезапуск сервера)
let connectionLost = false;
let kickedOut = false;
let bannerTimer;

function showBanner(text, ok) {
    clearTimeout(bannerTimer);
    connBanner.textContent = text;
    connBanner.classList.toggle('ok', Boolean(ok));
    connBanner.classList.add('show');
    if (ok) bannerTimer = setTimeout(() => connBanner.classList.remove('show'), 3000);
}

socket.on('connect', () => {
    if (!joined || kickedOut) return;
    if (connectionLost) {
        connectionLost = false;
        showBanner('Соединение восстановлено', true);
    }
    [...users.keys()].filter((id) => id !== MY_ID).forEach(removeUser);
    sendJoin();
});

socket.on('disconnect', (reason) => {
    if (!joined || kickedOut) return;
    connectionLost = true;
    showBanner('Соединение потеряно. Пытаюсь подключиться снова…');
    // Если сервер сам закрыл соединение, браузер не переподключается сам
    if (reason === 'io server disconnect') setTimeout(() => socket.connect(), 1000);
});
socket.on('connect_error', () => {
    if (!joined || kickedOut || connectionLost) return;
    connectionLost = true;
    showBanner('Нет связи с сервером. Пытаюсь подключиться снова…');
});
window.addEventListener('offline', () => { if (joined && !kickedOut) { connectionLost = true; showBanner('Нет интернета. Ждём подключения…'); } });

// Тот же участник открыл комнату в другой вкладке: эта отключается и не спорит с новой
socket.on('replaced', () => {
    kickedOut = true;
    joined = false;
    peers.forEach(({ pc }) => pc.close());
    peers.clear();
    screenStream?.getTracks().forEach((t) => t.stop());
    localStream?.getTracks().forEach((t) => t.stop());
    socket.disconnect();
    showBanner('Комната открыта в другой вкладке. Здесь связь отключена.');
});

// Сеть сменилась или вкладка вернулась из фона
window.addEventListener('online', () => peers.forEach((_, id) => restartPeer(id)));
document.addEventListener('visibilitychange', () => {
    if (!document.hidden && joined) audioContext?.resume().catch(() => {});
});

// Исключение ведущим
socket.on('kicked', async () => {
    if (kickedOut) return;
    kickedOut = true;
    connBanner.classList.remove('show');
    try { await stopRecording(); } catch (e) { console.error(e); }
    joined = false;
    peers.forEach(({ pc }) => pc.close());
    peers.clear();
    screenStream?.getTracks().forEach((t) => t.stop());
    localStream?.getTracks().forEach((t) => t.stop());
    socket.disconnect();
    kickedScreen.classList.remove('hidden');
});
$('kickedHomeBtn').onclick = () => { location.href = window.location.pathname; };

// --- СОЕДИНЕНИЯ ---
// Проверка TURN: с ?relay=1 в адресе соединение идёт только через посредника
const relayOnly = new URLSearchParams(window.location.search).get('relay') === '1';
const peerConfig = () => ({ ...iceConfig, bundlePolicy: 'max-bundle', ...(relayOnly && { iceTransportPolicy: 'relay' }) });

// Предложение (offer) всегда делает только вошедший, поэтому встречных offer не бывает.
// В каждом соединении с самого начала есть и аудио-, и видеоканал: демонстрация
// включается и выключается через replaceTrack, без пересоздания соединения.
function createPeer(id, isOfferer) {
    const pc = new RTCPeerConnection(peerConfig());
    const peer = { pc, isOfferer, queue: Promise.resolve(), candidates: [], restartTimer: null };
    peers.set(id, peer);

    pc.onicecandidate = ({ candidate }) => {
        if (candidate) socket.emit('signal', { target: id, signal: { candidate } });
    };
    pc.onicecandidateerror = (event) => {
        console.warn('ICE candidate error:', { peer: id, code: event.errorCode, text: event.errorText, url: event.url });
    };
    pc.ontrack = ({ track, receiver }) => {
        attachTrack(id, track);
        if (track.kind !== 'audio') return;
        // Небольшой запас в буфере: голос не рвётся при неровной сети
        if ('jitterBufferTarget' in receiver) receiver.jitterBufferTarget = 120;
        // Звук вернулся после обрыва: запускаем воспроизведение ещё раз
        track.onunmute = () => playMedia(users.get(id)?.audio);
    };
    pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        console.info('Соединение с участником:', id, state);
        // Иначе чёрную плитку не отличить от проблем с сетью
        users.get(id)?.cell.classList.toggle('no-link', ['failed', 'disconnected'].includes(state));
        clearTimeout(peer.restartTimer);
        if (state === 'connected') tuneSenders(pc);
        // «disconnected» часто проходит само, поэтому даём несколько секунд
        else if (state === 'disconnected') peer.restartTimer = setTimeout(() => restartPeer(id), 4000);
        else if (state === 'failed') {
            showToast('Не удаётся соединиться с участником. Пробую другой путь…');
            restartPeer(id);
            peer.restartTimer = setTimeout(() => restartPeer(id), 15000);
        }
    };
    return peer;
}

// Заново подбирает маршрут (смена Wi-Fi на мобильную сеть, обрыв). Делает это только предлагающая сторона
function restartPeer(id) {
    const peer = peers.get(id);
    if (!peer?.isOfferer || peer.pc.connectionState === 'connected' || !socket.connected) return;
    enqueue(peer, async () => {
        await loadIceConfig(); // временные пароли TURN могли устареть
        try { peer.pc.setConfiguration(peerConfig()); } catch (e) { console.warn(e); }
        await sendOffer(id, { iceRestart: true });
    });
}

async function loadIceConfig() {
    try {
        const response = await fetch('/ice-config', { signal: AbortSignal.timeout?.(8000) });
        if (response.ok) iceConfig = await response.json();
    } catch (e) { console.warn('Не удалось получить настройки ICE:', e); }
}

// Операции одного соединения выполняются строго по очереди
function enqueue(peer, task) {
    peer.queue = peer.queue.then(task).catch((e) => console.error('Ошибка WebRTC:', e));
}

// Качество звука: Opus для речи с коррекцией потерь пакетов и битрейтом 32 кбит/с
function tuneOpus(sdp) {
    const payload = sdp.match(/a=rtpmap:(\d+) opus\/48000/)?.[1];
    if (!payload) return sdp;
    const extra = 'useinbandfec=1;usedtx=0;stereo=0;sprop-stereo=0;maxaveragebitrate=32000';
    const line = new RegExp(`a=fmtp:${payload} ([^\\r\\n]*)`);
    if (line.test(sdp)) {
        return sdp.replace(line, (match, params) => {
            const kept = params.split(';').filter((p) => p && !extra.split(';').some((e) => e.split('=')[0] === p.split('=')[0]));
            return `a=fmtp:${payload} ${[...kept, extra].join(';')}`;
        });
    }
    return sdp.replace(new RegExp(`(a=rtpmap:${payload} opus/48000/2\\r?\\n)`), `$1a=fmtp:${payload} ${extra}\r\n`);
}

// RED дублирует предыдущий кусок голоса в следующем пакете: потери почти не слышны.
// Удваивает трафик звука, поэтому только в небольших комнатах
function preferRedundantAudio(pc) {
    const transceiver = pc.getTransceivers().find((t) => t.receiver.track.kind === 'audio');
    const codecs = window.RTCRtpReceiver?.getCapabilities?.('audio')?.codecs;
    if (!transceiver?.setCodecPreferences || !codecs || users.size > 8) return;
    const rank = (codec) => ({ 'audio/red': 0, 'audio/opus': 1 })[codec.mimeType.toLowerCase()] ?? 2;
    try { transceiver.setCodecPreferences([...codecs].sort((a, b) => rank(a) - rank(b))); }
    catch (e) { console.warn('RED недоступен:', e); }
}

// Звук важнее картинки. Демонстрация делит общий лимит отдачи между участниками и не забивает канал
const SCREEN_UPLOAD = 2500000;
async function tuneSenders(pc) {
    const videoBitrate = Math.round(Math.min(1500000, Math.max(200000, SCREEN_UPLOAD / Math.max(1, peers.size))));
    for (const transceiver of pc.getTransceivers()) {
        try {
            const isAudio = transceiver.receiver.track.kind === 'audio';
            const params = transceiver.sender.getParameters();
            if (!params.encodings?.length) continue;
            params.encodings[0].maxBitrate = isAudio ? 80000 : videoBitrate; // с запасом на копии RED
            params.encodings[0].priority = isAudio ? 'high' : 'low';
            params.encodings[0].networkPriority = isAudio ? 'high' : 'low';
            if (!isAudio) params.degradationPreference = 'maintain-resolution';
            await transceiver.sender.setParameters(params);
        } catch (e) { /* не все браузеры это умеют */ }
    }
}

async function setLocal(pc, description) {
    await pc.setLocalDescription({ type: description.type, sdp: tuneOpus(description.sdp) });
}

async function sendOffer(id, options) {
    const { pc } = peers.get(id);
    await setLocal(pc, await pc.createOffer(options));
    socket.emit('signal', { target: id, signal: { sdp: pc.localDescription } });
}

function callUser(id) {
    const peer = createPeer(id, true);
    enqueue(peer, async () => {
        const audio = peer.pc.addTransceiver('audio', { direction: 'sendrecv' });
        const video = peer.pc.addTransceiver('video', { direction: 'sendrecv' });
        await audio.sender.replaceTrack(localStream.getAudioTracks()[0]);
        await video.sender.replaceTrack(screenStream?.getVideoTracks()[0] || null);
        preferRedundantAudio(peer.pc);
        await sendOffer(id);
    });
}

async function handleSignal(id, peer, signal) {
    const { pc } = peer;

    if (signal.candidate) {
        // Кандидаты, пришедшие раньше описания, откладываем
        if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
        else peer.candidates.push(signal.candidate);
        return;
    }

    await pc.setRemoteDescription(signal.sdp);
    for (const candidate of peer.candidates.splice(0)) await pc.addIceCandidate(candidate);

    if (signal.sdp.type === 'offer') {
        for (const transceiver of pc.getTransceivers()) {
            const isAudio = transceiver.receiver.track.kind === 'audio';
            const stream = isAudio ? localStream : screenStream;
            transceiver.direction = 'sendrecv';
            await transceiver.sender.replaceTrack(stream?.getTracks().find((t) => t.kind === transceiver.receiver.track.kind) || null);
        }
        preferRedundantAudio(pc);
        await setLocal(pc, await pc.createAnswer());
        socket.emit('signal', { target: id, signal: { sdp: pc.localDescription } });
    }
    await tuneSenders(pc); // параметры отправки доступны только после согласования
}

socket.on('signal', ({ sender, signal }) => {
    if (!users.has(sender)) return;
    const peer = peers.get(sender) || createPeer(sender, false);
    enqueue(peer, () => handleSignal(sender, peer, signal));
});

socket.on('room-users', (list) => {
    for (const [id, info] of Object.entries(list)) {
        addUser(id, info);
        callUser(id);
    }
});

socket.on('user-joined', ({ id, ...info }) => addUser(id, info));
socket.on('user-left', removeUser);

socket.on('user-state', ({ id, isMuted, isSharing, isRecording, micDenied: denied }) => {
    const user = users.get(id);
    if (!user) return;
    if (denied !== undefined) setDenied(id, denied);
    if (isMuted !== undefined) setMuted(id, isMuted);
    if (isSharing !== undefined) setSharing(id, isSharing);
    if (isRecording !== undefined) {
        if (isRecording && !user.isRecording) showToast(`${user.name} записывает конференцию: видео и текст разговора`);
        user.isRecording = isRecording;
        user.cell.classList.toggle('recording', isRecording);
    }
});

// --- ПЛИТКИ УЧАСТНИКОВ ---
function el(tag, className, parent) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (parent) parent.appendChild(node);
    return node;
}

function addUser(id, info) {
    if (users.has(id)) removeUser(id);
    const isMe = id === MY_ID;

    const cell = el('div', 'user-cell', grid);
    cell.id = 'cell-' + id;
    const container = el('div', 'video-container', cell);

    // Видео всегда без звука: голос идёт через отдельный <audio>
    const video = el('video', '', container);
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;

    const avatar = el('div', 'user-avatar', container);
    paintAvatar(avatar, info.avatar || 0, info.name, info.avatarImg);

    const watchBtn = el('button', 'watch-stream-btn', container);
    watchBtn.textContent = 'Смотреть трансляцию';

    const fullscreenBtn = el('button', 'fullscreen-btn', container);
    fullscreenBtn.innerHTML = icons.fullscreen;
    fullscreenBtn.title = 'На весь экран';

    const closeBtn = el('button', 'close-stream-btn', container);
    closeBtn.textContent = '✕ Закрыть трансляцию';

    el('div', 'rec-mark', container).textContent = '● ЗАПИСЬ';
    el('div', 'deny-mark', container).textContent = '🚫 Микрофон запрещён';
    el('div', 'link-mark', container).textContent = 'Нет соединения';
    cell.classList.toggle('recording', Boolean(info.isRecording));

    const infoBar = el('div', 'user-info-bar', cell);
    const nameEl = el('div', 'user-name', infoBar);
    el('span', '', nameEl).textContent = isMe ? info.name + ' (Вы)' : info.name;
    const micIcon = el('span', '', nameEl);
    const hostMark = el('span', 'host-mark', nameEl);
    hostMark.textContent = '👑';
    hostMark.title = 'Ведущий';
    hostMark.style.display = info.isHost ? '' : 'none';

    // Кнопки ведущего: видны только ему и только когда нажмёшь на плитку участника
    if (!isMe) {
        const actions = el('div', 'host-actions', container);
        const mute = el('button', 'mute', actions);
        mute.textContent = '🔇 Выключить микрофон';
        mute.onclick = (e) => { e.stopPropagation(); socket.emit('force-mute', id); };
        const allow = el('button', 'allow', actions);
        allow.textContent = '🎙 Разрешить микрофон';
        allow.onclick = (e) => { e.stopPropagation(); socket.emit('allow-mic', id); };
        const kick = el('button', 'kick', actions);
        kick.textContent = '✕ Исключить';
        kick.onclick = (e) => {
            e.stopPropagation();
            if (confirm(`Исключить участника «${users.get(id)?.name}»? Он не сможет вернуться в эту комнату.`)) socket.emit('kick', id);
        };
    }

    const user = { ...info, avatarIndex: info.avatar || 0, watching: isMe, cell, video, avatar, watchBtn, micIcon, hostMark };
    users.set(id, user);

    watchBtn.onclick = (e) => {
        e.stopPropagation();
        animateLayout(() => {
            user.watching = true;
            renderVideo(id);
            // Главной может быть только одна трансляция
            users.forEach((other, otherId) => {
                if (otherId === id || !other.watching) return;
                other.watching = false;
                renderVideo(otherId);
            });
        });
        // Картинка проявляется после того, как плитка начала раскрываться
        video.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-in' });
    };
    closeBtn.onclick = (e) => {
        e.stopPropagation();
        animateLayout(() => {
            user.watching = false;
            renderVideo(id);
        });
    };
    fullscreenBtn.onclick = (e) => {
        e.stopPropagation();
        toggleFullscreen();
    };
    container.ondblclick = () => {
        if (cell.classList.contains('streaming')) toggleFullscreen();
    };

    if (!isMe) {
        user.audio = el('audio', '', cell);
        user.audio.autoplay = true;
        user.audio.playsInline = true;
        user.audio.muted = false;
        user.audio.volume = 1;

        const volume = el('div', 'volume-control-v', cell);
        volume.innerHTML = '<input type="range" min="0" max="1" step="0.1" value="1" style="--val: 100%;">';
        volume.firstChild.oninput = (e) => {
            user.audio.volume = e.target.value;
            e.target.style.setProperty('--val', `${e.target.value * 100}%`);
        };
        cell.onclick = (e) => {
            if (e.target.closest('button, input')) return;
            document.querySelectorAll('.user-cell.active').forEach((c) => c.classList.remove('active'));
            cell.classList.add('active');
        };
    }

    setMuted(id, info.isMuted);
    if (info.micDenied) setDenied(id, true);
    renderVideo(id);
}

// Плитки плавно переезжают со старых мест на новые
function animateLayout(change) {
    const before = new Map([...users.values()].map((u) => [u.cell, u.cell.getBoundingClientRect()]));
    change();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    users.forEach(({ cell }) => {
        const from = before.get(cell);
        const to = cell.getBoundingClientRect();
        if (!from || !to.width || !cell.animate) return;
        const start = from.width
            ? { transformOrigin: 'top left', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` }
            : { transformOrigin: 'center', transform: 'scale(0.9)', opacity: 0 }; // плитки не было на экране
        cell.animate([start, { transformOrigin: start.transformOrigin, transform: 'none', opacity: 1 }],
            { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    });
}

function removeUser(id) {
    const user = users.get(id);
    if (user) {
        user.source?.disconnect();
        user.analyser?.disconnect();
        user.silentGain?.disconnect();
        user.cell.remove();
        users.delete(id);
        exitFullscreenIfNoStream();
        updateLayout();
    }
    const peer = peers.get(id);
    clearTimeout(peer?.restartTimer);
    peer?.pc.close();
    peers.delete(id);
    peers.forEach(({ pc }) => tuneSenders(pc)); // участников меньше: демонстрации достаётся больше
}

function attachTrack(id, track) {
    const user = users.get(id);
    if (!user) return;
    if (track.kind === 'audio') {
        user.audio.srcObject = new MediaStream([track]);
        playMedia(user.audio);
        setupAudioAnalyser(id, track);
    } else {
        user.videoStream = new MediaStream([track]);
        renderVideo(id);
    }
}

// Если браузер заблокировал автозапуск, запускаем по следующему клику
function playMedia(element) {
    if (!element) return;
    element.play().catch((e) => {
        if (e.name === 'NotAllowedError') {
            // Браузер разрешит звук после следующего действия пользователя.
            const unlock = () => {
                audioContext?.resume().catch(() => {});
                element.play().catch((error) => console.warn('Не удалось запустить звук:', error));
            };
            document.addEventListener('pointerdown', unlock, { once: true, capture: true });
            document.addEventListener('keydown', unlock, { once: true, capture: true });
        } else {
            console.warn('Не удалось запустить медиапоток:', e);
        }
    });
}

// Любое осознанное действие в комнате разблокирует удалённые аудиопотоки.
document.addEventListener('pointerdown', () => {
    audioContext?.resume().catch(() => {});
    users.forEach((user) => { if (user.audio?.srcObject) playMedia(user.audio); });
}, { capture: true });

// Единственное место, где решается, что показывать в плитке
function renderVideo(id) {
    const user = users.get(id);
    const { cell, video, avatar, watchBtn } = user;
    const stream = id === MY_ID ? screenStream : user.videoStream;
    const show = user.isSharing && user.watching && Boolean(stream);

    if (show) {
        if (video.srcObject !== stream) video.srcObject = stream;
        playMedia(video);
    } else {
        video.srcObject = null;
    }

    video.classList.toggle('active', show);
    cell.classList.toggle('streaming', show);
    cell.classList.toggle('sharing', user.isSharing);
    exitFullscreenIfNoStream();
    if (isFullscreen()) updateFullscreenButtons();
    watchBtn.classList.toggle('visible', user.isSharing && !user.watching);
    avatar.style.display = user.isSharing ? 'none' : 'flex';
    updateLayout();
}

// --- РАСКЛАДКА ---
// Без трансляции: одинаковые плитки по центру, чем больше людей, тем они меньше.
// С трансляцией: она крупно сверху, остальные маленькими плитками по 3 в ряд.
const phoneScreen = window.matchMedia('(max-width: 768px)');

// Прокрутки нет: участники показываются страницами, листаются стрелками
let page = 0;

const prevBtn = el('button', 'page-btn hidden', grid);
const nextBtn = el('button', 'page-btn hidden', grid);
prevBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>';
nextBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
prevBtn.title = 'Предыдущие участники';
nextBtn.title = 'Следующие участники';
prevBtn.onclick = (e) => { e.stopPropagation(); page--; updateLayout(); };
nextBtn.onclick = (e) => { e.stopPropagation(); page++; updateLayout(); };

// Оставляет на экране только плитки текущей страницы
function takePage(ids, perPage) {
    const pages = Math.max(1, Math.ceil(ids.length / perPage));
    page = Math.min(Math.max(page, 0), pages - 1);
    const visible = ids.slice(page * perPage, (page + 1) * perPage);
    ids.forEach((id) => users.get(id).cell.classList.toggle('off-page', !visible.includes(id)));
    [prevBtn, nextBtn].forEach((button) => button.classList.toggle('hidden', pages === 1));
    prevBtn.disabled = page === 0;
    nextBtn.disabled = page === pages - 1;
    return { visible: visible.map((id) => users.get(id).cell), pages };
}

function placeArrows(left, right, top) {
    Object.assign(prevBtn.style, { left: `${left}px`, top: `${top}px` });
    Object.assign(nextBtn.style, { left: `${right}px`, top: `${top}px` });
}

function updateLayout() {
    const W = grid.clientWidth, H = grid.clientHeight;
    if (!W || !H) return;
    const phone = phoneScreen.matches;
    const gap = phone ? 8 : 12;
    const arrow = 36; // ширина стрелки
    const stage = grid.querySelector('.user-cell.streaming');
    grid.classList.toggle('has-stage', Boolean(stage));
    grid.style.paddingBottom = '';

    const ids = orderedIds().filter((id) => users.get(id).cell !== stage);
    if (stage) {
        stage.classList.remove('off-page');
        Object.assign(stage.style, { order: -1, gridColumn: '' });
    }

    if (isFullscreen()) layoutFullscreen(ids, W, H, arrow);
    else if (stage) layoutStage(ids, W, H, phone, gap, arrow);
    else layoutTiles(ids, W, H, phone, gap, arrow);
}

// Без трансляции: до 4 плиток на странице, по центру
function layoutTiles(ids, W, H, phone, gap, arrow) {
    const perPage = 4;
    const paged = ids.length > perPage;
    const width = W - (phone ? 16 : paged ? (arrow + 6) * 2 : 40);
    const height = H - (phone ? 12 : 20) - (phone && paged ? arrow + 10 : 0);
    const { visible } = takePage(ids, perPage);
    // Размер считаем по полной странице, чтобы плитки не прыгали при листании
    const count = Math.min(ids.length, perPage);

    let best = { w: 0, cols: 1, ratio: 9 / 16 };
    const minCols = phone && count > 2 ? 2 : 1;
    const maxCols = phone ? minCols : Math.min(count, 4);
    for (let cols = minCols; cols <= maxCols; cols++) {
        const rows = Math.ceil(count / cols);
        const ratio = phone && cols > 1 ? 0.75 : 9 / 16;
        const w = Math.floor(Math.min(phone ? width : 560, (width - gap * (cols - 1)) / cols, (height - gap * (rows - 1)) / rows / ratio));
        if (w > best.w) best = { w, cols, ratio };
    }

    // Каждая плитка занимает две колонки: так неполный ряд встаёт по центру
    grid.style.gridTemplateColumns = `repeat(${best.cols * 2}, ${(best.w + gap) / 2}px)`;
    const inLastRow = visible.length % best.cols;
    visible.forEach((cell, i) => {
        const firstOfShortRow = inLastRow && i === visible.length - inLastRow;
        cell.style.order = i;
        cell.style.gridColumn = firstOfShortRow ? `${best.cols - inLastRow + 1} / span 2` : 'span 2';
    });
    grid.style.setProperty('--tile-w', `${best.w}px`);
    grid.style.setProperty('--tile-h', `${Math.floor(best.w * best.ratio)}px`);
    // Пока есть стрелки снизу, поднимаем плитки, чтобы они не пересекались
    grid.style.paddingBottom = phone && paged ? `${arrow + 10}px` : '';
    if (phone) placeArrows(W / 2 - arrow - 8, W / 2 + 8, H - arrow / 2 - 4);
    else {
        const blockW = best.cols * best.w + (best.cols - 1) * gap;
        placeArrows((W - blockW) / 2 - arrow - 12, (W + blockW) / 2 + 12, H / 2);
    }
}

// Смотрим трансляцию: она сверху, под ней один ряд маленьких плиток
function layoutStage(ids, W, H, phone, gap, arrow) {
    const perPage = phone ? 3 : 4;
    const tileW = Math.floor(Math.min((W - (arrow + 6) * 2 - 8 * (perPage - 1)) / perPage, 200));
    const tileH = Math.floor(tileW * (phone ? 0.75 : 0.62));
    const { visible } = takePage(ids, perPage);
    const free = H - 16 - (ids.length ? tileH + 8 : 0);
    const stageH = Math.floor(Math.max(100, phone ? Math.min(free, W * 0.8) : free));

    grid.style.gridTemplateColumns = `1fr ${visible.length ? `repeat(${visible.length}, ${tileW}px)` : ''} 1fr`;
    visible.forEach((cell, i) => {
        cell.style.order = i;
        cell.style.gridColumn = String(i + 2);
    });
    grid.style.setProperty('--stage-h', `${stageH}px`);
    grid.style.setProperty('--tile-w', `${tileW}px`);
    grid.style.setProperty('--tile-h', `${tileH}px`);

    const stripW = Math.min(ids.length, perPage) * (tileW + 8) - 8;
    const top = visible.length ? visible[0].offsetTop + tileH / 2 : 0;
    placeArrows((W - stripW) / 2 - arrow - 6, (W + stripW) / 2 + 6, top);
}

// Полный экран: плитки колонкой слева (на вертикальном телефоне рядом снизу)
function layoutFullscreen(ids, W, H, arrow) {
    const portrait = window.matchMedia('(orientation: portrait)').matches;
    const perPage = portrait ? 3 : 4;
    const paged = ids.length > perPage;
    const side = portrait
        ? Math.floor(Math.min((W - 16 - (paged ? (arrow + 6) * 2 : 0) - 16) / 3, 160))
        : Math.floor(Math.min(Math.max(130, W * 0.15), 240));
    const tileH = portrait
        ? Math.floor(side * 0.62)
        : Math.floor(Math.min(side * 0.62, (H - 16 - (paged ? arrow + 8 : 0) - 8 * (perPage - 1)) / perPage));
    const { visible } = takePage(ids, perPage);
    visible.forEach((cell, i) => {
        cell.style.order = i;
        cell.style.gridColumn = '';
    });
    grid.style.gridTemplateColumns = '';
    grid.style.setProperty('--side', `${side}px`);
    grid.style.setProperty('--side-h', `${tileH}px`);

    if (portrait) placeArrows(4, W - arrow - 4, H - 8 - tileH / 2);
    else placeArrows(8 + side / 2 - arrow - 4, 8 + side / 2 + 4, H - 8 - arrow / 2);
}

// Порядок плиток: ведущий трансляцию закреплён первым, затем тот, кто говорит, затем остальные.
// Последний говоривший остаётся первым, пока не заговорит кто-то другой.
let frontId = null;

function orderedIds() {
    const rank = (id) => users.get(id).isSharing ? 0 : id === frontId ? 1 : 2;
    return [...users.keys()].sort((a, b) => rank(a) - rank(b));
}

// Пересчёт при повороте телефона, изменении окна и открытии чата
new ResizeObserver(updateLayout).observe(grid, { box: 'border-box' });

function setSharing(id, isSharing) {
    const user = users.get(id);
    user.isSharing = isSharing;
    if (id === MY_ID) {
        // Свой экран делаем главным, только если сейчас не смотрим чужой
        user.watching = ![...users.values()].some((u) => u !== user && u.isSharing && u.watching);
    } else if (!isSharing) {
        user.watching = false;
    }
    renderVideo(id);
}

function setMuted(id, isMuted) {
    const user = users.get(id);
    user.isMuted = isMuted;
    user.micIcon.className = isMuted ? 'icon-mic-off' : 'icon-mic-on';
    user.micIcon.innerHTML = isMuted ? icons.micOff : icons.micOn;
    user.cell.classList.toggle('live', !isMuted);
    if (isMuted) user.cell.classList.remove('speaking');
}

// --- ВЕДУЩИЙ ---
// Если ведущий запретил микрофон, включить его можно только после его разрешения
let micDenied = false;
function setDenied(id, denied) {
    const user = users.get(id);
    if (!user) return;
    user.micDenied = denied;
    user.cell.classList.toggle('denied', denied);
    if (id === MY_ID) {
        micDenied = denied;
        micBtn.classList.toggle('denied', denied);
    }
}

let iAmHost = false;
function setHost(isHost) {
    iAmHost = isHost;
    document.body.classList.toggle('is-host', isHost);
    hostBtn.classList.toggle('hidden', !isHost);
    const me = users.get(MY_ID);
    if (me) me.hostMark.style.display = isHost ? '' : 'none';
    if (!isHost) hostMenu.classList.add('hidden');
}
socket.on('role', ({ isHost, micDenied: denied }) => {
    setHost(isHost);
    setDenied(MY_ID, Boolean(denied));
    if (isHost) showToast('Вы ведущий этой комнаты');
    // После входа и переподключения сервер считает микрофон выключенным: сообщаем, если это не так
    if (localStream.getAudioTracks()[0].enabled) {
        if (denied) setMic(false);
        else socket.emit('toggle-mute', false);
    }
});

socket.on('force-mute', () => {
    const wasOn = localStream.getAudioTracks()[0].enabled;
    setDenied(MY_ID, true);
    if (wasOn) setMic(false);
    showToast(wasOn
        ? 'Ведущий выключил ваш микрофон. Включить его можно после разрешения ведущего'
        : 'Микрофон запрещён ведущим. Попросите у него разрешение');
});
socket.on('mic-allowed', () => {
    setDenied(MY_ID, false);
    showToast('Ведущий разрешил вам использовать микрофон');
});

hostBtn.onclick = (e) => { e.stopPropagation(); hostMenu.classList.toggle('hidden'); };
document.addEventListener('click', (e) => {
    if (!hostMenu.classList.contains('hidden') && !e.target.closest('#host-menu')) hostMenu.classList.add('hidden');
});
$('allowAllBtn').onclick = () => {
    socket.emit('allow-all');
    hostMenu.classList.add('hidden');
    showToast('Микрофоны всем участникам разрешены');
};
$('muteAllBtn').onclick = () => {
    socket.emit('mute-all');
    hostMenu.classList.add('hidden');
    showToast('Микрофоны всех участников выключены');
};
$('attendanceBtn').onclick = () => {
    hostMenu.classList.add('hidden');
    socket.timeout(5000).emit('attendance', (err, rows) => {
        if (err || !rows) return showToast('Не удалось получить список посещаемости');
        const time = (t) => new Date(t).toLocaleTimeString('ru-RU');
        const lines = rows.map(({ name, joined, left }) => {
            const minutes = Math.max(1, Math.round(((left || Date.now()) - joined) / 60000));
            return `${name} — пришёл в ${time(joined)}, ${left ? 'вышел в ' + time(left) : 'сейчас в комнате'} (${minutes} мин.)`;
        });
        const content = '\uFEFF' + [`Посещаемость конференции ${roomId}`, `Составлено: ${new Date().toLocaleString('ru-RU')}`, '', ...lines].join('\r\n');
        saveFile(new Blob([content], { type: 'text/plain;charset=utf-8' }), `Посещаемость конференции ${roomId} ${fileStamp(Date.now())}.txt`);
    });
};

document.addEventListener('click', (e) => {
    if (!e.target.closest('.user-cell')) {
        document.querySelectorAll('.user-cell.active').forEach((c) => c.classList.remove('active'));
    }
});

// --- ПОЛНОЭКРАННЫЙ РЕЖИМ ---
// Разворачиваем всю область участников: трансляция крупно, плашки сбоку, поэтому
// видно, кто говорит. Где браузер этого не умеет (iPhone), растягиваем на окно.
const nativeFullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement;
const isFullscreen = () => grid.classList.contains('fs');

async function toggleFullscreen() {
    if (isFullscreen()) return exitFullscreen();

    grid.classList.add('fs');
    updateFullscreenButtons();
    updateLayout();
    const request = grid.requestFullscreen || grid.webkitRequestFullscreen;
    try {
        if (!request) throw new Error('Fullscreen API недоступен');
        await request.call(grid);
    } catch (e) {
        grid.classList.add('pseudo-fullscreen');
    }
}

function exitFullscreen() {
    grid.classList.remove('fs', 'pseudo-fullscreen');
    if (nativeFullscreenElement()) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    }
    updateFullscreenButtons();
    updateLayout();
}

// Если смотреть больше нечего, выходим из полноэкранного режима
function exitFullscreenIfNoStream() {
    if (isFullscreen() && !grid.querySelector('.user-cell.streaming')) exitFullscreen();
}

function updateFullscreenButtons() {
    users.forEach(({ cell }) => {
        const button = cell.querySelector('.fullscreen-btn');
        button.innerHTML = isFullscreen() ? icons.fullscreenExit : icons.fullscreen;
        button.title = isFullscreen() ? 'Выйти из полноэкранного режима' : 'На весь экран';
    });
}

// Выход по Esc или системной кнопкой
function onFullscreenChange() {
    if (!nativeFullscreenElement() && isFullscreen() && !grid.classList.contains('pseudo-fullscreen')) exitFullscreen();
}
document.addEventListener('fullscreenchange', onFullscreenChange);
document.addEventListener('webkitfullscreenchange', onFullscreenChange);
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && grid.classList.contains('pseudo-fullscreen')) exitFullscreen();
});

// --- ИНДИКАТОР РЕЧИ (один таймер на всех участников) ---
function setupAudioAnalyser(id, track) {
    const user = users.get(id);
    if (!user || !track) return;
    try {
        user.source?.disconnect();
        user.analyser?.disconnect();
        user.silentGain?.disconnect();
        user.source = audioContext.createMediaStreamSource(new MediaStream([track]));
        user.analyser = audioContext.createAnalyser();
        user.analyser.fftSize = 256;
        // Поддерживаем аудиограф активным, не воспроизводя собственный микрофон.
        user.silentGain = audioContext.createGain();
        user.silentGain.gain.value = 0;
        user.source.connect(user.analyser);
        user.analyser.connect(user.silentGain);
        user.silentGain.connect(audioContext.destination);
        if (recording) user.source.connect(recording.audio); // вошёл во время записи
    } catch (e) { console.error('Ошибка анализатора:', e); }
}

const timeData = new Uint8Array(256);
function detectSpeaking() {
    users.forEach((user) => {
        if (!user.analyser) return;
        user.analyser.getByteTimeDomainData(timeData);
        let squares = 0;
        for (const sample of timeData) {
            const normalized = (sample - 128) / 128;
            squares += normalized * normalized;
        }
        const rms = Math.sqrt(squares / timeData.length);
        // RMS устойчивее среднего спектра для тихой речи и разных микрофонов.
        user.loudTicks = !user.isMuted && rms > 0.018 ? (user.loudTicks || 0) + 1 : 0;
        if (user.loudTicks >= 3) user.spokeAt = Date.now();
        // Небольшая задержка, чтобы рамка не мигала между словами.
        user.speaking = !user.isMuted && Date.now() - (user.spokeAt || 0) < 700;
        user.cell.classList.toggle('speaking', user.speaking);
    });

    // Вперёд выходит новый говорящий, только если первый сейчас молчит
    const front = users.get(frontId);
    if (front?.speaking && !front.isSharing) return;
    // Ведущий и так стоит первым, поэтому выбираем из остальных
    const speaker = [...users.keys()].find((id) => users.get(id).speaking && !users.get(id).isSharing);
    if (speaker && speaker !== frontId) {
        frontId = speaker;
        updateLayout();
    }
}

// Таймер в Web Worker: в свёрнутой вкладке обычные таймеры замедляются,
// и запись замирала бы, пока вы показываете другое окно
const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 66)'])));
ticker.onmessage = () => {
    detectSpeaking();
    if (recording) drawRecording();
};

// --- МИКРОФОН ---
function updateMicBtn(isOn) {
    micBtn.innerHTML = isOn ? icons.micOn : icons.micOff;
    micBtn.className = isOn ? 'btn-icon btn-primary' : 'btn-icon btn-danger';
}

function setMic(isOn) {
    if (isOn && micDenied) return showToast('Ведущий запретил микрофон. Включить его можно после разрешения');
    localStream.getAudioTracks()[0].enabled = isOn;
    updateMicBtn(isOn);
    setMuted(MY_ID, !isOn);
    socket.emit('toggle-mute', !isOn);
}

micBtn.onclick = () => {
    audioContext.resume();
    setMic(!localStream.getAudioTracks()[0].enabled);
};

// Выбор микрофона (на телефоне список скрыт)
async function refreshMics() {
    if (!navigator.mediaDevices?.enumerateDevices || !localStream) return;
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId);
    const current = localStream.getAudioTracks()[0]?.getSettings().deviceId;
    micSelect.innerHTML = '';
    devices.forEach((device, i) => {
        const option = el('option', '', micSelect);
        option.value = device.deviceId;
        option.textContent = device.label || `Микрофон ${i + 1}`;
        option.selected = device.deviceId === current;
    });
    micSelect.classList.toggle('hidden', devices.length < 2);
}

// Микрофон отключился (выдернули гарнитуру, звонок на телефоне): берём другой, иначе голос пропадёт молча
function watchMic(track) {
    track.contentHint = 'speech';
    track.onended = () => {
        if (!joined || localStream.getAudioTracks()[0] !== track) return;
        showToast('Микрофон отключился. Подключаю другой…');
        switchMic();
    };
}

async function switchMic(deviceId) {
    const wasOn = localStream.getAudioTracks()[0].enabled;
    let fresh;
    try {
        fresh = await navigator.mediaDevices.getUserMedia({
            audio: { ...AUDIO_CONSTRAINTS, ...(deviceId && { deviceId: { exact: deviceId } }) }
        });
    } catch (e) {
        console.error('Не удалось переключить микрофон:', e);
        showToast('Не удалось включить этот микрофон');
        return refreshMics();
    }
    const track = fresh.getAudioTracks()[0];
    track.enabled = wasOn;
    const old = localStream;
    localStream = fresh;
    old.getTracks().forEach((t) => t.stop());
    watchMic(track);
    refreshMics();
    peers.forEach((peer) => enqueue(peer, async () => {
        const audio = peer.pc.getTransceivers().find((t) => t.receiver.track.kind === 'audio');
        await audio?.sender.replaceTrack(localStream.getAudioTracks()[0]);
    }));
    setupAudioAnalyser(MY_ID, track); // заново подключает запись
    if (speechNode) users.get(MY_ID).source?.connect(speechNode);
}
micSelect.onchange = () => switchMic(micSelect.value);
navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (joined) refreshMics(); });

// --- ДЕМОНСТРАЦИЯ ЭКРАНА ---
function sendScreenTrack(track) {
    peers.forEach((peer) => enqueue(peer, async () => {
        const video = peer.pc.getTransceivers().find((t) => t.receiver.track.kind === 'video');
        // Берём текущий трек: пока задача ждала очереди, состояние могло измениться
        await video?.sender.replaceTrack(screenStream?.getVideoTracks()[0] || null);
    }));
}

function stopScreenShare() {
    if (!screenStream) return;
    screenStream.getTracks().forEach((track) => track.stop());
    screenStream = null;
    screenBtn.className = 'btn-icon btn-secondary';
    sendScreenTrack();
    setSharing(MY_ID, false);
    socket.emit('screen-state', false);
    stopShots();
}

screenBtn.onclick = async () => {
    if (screenStream) return stopScreenShare();
    if (!navigator.mediaDevices.getDisplayMedia) {
        return alert('Этот браузер не умеет показывать экран (обычно так на телефонах).');
    }

    screenBtn.disabled = true;
    try {
        screenStream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 15, max: 30 } },
            audio: false
        });
        const track = screenStream.getVideoTracks()[0];
        track.contentHint = 'detail'; // приоритет чёткости текста
        track.onended = stopScreenShare;

        screenBtn.className = 'btn-icon btn-danger';
        sendScreenTrack();
        setSharing(MY_ID, true);
        socket.emit('screen-state', true);
        startShots();
    } catch (err) {
        console.error('Ошибка захвата экрана:', err);
    } finally {
        screenBtn.disabled = false;
    }
};

// --- РАСШИФРОВКА РЕЧИ ---
// Пока микрофон включён и человек говорит, его речь уходит на сервер для расшифровки.
// AudioWorklet уменьшает частоту до 16 кГц, отсекает тишину и сжимает звук в IMA ADPCM:
// около 64 кбит/с только во время речи, чтобы не мешать самому голосу.
const PCM_WORKLET = `
const INDEX = [-1, -1, -1, -1, 2, 4, 6, 8];
const STEPS = [7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767];
const BLOCK = 1600;   // 0,1 с
const BEFORE = 4;     // сколько тишины отдаём перед речью, чтобы не срезать первый слог
const AFTER = 15;     // пауза после речи: по ней сервер понимает, что фраза закончена
registerProcessor('pcm16', class extends AudioWorkletProcessor {
    constructor() {
        super();
        this.block = new Int16Array(BLOCK); this.length = 0; this.sum = 0; this.count = 0; this.phase = 0;
        this.floor = 0.002; this.hang = 0; this.history = []; this.predictor = 0; this.index = 0;
    }
    encode(samples) {
        const out = new Uint8Array(4 + samples.length / 2);
        new DataView(out.buffer).setInt16(0, this.predictor, true);
        out[2] = this.index;
        for (let i = 0; i < samples.length; i++) {
            const step = STEPS[this.index];
            let diff = samples[i] - this.predictor, code = 0, delta = step >> 3;
            if (diff < 0) { code = 8; diff = -diff; }
            if (diff >= step) { code |= 4; diff -= step; delta += step; }
            if (diff >= step >> 1) { code |= 2; diff -= step >> 1; delta += step >> 1; }
            if (diff >= step >> 2) { code |= 1; delta += step >> 2; }
            this.predictor = Math.max(-32768, Math.min(32767, this.predictor + (code & 8 ? -delta : delta)));
            this.index = Math.max(0, Math.min(88, this.index + INDEX[code & 7]));
            out[4 + (i >> 1)] |= i & 1 ? code << 4 : code;
        }
        this.port.postMessage(out.buffer, [out.buffer]);
    }
    emitBlock() {
        let squares = 0;
        for (const value of this.block) squares += (value / 32768) ** 2;
        const rms = Math.sqrt(squares / BLOCK);
        // Уровень фонового шума быстро падает и медленно растёт
        this.floor = Math.max(0.0005, Math.min(rms, this.floor * 1.03));
        if (rms > Math.min(0.02, Math.max(0.004, this.floor * 3))) {
            this.history.splice(0).forEach((old) => this.encode(old));
            this.hang = AFTER;
        }
        if (this.hang > 0) { this.hang--; this.encode(this.block); }
        else { this.history.push(this.block.slice()); if (this.history.length > BEFORE) this.history.shift(); }
    }
    process(inputs) {
        for (const sample of inputs[0][0] || []) {
            this.sum += sample; this.count++;
            if (++this.phase < sampleRate / 16000) continue;
            this.phase -= sampleRate / 16000;
            this.block[this.length++] = Math.max(-1, Math.min(1, this.sum / this.count)) * 32767;
            this.sum = 0; this.count = 0;
            if (this.length === BLOCK) { this.emitBlock(); this.length = 0; }
        }
        return true;
    }
});`;

let speechNode = null;
let speechSilence = null;
let workletReady = null;
let wantSpeech = false;

async function updateSpeechCapture() {
    const source = users.get(MY_ID)?.source;
    if (!source || !audioContext.audioWorklet) return;
    workletReady ||= audioContext.audioWorklet.addModule(URL.createObjectURL(new Blob([PCM_WORKLET], { type: 'text/javascript' })));
    await workletReady;

    // Пока модуль грузился, состояние могло измениться
    if (wantSpeech && !speechNode) {
        speechNode = new AudioWorkletNode(audioContext, 'pcm16', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
        speechSilence = audioContext.createGain();
        speechSilence.gain.value = 0;
        speechNode.connect(speechSilence);
        speechSilence.connect(audioContext.destination);
        speechNode.port.onmessage = ({ data }) => {
            const micOn = localStream.getAudioTracks()[0].enabled;
            // При забитом канале старый звук не копим: важнее живой разговор
            if (wantSpeech && micOn && socket.connected && socket.io.engine.writeBuffer.length < 30) socket.emit('audio-adpcm', data);
        };
        source.connect(speechNode);
    } else if (!wantSpeech && speechNode) {
        source.disconnect(speechNode);
        speechNode.disconnect();
        speechSilence?.disconnect();
        speechNode = null;
        speechSilence = null;
    }
}

socket.on('transcribe', (on) => {
    // Предупреждаем участников, что речь распознаётся
    if (on && !wantSpeech && joined) showToast('● В комнате ведётся расшифровка речи: она нужна для субтитров и содержания конференции');
    wantSpeech = on;
    updateSpeechCapture().catch((e) => console.error('Расшифровка:', e));
});

// Фразы приходят всем и хранятся (последние 200), даже если панель субтитров закрыта
socket.on('transcript-line', (line) => {
    recording?.lines.push(line);
    addSubtitle(line, false);
});
socket.on('transcript-partial', (line) => { if (subsOn) addSubtitle(line, true); });
socket.on('subs-history', (list) => {
    subsBox.innerHTML = '';
    partialLines.clear();
    list.forEach((line) => addSubtitle(line, false, true));
    showSubsHint();
});

// --- ЖИВЫЕ СУБТИТРЫ (панель слева) ---
let subsOn = false;
const partialLines = new Map(); // говорящий и номер фразы -> строка, которая ещё дописывается

function showSubsHint() {
    if (!subsBox.querySelector('.sub-line') && !subsBox.querySelector('.subs-empty')) {
        el('div', 'subs-empty', subsBox).textContent = 'Субтитры появятся, когда кто-нибудь заговорит с включённым микрофоном';
    }
}

// Подряд идущие фразы одного человека подписываются один раз
function addSubtitle({ id, phrase, author, name, text }, isPartial, fromHistory) {
    const key = `${id}:${phrase}`;
    subsBox.querySelector('.subs-empty')?.remove();
    const atBottom = subsBox.scrollHeight - subsBox.scrollTop - subsBox.clientHeight < 40;
    let div = fromHistory ? null : partialLines.get(key);
    if (!div) {
        const cont = subsBox.lastElementChild?.dataset.author === author;
        div = el('div', 'sub-line' + (cont ? ' cont' : ''), subsBox);
        div.dataset.author = author;
        if (!cont) el('span', 'sub-name', div).textContent = name;
        el('span', 'sub-text', div);
        if (!fromHistory) partialLines.set(key, div);
    }
    div.classList.toggle('partial', isPartial);
    div.querySelector('.sub-text').textContent = text; // только textContent
    if (!isPartial) partialLines.delete(key);
    while (subsBox.children.length > 200) subsBox.firstChild.remove();
    if (atBottom || fromHistory) subsBox.scrollTop = subsBox.scrollHeight;
}

function setSubtitles(on) {
    subsOn = on;
    subsPanel.classList.toggle('open', on);
    subsBtn.classList.toggle('on', on);
    if (on) {
        // На телефоне открыта может быть только одна панель
        if (phoneScreen.matches) chatPanel.classList.remove('open');
        subsBox.scrollTop = subsBox.scrollHeight;
    }
    if (joined) socket.emit('subtitles-state', on);
}
subsBtn.onclick = () => setSubtitles(!subsOn);
$('closeSubsBtn').onclick = () => setSubtitles(false);

function showToast(text) {
    chatToast.textContent = text;
    chatToast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => chatToast.classList.add('hidden'), 5000);
}

function saveFile(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// Дата для названия файла: ДД.ММ.ГГ
const fileStamp = (startedAt) => {
    const d = new Date(startedAt);
    const two = (n) => String(n).padStart(2, '0');
    return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${two(d.getFullYear() % 100)}`;
};

// Текстовый файл: кто, когда и что говорил
function saveTranscript({ lines, startedAt }) {
    const rows = [...lines]
        .sort((a, b) => a.time - b.time)
        .map(({ time, name, text }) => `[${new Date(time).toLocaleTimeString('ru-RU')}] ${name}: ${text}`);
    const header = [`Расшифровка конференции ${roomId}`, `Начало записи: ${new Date(startedAt).toLocaleString('ru-RU')}`, ''];
    const body = rows.length ? rows : ['Речь не распознана.'];
    // \uFEFF в начале, чтобы Блокнот правильно открыл русский текст
    const content = '\uFEFF' + [...header, ...body].join('\r\n');
    saveFile(new Blob([content], { type: 'text/plain;charset=utf-8' }), `Расшифровка конференции ${roomId} ${fileStamp(startedAt)}.txt`);
}

// --- ЗАПИСЬ КОНФЕРЕНЦИИ ---
// Кадр повторяет интерфейс сайта (плашки, трансляция, порядок участников),
// но без кнопок, чата и вкладок. Звук всех участников сводится в одну дорожку.
const REC_W = 1280, REC_H = 720, REC_SCALE = 1.5; // файл 1920×1080

function startRecording() {
    const canvas = document.createElement('canvas');
    canvas.width = REC_W * REC_SCALE;
    canvas.height = REC_H * REC_SCALE;
    if (!window.MediaRecorder || !canvas.captureStream) return alert('Браузер не поддерживает запись.');

    try {
        audioContext.resume();
        const audio = audioContext.createMediaStreamDestination();
        recording = { canvas, ctx: canvas.getContext('2d'), audio, videos: new Map(), chunks: [], startedAt: Date.now(), lines: [] };
        users.forEach((user) => user.source?.connect(audio));
        drawRecording();

        const stream = new MediaStream([
            ...canvas.captureStream(15).getVideoTracks(),
            ...audio.stream.getAudioTracks()
        ]);
        const mimeType = [
            'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
            'video/webm;codecs=vp8,opus',
            'video/webm',
            'video/mp4'
        ].find((type) => MediaRecorder.isTypeSupported(type));
        const recorder = new MediaRecorder(stream, {
            videoBitsPerSecond: 4000000,
            ...(mimeType && { mimeType })
        });
        const current = recording;
        current.recorder = recorder;
        recorder.ondataavailable = (e) => { if (e.data.size > 0) current.chunks.push(e.data); };
        recorder.onstop = () => saveRecording(current);
        recorder.start(1000);
        setRecordingState(true);
    } catch (e) {
        console.error(e);
        recording = null;
        alert('Не удалось начать запись.');
    }
}

async function stopRecording() {
    if (!recording || recording.stopping) return;
    const current = recording;
    current.stopping = true;
    // Ждём последние фразы от сервера (не дольше 3 секунд)
    if (socket.connected) {
        await new Promise((resolve) => socket.timeout(3000).emit('transcript-finish', () => resolve()));
    }
    const { recorder, audio } = current;
    users.forEach((user) => { try { user.source?.disconnect(audio); } catch (e) { /* не был подключён */ } });
    recording = null;
    recorder.stop();
    setRecordingState(false);
    // Небольшая пауза между двумя скачиваниями
    await new Promise((resolve) => setTimeout(resolve, 500));
    saveTranscript(current);
}

function saveRecording({ recorder, chunks, startedAt }) {
    const type = recorder.mimeType || chunks[0]?.type || 'video/webm';
    saveFile(new Blob(chunks, { type }), `Запись конференции ${roomId} ${fileStamp(startedAt)}.${type.includes('mp4') ? 'mp4' : 'webm'}`);
}

// Все участники видят, что идёт запись
function setRecordingState(isRecording) {
    recordBtn.className = isRecording ? 'btn-icon btn-danger' : 'btn-icon btn-secondary';
    users.get(MY_ID).isRecording = isRecording;
    users.get(MY_ID).cell.classList.toggle('recording', isRecording);
    socket.emit('recording-state', isRecording);
}

// Скрытое видео для записи: демонстрация пишется, даже если вы её не открыли
function recordingVideo(id) {
    const stream = id === MY_ID ? screenStream : users.get(id).videoStream;
    if (!stream) return null;
    let video = recording.videos.get(id);
    if (!video || video.srcObject !== stream) {
        video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.srcObject = stream;
        video.play().catch(console.error);
        recording.videos.set(id, video);
    }
    return video;
}

function drawRecording() {
    const { ctx } = recording;
    ctx.setTransform(REC_SCALE, 0, 0, REC_SCALE, 0, 0);
    ctx.fillStyle = '#1a1a1c';
    ctx.fillRect(0, 0, REC_W, REC_H);

    const ids = orderedIds();
    const pad = 20, gap = 12;
    const width = REC_W - pad * 2, height = REC_H - pad * 2;
    const sharers = ids.filter((id) => users.get(id).isSharing);

    if (!sharers.length) {
        // Одинаковые плашки по центру, как на сайте
        let best = { w: 0 };
        for (let cols = 1; cols <= ids.length; cols++) {
            const rows = Math.ceil(ids.length / cols);
            const w = Math.min(440, (width - gap * (cols - 1)) / cols, (height - gap * (rows - 1)) / rows * 16 / 9);
            if (w > best.w) best = { w, cols, rows };
        }
        drawRows(ids, best.cols, best.w, best.w * 9 / 16, gap, (REC_H - best.rows * best.w * 9 / 16 - (best.rows - 1) * gap) / 2);
        return;
    }

    // Демонстрация крупно сверху, остальные участники маленькими плашками снизу
    // Если демонстраций несколько, они делят верхнюю область
    const others = sharers.length === 1 ? ids.filter((id) => id !== sharers[0]) : ids;
    const cols = Math.min(others.length, others.length > 12 ? Math.ceil(others.length / 2) : 12);
    const rows = cols ? Math.ceil(others.length / cols) : 0;
    const thumbW = cols ? Math.min(180, (width - 8 * (cols - 1)) / cols) : 0;
    const thumbH = thumbW * 0.62;
    const stageH = height - (rows ? rows * (thumbH + 8) : 0);
    const stageW = (width - gap * (sharers.length - 1)) / sharers.length;
    sharers.forEach((id, i) => drawTile(id, pad + i * (stageW + gap), pad, stageW, stageH, true));
    if (rows) drawRows(others, cols, thumbW, thumbH, 8, pad + stageH + 8);
}

// Ряды плашек с выравниванием по центру (неполный ряд тоже по центру)
function drawRows(ids, cols, w, h, gap, top) {
    ids.forEach((id, i) => {
        const row = Math.floor(i / cols);
        const inRow = Math.min(cols, ids.length - row * cols);
        const left = (REC_W - inRow * w - (inRow - 1) * gap) / 2;
        drawTile(id, left + (i % cols) * (w + gap), top + row * (h + gap), w, h, false);
    });
}

function roundedPath(x, y, w, h) {
    const { ctx } = recording;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 12);
    else ctx.rect(x, y, w, h);
}

function drawTile(id, x, y, w, h, isStage) {
    const { ctx } = recording;
    const user = users.get(id);
    const barH = Math.max(24, Math.min(44, h * 0.18));
    const videoH = h - barH;

    ctx.save();
    roundedPath(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = '#000000';
    ctx.fillRect(x, y, w, videoH);
    ctx.fillStyle = '#1c1c1e';
    ctx.fillRect(x, y + videoH, w, barH);

    if (isStage) {
        const video = recordingVideo(id);
        if (video?.videoWidth) {
            const scale = Math.min(w / video.videoWidth, videoH / video.videoHeight);
            const vw = video.videoWidth * scale, vh = video.videoHeight * scale;
            ctx.drawImage(video, x + (w - vw) / 2, y + (videoH - vh) / 2, vw, vh);
        }
    } else {
        // Аватарка с первой буквой имени
        const size = Math.min(72, Math.min(w, h) * 0.36);
        const cx = x + w / 2, cy = y + videoH / 2;
        const gradient = ctx.createLinearGradient(cx - size / 2, cy - size / 2, cx + size / 2, cy + size / 2);
        const [, from, to] = AVATARS[user.avatarIndex] || [null, ...DEFAULT_GRADIENT];
        gradient.addColorStop(0, from);
        gradient.addColorStop(1, to);
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        if (user.avatarImg && !user.avatarEl) {
            user.avatarEl = new Image();
            user.avatarEl.src = user.avatarImg;
        }
        if (user.avatarEl?.complete && user.avatarEl.naturalWidth) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
            ctx.clip();
            ctx.drawImage(user.avatarEl, cx - size / 2, cy - size / 2, size, size);
            ctx.restore();
        } else {
            ctx.font = `700 ${size * (user.avatarIndex ? 0.5 : 0.42)}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(user.avatarIndex ? AVATARS[user.avatarIndex][0] : user.name.charAt(0).toUpperCase(), cx, cy);
        }
    }

    // Имя и значок микрофона
    const fontSize = Math.max(11, Math.min(15, w * 0.04));
    const iconSize = fontSize * 1.2;
    const textX = x + Math.max(6, Math.min(14, w * 0.03));
    const middle = y + videoH + barH / 2;
    const maxText = w - (textX - x) * 2 - iconSize - 6;
    let name = user.name;
    ctx.font = `600 ${fontSize}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    while (name.length > 1 && ctx.measureText(name).width > maxText) name = name.slice(0, -2) + '…';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(name, textX, middle);

    ctx.translate(textX + ctx.measureText(name).width + 6, middle - iconSize / 2);
    ctx.scale(iconSize / 24, iconSize / 24);
    ctx.fillStyle = user.isMuted ? '#ff453a' : '#8e8e93';
    const svg = user.isMuted ? icons.micOff : icons.micOn;
    ctx.fill(new Path2D(svg.match(/ d="([^"]+)"/)[1]));
    ctx.restore();

    // Зелёная рамка у говорящего
    roundedPath(x, y, w, h);
    ctx.lineWidth = user.speaking ? 3 : 1;
    ctx.strokeStyle = user.speaking ? '#30d158' : 'rgba(255,255,255,0.08)';
    ctx.stroke();
}

recordBtn.onclick = () => recording ? stopRecording() : startRecording();

// Чтобы не потерять запись, закрыв вкладку
window.addEventListener('beforeunload', (e) => {
    if (recording) e.preventDefault();
});

// --- ЗАВЕРШЕНИЕ КОНФЕРЕНЦИИ И СОДЕРЖАНИЕ ---
let ended = false;
let summaryTimer;

function enableSummary() {
    clearInterval(summaryTimer);
    summaryBtn.disabled = false;
    summaryBtn.textContent = '⬇ Скачать содержание';
    summaryBtn.onclick = () => { location.href = '/summary/' + encodeURIComponent(roomId); };
}

function showEnded(text) {
    ended = true;
    joined = false;
    connBanner.classList.remove('show');
    if (text) $('endedText').textContent = text;
    endedScreen.classList.remove('hidden');
    clearInterval(summaryTimer);
    const check = async () => {
        try {
            const { status } = await (await fetch('/summary/' + encodeURIComponent(roomId) + '/status')).json();
            if (status === 'ready') enableSummary();
        } catch (e) { /* повторим */ }
    };
    summaryTimer = setInterval(check, 3000);
    check();
}

socket.on('conference-ended', async () => {
    if (ended) return;
    ended = true;
    try { await stopRecording(); } catch (e) { console.error(e); }
    stopShots();
    peers.forEach(({ pc }) => pc.close());
    peers.clear();
    screenStream?.getTracks().forEach((t) => t.stop());
    localStream?.getTracks().forEach((t) => t.stop());
    showEnded(iAmHost ? 'Вы завершили конференцию. Войти в эту комнату больше нельзя.' : 'Ведущий завершил конференцию. Войти в эту комнату больше нельзя.');
});
socket.on('summary-ready', enableSummary);
socket.on('room-closed', () => showEnded('Эта конференция уже завершена.'));
$('endedHomeBtn').onclick = () => { location.href = window.location.pathname; };

socket.on('name-taken', () => {
    alert('Участник с таким именем уже есть в комнате. Измените имя.');
    location.href = window.location.pathname + '?room=' + encodeURIComponent(roomId);
});

// --- СКРИНШОТЫ ДЕМОНСТРАЦИИ (для содержания конференции) ---
// Пока вы показываете экран, раз в 15 секунд сохраняется кадр, если картинка заметно изменилась
const shotVideo = document.createElement('video');
shotVideo.muted = true;
shotVideo.playsInline = true;
let shotTimer = null;
let lastThumb = null;

function startShots() {
    stopShots();
    shotVideo.srcObject = screenStream;
    shotVideo.play().catch(() => {});
    shotTimer = setInterval(takeShot, 15000);
    setTimeout(takeShot, 2500);
}
function stopShots() {
    clearInterval(shotTimer);
    shotTimer = null;
    shotVideo.srcObject = null;
    lastThumb = null;
}
function takeShot() {
    if (!screenStream || !shotVideo.videoWidth || !socket.connected) return;
    const w = Math.min(1024, shotVideo.videoWidth);
    const h = Math.round((w * shotVideo.videoHeight) / shotVideo.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(shotVideo, 0, 0, w, h);

    // Маленькая копия: если кадр почти не изменился, снимок не нужен
    const small = document.createElement('canvas');
    small.width = 32;
    small.height = 18;
    small.getContext('2d').drawImage(canvas, 0, 0, 32, 18);
    const pixels = small.getContext('2d').getImageData(0, 0, 32, 18).data;
    const thumb = Array.from({ length: 32 * 18 }, (_, i) => (pixels[i * 4] + pixels[i * 4 + 1] + pixels[i * 4 + 2]) / 3);
    if (lastThumb) {
        const diff = thumb.reduce((sum, v, i) => sum + Math.abs(v - lastThumb[i]), 0) / thumb.length;
        if (diff < 3) return;
    }
    lastThumb = thumb;

    let quality = 0.55;
    let data = canvas.toDataURL('image/jpeg', quality);
    while (data.length > 200000 && quality > 0.25) data = canvas.toDataURL('image/jpeg', (quality -= 0.1));
    if (data.length <= 650000 && socket.io.engine.writeBuffer.length < 10) socket.emit('screenshot', data);
}

// --- ПРОЧЕЕ ---
copyLinkBtn.onclick = () => {
    const manual = () => prompt('Скопируйте ссылку на комнату:', window.location.href);
    if (!navigator.clipboard) return manual(); // по http буфер обмена недоступен
    navigator.clipboard.writeText(window.location.href).then(() => {
        copyLinkBtn.textContent = 'Скопировано!';
        setTimeout(() => copyLinkBtn.textContent = 'Копировать', 2000);
    }, manual);
};

leaveBtn.onclick = async () => {
    if (iAmHost) {
        if (confirm('Завершить конференцию для всех? Войти в эту комнату снова будет нельзя.')) socket.emit('end-conference');
        return;
    }
    const wasRecording = Boolean(recording);
    await stopRecording();
    // Даём браузеру начать скачивание, прежде чем уйти со страницы
    setTimeout(() => location.href = window.location.pathname, wasRecording ? 1500 : 0);
};

chatBtn.onclick = () => {
    chatPanel.classList.toggle('open');
    if (chatPanel.classList.contains('open')) {
        clearUnread();
        if (phoneScreen.matches && subsOn) setSubtitles(false); // на телефоне — одна панель
    }
};
closeChatBtn.onclick = () => chatPanel.classList.remove('open');

// --- ЧАТ ---
function sendMessage() {
    const text = chatInput.value.trim();
    if (!text) return;
    socket.emit('chat-message', text);
    chatInput.value = '';
    chatInput.focus();
}

sendBtn.onclick = sendMessage;
chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        sendMessage();
    }
});

// Только textContent: чужой текст не должен выполняться как HTML
// Подряд идущие сообщения одного автора не подписываются
function renderMessage({ author, senderName, message, time }, mine) {
    const cont = chatBox.lastElementChild?.dataset.author === author;
    const div = el('div', 'message ' + (mine ? 'my-msg' : 'other-msg') + (cont ? ' cont' : ''), chatBox);
    div.dataset.author = author;
    if (!cont) {
        const head = el('div', 'msg-head', div);
        el('span', 'msg-name', head).textContent = mine ? 'Вы' : senderName;
        if (time) el('span', 'msg-time', head).textContent = new Date(time).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    }
    el('div', 'msg-text', div).textContent = message;
    chatBox.scrollTop = chatBox.scrollHeight;
}

// История комнаты: приходит при входе и при переподключении
socket.on('chat-history', (list) => {
    chatBox.innerHTML = '';
    list.forEach((m) => renderMessage(m, m.own));
});

socket.on('chat-message', ({ sender, author, senderName, message, time }) => {
    const mine = sender === socket.id;
    renderMessage({ author, senderName, message, time }, mine);
    if (!mine && (!chatPanel.classList.contains('open') || document.hidden)) notifyMessage(senderName, message);
});

// Уведомление: счётчик на кнопке чата, всплывающая строка и заголовок вкладки
const pageTitle = document.title;
const chatToast = $('chat-toast');

function notifyMessage(name, message) {
    unread++;
    let badge = chatBtn.querySelector('.chat-badge');
    if (!badge) badge = el('span', 'chat-badge', chatBtn);
    badge.textContent = unread > 99 ? '99+' : unread;
    document.title = `(${unread}) ${pageTitle}`;
    chatToast.textContent = `${name}: ${message}`;
    chatToast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => chatToast.classList.add('hidden'), 5000);
}

function clearUnread() {
    unread = 0;
    chatBtn.querySelector('.chat-badge')?.remove();
    chatToast.classList.add('hidden');
    document.title = pageTitle;
}

chatToast.onclick = () => {
    chatPanel.classList.add('open');
    clearUnread();
};
document.addEventListener('visibilitychange', () => {
    if (!document.hidden && chatPanel.classList.contains('open')) clearUnread();
});
