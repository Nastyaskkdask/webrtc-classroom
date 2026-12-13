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

const MY_ID = 'me';

let localStream;
let screenStream = null;
let roomId = '';
let myName = '';
let joined = false;          // пользователь прошёл экран входа
let starting = false;        // защита от двойного клика по кнопкам входа
let micBeforeShare = false;  // был ли включён микрофон до демонстрации
let audioContext;
let iceConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
let mediaRecorder;

const users = new Map();     // id -> { name, isMuted, isSharing, watching, cell, ... }
const peers = new Map();     // id -> { pc, isOfferer, queue, candidates }

const icons = {
    micOn: '<svg viewBox="0 0 24 24"><path d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/></svg>',
    micOff: '<svg viewBox="0 0 24 24"><path d="M19 11h-1.7c0 .74-.16 1.43-.43 2.05l1.23 1.23c.56-.98.9-2.09.9-3.28zm-4.02.17c0-.06.02-.11.02-.17V5c0-1.66-1.34-3-3-3S9 3.34 9 5v.18l5.98 5.99zM4.27 3L3 4.27l6.01 6.01V11c0 1.66 1.33 3 2.99 3 .22 0 .44-.03.65-.08l1.66 1.66c-.71.33-1.5.52-2.31.52-2.76 0-5.3-2.1-5.3-5.1H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c.91-.13 1.77-.45 2.54-.9L19.73 21 21 19.73 4.27 3z"/></svg>',
    screen: '<svg viewBox="0 0 24 24"><path d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z"/></svg>',
    record: '<svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 16c-3.31 0-6-2.69-6-6s2.69-6 6-6 6 2.69 6 6-2.69 6-6 6zm0-9c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z"/></svg>',
    fullscreen: '<svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>',
    fullscreenExit: '<svg viewBox="0 0 24 24"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg>'
};

micBtn.innerHTML = icons.micOff;
screenBtn.innerHTML = icons.screen;
recordBtn.innerHTML = icons.record;
chatBtn.innerHTML = icons.chat;

// --- ВХОД ---
const urlRoom = new URLSearchParams(window.location.search).get('room');
if (urlRoom) roomCodeInput.value = urlRoom;

createBtn.onclick = () => startConference(Math.random().toString(36).substring(2, 8).toUpperCase());

joinBtn.onclick = () => {
    const code = roomCodeInput.value.trim().toUpperCase();
    if (!code) return alert('Введите код комнаты');
    startConference(code);
};

async function startConference(id) {
    if (starting || joined) return;
    starting = true;
    myName = nameInput.value.trim() || 'Участник';
    roomId = id;

    // AudioContext создаём прямо по клику, иначе Safari оставит его выключенным
    audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
    audioContext.resume();

    try {
        localStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
    } catch (err) {
        console.error('Ошибка доступа к медиа:', err);
        alert('Не удалось получить доступ к микрофону. Разрешите доступ в браузере.');
        starting = false;
        return;
    }
    localStream.getAudioTracks()[0].enabled = false;

    try {
        const response = await fetch('/ice-config');
        if (response.ok) iceConfig = await response.json();
    } catch (e) { console.warn('Не удалось получить настройки ICE:', e); }

    joinScreen.classList.add('hidden');
    mainApp.classList.remove('hidden');
    roomCodeDisplay.textContent = roomId;
    [micBtn, screenBtn, recordBtn, chatBtn, chatInput, sendBtn].forEach((el) => el.disabled = false);
    window.history.pushState({}, '', '?room=' + roomId);

    addUser(MY_ID, { name: myName, isMuted: true, isSharing: false });
    setupAudioAnalyser(MY_ID, localStream.getAudioTracks()[0]);
    updateMicBtn(false);

    joined = true;
    if (socket.connected) sendJoin();
}

function sendJoin() {
    socket.emit('join', {
        roomId,
        userName: myName,
        isMuted: users.get(MY_ID).isMuted,
        isSharing: Boolean(screenStream)
    });
}

// Первое подключение и переподключение (обрыв сети, перезапуск сервера)
socket.on('connect', () => {
    if (!joined) return;
    [...users.keys()].filter((id) => id !== MY_ID).forEach(removeUser);
    sendJoin();
});

// --- СОЕДИНЕНИЯ ---
// Предложение (offer) всегда делает только вошедший, поэтому встречных offer не бывает.
// В каждом соединении с самого начала есть и аудио-, и видеоканал: демонстрация
// включается и выключается через replaceTrack, без пересоздания соединения.
function createPeer(id, isOfferer) {
    const pc = new RTCPeerConnection(iceConfig);
    const peer = { pc, isOfferer, queue: Promise.resolve(), candidates: [] };
    peers.set(id, peer);

    pc.onicecandidate = ({ candidate }) => {
        if (candidate) socket.emit('signal', { target: id, signal: { candidate } });
    };
    pc.ontrack = ({ track }) => attachTrack(id, track);
    pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' && isOfferer) {
            enqueue(peer, () => sendOffer(id, { iceRestart: true }));
        }
    };
    return peer;
}

// Операции одного соединения выполняются строго по очереди
function enqueue(peer, task) {
    peer.queue = peer.queue.then(task).catch((e) => console.error('Ошибка WebRTC:', e));
}

async function sendOffer(id, options) {
    const { pc } = peers.get(id);
    await pc.setLocalDescription(await pc.createOffer(options));
    socket.emit('signal', { target: id, signal: { sdp: pc.localDescription } });
}

function callUser(id) {
    const peer = createPeer(id, true);
    enqueue(peer, async () => {
        const audio = peer.pc.addTransceiver('audio', { direction: 'sendrecv' });
        const video = peer.pc.addTransceiver('video', { direction: 'sendrecv' });
        await audio.sender.replaceTrack(localStream.getAudioTracks()[0]);
        await video.sender.replaceTrack(screenStream?.getVideoTracks()[0] || null);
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
        await pc.setLocalDescription(await pc.createAnswer());
        socket.emit('signal', { target: id, signal: { sdp: pc.localDescription } });
    }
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

socket.on('user-state', ({ id, isMuted, isSharing }) => {
    const user = users.get(id);
    if (!user) return;
    if (isMuted !== undefined) setMuted(id, isMuted);
    if (isSharing !== undefined) setSharing(id, isSharing);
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
    avatar.textContent = info.name.charAt(0).toUpperCase();

    const watchBtn = el('button', 'watch-stream-btn', container);
    watchBtn.textContent = 'Смотреть трансляцию';

    const fullscreenBtn = el('button', 'fullscreen-btn', container);
    fullscreenBtn.innerHTML = icons.fullscreen;
    fullscreenBtn.title = 'На весь экран';

    const infoBar = el('div', 'user-info-bar', cell);
    const nameEl = el('div', 'user-name', infoBar);
    el('span', '', nameEl).textContent = isMe ? info.name + ' (Вы)' : info.name;
    const micIcon = el('span', '', nameEl);

    const user = { ...info, watching: isMe, cell, video, avatar, watchBtn, micIcon };
    users.set(id, user);

    watchBtn.onclick = (e) => {
        e.stopPropagation();
        user.watching = true;
        renderVideo(id);
    };
    fullscreenBtn.onclick = (e) => {
        e.stopPropagation();
        toggleFullscreen(cell);
    };
    container.ondblclick = () => {
        if (cell.classList.contains('streaming')) toggleFullscreen(cell);
    };

    if (!isMe) {
        user.audio = el('audio', '', cell);
        user.audio.autoplay = true;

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
    renderVideo(id);
}

function removeUser(id) {
    const user = users.get(id);
    if (user) {
        if (fullscreenCell() === user.cell) exitFullscreen();
        user.source?.disconnect();
        user.cell.remove();
        users.delete(id);
    }
    peers.get(id)?.pc.close();
    peers.delete(id);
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
    element.play().catch((e) => {
        if (e.name !== 'NotAllowedError') return;
        document.addEventListener('click', () => element.play().catch(console.error), { once: true });
    });
}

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
        if (fullscreenCell() === cell) exitFullscreen();
        video.srcObject = null;
    }

    video.classList.toggle('active', show);
    cell.classList.toggle('streaming', show);
    watchBtn.classList.toggle('visible', user.isSharing && !user.watching);
    avatar.style.display = user.isSharing ? 'none' : 'flex';
}

function setSharing(id, isSharing) {
    const user = users.get(id);
    user.isSharing = isSharing;
    if (!isSharing && id !== MY_ID) user.watching = false;
    renderVideo(id);
}

function setMuted(id, isMuted) {
    const user = users.get(id);
    user.isMuted = isMuted;
    user.micIcon.className = isMuted ? 'icon-mic-off' : 'icon-mic-on';
    user.micIcon.innerHTML = isMuted ? icons.micOff : icons.micOn;
    if (isMuted) user.cell.classList.remove('speaking');
}

document.addEventListener('click', (e) => {
    if (!e.target.closest('.user-cell')) {
        document.querySelectorAll('.user-cell.active').forEach((c) => c.classList.remove('active'));
    }
});

// --- ПОЛНОЭКРАННЫЙ РЕЖИМ ---
// Разворачиваем всю плитку. Где браузер этого не умеет (iPhone) или запрещает,
// растягиваем её на окно средствами CSS.
const nativeFullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement;
const fullscreenCell = () => nativeFullscreenElement() || document.querySelector('.user-cell.pseudo-fullscreen');

async function toggleFullscreen(cell) {
    if (fullscreenCell() === cell) return exitFullscreen();

    const request = cell.requestFullscreen || cell.webkitRequestFullscreen;
    try {
        if (!request) throw new Error('Fullscreen API недоступен');
        await request.call(cell);
    } catch (e) {
        cell.classList.add('pseudo-fullscreen');
    }
    updateFullscreenButtons();
}

function exitFullscreen() {
    document.querySelector('.user-cell.pseudo-fullscreen')?.classList.remove('pseudo-fullscreen');
    if (nativeFullscreenElement()) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    }
    updateFullscreenButtons();
}

function updateFullscreenButtons() {
    const current = fullscreenCell();
    users.forEach(({ cell }) => {
        const button = cell.querySelector('.fullscreen-btn');
        button.innerHTML = cell === current ? icons.fullscreenExit : icons.fullscreen;
        button.title = cell === current ? 'Выйти из полноэкранного режима' : 'На весь экран';
    });
}

document.addEventListener('fullscreenchange', updateFullscreenButtons);
document.addEventListener('webkitfullscreenchange', updateFullscreenButtons);
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.querySelector('.pseudo-fullscreen')) exitFullscreen();
});

// --- ИНДИКАТОР РЕЧИ (один таймер на всех участников) ---
function setupAudioAnalyser(id, track) {
    const user = users.get(id);
    try {
        user.source?.disconnect();
        user.source = audioContext.createMediaStreamSource(new MediaStream([track]));
        user.analyser = audioContext.createAnalyser();
        user.analyser.fftSize = 256;
        user.source.connect(user.analyser);
    } catch (e) { console.error('Ошибка анализатора:', e); }
}

const volumeData = new Uint8Array(128);
setInterval(() => {
    users.forEach((user) => {
        if (!user.analyser) return;
        user.analyser.getByteFrequencyData(volumeData);
        const average = volumeData.reduce((sum, v) => sum + v, 0) / volumeData.length;
        user.cell.classList.toggle('speaking', !user.isMuted && average > 15);
    });
}, 150);

// --- МИКРОФОН ---
function updateMicBtn(isOn) {
    micBtn.innerHTML = isOn ? icons.micOn : icons.micOff;
    micBtn.className = isOn ? 'btn-icon btn-primary' : 'btn-icon btn-danger';
}

function setMic(isOn) {
    localStream.getAudioTracks()[0].enabled = isOn;
    updateMicBtn(isOn);
    setMuted(MY_ID, !isOn);
    socket.emit('toggle-mute', !isOn);
}

micBtn.onclick = () => {
    audioContext.resume();
    setMic(!localStream.getAudioTracks()[0].enabled);
};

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
    if (micBeforeShare) setMic(true);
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

        micBeforeShare = localStream.getAudioTracks()[0].enabled;
        setMic(false);
        screenBtn.className = 'btn-icon btn-danger';
        sendScreenTrack();
        setSharing(MY_ID, true);
        socket.emit('screen-state', true);
    } catch (err) {
        console.error('Ошибка захвата экрана:', err);
    } finally {
        screenBtn.disabled = false;
    }
};

// --- ЗАПИСЬ (свой микрофон и свой экран) ---
recordBtn.onclick = () => {
    if (mediaRecorder?.state === 'recording') return mediaRecorder.stop();

    const stream = new MediaStream(localStream.getAudioTracks());
    screenStream?.getVideoTracks().forEach((track) => stream.addTrack(track));

    try {
        const mimeType = ['video/webm', 'video/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        const chunks = [];
        recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
        recorder.onstop = () => {
            recordBtn.className = 'btn-icon btn-secondary';
            const blob = new Blob(chunks, { type: recorder.mimeType });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `record_${roomId}.${recorder.mimeType.includes('mp4') ? 'mp4' : 'webm'}`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        };
        recorder.start(1000);
        mediaRecorder = recorder;
        recordBtn.className = 'btn-icon btn-danger';
    } catch (e) {
        console.error(e);
        alert('Браузер не поддерживает запись.');
    }
};

// --- ПРОЧЕЕ ---
copyLinkBtn.onclick = () => {
    navigator.clipboard.writeText(window.location.href).then(() => {
        copyLinkBtn.textContent = 'Скопировано!';
        setTimeout(() => copyLinkBtn.textContent = 'Копировать', 2000);
    });
};

leaveBtn.onclick = () => location.href = window.location.pathname;
chatBtn.onclick = () => chatPanel.classList.toggle('open');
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
socket.on('chat-message', ({ sender, senderName, message }) => {
    const mine = sender === socket.id;
    const div = el('div', 'message ' + (mine ? 'my-msg' : 'other-msg'), chatBox);
    if (!mine) el('span', 'msg-name', div).textContent = senderName;
    div.appendChild(document.createTextNode(message));
    chatBox.scrollTop = chatBox.scrollHeight;
});
