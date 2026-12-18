// Sauvegarde locale tolérante : navigation privée, quota plein ou stockage
// désactivé ne doivent jamais casser le jeu.
const KEY = 'age-of-network';

export function loadSave() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

export function updateSave(patch) {
  const data = { ...loadSave(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // ignoré : le jeu fonctionne sans sauvegarde
  }
  return data;
}
