const socket = io(window.location.origin);

// --- Éléments du DOM ---
const nameInput = document.getElementById('name');
const hpCurrentInput = document.getElementById('hp_current');
const hpMaxInput = document.getElementById('hp_max');
const goldInput = document.getElementById('gold');
const isPublicInput = document.getElementById('is_public');
const googleDocInput = document.getElementById('google-doc-id');
const googleDocError = document.getElementById('google-doc-error');
const btnImportDoc = document.getElementById('btn-import-doc');
const docImportResult = document.getElementById('doc-import-result');
const allInputs = [hpCurrentInput, hpMaxInput, goldInput];
const diceButtons = document.querySelectorAll('.dice-btn');
const modButtons = document.querySelectorAll('.mod-btn');
const diceLog = document.getElementById('dice-log');

// Éléments Panier de dés (Unified logic for multiple UI targets)
const trayContainers = {
    mobile: {
        list: document.getElementById('dice-tray-mobile'),
        roll: document.getElementById('btn-roll-tray-mobile'),
        clear: document.getElementById('btn-clear-tray-mobile'),
        wrapper: document.getElementById('mobile-tray-container')
    },
    desktop: {
        list: document.getElementById('dice-tray-desktop'),
        roll: document.getElementById('btn-roll-tray-desktop'),
        clear: document.getElementById('btn-clear-tray-desktop'),
        emptyMsg: document.getElementById('empty-tray-msg-desktop')
    }
};

// Éléments Stats Personnalisées
const btnAddStat = document.getElementById('btn-add-stat');
const addStatForm = document.getElementById('add-stat-form');
const btnCancelStat = document.getElementById('btn-cancel-stat');
const btnConfirmStat = document.getElementById('btn-confirm-stat');
const newStatName = document.getElementById('new-stat-name');
const newStatMax = document.getElementById('new-stat-max');
const newStatColor = document.getElementById('new-stat-color');
const customStatsList = document.getElementById('custom-stats-list');

// --- État Local ---
let characterClaimed = false;
let diceBasket = [];
let customStats = [];
let characteristics = [];
let macros = [];
// Vrai tant qu'une modification locale n'a pas été envoyée au serveur.
let hasUnsentChanges = false;

// --- Fonctions Utilitaires ---
function debounce(func, delay = 300) {
    let timeoutId;
    return (...args) => {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => func.apply(this, args), delay);
    };
}

// --- Logique de Validation et Ajustement ---
window.adjustValue = (id, delta) => {
    const input = document.getElementById(id);
    let val = parseInt(input.value, 10) || 0;
    val += delta;

    // Validation spécifique
    if (id === 'hp_max' && val < 1) val = 1;

    input.value = val;
    validateInput(input);
    sendStatsUpdate();
};

function validateInput(input) {
    const val = input.value;
    const numericVal = parseInt(val, 10);
    let isValid = true;

    if (val === '' || isNaN(numericVal)) {
        isValid = false;
    } else {
        if (input.id === 'hp_max' && numericVal < 1) {
            isValid = false;
        }
    }

    if (!isValid) {
        input.classList.add('input-error');
    } else {
        input.classList.remove('input-error');
    }

    return isValid;
}

// --- Logique du Panier de Dés ---
function updateDiceTrayUI() {
    // Mobile UI
    if (trayContainers.mobile.list) {
        trayContainers.mobile.list.innerHTML = '';
        if (diceBasket.length === 0) {
            trayContainers.mobile.wrapper.classList.add('hidden');
        } else {
            trayContainers.mobile.wrapper.classList.remove('hidden');
            renderItemsToTray(trayContainers.mobile.list);
        }
    }

    // Desktop UI
    if (trayContainers.desktop.list) {
        trayContainers.desktop.list.innerHTML = '';
        if (diceBasket.length === 0) {
            trayContainers.desktop.list.appendChild(trayContainers.desktop.emptyMsg);
            trayContainers.desktop.emptyMsg.style.display = 'inline';
            trayContainers.desktop.roll.disabled = true;
        } else {
            trayContainers.desktop.emptyMsg.style.display = 'none';
            trayContainers.desktop.roll.disabled = false;
            renderItemsToTray(trayContainers.desktop.list);
        }
    }
}

function renderItemsToTray(container) {
    diceBasket.forEach((item, index) => {
        const badge = document.createElement('span');
        const isMod = item.type === 'mod';
        const colorClass = isMod ? 'bg-orange-100 text-orange-800' : 'bg-indigo-100 text-indigo-800';
        badge.className = `inline-flex items-center px-3 py-1 rounded-full text-xs font-bold ${colorClass} shadow-sm`;
        badge.innerHTML = `<span>${isMod ? (item.value >= 0 ? `+${item.value}` : item.value) : item.value}</span>`;

        const delBtn = document.createElement('button');
        delBtn.innerHTML = '&nbsp;×';
        delBtn.className = 'ml-2 text-sm font-black hover:text-red-600 transition-colors';
        delBtn.onclick = () => {
            diceBasket.splice(index, 1);
            updateDiceTrayUI();
        };
        badge.appendChild(delBtn);
        container.appendChild(badge);
    });
}

function rollDiceBasket() {
    if (!characterClaimed) return alert("Veuillez choisir un nom de personnage.");
    if (diceBasket.length === 0) return;

    const { dice, modifier } = DiceMacros.basketToRoll(diceBasket);
    socket.emit('rollDice', { dice, modifier });
    diceBasket = [];
    updateDiceTrayUI();
}

// --- Macros (préréglages de jets, sauvegardées avec la fiche) ---
const macrosUI = DiceMacros.mount(document.getElementById('macros-section'), {
    getBasket: () => diceBasket,
    onRoll: (macro) => {
        if (!characterClaimed) return alert("Veuillez choisir un nom de personnage.");
        socket.emit('rollDice', { dice: macro.dice, modifier: macro.modifier, label: macro.name });
    },
    onChange: (newMacros) => {
        macros = newMacros;
        sendStatsUpdate();
    }
});

// --- Événements du Panier ---
[trayContainers.mobile.roll, trayContainers.desktop.roll].forEach(btn => {
    if(btn) btn.onclick = rollDiceBasket;
});

[trayContainers.mobile.clear, trayContainers.desktop.clear].forEach(btn => {
    if(btn) btn.onclick = () => { diceBasket = []; updateDiceTrayUI(); };
});

diceButtons.forEach(btn => btn.onclick = () => {
    diceBasket.push({type:'die', value:`d${btn.dataset.dice}`});
    updateDiceTrayUI();
});

modButtons.forEach(btn => btn.onclick = () => {
    diceBasket.push({type:'mod', value:parseInt(btn.dataset.mod, 10)});
    updateDiceTrayUI();
});

// --- Gestion des Stats & Formulaires ---
function updateForm(player) {
    hpCurrentInput.value = player.hp;
    hpMaxInput.value = player.maxHp;
    goldInput.value = player.gold;
    isPublicInput.checked = !!player.isPublic;
    if (document.activeElement !== googleDocInput) {
        googleDocInput.value = player.googleDocId || '';
    }
    refreshImportButton();
    if (player.customStats) {
        customStats = player.customStats;
        renderCustomStats();
    }
    if (player.characteristics) {
        characteristics = player.characteristics;
        renderCharacteristics();
    }
    if (player.macros) {
        macros = player.macros;
        macrosUI.render(macros);
    }
}

function sendStatsNow() {
    // Vérifier si tous les champs sont valides avant d'envoyer
    const areInputsValid = allInputs.every(input => validateInput(input));

    if (characterClaimed && areInputsValid) {
        hasUnsentChanges = false;
        socket.emit('updateStats', {
            hp_current: hpCurrentInput.value,
            hp_max: hpMaxInput.value,
            gold: goldInput.value,
            customStats: customStats,
            characteristics: characteristics,
            macros: macros,
            isPublic: isPublicInput.checked,
            googleDocId: googleDocInput.value
        });
    }
}
const sendStatsDebounced = debounce(sendStatsNow);

function sendStatsUpdate() {
    hasUnsentChanges = true;
    sendStatsDebounced();
}

isPublicInput.onchange = () => {
    if (characterClaimed) sendStatsUpdate();
};

// --- Import des statistiques depuis un Google Doc ---
// Extraction de l'ID depuis un lien de partage complet ou un ID brut collé.
function extractDocId(input) {
    if (typeof input !== 'string') return null;
    const trimmed = input.trim();
    if (!trimmed) return null;
    const urlMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (urlMatch) return urlMatch[1];
    if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) return trimmed;
    return null;
}

function showDocError(message) {
    googleDocError.textContent = message;
    googleDocError.classList.remove('hidden');
}
function clearDocError() {
    googleDocError.textContent = '';
    googleDocError.classList.add('hidden');
}

// Le bouton d'import n'est visible que si un ID de document valide est renseigné.
function refreshImportButton() {
    const value = googleDocInput.value.trim();
    const docId = extractDocId(value);
    btnImportDoc.classList.toggle('hidden', !docId);
    if (value && !docId) {
        showDocError('Lien ou identifiant Google Docs invalide.');
    } else {
        clearDocError();
    }
}

googleDocInput.oninput = refreshImportButton;
googleDocInput.onchange = () => {
    refreshImportButton();
    if (characterClaimed && (extractDocId(googleDocInput.value) || googleDocInput.value.trim() === '')) {
        sendStatsUpdate();
    }
};

let importTimeoutId = null;
function resetImportButton() {
    clearTimeout(importTimeoutId);
    btnImportDoc.disabled = false;
    btnImportDoc.textContent = 'Importer depuis Google Docs';
}

btnImportDoc.onclick = () => {
    if (!characterClaimed) {
        showDocError("Choisissez d'abord un nom de personnage.");
        return;
    }
    const docId = extractDocId(googleDocInput.value);
    if (!docId) {
        showDocError('Lien ou identifiant Google Docs invalide.');
        return;
    }
    clearDocError();
    docImportResult.classList.add('hidden');
    btnImportDoc.disabled = true;
    btnImportDoc.textContent = 'Import en cours…';
    socket.emit('importGoogleDocStats', { docId: googleDocInput.value });
    // Filet de sécurité si le serveur ne répond jamais.
    importTimeoutId = setTimeout(() => {
        resetImportButton();
        renderImportError("Le serveur n'a pas répondu. Réessayez.");
    }, 15000);
};

function renderImportError(message) {
    docImportResult.innerHTML = '';
    docImportResult.classList.remove('hidden', 'border-gray-700');
    docImportResult.classList.add('border-red-500');
    const p = document.createElement('p');
    p.className = 'text-red-400';
    p.textContent = message;
    docImportResult.appendChild(p);
}

function renderImportSummary(changes, warnings) {
    docImportResult.innerHTML = '';
    docImportResult.classList.remove('hidden', 'border-red-500');
    docImportResult.classList.add('border-gray-700');

    const title = document.createElement('p');
    title.className = 'font-bold text-green-400';
    title.textContent = 'Import terminé';
    docImportResult.appendChild(title);

    if (changes.length === 0) {
        const p = document.createElement('p');
        p.className = 'text-gray-400';
        p.textContent = 'Aucune valeur modifiée : la fiche correspond déjà au document.';
        docImportResult.appendChild(p);
    } else {
        const ul = document.createElement('ul');
        ul.className = 'space-y-1';
        changes.forEach(change => {
            const li = document.createElement('li');
            li.className = 'text-gray-200';
            li.textContent = change.note
                ? `${change.label} : ${change.note}`
                : `${change.label} : ${change.before} → ${change.after}`;
            ul.appendChild(li);
        });
        docImportResult.appendChild(ul);
    }

    if (warnings.length > 0) {
        const warnTitle = document.createElement('p');
        warnTitle.className = 'font-semibold text-amber-400 pt-1';
        warnTitle.textContent = 'Avertissements';
        docImportResult.appendChild(warnTitle);
        const ul = document.createElement('ul');
        ul.className = 'space-y-1 list-disc list-inside';
        warnings.forEach(warning => {
            const li = document.createElement('li');
            li.className = 'text-amber-300/90 text-xs';
            li.textContent = warning;
            ul.appendChild(li);
        });
        docImportResult.appendChild(ul);
    }
}

socket.on('googleDocImportResult', (result) => {
    resetImportButton();
    if (!result || !result.ok) {
        renderImportError(result && result.error ? result.error : "L'import a échoué.");
        return;
    }
    if (result.player) updateForm(result.player);
    renderImportSummary(result.changes || [], result.warnings || []);
});

// --- Caractéristiques ---
const DEFAULT_CHARACTERISTICS = ['Force', 'Dextérité', 'Intelligence', 'Sagesse', 'Charisme'];
const characsList = document.getElementById('characs-list');
const addCharacForm = document.getElementById('add-charac-form');
const newCharacName = document.getElementById('new-charac-name');
const newCharacValue = document.getElementById('new-charac-value');
const characError = document.getElementById('charac-error');

// Entier borné saisi dans un champ, ou null si la saisie n'est pas un nombre.
function readBoundedInt(input, min, max) {
    const value = parseInt(input.value, 10);
    return isNaN(value) ? null : Math.min(max, Math.max(min, value));
}

function renderCharacteristics() {
    characsList.innerHTML = characteristics.map((charac, index) => {
        const name = DiceMacros.escapeHtml(charac.name);
        const deleteBtn = DEFAULT_CHARACTERISTICS.includes(charac.name) ? '' :
            `<button data-charac-action="delete" data-index="${index}" class="text-red-400 px-2 py-1 text-xs font-bold active:scale-90" aria-label="Supprimer ${name}" title="Supprimer">✕</button>`;
        return `
        <div class="flex items-center gap-2 bg-gray-800 p-3 rounded-xl border border-gray-700">
            <span class="flex-1 min-w-0 truncate text-sm font-bold text-gray-200" title="${name}">${name}</span>
            ${deleteBtn}
            <input type="number" min="0" max="100" data-index="${index}" value="${charac.value}" aria-label="Valeur de ${name}" class="w-16 bg-gray-700 border border-gray-600 rounded-md py-2 px-1 text-white text-base text-center focus:outline-none focus:ring-2 focus:ring-indigo-500">
            <button data-charac-action="roll" data-index="${index}" class="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-3 px-3 rounded-lg active:scale-95 transition-transform" aria-label="Lancer le dé pour ${name}">Lancer</button>
        </div>`;
    }).join('');
}

characsList.addEventListener('change', (e) => {
    const charac = characteristics[parseInt(e.target.dataset.index, 10)];
    if (!charac) return;
    const value = readBoundedInt(e.target, 0, 100);
    if (value !== null) charac.value = value;
    e.target.value = charac.value;
    if (value !== null) sendStatsUpdate();
});

characsList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-charac-action]');
    if (!btn) return;
    const index = parseInt(btn.dataset.index, 10);
    if (btn.dataset.characAction === 'delete') {
        if (!confirm('Supprimer cette caractéristique ?')) return;
        characteristics.splice(index, 1);
        renderCharacteristics();
        sendStatsUpdate();
        return;
    }
    if (!characterClaimed) return alert("Veuillez choisir un nom de personnage.");
    // Envoi immédiat des valeurs : le jet ne doit pas utiliser une valeur
    // périmée si le joueur vient tout juste de la modifier.
    socket.emit('updateStats', { characteristics });
    socket.emit('rollCharacteristic', characteristics[index].name);
});

function showCharacError(message) {
    characError.textContent = message;
    characError.classList.toggle('hidden', !message);
}

function closeCharacForm() {
    addCharacForm.classList.add('hidden');
    newCharacName.value = '';
    newCharacValue.value = '';
    showCharacError('');
}

document.getElementById('btn-add-charac').onclick = () => {
    if (!characterClaimed) return alert("Veuillez choisir un nom de personnage.");
    addCharacForm.classList.remove('hidden');
    newCharacName.focus();
};
document.getElementById('btn-cancel-charac').onclick = closeCharacForm;
document.getElementById('btn-confirm-charac').onclick = () => {
    const name = newCharacName.value.trim();
    const value = readBoundedInt(newCharacValue, 0, 100);
    if (!name || value === null) return showCharacError('Indiquez un nom et une valeur entre 0 et 100.');
    if (characteristics.some(c => c.name.toLowerCase() === name.toLowerCase())) {
        return showCharacError('Cette caractéristique existe déjà.');
    }
    if (characteristics.length >= 30) return showCharacError('Maximum 30 caractéristiques.');
    characteristics.push({ name, value });
    renderCharacteristics();
    sendStatsUpdate();
    closeCharacForm();
};

function renderCustomStats() {
    customStatsList.innerHTML = '';
    customStats.forEach((stat, index) => {
        const percentage = Math.min(100, Math.max(0, (stat.current / stat.max) * 100));
        const div = document.createElement('div');
        div.className = 'custom-stat-card bg-gray-800 p-4 rounded-xl border border-gray-700 shadow-sm transition-all hover:border-indigo-500';
        div.dataset.index = index;
        div.innerHTML = `
            <div class="flex justify-between items-center mb-3">
                <div class="flex items-center gap-2">
                    <button class="stat-drag-handle text-gray-500 hover:text-gray-300 p-1 -ml-1 active:cursor-grabbing" aria-label="Glisser pour réordonner" title="Glisser pour réordonner">
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                            <path d="M7 4a1.25 1.25 0 11-2.5 0A1.25 1.25 0 017 4zM7 10a1.25 1.25 0 11-2.5 0A1.25 1.25 0 017 10zM7 16a1.25 1.25 0 11-2.5 0A1.25 1.25 0 017 16zM15.5 4a1.25 1.25 0 11-2.5 0 1.25 1.25 0 012.5 0zM15.5 10a1.25 1.25 0 11-2.5 0 1.25 1.25 0 012.5 0zM15.5 16a1.25 1.25 0 11-2.5 0 1.25 1.25 0 012.5 0z" />
                        </svg>
                    </button>
                    <input type="color" value="${stat.color || '#4F46E5'}" onchange="updateStatColor(${index}, this.value)">
                    <span class="text-sm font-bold text-gray-200">${stat.name}</span>
                </div>
                <button class="text-red-400 p-2 active:scale-90" onclick="deleteStat(${index})">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                        <path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd" />
                    </svg>
                </button>
            </div>
            <div class="relative w-full h-6 bg-gray-900 rounded-full overflow-hidden border border-gray-600 mb-4 shadow-inner">
                <div class="stat-bar absolute top-0 left-0 h-full transition-all duration-500 ease-out" style="width: ${percentage}%; background-color: ${stat.color || '#4F46E5'}"></div>
                <div class="stat-text absolute inset-0 flex items-center justify-center text-xs font-black text-white drop-shadow-md z-10">
                    ${stat.current} / ${stat.max}
                </div>
            </div>
            <div class="flex justify-center items-center gap-2">
                <button class="bg-gray-700 w-12 h-12 flex items-center justify-center rounded-xl text-lg font-black active:bg-gray-600 shadow-md" onclick="changeStat(${index}, -1)">-</button>
                <input type="number" min="0" value="${stat.current}" onchange="setStatField(${index}, 'current', this)" aria-label="Valeur actuelle" class="w-20 h-12 bg-gray-700 border border-gray-600 rounded-md text-white text-base text-center focus:outline-none focus:ring-2 focus:ring-indigo-500">
                <span class="text-gray-400 font-bold">/</span>
                <input type="number" min="1" value="${stat.max}" onchange="setStatField(${index}, 'max', this)" aria-label="Valeur max" class="w-20 h-12 bg-gray-700 border border-gray-600 rounded-md text-white text-base text-center focus:outline-none focus:ring-2 focus:ring-indigo-500">
                <button class="bg-gray-700 w-12 h-12 flex items-center justify-center rounded-xl text-lg font-black active:bg-gray-600 shadow-md" onclick="changeStat(${index}, 1)">+</button>
            </div>
        `;
        customStatsList.appendChild(div);
    });
    setupStatDragHandles();
}

// --- Réordonnancement des stats perso par glisser-déposer ---
// Fonctionne à la souris et au tactile (Pointer Events). L'ordre du tableau
// customStats est envoyé au serveur, l'overlay se met donc à jour tout seul.
let statDrag = null;

function setupStatDragHandles() {
    customStatsList.querySelectorAll('.stat-drag-handle').forEach(handle => {
        handle.addEventListener('pointerdown', onStatDragStart);
    });
}

function onStatDragStart(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const card = e.target.closest('.custom-stat-card');
    if (!card) return;
    e.preventDefault();

    statDrag = { card };
    card.classList.add('opacity-40', 'ring-2', 'ring-indigo-500');

    document.addEventListener('pointermove', onStatDragMove);
    document.addEventListener('pointerup', onStatDragEnd, { once: true });
    document.addEventListener('pointercancel', onStatDragEnd, { once: true });
}

function onStatDragMove(e) {
    if (!statDrag) return;
    const others = [...customStatsList.querySelectorAll('.custom-stat-card')]
        .filter(el => el !== statDrag.card);
    const before = others.find(el => {
        const r = el.getBoundingClientRect();
        return e.clientY < r.top + r.height / 2;
    });
    if (before) {
        customStatsList.insertBefore(statDrag.card, before);
    } else {
        customStatsList.appendChild(statDrag.card);
    }
}

function onStatDragEnd() {
    if (!statDrag) return;
    document.removeEventListener('pointermove', onStatDragMove);
    statDrag.card.classList.remove('opacity-40', 'ring-2', 'ring-indigo-500');

    const newOrder = [...customStatsList.querySelectorAll('.custom-stat-card')]
        .map(el => customStats[parseInt(el.dataset.index, 10)])
        .filter(Boolean);
    statDrag = null;

    const changed = newOrder.some((s, i) => s !== customStats[i]);
    customStats = newOrder;
    renderCustomStats();
    if (changed) sendStatsUpdate();
}

window.updateStatColor = (idx, color) => {
    customStats[idx].color = color;
    renderCustomStats();
    sendStatsUpdate();
};

window.changeStat = (idx, delta) => {
    const newVal = customStats[idx].current + delta;
    if (newVal >= 0 && newVal <= customStats[idx].max) {
        customStats[idx].current = newVal;
        renderCustomStats();
        sendStatsUpdate();
    }
};

// Saisie directe de la valeur actuelle ou du max. La carte est mise à jour sur
// place : la regénérer ferait perdre le clic ou le focus qui a validé le champ.
window.setStatField = (idx, field, input) => {
    const stat = customStats[idx];
    const value = field === 'max' ? readBoundedInt(input, 1, Infinity) : readBoundedInt(input, 0, stat.max);
    if (value !== null) {
        stat[field] = value;
        stat.current = Math.min(stat.current, stat.max);
    }
    const card = input.closest('.custom-stat-card');
    const [currentInput, maxInput] = card.querySelectorAll('input[type="number"]');
    currentInput.value = stat.current;
    maxInput.value = stat.max;
    card.querySelector('.stat-bar').style.width = `${(stat.current / stat.max) * 100}%`;
    card.querySelector('.stat-text').textContent = `${stat.current} / ${stat.max}`;
    if (value !== null) sendStatsUpdate();
};

window.deleteStat = (idx) => {
    if(confirm("Supprimer cette statistique ?")) {
        customStats.splice(idx, 1);
        renderCustomStats();
        sendStatsUpdate();
    }
};

btnAddStat.onclick = () => { addStatForm.classList.remove('hidden'); newStatName.focus(); };
btnCancelStat.onclick = () => { addStatForm.classList.add('hidden'); newStatName.value = ''; newStatMax.value = ''; };
btnConfirmStat.onclick = () => {
    const name = newStatName.value.trim();
    const maxVal = parseInt(newStatMax.value.trim(), 10);
    const color = newStatColor.value;
    if (name && !isNaN(maxVal) && maxVal > 0) {
        customStats.push({ name, current: maxVal, max: maxVal, color: color });
        renderCustomStats(); sendStatsUpdate();
        newStatName.value = ''; newStatMax.value = ''; addStatForm.classList.add('hidden');
    }
};

// --- Initialisation & Socket ---
nameInput.onchange = () => {
    const characterName = nameInput.value.trim();
    if (characterName) {
        claimRetries = 0; // choix manuel : une erreur doit s'afficher tout de suite
        socket.emit('claimCharacter', characterName);
        localStorage.setItem('jdr_playerName', characterName);
    }
};

allInputs.forEach(input => {
    input.oninput = () => {
        validateInput(input);
        sendStatsUpdate();
    };
});

socket.on('claimSuccess', (player) => {
    characterClaimed = true;
    claimRetries = 0;
    const sameCharacter = claimedPlayerId === player.id;
    claimedPlayerId = player.id;
    nameInput.disabled = true;
    nameInput.classList.add('bg-gray-600');
    if (sameCharacter && hasUnsentChanges) {
        // Modifications faites pendant une coupure : on les envoie au lieu de
        // les remplacer par l'ancienne version du serveur.
        sendStatsUpdate();
        return;
    }
    hasUnsentChanges = false;
    updateForm(player);
});

socket.on('claimError', (msg) => {
    characterClaimed = false;
    // Après une coupure réseau, le serveur peut croire un moment que l'ancienne
    // connexion contrôle encore le personnage : on réessaie avant d'abandonner.
    if (claimRetries > 0) {
        claimRetries--;
        setTimeout(claimSavedCharacter, 5000);
        return;
    }
    alert(msg);
    nameInput.value = '';
});

socket.on('gameStateUpdate', (gameState) => {
    // Ne pas écraser une saisie en cours avec l'ancien état du serveur.
    if (!characterClaimed || hasUnsentChanges) return;
    const myPlayer = gameState.players.find(p => p.name === nameInput.value);
    if (myPlayer) {
        if (hpCurrentInput.value != myPlayer.hp) {
            hpCurrentInput.value = myPlayer.hp;
            validateInput(hpCurrentInput);
        }
        if (hpMaxInput.value != myPlayer.maxHp) {
            hpMaxInput.value = myPlayer.maxHp;
            validateInput(hpMaxInput);
        }
        if (goldInput.value != myPlayer.gold) {
            goldInput.value = myPlayer.gold;
            validateInput(goldInput);
        }
        if (JSON.stringify(myPlayer.customStats) !== JSON.stringify(customStats)) {
             customStats = myPlayer.customStats || [];
             renderCustomStats();
        }
        if (document.activeElement !== isPublicInput && isPublicInput.checked !== !!myPlayer.isPublic) {
             isPublicInput.checked = !!myPlayer.isPublic;
        }
        if ('googleDocId' in myPlayer && document.activeElement !== googleDocInput
            && (myPlayer.googleDocId || '') !== googleDocInput.value.trim()) {
             googleDocInput.value = myPlayer.googleDocId || '';
             refreshImportButton();
        }
    }
});

socket.on('diceRolled', (data) => {
    const li = document.createElement('li');
    li.className = 'bg-gray-800 p-3 rounded-lg border border-gray-700 text-xs mb-2 transition-all hover:border-indigo-500';
    const groups = {};
    data.results.forEach(r => { if (!groups[r.type]) groups[r.type] = []; groups[r.type].push(r.value); });
    let details = Object.keys(groups).map(type => `${groups[type].length}${type} [${groups[type].join(', ')}]`).join(' + ');
    if (data.modifier !== 0) details += (data.modifier > 0 ? ` + ${data.modifier}` : ` - ${Math.abs(data.modifier)}`);
    li.innerHTML = `
        <div class="flex justify-between items-center">
            <span class="font-bold text-indigo-400 truncate mr-2" style="max-width: 80px;">${data.player}</span>
            ${data.critical ? '<span class="text-[10px] font-black bg-yellow-500 text-black px-1 rounded mr-2">CRITIQUE</span>' : ''}
            <span class="text-gray-400 italic flex-1 truncate text-right mr-3" title="${details}">${data.label ? `${DiceMacros.escapeHtml(data.label)} · ` : ''}${details}</span>
            <span class="font-black text-yellow-400 text-sm">Total: ${data.total}</span>
            ${DiceMacros.outcomeHtml(data)}
        </div>
    `;
    diceLog.prepend(li);
    if (diceLog.children.length > 50) diceLog.lastElementChild.remove();
});

socket.on('kicked', () => {
    alert("Expulsé par le MJ.");
    localStorage.removeItem('jdr_playerName');
    window.location.reload();
});

// Cookie de connexion expiré / invalide en cours de session : retour au login.
socket.on('authRequired', () => {
    window.location.href = '/login?next=' + encodeURIComponent(window.location.pathname);
});

socket.on('disconnect', () => { characterClaimed = false; nameInput.disabled = false; nameInput.classList.remove('bg-gray-600'); });

// Reprise automatique du personnage, au chargement comme après une coupure :
// sans cela, les modifications faites après une reconnexion seraient perdues.
let claimRetries = 0;
let claimedPlayerId = null;
function claimSavedCharacter() {
    const savedName = localStorage.getItem('jdr_playerName');
    if (savedName && socket.connected && !characterClaimed) {
        nameInput.value = savedName;
        socket.emit('claimCharacter', savedName);
    }
}
socket.on('connect', () => {
    // Reconnexion : ~1 min d'essais, le temps que l'ancienne connexion expire.
    claimRetries = claimedPlayerId === null ? 0 : 12;
    claimSavedCharacter();
});

// Le navigateur peut garder la page quittée en veille, connexion comprise : le
// personnage resterait « déjà contrôlé » au retour du joueur. On la libère donc.
window.addEventListener('pagehide', () => {
    if (hasUnsentChanges) sendStatsNow();
    socket.disconnect();
});
window.addEventListener('pageshow', (e) => { if (e.persisted) socket.connect(); });

updateDiceTrayUI();
