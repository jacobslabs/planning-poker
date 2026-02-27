const FIBONACCI = ['0', '1', '2', '3', '5', '8', '13', '?'];
let peer = null;
let isHost = false;
let myName = '';
let myId = '';
let currentRoomId = ''; 
let clientConnections = []; 
let hostConnection = null; 

let gameState = {
    roomName: "Planning Session",
    issueName: "Round 1",
    status: 'voting', 
    participants: {}  
};

const views = { setup: document.getElementById('setup-view'), room: document.getElementById('room-view') };
const els = {
    name: document.getElementById('username'),
    roomNameSetup: document.getElementById('room-name'),
    roomIdSetup: document.getElementById('room-id-input'),
    error: document.getElementById('error-msg'),
    displayRoomName: document.getElementById('display-room-name'),
    displayRoomId: document.getElementById('display-room-id'),
    displayIssueName: document.getElementById('display-issue-name'),
    badge: document.getElementById('role-badge'),
    hostActionBar: document.getElementById('host-action-bar'),
    issueInput: document.getElementById('issue-input'),
    participantsGrid: document.getElementById('participants-grid'),
    cardsContainer: document.getElementById('cards-container'),
    btnReveal: document.getElementById('btn-reveal'),
    btnReset: document.getElementById('btn-reset'),
    standardSetup: document.getElementById('standard-setup-actions'),
    linkSetup: document.getElementById('link-setup-actions'),
    linkRoomIdDisplay: document.getElementById('link-room-id-display')
};

window.onload = () => {
    const savedRoom = sessionStorage.getItem('pp_room');
    const savedName = sessionStorage.getItem('pp_name');
    const savedRole = sessionStorage.getItem('pp_role');

    if (savedRoom && savedName) {
        els.name.value = savedName; 
        if (savedRole === 'host') {
            const savedState = sessionStorage.getItem('pp_state');
            if (savedState) gameState = JSON.parse(savedState);
            initPeer(true, savedRoom); 
        } else {
            initPeer(false, savedRoom); 
        }
        return; 
    }

    const urlParams = new URLSearchParams(window.location.search);
    const urlRoom = urlParams.get('room');

    if (urlRoom) {
        els.standardSetup.style.display = 'none';
        els.linkSetup.style.display = 'block';
        els.linkRoomIdDisplay.innerText = urlRoom;
        document.getElementById('btn-join-link').onclick = () => initPeer(false, urlRoom);
    }
};

FIBONACCI.forEach(val => {
    const card = document.createElement('div');
    card.className = 'poker-card';
    card.innerText = val;
    card.onclick = () => submitVote(val);
    els.cardsContainer.appendChild(card);
});

document.getElementById('btn-create').onclick = () => initPeer(true);
document.getElementById('btn-join').onclick = () => initPeer(false, els.roomIdSetup.value.trim().toUpperCase());

document.getElementById('btn-copy-link').onclick = () => {
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${currentRoomId}`;
    navigator.clipboard.writeText(inviteUrl).then(() => {
        const btn = document.getElementById('btn-copy-link');
        const originalText = btn.innerText;
        btn.innerText = "Copied!";
        setTimeout(() => btn.innerText = originalText, 2000);
    });
};

document.getElementById('btn-leave').onclick = () => {
    sessionStorage.clear(); 
    window.location.href = window.location.pathname; 
};

// --- CORE PEER LOGIC ---
function initPeer(creatingHost, forceRoomId = null) {
    myName = els.name.value.trim();
    if (!myName) return showError("Please enter your name.");
    
    isHost = creatingHost;
    const roomIdToJoin = forceRoomId;
    
    if (!isHost && !roomIdToJoin) return showError("Please enter a Room ID to join.");

    const requestedId = isHost ? (forceRoomId || Math.random().toString(36).substr(2, 5).toUpperCase()) : null;
    
    if (isHost && els.roomNameSetup.value.trim() && !forceRoomId) {
        gameState.roomName = els.roomNameSetup.value.trim();
    }

    peer = new Peer(requestedId, { debug: 2 });
    
    peer.on('open', (id) => {
        myId = id;
        currentRoomId = isHost ? id : roomIdToJoin;
        
        sessionStorage.setItem('pp_name', myName);
        sessionStorage.setItem('pp_role', isHost ? 'host' : 'client');
        sessionStorage.setItem('pp_room', currentRoomId);
        
        window.history.replaceState({}, document.title, `?room=${currentRoomId}`);

        isHost ? setupHostEnvironment(id) : setupClientEnvironment(roomIdToJoin);
    });
    
    peer.on('error', (err) => showError(`Connection Error: ${err.type}`));
}

// --- Host Logic ---
function setupHostEnvironment(roomId) {
    switchToRoomView(roomId, 'Host');
    els.hostActionBar.style.display = 'flex';
    
    if (!gameState.participants[myId]) {
        gameState.participants[myId] = { name: myName, vote: null, hasVoted: false };
    }
    renderUI(gameState);

    // If migrating, clear old listeners before adding new ones
    peer.removeAllListeners('connection');
    
    peer.on('connection', (conn) => {
        clientConnections.push(conn);
        conn.on('data', (data) => handleClientMessage(conn.peer, data));
        conn.on('close', () => {
            delete gameState.participants[conn.peer];
            clientConnections = clientConnections.filter(c => c.peer !== conn.peer);
            broadcastState();
        });
    });

    // Unbind previous clicks to prevent double-firing during migration
    document.getElementById('btn-update-issue').onclick = () => {
        const newIssue = els.issueInput.value.trim();
        if (newIssue) {
            gameState.issueName = newIssue;
            els.issueInput.value = ''; 
            broadcastState();
        }
    };

    els.btnReveal.onclick = () => {
        gameState.status = 'revealed';
        els.btnReveal.style.display = 'none';
        els.btnReset.style.display = 'inline-block';
        broadcastState();
    };
    
    els.btnReset.onclick = () => {
        gameState.status = 'voting';
        for (let id in gameState.participants) {
            gameState.participants[id].vote = null;
            gameState.participants[id].hasVoted = false;
        }
        document.querySelectorAll('.poker-card').forEach(c => c.classList.remove('selected'));
        els.btnReveal.style.display = 'inline-block';
        els.btnReset.style.display = 'none';
        broadcastState();
    };
}

function handleClientMessage(peerId, msg) {
    if (msg.type === 'JOIN') {
        gameState.participants[peerId] = { name: msg.name, vote: null, hasVoted: false };
    } else if (msg.type === 'VOTE' && gameState.status === 'voting') {
        gameState.participants[peerId].vote = msg.value;
        gameState.participants[peerId].hasVoted = true;
    }
    broadcastState();
}

function broadcastState() {
    renderUI(gameState);
    sessionStorage.setItem('pp_state', JSON.stringify(gameState));

    const safeState = JSON.parse(JSON.stringify(gameState));
    if (safeState.status === 'voting') {
        for (let id in safeState.participants) safeState.participants[id].vote = null; 
    }
    clientConnections.forEach(conn => conn.send({ type: 'STATE_SYNC', payload: safeState }));
}

// --- Client Logic ---
function setupClientEnvironment(hostRoomId) {
    hostConnection = peer.connect(hostRoomId);
    
    hostConnection.on('open', () => {
        switchToRoomView(hostRoomId, 'Participant');
        hostConnection.send({ type: 'JOIN', name: myName });
    });
    
    hostConnection.on('data', (msg) => {
        if (msg.type === 'STATE_SYNC') renderUI(msg.payload);
    });
    
    // NEW: Trigger Host Migration on disconnect
    hostConnection.on('close', () => { 
        handleHostMigration();
    });
}

// --- HOST MIGRATION LOGIC ---
function handleHostMigration() {
    console.log("Host disconnected. Initiating election...");
    els.displayRoomName.innerText = "Migrating Host...";

    const deadHostId = currentRoomId;
    // Get all participants EXCEPT the dead host
    const remainingIds = Object.keys(gameState.participants).filter(id => id !== deadHostId);

    if (remainingIds.length === 0) {
        alert("The host ended the session.");
        sessionStorage.clear();
        window.location.href = window.location.pathname;
        return;
    }

    // Deterministic Election: Sort IDs alphabetically. 
    // Everyone does this math independently, so everyone picks the same new Host.
    remainingIds.sort();
    const newHostId = remainingIds[0];

    delete gameState.participants[deadHostId];
    currentRoomId = newHostId;

    if (myId === newHostId) {
        // I won the election! I am the new Host.
        isHost = true;
        sessionStorage.setItem('pp_role', 'host');
        sessionStorage.setItem('pp_room', myId);
        window.history.replaceState({}, document.title, `?room=${myId}`);
        
        setupHostEnvironment(myId); // Unlocks host UI and opens connections
        broadcastState(); // Tell everyone else I'm ready
    } else {
        // I am still a client. Follow the new Host.
        sessionStorage.setItem('pp_room', newHostId);
        window.history.replaceState({}, document.title, `?room=${newHostId}`);
        
        // Wait 1.5 seconds for the new host to boot up, then dial them
        setTimeout(() => {
            setupClientEnvironment(newHostId);
        }, 1500); 
    }
}

function submitVote(value) {
    document.querySelectorAll('.poker-card').forEach(c => c.classList.remove('selected'));
    event.target.classList.add('selected');

    if (isHost) {
        if(gameState.status === 'voting') {
            gameState.participants[myId].vote = value;
            gameState.participants[myId].hasVoted = true;
            broadcastState();
        }
    } else {
        if(hostConnection && hostConnection.open) {
            hostConnection.send({ type: 'VOTE', value: value });
        }
    }
}

// --- UI Rendering ---
function renderUI(state) {
    els.displayRoomName.innerText = state.roomName;
    els.displayIssueName.innerText = state.issueName;

    const grid = document.getElementById('participants-grid');
    if (!grid) return;
    grid.innerHTML = '';
    
    for (const [id, user] of Object.entries(state.participants)) {
        const card = document.createElement('div');
        card.className = 'participant-card';
        
        const name = document.createElement('div');
        name.className = 'participant-name';
        name.innerText = user.name + (id === myId ? ' (You)' : '');
        name.title = user.name; 
        
        const vote = document.createElement('div');
        vote.className = 'vote-display';
        
        if (state.status === 'revealed') {
            vote.classList.add('revealed');
            vote.innerText = user.vote !== null ? user.vote : '⏳';
        } else {
            if (user.hasVoted) {
                vote.classList.add('voted');
                vote.innerText = '✓';
            } else {
                vote.innerText = '?'; 
            }
        }
        
        card.appendChild(vote);
        card.appendChild(name);
        grid.appendChild(card);
    }
    
    if (state.status === 'voting' && state.participants[myId] && !state.participants[myId].hasVoted) {
        document.querySelectorAll('.poker-card').forEach(c => c.classList.remove('selected'));
    }
}

function switchToRoomView(roomId, roleName) {
    views.setup.classList.remove('active');
    views.room.classList.add('active');
    els.displayRoomId.innerText = roomId;
    els.badge.innerText = roleName;
}

function showError(msg) {
    els.error.innerText = msg;
    setTimeout(() => els.error.innerText = '', 3000);
}