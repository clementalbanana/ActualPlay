const socket = io(window.location.origin);

const playerContainer = document.getElementById('player-container');
const diceRollDisplay = document.getElementById('dice-roll-display');
const projectedImage = document.getElementById('projected-image');

const bossList = document.getElementById('boss-list');

// Barres de stats personnalisées (joueurs et boss)
function renderCustomStats(customStats) {
    if (!customStats || customStats.length === 0) return '';
    return customStats.map(stat => {
        // Calcul du pourcentage, sécurisé entre 0 et 100
        const statPercentage = Math.min(100, Math.max(0, (stat.current / stat.max) * 100));
        const statColor = stat.color || '#4B0082'; // Indigo par défaut si non défini

        return `
        <div class="custom-stat-container">
            <div class="custom-stat-label">${stat.name}</div>
            <div class="custom-stat-bar-bg">
                <div class="custom-stat-bar-fill" style="width: ${statPercentage}%; background-color: ${statColor};"></div>
                <span class="custom-stat-text">${stat.current} / ${stat.max}</span>
            </div>
        </div>
        `;
    }).join('');
}

// --- Gestion des Joueurs ---

function createPlayerCard(player) {
    const card = document.createElement('div');
    card.className = 'player-card';
    card.id = `player-${player.id}`;
    
    // Le contenu sera rempli par updatePlayerCard
    return card;
}

// Jusqu'à 3 fiches : affichage horizontal occupant toute la largeur.
// À partir de 4 fiches : affichage classique en colonne (de bas en haut).
function updatePlayerLayout() {
    const cardCount = playerContainer.children.length;
    playerContainer.classList.toggle('layout-row', cardCount <= 3);
}

function updatePlayerCard(player) {
    let card = document.getElementById(`player-${player.id}`);
    if (!card) {
        card = createPlayerCard(player);
        playerContainer.appendChild(card);
    }

    const hpPercentage = (player.hp / player.maxHp) * 100;

    card.innerHTML = `
        <h3>${player.name}</h3>
        <div class="hp-bar-container">
            <div class="hp-bar" style="width: ${hpPercentage}%;"></div>
            <span class="hp-text">${player.hp} / ${player.maxHp}</span>
        </div>
        
        <div class="player-stats-row">
            <span class="stat">Or: <span class="stat-value gold-value">${player.gold}</span></span>
        </div>

        <div class="custom-stats-section">
            ${renderCustomStats(player.customStats)}
        </div>
    `;
}


// --- Gestion du Boss ---

// Une carte par boss visible, mise à jour en place pour garder les transitions.
function updateBosses(bosses) {
    const visibleBosses = bosses.filter(b => b.visible);

    visibleBosses.forEach(boss => {
        let card = document.getElementById(`boss-${boss.id}`);
        if (!card) {
            card = document.createElement('div');
            card.className = 'boss-card';
            card.id = `boss-${boss.id}`;
            card.innerHTML = `
                <div class="boss-header"><h2 class="boss-name"></h2></div>
                <div class="boss-hp-frame">
                    <div class="boss-hp-bar"></div>
                    <span class="boss-hp-text"></span>
                </div>
                <div class="custom-stats-section"></div>
            `;
            bossList.appendChild(card);
        }

        card.querySelector('.boss-name').innerText = boss.name;
        const hpPercentage = boss.maxHp > 0 ? Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100)) : 0;
        card.querySelector('.boss-hp-bar').style.width = `${hpPercentage}%`;
        card.querySelector('.boss-hp-text').innerText = `${boss.hp} / ${boss.maxHp}`;
        card.querySelector('.custom-stats-section').innerHTML = renderCustomStats(boss.customStats);
        card.classList.toggle('boss-dead', boss.hp <= 0);
    });

    const visibleIds = visibleBosses.map(b => `boss-${b.id}`);
    Array.from(bossList.children).forEach(card => {
        if (!visibleIds.includes(card.id)) card.remove();
    });
}


// --- Gestion des Lancers de Dés (2D) ---

function showDiceResult(data) {
    // Création de la notification complète
    const notification = document.createElement('div');
    notification.className = 'dice-notification';
    
    // Construction du contenu HTML
    let detailsHtml = '';
    if (data.results && data.results.length > 0) {
        // Grouper les résultats par type de dé
        const groups = {};
        data.results.forEach(r => {
            if (!groups[r.type]) groups[r.type] = [];
            groups[r.type].push(r.value);
        });

        // Construire la chaîne HTML des détails
        detailsHtml = Object.keys(groups).map(type => {
            const values = groups[type].join(', ');
            return `<span class="dice-group ${type}">[${values}]</span>`;
        }).join(' + ');

        if (data.modifier && data.modifier !== 0) {
            detailsHtml += ` <span class="dice-modifier">${data.modifier > 0 ? '+' : ''}${data.modifier}</span>`;
        }
    }

    if (data.critical) notification.classList.add('critical');
    const label = data.label ? `<div class="dice-label">${escapeHtml(data.label)}</div>` : '';
    const critBanner = data.critical ? '<div class="crit-banner">CRITIQUE !</div>' : '';

    notification.innerHTML = `
        <div class="player-name">${data.player}</div>
        ${label}
        ${critBanner}
        <div class="dice-total-score">${data.total}</div>
        <div class="dice-details">${detailsHtml}</div>
    `;

    // Ajout au conteneur
    diceRollDisplay.appendChild(notification);

    if (data.critical) playCriticalEffect();

    // Suppression automatique après 5 secondes
    setTimeout(() => {
        notification.remove();
    }, 5000);
}


// --- Effet critique (d100 <= 5) : flash, explosion de particules et secousse d'écran ---
function playCriticalEffect() {
    const burst = document.createElement('div');
    burst.className = 'crit-burst';
    burst.innerHTML = '<div class="crit-flash"></div><div class="crit-ring"></div>';

    const PARTICLES = 36;
    for (let i = 0; i < PARTICLES; i++) {
        const p = document.createElement('span');
        p.className = 'crit-particle';
        const angle = (i / PARTICLES) * Math.PI * 2 + Math.random() * 0.3;
        const distance = 220 + Math.random() * 260;
        p.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
        p.style.setProperty('--dy', `${Math.sin(angle) * distance}px`);
        p.style.setProperty('--size', `${6 + Math.random() * 10}px`);
        p.style.animationDelay = `${Math.random() * 0.15}s`;
        burst.appendChild(p);
    }
    document.body.appendChild(burst);
    setTimeout(() => burst.remove(), 2000);

    // Relance l'animation même si un autre critique vient juste de tomber
    document.body.classList.remove('screen-shake');
    void document.body.offsetWidth;
    document.body.classList.add('screen-shake');
    setTimeout(() => document.body.classList.remove('screen-shake'), 800);
}

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}


// --- Gestion des Images ---

function showImage(imageUrl) {
    if (imageUrl) {
        projectedImage.src = imageUrl;
        projectedImage.classList.add('visible');
    } else {
        projectedImage.classList.remove('visible');
    }
}

function hideImage() {
    projectedImage.classList.remove('visible');
    setTimeout(() => {
        if (!projectedImage.classList.contains('visible')) {
            projectedImage.src = "";
        }
    }, 700);
}


// --- Écouteurs Socket.io ---

socket.on('gameStateUpdate', (gameState) => {
    // Mettre à jour les joueurs
    gameState.players.forEach(player => {
        updatePlayerCard(player);
    });

    // Supprimer les joueurs qui ne sont plus dans le gameState
    const currentPlayerIds = gameState.players.map(p => `player-${p.id}`);
    Array.from(playerContainer.children).forEach(card => {
        if (!currentPlayerIds.includes(card.id)) {
            card.remove();
        }
    });

    updatePlayerLayout();

    updateBosses(gameState.bosses || []);
});

socket.on('diceRolled', (data) => {
    showDiceResult(data);
});

socket.on('showImage', (imageUrl) => {
    showImage(imageUrl);
});

socket.on('hideImage', () => {
    hideImage();
});

socket.on('diceCleared', () => {
    diceRollDisplay.innerHTML = '';
});

socket.on('imageDisplayed', (imageUrl) => {
    showImage(imageUrl);
});

socket.on('imageHidden', () => {
    hideImage();
});
