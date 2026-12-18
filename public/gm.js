const socket = io(window.location.origin);

function debounce(func, delay = 300) {
    let timeout;
    return (...args) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), delay);
    };
}

// --- Notifications Toast ---
const toastContainer = document.getElementById('toast-container');
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    const bgColor = type === 'success' ? 'bg-green-600' : 'bg-indigo-600';
    toast.className = `${bgColor} text-white px-6 py-3 rounded-xl shadow-2xl text-xs font-bold transform transition-all duration-300 translate-y-10 opacity-0`;
    toast.textContent = message;
    toastContainer.appendChild(toast);

    // Animation entrée
    setTimeout(() => {
        toast.classList.remove('translate-y-10', 'opacity-0');
    }, 10);

    // Animation sortie
    setTimeout(() => {
        toast.classList.add('translate-y-10', 'opacity-0');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// --- Gestion des Boss ---
// Chaque boss a sa carte, créée une fois puis mise à jour en place pour ne pas
// perdre la saisie en cours quand le serveur rediffuse l'état.
const bossList = document.getElementById('boss-list');
const emptyBossMsg = document.getElementById('empty-boss-msg');
let bosses = {}; // id -> boss (dernier état connu)

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function emitBossUpdate(id, fields) {
    socket.emit('updateBoss', { id, ...fields });
}

function createBossCard(boss) {
    const card = document.createElement('div');
    card.id = `boss-card-${boss.id}`;
    card.className = 'bg-gray-800 rounded-xl border border-gray-700 p-4 space-y-4';
    card.innerHTML = `
        <div class="flex items-end gap-2">
            <div class="flex-grow">
                <label class="text-[10px] uppercase font-bold text-gray-500">Nom de l'entité</label>
                <input type="text" data-field="name" class="mt-1 block w-full bg-gray-900 border border-gray-700 rounded-xl py-3 px-4 focus:ring-2 focus:ring-indigo-500">
            </div>
            <button data-action="toggle-visible" class="touch-btn rounded-xl px-3 text-xs font-bold transition-all active:scale-95"></button>
            <button data-action="delete" class="touch-btn text-red-400 hover:text-red-300 active:scale-90" title="Supprimer ce boss">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-4v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
            </button>
        </div>
        <div class="grid grid-cols-2 gap-4">
            <div>
                <label class="text-[10px] uppercase font-bold text-gray-500">PV Actuels</label>
                <input type="number" data-field="hp" class="mt-1 block w-full bg-gray-900 border border-gray-700 rounded-xl py-3 px-4 focus:ring-2 focus:ring-indigo-500">
            </div>
            <div>
                <label class="text-[10px] uppercase font-bold text-gray-500">PV Max</label>
                <input type="number" data-field="maxHp" class="mt-1 block w-full bg-gray-900 border border-gray-700 rounded-xl py-3 px-4 focus:ring-2 focus:ring-indigo-500">
            </div>
        </div>
        <div>
            <div class="flex justify-between items-center mb-2">
                <span class="text-[10px] uppercase font-bold text-gray-500">Stats Perso</span>
                <button data-action="show-stat-form" class="bg-green-600 hover:bg-green-700 text-white text-[10px] font-bold py-1 px-2 rounded-lg">Ajouter</button>
            </div>
            <div data-role="stat-form" class="hidden mb-3 bg-gray-900 p-3 rounded-xl border border-gray-700">
                <div class="grid grid-cols-1 gap-2">
                    <input type="text" data-role="stat-name" placeholder="Nom (ex: Rage)" class="bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-sm text-white w-full focus:ring-2 focus:ring-indigo-500">
                    <div class="flex gap-3 items-end">
                        <input type="number" data-role="stat-max" min="1" placeholder="Valeur Max" class="bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-sm text-white flex-1 focus:ring-2 focus:ring-indigo-500">
                        <div class="flex flex-col items-center">
                            <label class="text-[10px] text-gray-500 font-bold mb-1 uppercase">Couleur</label>
                            <input type="color" data-role="stat-color" value="#4F46E5" class="rounded-lg">
                        </div>
                    </div>
                </div>
                <div class="mt-2 flex justify-end space-x-3">
                    <button data-action="cancel-stat" class="text-gray-400 hover:text-white px-3 py-1 text-xs">Annuler</button>
                    <button data-action="confirm-stat" class="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-1 px-3 rounded-lg">Valider</button>
                </div>
            </div>
            <div data-role="stat-list" class="space-y-2"></div>
        </div>
    `;

    const id = boss.id;
    const debouncedSend = debounce(() => {
        emitBossUpdate(id, {
            name: card.querySelector('[data-field="name"]').value,
            hp: parseInt(card.querySelector('[data-field="hp"]').value, 10),
            maxHp: parseInt(card.querySelector('[data-field="maxHp"]').value, 10)
        });
    }, 500);
    card.querySelectorAll('[data-field]').forEach(input => input.addEventListener('input', debouncedSend));

    const statForm = card.querySelector('[data-role="stat-form"]');
    const statName = card.querySelector('[data-role="stat-name"]');
    const statMax = card.querySelector('[data-role="stat-max"]');
    const statColor = card.querySelector('[data-role="stat-color"]');
    const closeStatForm = () => {
        statForm.classList.add('hidden');
        statName.value = '';
        statMax.value = '';
    };

    card.querySelector('[data-action="toggle-visible"]').onclick = () => {
        emitBossUpdate(id, { visible: !bosses[id].visible });
    };
    card.querySelector('[data-action="delete"]').onclick = () => {
        if (confirm(`Supprimer le boss « ${bosses[id].name} » ?`)) socket.emit('removeBoss', id);
    };
    card.querySelector('[data-action="show-stat-form"]').onclick = () => {
        statForm.classList.remove('hidden');
        statName.focus();
    };
    card.querySelector('[data-action="cancel-stat"]').onclick = closeStatForm;
    card.querySelector('[data-action="confirm-stat"]').onclick = () => {
        const name = statName.value.trim();
        const max = parseInt(statMax.value, 10);
        if (!name || isNaN(max) || max <= 0) return showToast('Nom et valeur max requis');
        editStats(stats => stats.push({ name, current: max, max, color: statColor.value }));
        closeStatForm();
    };

    // Les barres sont regénérées à chaque mise à jour : délégation d'événements.
    const statList = card.querySelector('[data-role="stat-list"]');
    const editStats = (mutate) => {
        const customStats = bosses[id].customStats.map(s => ({ ...s }));
        mutate(customStats);
        bosses[id].customStats = customStats;
        renderBossStats(card, bosses[id]);
        emitBossUpdate(id, { customStats });
    };
    // Saisie directe de la valeur ou du max. Mise à jour sur place : regénérer
    // les barres ferait perdre le clic ou le focus qui a validé le champ.
    const setBossStatField = (input, idx) => {
        const customStats = bosses[id].customStats.map(s => ({ ...s }));
        const stat = customStats[idx];
        const value = parseInt(input.value, 10);
        if (!isNaN(value)) {
            if (input.dataset.statField === 'max') stat.max = Math.max(1, value);
            else stat.current = Math.max(0, value);
            stat.current = Math.min(stat.current, stat.max);
        }
        const row = input.closest('[data-stat-row]');
        row.querySelector('[data-stat-field="current"]').value = stat.current;
        row.querySelector('[data-stat-field="max"]').value = stat.max;
        row.querySelector('[data-role="stat-bar"]').style.width = `${(stat.current / stat.max) * 100}%`;
        if (isNaN(value)) return;
        bosses[id].customStats = customStats;
        card.dataset.stats = JSON.stringify(customStats);
        emitBossUpdate(id, { customStats });
    };
    statList.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-stat-action]');
        if (!btn) return;
        const idx = parseInt(btn.dataset.index, 10);
        if (btn.dataset.statAction === 'delete') {
            if (confirm('Supprimer cette statistique ?')) editStats(stats => stats.splice(idx, 1));
            return;
        }
        const stat = bosses[id].customStats[idx];
        const newVal = stat.current + (btn.dataset.statAction === 'inc' ? 1 : -1);
        if (newVal >= 0 && newVal <= stat.max) editStats(stats => { stats[idx].current = newVal; });
    });
    statList.addEventListener('change', (e) => {
        const idx = parseInt(e.target.dataset.index, 10);
        if (e.target.dataset.statField) return setBossStatField(e.target, idx);
        if (!e.target.matches('input[type="color"]')) return;
        editStats(stats => { stats[idx].color = e.target.value; });
    });

    return card;
}

function renderBossStats(card, boss) {
    const statList = card.querySelector('[data-role="stat-list"]');
    card.dataset.stats = JSON.stringify(boss.customStats);
    statList.innerHTML = boss.customStats.map((stat, index) => {
        const percentage = Math.min(100, Math.max(0, (stat.current / stat.max) * 100));
        return `
        <div data-stat-row class="bg-gray-900 p-3 rounded-xl border border-gray-700">
            <div class="flex justify-between items-center mb-2">
                <div class="flex items-center gap-2">
                    <input type="color" data-index="${index}" value="${stat.color}">
                    <span class="text-sm font-bold text-gray-200">${escapeHtml(stat.name)}</span>
                </div>
                <button data-stat-action="delete" data-index="${index}" class="text-red-400 p-1 text-xs font-bold active:scale-90" title="Supprimer cette statistique">✕</button>
            </div>
            <div class="flex items-center gap-2">
                <button data-stat-action="dec" data-index="${index}" class="bg-gray-700 w-10 h-10 flex-shrink-0 flex items-center justify-center rounded-xl text-lg font-black active:bg-gray-600">-</button>
                <div class="relative flex-grow h-8 bg-gray-800 rounded-full overflow-hidden border border-gray-700">
                    <div data-role="stat-bar" class="absolute top-0 left-0 h-full transition-all duration-500 ease-out" style="width: ${percentage}%; background-color: ${stat.color}"></div>
                    <div class="absolute inset-0 flex items-center justify-center gap-1 text-xs font-black drop-shadow-md">
                        <input type="number" min="0" data-stat-field="current" data-index="${index}" value="${stat.current}" aria-label="Valeur actuelle" class="w-14 bg-black bg-opacity-30 rounded text-center focus:outline-none focus:ring-2 focus:ring-indigo-500">
                        <span>/</span>
                        <input type="number" min="1" data-stat-field="max" data-index="${index}" value="${stat.max}" aria-label="Valeur max" class="w-14 bg-black bg-opacity-30 rounded text-center focus:outline-none focus:ring-2 focus:ring-indigo-500">
                    </div>
                </div>
                <button data-stat-action="inc" data-index="${index}" class="bg-gray-700 w-10 h-10 flex-shrink-0 flex items-center justify-center rounded-xl text-lg font-black active:bg-gray-600">+</button>
            </div>
        </div>`;
    }).join('');
}

function updateBossCard(card, boss) {
    [['name', boss.name], ['hp', boss.hp], ['maxHp', boss.maxHp]].forEach(([field, value]) => {
        const input = card.querySelector(`[data-field="${field}"]`);
        if (document.activeElement !== input) input.value = value;
    });
    const visBtn = card.querySelector('[data-action="toggle-visible"]');
    visBtn.textContent = boss.visible ? 'À L\'ÉCRAN' : 'MASQUÉ';
    visBtn.title = boss.visible ? 'Masquer de l\'overlay' : 'Afficher sur l\'overlay';
    visBtn.className = `touch-btn rounded-xl px-3 text-xs font-bold transition-all active:scale-95 ${boss.visible ? 'bg-green-600 hover:bg-green-700' : 'bg-gray-700 hover:bg-gray-600 text-gray-400'}`;
    card.classList.toggle('opacity-60', !boss.visible);

    // Ne pas reconstruire les barres pendant qu'un sélecteur de couleur est ouvert
    const statList = card.querySelector('[data-role="stat-list"]');
    const active = document.activeElement;
    const editing = statList.contains(active) && active.tagName === 'INPUT';
    if (!editing && card.dataset.stats !== JSON.stringify(boss.customStats)) renderBossStats(card, boss);
}

function updateBosses(serverBosses) {
    bosses = {};
    serverBosses.forEach(boss => {
        bosses[boss.id] = boss;
        let card = document.getElementById(`boss-card-${boss.id}`);
        if (!card) {
            card = createBossCard(boss);
            bossList.appendChild(card);
        }
        updateBossCard(card, boss);
    });
    Array.from(bossList.children).forEach(card => {
        if (!bosses[card.id.replace('boss-card-', '')]) card.remove();
    });
    emptyBossMsg.classList.toggle('hidden', serverBosses.length > 0);
}

document.getElementById('btn-add-boss').onclick = () => socket.emit('addBoss', {});

// --- Joueurs Connectés ---
const onlinePlayersList = document.getElementById('online-players-list');
function updateOnlinePlayers(players) {
    onlinePlayersList.innerHTML = '';
    players.forEach(player => {
        const li = document.createElement('li');
        li.className = 'flex justify-between items-center bg-gray-800 p-2 rounded border border-gray-700';

        const statusColor = player.isOnline ? 'text-green-400' : 'text-gray-500';
        const statusText = player.isOnline ? 'En ligne' : 'Hors ligne';

        li.innerHTML = `
            <div class="flex flex-col">
                <span class="font-bold ${player.isOnline ? 'text-white' : 'text-gray-400'}">${player.name}</span>
                <span class="text-[10px] ${statusColor}">${statusText}</span>
            </div>
            ${player.isOnline ? `
                <button onclick="kickPlayer(${player.id})" class="bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold py-1 px-2 rounded">EXPULSER</button>
            ` : ''}
        `;
        onlinePlayersList.appendChild(li);
    });
}

window.kickPlayer = (playerId) => {
    if (confirm("Voulez-vous vraiment expulser ce joueur ?")) {
        socket.emit('kickPlayer', playerId);
    }
};

// --- Lancer de Dés (Panier) ---
const gmRollerNameInput = document.getElementById('gm_roller_name');
const gmDiceButtons = document.querySelectorAll('.dice-btn-gm');
const gmModButtons = document.querySelectorAll('.mod-btn-gm');
const diceTray = document.getElementById('dice-tray');
const emptyTrayMsg = document.getElementById('empty-tray-msg');
const btnRollTray = document.getElementById('btn-roll-tray');
const btnClearTray = document.getElementById('btn-clear-tray');

let diceBasket = [];

function updateDiceTrayUI() {
    diceTray.innerHTML = '';
    if (diceBasket.length === 0) {
        diceTray.appendChild(emptyTrayMsg);
        emptyTrayMsg.style.display = 'inline';
        btnRollTray.disabled = true;
    } else {
        emptyTrayMsg.style.display = 'none';
        btnRollTray.disabled = false;
        diceBasket.forEach((item, index) => {
            const badge = document.createElement('span');
            const isMod = item.type === 'mod';
            badge.className = `inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${isMod ? 'bg-orange-100 text-orange-800' : 'bg-indigo-100 text-indigo-800'} mr-2 mb-2`;
            badge.innerHTML = `<span>${isMod ? (item.value >= 0 ? `+${item.value}` : item.value) : item.value}</span>`;
            const del = document.createElement('button');
            del.innerHTML = '&nbsp;x';
            del.className = 'ml-1 hover:text-red-600 font-bold';
            del.onclick = (e) => { e.stopPropagation(); diceBasket.splice(index, 1); updateDiceTrayUI(); };
            badge.appendChild(del);
            diceTray.appendChild(badge);
        });
    }
}

gmDiceButtons.forEach(btn => btn.onclick = () => { diceBasket.push({type:'die', value:`d${btn.dataset.dice}`}); updateDiceTrayUI(); });
gmModButtons.forEach(btn => btn.onclick = () => { diceBasket.push({type:'mod', value:parseInt(btn.dataset.mod,10)}); updateDiceTrayUI(); });

btnRollTray.onclick = () => {
    const { dice, modifier } = DiceMacros.basketToRoll(diceBasket);
    socket.emit('rollDice', { player: gmRollerNameInput.value || "MJ", dice, modifier });
    diceBasket = [];
    updateDiceTrayUI();
};

// --- Macros (préréglages de jets, sauvegardées côté serveur) ---
const macrosUI = DiceMacros.mount(document.getElementById('macros-section'), {
    getBasket: () => diceBasket,
    onRoll: (macro) => socket.emit('rollDice', {
        player: gmRollerNameInput.value || "MJ",
        dice: macro.dice,
        modifier: macro.modifier,
        label: macro.name
    }),
    onChange: (macros) => socket.emit('saveGmMacros', macros)
});
socket.on('gmMacros', (macros) => macrosUI.render(macros));
socket.on('connect', () => socket.emit('getGmMacros'));

btnClearTray.onclick = () => { diceBasket = []; updateDiceTrayUI(); };

// --- Images ---
const imageList = document.getElementById('image-list');
const imageInput = document.getElementById('image-input');
const dropZone = document.getElementById('drop-zone');
let selectedImage = null;
let currentStreamImage = null;

function selectImage(imageName, container) {
    selectedImage = imageName;
    document.querySelectorAll('.image-container').forEach(c => c.classList.remove('ring-4', 'ring-indigo-500'));
    container.classList.add('ring-4', 'ring-indigo-500');
    document.getElementById('btn-show-image').disabled = false;
}

window.deleteImage = (imageName) => {
    if (confirm(`Supprimer ${imageName} ?`)) {
        socket.emit('deleteImage', imageName);
    }
};

window.unprojectImage = () => {
    socket.emit('hideImage');
};

function uploadFiles(files) {
    if (!files || files.length === 0) return;

    const promises = Array.from(files).map(file => {
        const formData = new FormData();
        formData.append('image', file);
        return fetch('/upload', { method: 'POST', body: formData }).then(res => {
            if (!res.ok) throw new Error(`Upload refusé (${res.status})`);
        });
    });

    Promise.all(promises).then(() => {
        showToast("Images importées !", "success");
        socket.emit('listImages');
    }).catch(err => {
        console.error(err);
        showToast("Erreur lors de l'import", "error");
    });
}

// Import automatique au changement
imageInput.onchange = (e) => {
    uploadFiles(e.target.files);
    imageInput.value = ''; // Reset
};

// Drag & Drop
['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
    }, false);
});

dropZone.addEventListener('dragenter', () => dropZone.classList.add('border-indigo-500', 'bg-gray-800'), false);
dropZone.addEventListener('dragover', () => dropZone.classList.add('border-indigo-500', 'bg-gray-800'), false);
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('border-indigo-500', 'bg-gray-800'), false);
dropZone.addEventListener('drop', (e) => {
    dropZone.classList.remove('border-indigo-500', 'bg-gray-800');
    uploadFiles(e.dataTransfer.files);
}, false);

socket.on('imageList', (images) => {
    imageList.innerHTML = '';
    images.forEach(image => {
        const div = document.createElement('div');
        const isCurrent = `images/${image}` === currentStreamImage;

        div.className = `image-container relative group cursor-pointer rounded-lg overflow-hidden h-32 bg-gray-800 border-2 ${isCurrent ? 'active-on-stream' : 'border-gray-700'}`;
        div.onclick = () => selectImage(image, div);
        
        div.innerHTML = `
            <img src="images/${image}" class="object-cover w-full h-full">

            ${isCurrent ? `
                <div class="absolute top-1 right-1 bg-green-500 text-white rounded-full p-1 shadow-lg">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                        <path d="M10 12a2 2 0 100-4 2 2 0 000 4z" />
                        <path fill-rule="evenodd" d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z" clip-rule="evenodd" />
                    </svg>
                </div>
            ` : ''}

            <div class="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-40 transition-all flex items-center justify-center gap-2">
                <button onclick="event.stopPropagation(); deleteImage('${image}')" class="opacity-0 group-hover:opacity-100 bg-red-600 p-2 rounded-full hover:bg-red-700 transition-all shadow-lg" title="Supprimer de la bibliothèque">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-4v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                </button>
                ${isCurrent ? `
                    <button onclick="event.stopPropagation(); unprojectImage()" class="opacity-0 group-hover:opacity-100 bg-orange-600 p-2 rounded-full hover:bg-orange-700 transition-all shadow-lg" title="Retirer du stream">
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                ` : ''}
            </div>
            <div class="absolute bottom-0 left-0 right-0 bg-black bg-opacity-60 text-[10px] p-1 truncate text-center">${image}</div>
        `;
        imageList.appendChild(div);
    });
});

document.getElementById('btn-show-image').onclick = () => selectedImage && socket.emit('displayImage', `images/${selectedImage}`);
document.getElementById('btn-hide-image').onclick = () => socket.emit('hideImage');

// --- Events ---
socket.on('gameStateUpdate', (gameState) => {
    updateOnlinePlayers(gameState.players);
    updateBosses(gameState.bosses || []);
});

socket.on('diceRolled', (data) => {
    const li = document.createElement('li');
    li.className = 'bg-gray-800 p-2 rounded border border-gray-700 text-sm mb-2';
    const groups = {};
    data.results.forEach(r => { if (!groups[r.type]) groups[r.type] = []; groups[r.type].push(r.value); });
    let details = Object.keys(groups).map(type => `${groups[type].length}${type} [${groups[type].join(', ')}]`).join(' + ');
    if (data.modifier !== 0) details += (data.modifier > 0 ? ` + ${data.modifier}` : ` - ${Math.abs(data.modifier)}`);
    const label = data.label ? ` <span class="text-gray-300">« ${escapeHtml(data.label)} »</span>` : '';
    const crit = data.critical ? ` <span class="text-[10px] font-black bg-yellow-500 text-black px-1 rounded">CRITIQUE</span>` : '';
    li.innerHTML = `<span class="font-bold text-indigo-400">${data.player}</span>${label} : <span class="font-bold text-yellow-400">Total ${data.total}</span>${DiceMacros.outcomeHtml(data)}${crit} <span class="text-[10px] text-gray-400">(${details})</span>`;
    document.getElementById('dice-log').prepend(li);
});

socket.on('authRequired', () => {
    window.location.href = '/login?next=' + encodeURIComponent(window.location.pathname);
});

socket.on('diceCleared', () => document.getElementById('dice-log').innerHTML = '');
socket.on('refreshImageList', () => socket.emit('listImages'));

socket.on('imageDisplayed', (imageUrl) => {
    currentStreamImage = imageUrl;
    socket.emit('listImages');
});

socket.on('imageHidden', () => {
    currentStreamImage = null;
    socket.emit('listImages');
});

socket.emit('listImages');
updateDiceTrayUI();
