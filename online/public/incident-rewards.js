(() => {
  'use strict';
  const key = 'ss_incident_loot_v1';
  const items = Object.freeze({
    sentry: Object.freeze({ name: '파수꾼 인장', color: '#ffca75' }),
    sentinel: Object.freeze({ name: '푸른 성채 인장', color: '#90e8ff' }),
  });
  const valid = id => Object.hasOwn(items, id);
  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      const owned = Array.isArray(saved?.owned) ? [...new Set(saved.owned.filter(valid))] : [];
      return { owned, equipped: owned.includes(saved?.equipped) ? saved.equipped : null };
    } catch {
      return { owned: [], equipped: null };
    }
  }
  function write(state) {
    try {
      localStorage.setItem(key, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }
  function unlock(id) {
    if (!valid(id)) return false;
    const state = read();
    if (state.owned.includes(id)) return true;
    state.owned.push(id);
    return write(state);
  }
  function equip(id) {
    const state = read();
    if (id !== null && !state.owned.includes(id)) return false;
    state.equipped = id;
    return write(state);
  }
  window.IncidentRewards = Object.freeze({ items, read, unlock, equip });
})();
