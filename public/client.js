const socket = io();
let localStream;
let screenStream; 
let peers = {};
let roomId = '';
let myName = '';

let audioContext;
const analysers = {}; 
const userInfo = {}; 
const watchingState = {}; 
// Хранилище для объединения аудио и видео потоков от одного пользователя
const remoteStreams = {}; 

let mediaRecorder;
let recordedChunks = [];

const joinScreen = document.getElementById('join-screen');
const mainApp = document.getElementById('main');
const chatPanel = document.getElementById('chat-panel');
const createBtn = document.getElementById('createBtn');
const joinBtn = document.getElementById('joinBtn');
const nameInput = document.getElementById('nameInput');
const roomCodeInput = document.getElementById('roomCodeInput');
const roomCodeDisplay = document.getElementById('roomCodeDisplay');
const copyLinkBtn = document.getElementById('copyLinkBtn');
const grid = document.getElementById('grid');
const micBtn = document.getElementById('micBtn');
const screenBtn = document.getElementById('screenBtn');
const recordBtn = document.getElementById('recordBtn');
const chatBtn = document.getElementById('chatBtn');
const leaveBtn = document.getElementById('leaveBtn');
const closeChatBtn = document.getElementById('closeChatBtn');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const chatBox = document.getElementById('chat-box');

const icons = {
    micOn: '<svg viewBox="0 0 24 24"><path d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/></svg>',
    micOff: '<svg viewBox="0 0 24 24"><path d="M19 11h-1.7c0 .74-.16 1.43-.43 2.05l1.23 1.23c.56-.98.9-2.09.9-3.28zm-4.02.17c0-.06.02-.11.02-.17V5c0-1.66-1.34-3-3-3S9 3.34 9 5v.18l5.98 5.99zM4.27 3L3 4.27l6.01 6.01V11c0 1.66 1.33 3 2.99 3 .22 0 .44-.03.65-.08l1.66 1.66c-.71.33-1.5.52-2.31.52-2.76 0-5.3-2.1-5.3-5.1H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c.91-.13 1.77-.45 2.54-.9L19.73 21 21 19.73 4.27 3z"/></svg>',
    screen: '<svg viewBox="0 0 24 24"><path d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z"/></svg>',
    record: '<svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 16c-3.31 0-6-2.69-6-6s2.69-6 6-6 6 2.69 6 6-2.69 6-6 6zm0-9c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z"/></svg>',
    fullscreen: '<svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>'
};

micBtn.innerHTML = icons.micOff;
screenBtn.innerHTML = icons.screen;
recordBtn.innerHTML = icons.record;
chatBtn.innerHTML = icons.chat;

document.addEventListener('click', (e) => {
    if (!e.target.closest('.user-cell')) {
        document.querySelectorAll('.user-cell').forEach(c => c.classList.remove('active'));
    }
});

chatInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        event.preventDefault();
        sendMessage();
    }
});

const urlParams = new URLSearchParams(window.location.search);
const urlRoom = urlParams.get('room');
if (urlRoom) roomCodeInput.value = urlRoom;

createBtn.onclick = () => {
    const newRoomId = Math.random().toString(36).substring(2, 8).toUpperCase(); 
    startConference(newRoomId);
};

joinBtn.onclick = () => {
    const code = roomCodeInput.value.trim().toUpperCase();
    if (!code) return alert('Введите код комнаты');
    startConference(code);
};

async function startConference(id) {
    myName = nameInput.value.trim() || 'Участник';
    roomId = id;
    
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) audioTrack.enabled = false; 

        joinScreen.classList.add('hidden');
        mainApp.classList.remove('hidden');
        
        roomCodeDisplay.textContent = roomId;
        micBtn.disabled = false;
        screenBtn.disabled = false;
        recordBtn.disabled = false;
        chatBtn.disabled = false;
        chatInput.disabled = false;
        sendBtn.disabled = false;
        
        window.history.pushState({}, '', '?room=' + roomId);

        audioContext = new (window.AudioContext || window.webkitAudioContext)();

        userInfo['my-audio'] = { name: myName, isMuted: true };
        watchingState['my-audio'] = true; 
        createUserCell('my-audio', myName, true, localStream, true);
        updateMicBtn(false); 

        socket.emit('join', { roomId: roomId, userName: myName });
        socket.emit('toggle-mute', true); 

    } catch (err) {
        console.error('Ошибка доступа к медиа:', err);
        alert('Не удалось получить доступ к микрофону. Разрешите доступ в браузере.');
    }
}

function setupAudioAnalyser(id, stream) {
    if (analysers[id] || !audioContext) return;
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;

    try {
        const audioStream = new MediaStream([audioTracks[0]]);
        const source = audioContext.createMediaStreamSource(audioStream);
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analysers[id] = analyser;
        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let speakingTimeout = null;

        function checkVolume() {
            if (!document.getElementById('cell-' + id)) return;
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
            let average = sum / dataArray.length;
            
            const cell = document.getElementById('cell-' + id);
            if (cell && average > 15 && !cell.querySelector('.icon-mic-off')) {
                cell.classList.add('speaking');
                clearTimeout(speakingTimeout);
                speakingTimeout = setTimeout(() => cell.classList.remove('speaking'), 300);
            }
            requestAnimationFrame(checkVolume);
        }
        checkVolume();
    } catch (e) { console.error('Ошибка анализатора:', e); }
}

copyLinkBtn.onclick = () => {
    navigator.clipboard.writeText(window.location.href).then(() => {
        copyLinkBtn.textContent = 'Скопировано!';
        setTimeout(() => copyLinkBtn.textContent = 'Копировать', 2000);
    });
};

function updateMicBtn(isOn) {
    if (isOn) {
        micBtn.innerHTML = icons.micOn;
        micBtn.className = 'btn-icon btn-primary';
    } else {
        micBtn.innerHTML = icons.micOff;
        micBtn.className = 'btn-icon btn-danger';
    }
}

micBtn.onclick = () => {
    const track = localStream.getAudioTracks()[0];
    track.enabled = !track.enabled;
    updateMicBtn(track.enabled);
    socket.emit('toggle-mute', !track.enabled);
    userInfo['my-audio'].isMuted = !track.enabled;
    updateUserIcon('my-audio', !track.enabled);
};

// --- ДЕМОНСТРАЦИЯ ЭКРАНА ---
screenBtn.onclick = async () => {
    if (screenStream) {
        screenStream.getTracks().forEach(track => track.stop());
        screenStream = null;
        screenBtn.className = 'btn-icon btn-secondary';
        
        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = true;
            updateMicBtn(true);
            socket.emit('toggle-mute', false);
            userInfo['my-audio'].isMuted = false;
            updateUserIcon('my-audio', false);
        }

        for (const userId in peers) {
            const senders = peers[userId].getSenders();
            const videoSender = senders.find(s => s.track && s.track.kind === 'video');
            if (videoSender) await peers[userId].removeTrack(videoSender);
            
            const videoEl = document.querySelector(`#cell-${userId} video`);
            if(videoEl) { videoEl.srcObject = null; videoEl.classList.remove('active'); }
            
            createOfferForUser(userId, userInfo[userId].name, userInfo[userId].isMuted);
        }
        
        const myVideo = document.querySelector('#cell-my-audio video');
        const myWatchBtn = document.querySelector('#cell-my-audio .watch-stream-btn');
        if (myVideo) { myVideo.srcObject = null; myVideo.classList.remove('active'); document.querySelector('#cell-my-audio .user-avatar').style.display = 'flex'; }
        if (myWatchBtn) myWatchBtn.classList.remove('visible');
        
        // Убираем класс streaming с ячейки, кнопка полного экрана исчезнет сама
        document.querySelector('#cell-my-audio').classList.remove('streaming');
        
        return;
    }

    try {
        screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        screenBtn.className = 'btn-icon btn-danger';

        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = false;
            updateMicBtn(false);
            socket.emit('toggle-mute', true);
            userInfo['my-audio'].isMuted = true;
            updateUserIcon('my-audio', true);
        }

        screenStream.getVideoTracks()[0].onended = () => screenBtn.onclick();

        for (const userId in peers) {
            const pc = peers[userId];
            const videoTrack = screenStream.getVideoTracks()[0];
            pc.addTrack(videoTrack, screenStream);
            
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit('signal', { target: userId, signal: { type: 'offer', sdp: pc.localDescription } });
        }
        
        const myVideo = document.querySelector('#cell-my-audio video');
        if (myVideo) {
            myVideo.srcObject = screenStream;
            myVideo.classList.add('active');
            myVideo.muted = true;
            document.querySelector('#cell-my-audio .user-avatar').style.display = 'none';
            // Добавляем класс streaming, кнопка полного экрана появится сама
            document.querySelector('#cell-my-audio').classList.add('streaming');
        }

    } catch (err) {
        console.error('Ошибка захвата экрана:', err);
    }
};

// --- ЗАПИСЬ ---
recordBtn.onclick = () => {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
        recordBtn.className = 'btn-icon btn-secondary';
        return;
    }
    const streamToRecord = new MediaStream();
    localStream.getAudioTracks().forEach(track => streamToRecord.addTrack(track));
    if (screenStream) screenStream.getVideoTracks().forEach(track => streamToRecord.addTrack(track));

    try {
        mediaRecorder = new MediaRecorder(streamToRecord, { mimeType: 'video/webm' });
        recordedChunks = [];
        mediaRecorder.ondataavailable = (event) => { if (event.data.size > 0) recordedChunks.push(event.data); };
        mediaRecorder.onstop = () => {
            const blob = new Blob(recordedChunks, { type: 'video/webm' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            a.download = `record_${roomId}.webm`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
        };
        mediaRecorder.start();
        recordBtn.className = 'btn-icon btn-danger';
    } catch (e) { alert('Браузер не поддерживает запись.'); }
};

function updateUserIcon(id, isMuted) {
    const cell = document.getElementById('cell-' + id);
    if (cell) {
        const nameContainer = cell.querySelector('.user-name');
        const oldIcon = nameContainer.querySelector('span');
        if (oldIcon) oldIcon.remove();
        
        const iconSvg = isMuted ? icons.micOff : icons.micOn;
        const colorClass = isMuted ? 'icon-mic-off' : 'icon-mic-on';
        nameContainer.innerHTML = nameContainer.innerHTML + `<span class="${colorClass}">${iconSvg}</span>`;
        
        if (isMuted) cell.classList.remove('speaking');
    }
}

leaveBtn.onclick = () => location.href = window.location.pathname;
chatBtn.onclick = () => chatPanel.classList.toggle('open');
closeChatBtn.onclick = () => chatPanel.classList.remove('open');

// Создание плитки
function createUserCell(id, name, isMe, stream, isMuted) {
    let cell = document.getElementById('cell-' + id);
    if (!cell) {
        cell = document.createElement('div');
        cell.id = 'cell-' + id;
        cell.className = 'user-cell';
        
        const videoContainer = document.createElement('div');
        videoContainer.className = 'video-container';
        
        const videoEl = document.createElement('video');
        videoEl.autoplay = true;
        videoEl.playsInline = true;
        if (isMe) videoEl.muted = true;
        videoEl.id = `video-${id}`;
        
        // Кнопка "Смотреть трансляцию"
        const watchBtn = document.createElement('button');
        watchBtn.className = 'watch-stream-btn';
        watchBtn.textContent = 'Смотреть трансляцию';
        watchBtn.onclick = (e) => {
            e.stopPropagation();
            watchingState[id] = true;
            watchBtn.classList.remove('visible');
            videoEl.classList.add('active');
            avatar.style.display = 'none'; 
            cell.classList.add('streaming'); 
            videoEl.play().catch(e => console.error("Autoplay blocked:", e));
        };

        // Кнопка полного экрана
        const fullscreenBtn = document.createElement('button');
        fullscreenBtn.className = 'fullscreen-btn';
        fullscreenBtn.innerHTML = icons.fullscreen;
        fullscreenBtn.onclick = (e) => {
            e.stopPropagation();
            if (videoEl.requestFullscreen) {
                videoEl.requestFullscreen();
            } else if (videoEl.webkitRequestFullscreen) {
                videoEl.webkitRequestFullscreen();
            } else if (videoEl.msRequestFullscreen) {
                videoEl.msRequestFullscreen();
            }
        };
        
        const avatar = document.createElement('div');
        avatar.className = 'user-avatar';
        avatar.textContent = name.charAt(0).toUpperCase();
        
        videoContainer.appendChild(videoEl);
        videoContainer.appendChild(avatar);
        videoContainer.appendChild(watchBtn);
        videoContainer.appendChild(fullscreenBtn);
        
        const infoBar = document.createElement('div');
        infoBar.className = 'user-info-bar';
        
        const nameEl = document.createElement('div');
        nameEl.className = 'user-name';
        const iconSvg = isMuted ? icons.micOff : icons.micOn;
        const colorClass = isMuted ? 'icon-mic-off' : 'icon-mic-on';
        nameEl.innerHTML = (isMe ? name + ' (Вы)' : name) + `<span class="${colorClass}">${iconSvg}</span>`;

        const volControl = document.createElement('div');
        volControl.className = 'volume-control-v' + (isMuted ? ' muted' : '');
        if (!isMe) {
            volControl.innerHTML = '<input type="range" min="0" max="1" step="0.1" value="1" style="--val: 100%;">';
        }
        
        infoBar.appendChild(nameEl);
        cell.appendChild(videoContainer);
        cell.appendChild(infoBar);
        cell.appendChild(volControl);
        grid.appendChild(cell);

        const slider = volControl.querySelector('input');
        if (slider) {
            slider.oninput = (e) => {
                const val = e.target.value;
                videoEl.volume = val;
                e.target.style.setProperty('--val', `${val * 100}%`);
                if (val == 0) volControl.classList.add('muted');
                else volControl.classList.remove('muted');
            };
        }
        
        cell.onclick = (e) => {
            if(e.target.tagName !== 'INPUT' && !isMe && e.target.tagName !== 'BUTTON') {
                document.querySelectorAll('.user-cell').forEach(c => c.classList.remove('active'));
                cell.classList.add('active');
                e.stopPropagation();
            }
        };
    }
}

// Привязка потока (с использованием общего MediaStream)
function attachStreamToCell(id, stream) {
    const cell = document.getElementById('cell-' + id);
    if (!cell) return;
    
    const videoEl = cell.querySelector('video');
    const avatar = cell.querySelector('.user-avatar');
    const watchBtn = cell.querySelector('.watch-stream-btn');
    
    videoEl.srcObject = stream;
    
    const hasVideo = stream.getVideoTracks().length > 0 && stream.getVideoTracks()[0].readyState === 'live';
    
    if (hasVideo) {
        if (!watchingState[id]) {
            watchBtn.classList.add('visible');
            videoEl.classList.remove('active');
            avatar.style.display = 'none'; 
            cell.classList.remove('streaming');
        } else {
            watchBtn.classList.remove('visible');
            videoEl.classList.add('active');
            avatar.style.display = 'none';
            cell.classList.add('streaming');
            videoEl.play().catch(e => console.error(e));
        }
    } else {
        watchBtn.classList.remove('visible');
        videoEl.classList.remove('active');
        avatar.style.display = 'flex';
        cell.classList.remove('streaming');
        watchingState[id] = false; 
    }

    setupAudioAnalyser(id, stream);
}

socket.on('room-users', (data) => {
    const users = data.users;
    for (const [id, info] of Object.entries(users)) {
        if (id !== socket.id) {
            userInfo[id] = { name: info.name, isMuted: info.isMuted };
            watchingState[id] = false;
            remoteStreams[id] = new MediaStream(); // Инициализируем объединенный поток
            createUserCell(id, info.name, false, null, info.isMuted);
            createOfferForUser(id, info.name, info.isMuted);
        }
    }
});

socket.on('user-joined', (data) => {
    userInfo[data.id] = { name: data.name, isMuted: data.isMuted };
    watchingState[data.id] = false;
    remoteStreams[data.id] = new MediaStream(); // Инициализируем объединенный поток
    createUserCell(data.id, data.name, false, null, data.isMuted);
});

socket.on('user-muted', ({ id, isMuted }) => {
    if(userInfo[id]) userInfo[id].isMuted = isMuted;
    updateUserIcon(id, isMuted);
});

socket.on('signal', async (data) => {
    const { sender, signal, senderName } = data;
    let pc = peers[sender];

    if (!pc) {
        pc = createPeerConnection(sender, senderName || 'Участник', false);
        localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
        if (screenStream) {
            pc.addTrack(screenStream.getVideoTracks()[0], screenStream);
        }
    }

    if (signal.type === 'offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('signal', { target: sender, signal: { type: 'answer', sdp: pc.localDescription } });
    } else if (signal.type === 'answer') {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
    } else if (signal.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
    }
});

async function createOfferForUser(userId, userName, isMuted) {
    const pc = createPeerConnection(userId, userName, isMuted);
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    if (screenStream) {
        pc.addTrack(screenStream.getVideoTracks()[0], screenStream);
    }
    
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit('signal', { target: userId, signal: { type: 'offer', sdp: pc.localDescription } });
}

function createPeerConnection(userId, userName, isMuted) {
    const configuration = { 
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }
        ] 
    };
    
    const pc = new RTCPeerConnection(configuration);

    pc.onicecandidate = (event) => {
        if (event.candidate) socket.emit('signal', { target: userId, signal: { candidate: event.candidate } });
    };

    pc.ontrack = (event) => {
        // Добавляем трек в общий поток для этого пользователя
        if (!remoteStreams[userId]) {
            remoteStreams[userId] = new MediaStream();
        }
        remoteStreams[userId].addTrack(event.track);
        
        // Передаем объединенный поток в интерфейс
        attachStreamToCell(userId, remoteStreams[userId]);
        
        if (userInfo[userId] && userInfo[userId].isMuted) updateUserIcon(userId, true);
    };

    peers[userId] = pc;
    return pc;
}

socket.on('user-left', (userId) => {
    const cell = document.getElementById('cell-' + userId);
    if (cell) cell.remove();
    if (peers[userId]) {
        peers[userId].close();
        delete peers[userId];
    }
    delete userInfo[userId];
    delete watchingState[userId];
    delete remoteStreams[userId];
});

function sendMessage() {
    const text = chatInput.value.trim();
    if (text) {
        socket.emit('chat-message', { roomId: roomId, message: text, senderName: myName });
        chatInput.value = '';
        chatInput.focus();
    }
}

sendBtn.onclick = sendMessage;

socket.on('chat-message', (data) => {
    const div = document.createElement('div');
    div.className = 'message ' + (data.sender === socket.id ? 'my-msg' : 'other-msg');
    if (data.sender !== socket.id) {
        div.innerHTML = '<span class="msg-name">' + data.senderName + '</span>' + data.message;
    } else {
        div.textContent = data.message;
    }
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
});