// --- Macros de dés (préréglages), partagées par l'interface Joueur et MJ ---
// Une macro = { name, dice: [{ type: 'd20', qty: 1 }], modifier }.
// Elle se crée à partir du panier de dés courant et se lance en un clic.
const DiceMacros = (() => {
    function escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // Panier [{ type: 'die', value: 'd20' }, { type: 'mod', value: 4 }] -> { dice, modifier }
    function basketToRoll(basket) {
        const diceCounts = {};
        let modifier = 0;
        basket.forEach(item => {
            if (item.type === 'die') diceCounts[item.value] = (diceCounts[item.value] || 0) + 1;
            else modifier += item.value;
        });
        const dice = Object.keys(diceCounts).map(type => ({ type, qty: diceCounts[type] }));
        return { dice, modifier };
    }

    // { dice, modifier } -> "1d20 + 1d8 + 4"
    function formatRoll({ dice, modifier }) {
        let text = dice.map(d => `${d.qty}${d.type}`).join(' + ');
        if (modifier) text += text ? ` ${modifier > 0 ? '+' : '-'} ${Math.abs(modifier)}` : String(modifier);
        return text;
    }

    // Construit la section dans `root`. Retourne { render(macros) } pour
    // afficher la liste à jour reçue du serveur.
    //  - getBasket() : panier courant (pour "Enregistrer le panier")
    //  - onRoll(macro) : lancer la macro
    //  - onChange(macros) : liste modifiée (ajout / suppression) à sauvegarder
    function mount(root, { getBasket, onRoll, onChange }) {
        let macros = [];

        root.innerHTML = `
            <div data-role="macro-list" class="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3"></div>
            <p data-role="macro-empty" class="text-gray-600 italic text-xs mb-3">Aucune macro. Remplissez le panier puis enregistrez-le ici.</p>
            <div class="flex gap-2">
                <input type="text" data-role="macro-name" maxlength="40" placeholder="Nom (ex: Attaque Épée)" class="flex-1 min-w-0 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:ring-2 focus:ring-indigo-500">
                <button data-role="macro-save" class="bg-green-600 hover:bg-green-700 text-white text-xs font-bold px-3 rounded-lg active:scale-95 transition-all disabled:opacity-50" title="Enregistrer le contenu du panier comme macro">Enregistrer le panier</button>
            </div>
        `;

        const list = root.querySelector('[data-role="macro-list"]');
        const empty = root.querySelector('[data-role="macro-empty"]');
        const nameInput = root.querySelector('[data-role="macro-name"]');
        const saveBtn = root.querySelector('[data-role="macro-save"]');

        function render(newMacros) {
            if (newMacros) macros = newMacros;
            empty.classList.toggle('hidden', macros.length > 0);
            list.innerHTML = macros.map((macro, index) => `
                <div class="flex items-stretch bg-gray-800 border border-gray-700 rounded-xl overflow-hidden hover:border-indigo-500 transition-colors">
                    <button data-macro-action="roll" data-index="${index}" class="flex-1 min-w-0 text-left px-3 py-2 active:bg-gray-700">
                        <div class="text-sm font-bold text-white truncate">${escapeHtml(macro.name)}</div>
                        <div class="text-[10px] text-gray-400 truncate">${escapeHtml(formatRoll(macro))}</div>
                    </button>
                    <button data-macro-action="delete" data-index="${index}" class="px-3 text-red-400 hover:text-red-300 text-xs font-bold active:scale-90" title="Supprimer cette macro">✕</button>
                </div>
            `).join('');
        }

        list.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-macro-action]');
            if (!btn) return;
            const macro = macros[parseInt(btn.dataset.index, 10)];
            if (btn.dataset.macroAction === 'roll') {
                onRoll(macro);
            } else if (confirm(`Supprimer la macro « ${macro.name} » ?`)) {
                macros = macros.filter(m => m !== macro);
                render();
                onChange(macros);
            }
        });

        saveBtn.addEventListener('click', () => {
            const name = nameInput.value.trim();
            const roll = basketToRoll(getBasket());
            if (roll.dice.length === 0 && roll.modifier === 0) {
                alert('Le panier est vide : ajoutez des dés et modificateurs avant d\'enregistrer.');
                return;
            }
            if (!name) {
                nameInput.focus();
                return;
            }
            macros = [...macros, { name, ...roll }];
            nameInput.value = '';
            render();
            onChange(macros);
        });

        render([]);
        return { render };
    }

    // Verdict d'un jet de caractéristique, vide pour les autres jets.
    function outcomeHtml(roll) {
        if (typeof roll.success !== 'boolean') return '';
        return roll.success
            ? '<span class="ml-2 text-xs font-black text-green-400">Réussi</span>'
            : '<span class="ml-2 text-xs font-black text-red-400">Raté</span>';
    }

    return { basketToRoll, formatRoll, mount, escapeHtml, outcomeHtml };
})();
