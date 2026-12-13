const socket = io();
let localStream;
let screenStream; // Поток экрана
let peers = {};
let roomId = '';
let myName = '';
let timerInterval = null;
let roomStartTime = null; 

let audioContext;
const analysers = {}; 
const userInfo = {}; 

// Переменные для записи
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
const timerEl = document.getElementById('timer');
const leaveBtn = document.getElementById('leaveBtn');
const closeChatBtn = document.getElementById('closeChatBtn');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const chatBox = document.getElementById('chat-box');

const iconMicOn = '<svg class="mic-icon mic-on" viewBox="0 0 24 24" style="width:14px;height:14px;fill:#b9bbbe;"><path d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/></svg>';
const iconMicOff = '<svg class="mic-icon mic-off" viewBox="0 0 24 24" style="width:14px;height:14px;fill:#ed4245;"><path d="M19 11h-1.7c0 .74-.16 1.43-.43 2.05l1.23 1.23c.56-.98.9-2.09.9-3.28zm-4.02.17c0-.06.02-.11.02-.17V5c0-1.66-1.34-3-3-3S9 3.34 9 5v.18l5.98 5.99zM4.27 3L3 4.27l6.01 6.01V11c0 1.66 1.33 3 2.99 3 .22 0 .44-.03.65-.08l1.66 1.66c-.71.33-1.5.52-2.31.52-2.76 0-5.3-2.1-5.3-5.1H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c.91-.13 1.77-.45 2.54-.9L19.73 21 21 19.73 4.27 3z"/></svg>';

document.addEventListener('click', (e) => {
    if (!e.target.closest('.user-cell')) {
        document.querySelectorAll('.user-cell').forEach(c => c.classList.remove('active'));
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
        chatPanel.classList.remove('hidden');
        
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
        createUserCell('my-audio', myName, true, localStream, true);
        updateMicBtn(false); 

        socket.emit('join', { roomId: roomId, userName: myName });
        socket.emit('toggle-mute', true); 

    } catch (err) {
        console.error('Ошибка доступа к микрофону:', err);
        alert('Не удалось получить доступ к микрофону. Разрешите доступ в браузере.');
    }
}

function startTimer(startTime) {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
        const now = Date.now();
        const secondsElapsed = Math.floor((now - startTime) / 1000);
        const mins = String(Math.floor(secondsElapsed / 60)).padStart(2, '0');
        const secs = String(secondsElapsed % 60).padStart(2, '0');
        timerEl.textContent = mins + ':' + secs;
    }, 1000);
}

function setupAudioAnalyser(id, stream) {
    if (analysers[id] || !audioContext) return;
    try {
        const source = audioContext.createMediaStreamSource(stream);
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
            if (cell && average > 15 && !cell.querySelector('.mic-off')) {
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
        micBtn.textContent = 'Выкл. микрофон';
        micBtn.className = 'btn btn-danger';
    } else {
        micBtn.textContent = 'Вкл. микрофон';
        micBtn.className = 'btn btn-primary';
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
        // Остановка демонстрации
        screenStream.getTracks().forEach(track => track.stop());
        screenStream = null;
        screenBtn.textContent = 'Экран';
        screenBtn.className = 'btn btn-secondary';
        
        // Возвращаем микрофон
        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = true;
            updateMicBtn(true);
            socket.emit('toggle-mute', false);
            userInfo['my-audio'].isMuted = false;
            updateUserIcon('my-audio', false);
        }

        // Обновляем соединение (возвращаем только аудио)
        for (const userId in peers) {
            const senders = peers[userId].getSenders();
            const videoSender = senders.find(s => s.track && s.track.kind === 'video');
            if (videoSender) {
                await peers[userId].removeTrack(videoSender);
            }
            // Пересоздаем Offer для обновления
            createOfferForUser(userId, userInfo[userId].name, userInfo[userId].isMuted);
        }
        return;
    }

    try {
        screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        screenBtn.textContent = 'Стоп экран';
        screenBtn.className = 'btn btn-danger';

        // Выключаем микрофон, чтобы был слышен только звук экрана (если он есть)
        // (Но мы захватываем только видео, так что микрофон просто глушим)
        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = false;
            updateMicBtn(false);
            socket.emit('toggle-mute', true);
            userInfo['my-audio'].isMuted = true;
            updateUserIcon('my-audio', true);
        }

        // Если пользователь нажал "Остановить трансляцию" в браузере
        screenStream.getVideoTracks()[0].onended = () => {
            screenBtn.onclick(); // Вызываем остановку
        };

        // Обновляем соединение для всех пиров (добавляем видеотрек)
        for (const userId in peers) {
            const pc = peers[userId];
            const videoTrack = screenStream.getVideoTracks()[0];
            pc.addTrack(videoTrack, screenStream);
            
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit('signal', { target: userId, signal: { type: 'offer', sdp: pc.localDescription } });
        }
    } catch (err) {
        console.error('Ошибка захвата экрана:', err);
        alert('Не удалось начать демонстрацию экрана.');
    }
};

// --- ЗАПИСЬ КОНФЕРЕНЦИИ ---
recordBtn.onclick = () => {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        // Останавливаем запись
        mediaRecorder.stop();
        recordBtn.textContent = 'Запись';
        recordBtn.className = 'btn btn-secondary';
        return;
    }

    // Для записи берем свой микрофон (даже если он выключен, MediaRecorder запишет тишину)
    // Для записи звука собеседников нужно смешивать потоки через Web Audio API. 
    // Для простоты запишем только свой микрофон и экран (если он есть).
    const streamToRecord = new MediaStream();
    
    // Добавляем свой микрофон
    localStream.getAudioTracks().forEach(track => streamToRecord.addTrack(track));
    
    // Добавляем экран, если он транслируется
    if (screenStream) {
        screenStream.getVideoTracks().forEach(track => streamToRecord.addTrack(track));
    }

    try {
        mediaRecorder = new MediaRecorder(streamToRecord, { mimeType: 'video/webm' }); // Или audio/webm для чисто звука
        recordedChunks = [];

        mediaRecorder.ondataavailable = (event) => {
            if (event.data.size > 0) recordedChunks.push(event.data);
        };

        mediaRecorder.onstop = () => {
            const blob = new Blob(recordedChunks, { type: 'video/webm' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            a.download = `conference_record_${roomId}.webm`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
        };

        mediaRecorder.start();
        recordBtn.textContent = 'Стоп запись';
        recordBtn.className = 'btn btn-danger';
    } catch (e) {
        console.error('Ошибка записи:', e);
        alert('Ваш браузер не поддерживает запись.');
    }
};

function updateUserIcon(id, isMuted) {
    const cell = document.getElementById('cell-' + id);
    if (cell) {
        const nameContainer = cell.querySelector('.user-name');
        const oldIcon = nameContainer.querySelector('svg');
        if (oldIcon) oldIcon.remove();
        nameContainer.innerHTML = nameContainer.innerHTML + (isMuted ? iconMicOff : iconMicOn);
        if (isMuted) cell.classList.remove('speaking');
    }
}

leaveBtn.onclick = () => location.href = window.location.pathname;
chatBtn.onclick = () => chatPanel.classList.toggle('closed');
closeChatBtn.onclick = () => chatPanel.classList.add('closed');

function createUserCell(id, name, isMe, stream, isMuted) {
    let cell = document.getElementById('cell-' + id);
    if (!cell) {
        cell = document.createElement('div');
        cell.id = 'cell-' + id;
        cell.className = 'user-cell';
        
        const avatar = document.createElement('div');
        avatar.className = 'user-avatar';
        avatar.textContent = name.charAt(0).toUpperCase();
        
        const nameEl = document.createElement('div');
        nameEl.className = 'user-name';
        nameEl.innerHTML = (isMe ? name + ' (Вы)' : name) + (isMuted ? iconMicOff : iconMicOn);

        const volControl = document.createElement('div');
        volControl.className = 'volume-control';
        if (!isMe) {
            volControl.innerHTML = '<span>🔈</span><input type="range" min="0" max="1" step="0.1" value="1">';
        }
        
        cell.appendChild(avatar);
        cell.appendChild(nameEl);
        cell.appendChild(volControl);
        grid.appendChild(cell);

        const audio = document.createElement('audio');
        audio.id = 'audio-' + id;
        audio.autoplay = true;
        if (isMe) audio.muted = true;
        if (stream) audio.srcObject = stream;
        document.body.appendChild(audio);

        const slider = volControl.querySelector('input');
        if (slider) {
            slider.oninput = (e) => audio.volume = e.target.value;
        }
        
        cell.onclick = (e) => {
            if(e.target.tagName !== 'INPUT' && !isMe) {
                document.querySelectorAll('.user-cell').forEach(c => c.classList.remove('active'));
                cell.classList.add('active');
                e.stopPropagation();
            }
        };
    }
}

function attachStreamToCell(id, stream) {
    const audio = document.getElementById('audio-' + id);
    if (audio) {
        audio.srcObject = stream;
        setupAudioAnalyser(id, stream);
    }
}

socket.on('room-users', (data) => {
    roomStartTime = data.startTime;
    startTimer(roomStartTime);

    const users = data.users;
    for (const [id, info] of Object.entries(users)) {
        if (id !== socket.id) {
            userInfo[id] = { name: info.name, isMuted: info.isMuted };
            createUserCell(id, info.name, false, null, info.isMuted);
            createOfferForUser(id, info.name, info.isMuted);
        }
    }
});

socket.on('user-joined', (data) => {
    userInfo[data.id] = { name: data.name, isMuted: data.isMuted };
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
        if (event.candidate) {
            socket.emit('signal', { target: userId, signal: { candidate: event.candidate } });
        }
    };

    pc.ontrack = (event) => {
        attachStreamToCell(userId, event.streams[0]);
        if (userInfo[userId] && userInfo[userId].isMuted) {
            updateUserIcon(userId, true);
        }
    };

    peers[userId] = pc;
    return pc;
}

socket.on('user-left', (userId) => {
    const cell = document.getElementById('cell-' + userId);
    if (cell) cell.remove();
    const audio = document.getElementById('audio-' + userId);
    if (audio) audio.remove();
    if (peers[userId]) {
        peers[userId].close();
        delete peers[userId];
    }
    delete userInfo[userId];
});

// --- ЧАТ (С обработкой Enter) ---
sendBtn.onclick = () => {
    sendMessage();
};

chatInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        event.preventDefault(); // Предотвращаем перенос строки
        sendMessage();
    }
});

function sendMessage() {
    const text = chatInput.value.trim();
    if (text) {
        socket.emit('chat-message', { roomId: roomId, message: text, senderName: myName });
        chatInput.value = '';
        chatInput.focus(); // Возвращаем фокус в поле ввода
    }
}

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