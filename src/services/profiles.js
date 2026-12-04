import { Training } from '../domain/training.js';
import { ExerciseLibrary } from '../domain/exercises.js';

export const DEVICE_KEY = 'ironvale-device-v2';
export const LEGACY_KEY = 'passo-personal-v1';
const clone = value => JSON.parse(JSON.stringify(value));
const id = prefix => prefix + '_' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
export const profileKey = profileId => 'ironvale:profile:' + profileId;

/** Local identities are device scoped. A corrupt original is never silently overwritten. */
export function createProfileStore(storage) {
  let metadata = null, metadataError = null, storageIssue = null, metadataSaved = true;
  const persistedProfiles = new Map();
  const protectedKeys = new Set(), memory = new Map();
  function readJSON(key) {
    const raw = storage.getItem(key);
    if (raw === null) return null;
    try { return JSON.parse(raw); }
    catch { protectedKeys.add(key); throw new Error('Archivio locale non leggibile. Esporta la copia originale prima di ripristinare.'); }
  }
  function validClub(club) {
    return club && typeof club.id === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(club.id) && typeof club.name === 'string' && Array.isArray(club.profiles) && club.profiles.length === 4 &&
      club.profiles.every(p => p && typeof p.id === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(p.id) && typeof p.name === 'string' && p.name.length <= 80 && ['iron','wolf','eagle','bull'].includes(p.avatar) && Number.isInteger(p.slot) && p.slot >= 1 && p.slot <= 4) && new Set(club.profiles.map(p => p.id)).size === 4 && new Set(club.profiles.map(p => p.slot)).size === 4;
  }
  function initialize() {
    if (metadata) return clone(metadata);
    try {
      metadata = readJSON(DEVICE_KEY);
      if (metadata && (metadata.version !== 2 || !validClub(metadata.localClub) || metadata.localClub.id !== 'local' || (metadata.club !== null && !validClub(metadata.club)) || (metadata.selectedProfileId !== null && !(metadata.club || metadata.localClub).profiles.some(p => p.id === metadata.selectedProfileId)))) {
        protectedKeys.add(DEVICE_KEY); throw new Error('Configurazione dei profili non valida: la copia originale è conservata.');
      }
    } catch (error) { metadataError = error.message; metadata = null; }
    if (metadata?.legacyImportedInto) {
      try {
        if (storage.getItem(profileKey(metadata.legacyImportedInto)) === null) {
          const original = readJSON(LEGACY_KEY);
          if (original && !Training.validateState(original).length) write(metadata.legacyImportedInto, Training.migrateState(original));
        }
      } catch (error) { metadataError ||= error.message; }
    }
    if (!metadata) {
      const avatars = ['iron', 'wolf', 'eagle', 'bull'];
      metadata = { version: 2, localClub: { id: 'local', name: 'Il tuo gruppo', profiles: avatars.map((avatar, index) => ({ id: id('local'), name: 'Profilo ' + (index + 1), avatar, slot: index + 1 })) }, club: null, selectedProfileId: null };
      try {
        const old = readJSON(LEGACY_KEY);
        if (old && Training.validateState(old).length) { protectedKeys.add(LEGACY_KEY); throw new Error('Il vecchio archivio non è valido: la copia originale è conservata.'); }
        if (old) {
          const migrated = Training.migrateState(old), first = metadata.localClub.profiles[0];
          first.name = migrated.profile.name || 'Il mio profilo';
          write(first.id, migrated);
          metadata.legacyImportedInto = first.id;
          // Keep the original key byte-for-byte, also when the new write fails.
        }
      } catch (error) { metadataError ||= error.message; }
      persistMetadata();
    }
    return clone(metadata);
  }
  function persistMetadata() {
    if (protectedKeys.has(DEVICE_KEY)) { metadataSaved = false; return false; }
    try { storage.setItem(DEVICE_KEY, JSON.stringify(metadata)); metadataSaved = true; return true; }
    catch { metadataSaved = false; storageIssue = 'Il telefono non riesce a salvare la scelta del profilo. Esporta i dati prima di chiudere.'; return false; }
  }
  function currentClub() { initialize(); return clone(metadata.club || metadata.localClub); }
  function select(profileId) {
    initialize();
    if (!currentClub().profiles.some(p => p.id === profileId)) throw new Error('Profilo non presente in questo gruppo.');
    metadata.selectedProfileId = profileId; return persistMetadata();
  }
  function setClub(club) {
    initialize();
    if (!validClub(club)) throw new Error('Gruppo ricevuto non valido.');
    metadata.club = clone(club);
    if (!club.profiles.some(p => p.id === metadata.selectedProfileId)) metadata.selectedProfileId = null;
    return persistMetadata();
  }
  function useLocal() { initialize(); metadata.club = null; metadata.selectedProfileId = null; return persistMetadata(); }
  function read(profileId) {
    const key = profileKey(profileId);
    if (memory.has(key)) return clone(memory.get(key));
    const source = readJSON(key);
    if (source === null) return null;
    const errors = Training.validateState(source);
    if (errors.length) { protectedKeys.add(key); throw new Error('Archivio del profilo non valido: la copia originale è conservata.'); }
    try { const result = Training.migrateState(source); memory.set(key, clone(result)); persistedProfiles.set(profileId, true); return result; }
    catch (error) { protectedKeys.add(key); throw error; }
  }
  function write(profileId, state) {
    const key = profileKey(profileId), errors = Training.validateState(state);
    if (errors.length || protectedKeys.has(key)) return false;
    if (!memory.has(key)) {
      try { const previous = readJSON(key); if (previous) { try { Training.migrateState(previous); } catch { protectedKeys.add(key); return false; } } }
      catch { return false; }
    }
    memory.set(key, clone(state));
    try { storage.setItem(key, JSON.stringify(state)); persistedProfiles.set(profileId, true); return true; }
    catch { persistedProfiles.set(profileId, false); storageIssue = 'Il salvataggio sul telefono non è riuscito. Esporta i dati prima di chiudere.'; return false; }
  }
  function rename(profileId, name, avatar) {
    initialize(); const club = metadata.club || metadata.localClub, profile = club.profiles.find(p => p.id === profileId);
    if (!profile) throw new Error('Profilo non trovato.');
    profile.name = String(name).trim().slice(0, 60) || 'Atleta';
    if (['iron', 'wolf', 'eagle', 'bull'].includes(avatar)) profile.avatar = avatar;
    return persistMetadata();
  }
  return { initialize, currentClub, select, setClub, useLocal, read, write, rename,
    getMetadata: () => { initialize(); return clone(metadata); },
    getIssue: () => metadataError || storageIssue,
    isPersisted: profileId => metadataSaved && persistedProfiles.get(profileId) !== false && !protectedKeys.has(profileKey(profileId)),
    rawLegacy: () => storage.getItem(LEGACY_KEY),
    rawMetadata: () => storage.getItem(DEVICE_KEY),
    raw: profileId => storage.getItem(profileKey(profileId)) };
}

/** A shared plan contains targets only. No session, body log, account or effort data crosses. */
export function copyPlanToProfile(targetState, sourcePlan) {
  let target = Training.migrateState(targetState), plan = clone(sourcePlan);
  plan = { id: id('plan'), revision: 1, name: String(sourcePlan.name).slice(0, 187) + ' · condivisa', days: clone(sourcePlan.days) };
  for (let dayIndex = 0; dayIndex < plan.days.length; dayIndex += 1) {
    const sourceDay = plan.days[dayIndex];
    const day = { id: id('day'), name: sourceDay.name, exercises: sourceDay.exercises };
    plan.days[dayIndex] = day;
    for (let i = 0; i < day.exercises.length; i += 1) {
      const source = day.exercises[i];
      const allowed = ['key', 'name', 'variant', 'sets', 'min', 'max', 'load', 'mode', 'unit', 'step', 'rir', 'rest', 'note', 'targetRPE', 'catalogId', 'primaryMuscles', 'secondaryMuscles', 'pattern', 'difficulty', 'equipment', 'instructions', 'alternatives', 'perSide', 'goal', 'effectiveGoal'];
      const exercise = { id: id('ex') };
      for (const key of allowed) if (Object.hasOwn(source, key)) exercise[key] = clone(source[key]);
      const existing = ExerciseLibrary.findEntry(target, exercise);
      if (!existing) target = ExerciseLibrary.upsertExercise(target, { ...exercise, id: id('exercise') });
      day.exercises[i] = exercise;
    }
  }
  target.plans.push(plan);
  const errors = Training.validateState(target);
  if (errors.length) throw new Error(errors[0]);
  return { state: target, plan };
}
