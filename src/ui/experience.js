import { Training } from '../domain/training.js';
import { Analytics } from '../domain/analytics.js';
import { ExerciseLibrary } from '../domain/exercises.js';
import { CATALOG, MUSCLES, EQUIPMENT, GOALS, getCatalogExercise, toOccurrence, prescription } from '../domain/catalog.js';
import { Generator } from '../domain/generator.js';
import { escapeHtml as esc, numberText as fmt, durationText, avatarSvg, lineChart, muscleMap } from './primitives.js';

/** Complete product views composed around the existing plan editor and immutable archive. */
export function createExperience(ctx) {
  const $ = id => document.getElementById(id), state = () => ctx.getState(), now = () => new Date().toISOString();
  const copy = value => JSON.parse(JSON.stringify(value));
  const uid = prefix => prefix + '_' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  const date = value => new Date(value).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Berlin' });
  const options = (values, selected) => values.map(item => `<option value="${esc(item.id)}"${String(selected) === String(item.id) ? ' selected' : ''}>${esc(item.label)}</option>`).join('');
  const field = (label, id, value = '', type = 'text', attrs = '') => `<label class="field">${esc(label)}<input id="${esc(id)}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
  const select = (label, id, values, selected, attrs = '') => `<label class="field">${esc(label)}<select id="${esc(id)}" ${attrs}>${options(values, selected)}</select></label>`;
  const prefs = () => Training.normalizePreferences(state().profile.preferences);
  const muscleLabel = id => MUSCLES.find(m => m.id === id)?.label || (id === 'unassigned' ? 'Non classificato' : id);
  const equipmentLabel = id => EQUIPMENT.find(e => e.id === id)?.label || id;
  const goalLabel = id => GOALS.find(g => g.id === id)?.label || id;
  const totalDone = session => session.exercises.reduce((sum, ex) => sum + ex.actual.filter(a => a.done).length, 0);
  const totalPlanned = session => session.exercises.filter(ex => !ex.skipped).reduce((sum, ex) => sum + ex.actual.length, 0);
  let catalogMuscle = '', catalogQuery = '', catalogLimit = 24, catalogTarget = { type: 'library' };
  let generated = null, generationOptions = null, generationType = 'program', preparedDay = null;
  let progressTab = 'exercise', progressId = '', progressRange = 'all', protocol = null, metric = 'load', selectedPoint = -1;
  let bodyRange = 'all', bodyMetric = 'weightKg', bodyPoint = -1, bodyEditorId = null;
  let expandedExercises = new Set(), clockHandle = null, updateStatus = { available: false, message: '' };
  let busy = false;
  function show(view) { ctx.setView(view); ctx.render(); window.scrollTo?.({ top: 0, behavior: 'instant' }); }
  function commit(message = '') { const ok = ctx.persist(); if (message) ctx.toast(ok ? message : message + ' Esporta una copia: il salvataggio sul telefono non è disponibile.'); return ok; }
  async function command(action, payload, after) {
    if (busy) return;
    busy = true;
    try { const result = await ctx.command(action, payload); if (after) await after(result); if (result?.message) ctx.toast(result.message); return result; }
    catch (error) { ctx.toast(error.message || 'Operazione non riuscita. Riprova.'); const box = $('operation-error'); if (box) box.textContent = error.message || 'Operazione non riuscita.'; }
    finally { busy = false; }
  }
  function pill(text, cls = '') { return `<span class="pill ${cls}">${esc(text)}</span>`; }
  function metricCard(label, value, note = '') { return `<div class="metric-card"><span>${esc(label)}</span><strong>${esc(value)}</strong>${note ? `<small>${esc(note)}</small>` : ''}</div>`; }
  function checkGroup(items, selected, prefix) { return `<div class="check-grid">${items.map(item => `<label class="check-tile"><input id="${prefix}-${esc(item.id)}" type="checkbox" ${selected.includes(item.id) ? 'checked' : ''}><span>${esc(item.label)}</span></label>`).join('')}</div>`; }
  const checked = (items, prefix) => items.filter(item => $(prefix + '-' + item.id)?.checked).map(item => item.id);
  const numeric = id => $(id)?.value === '' ? null : Number(String($(id)?.value).replace(',','.'));
  function checkView(view) {
    if (view === 'profiles') { renderProfiles(); return true; }
    if (view === 'catalog') { renderCatalog(); return true; }
    if (view === 'generated') { renderGenerated(); return true; }
    return false;
  }

  function openProfiles() { if (ctx.hasEditor()) { ctx.toast('Salva o chiudi la scheda in modifica prima di cambiare profilo.'); return; } ctx.closeModal(); show('profiles'); }
  function renderProfiles() {
    const account = ctx.getAccount(), club = account.club;
    $('screen').innerHTML = ctx.heading('Chi si allena?', 'Scegli il tuo profilo. Questo iPhone lo ricorderà.') +
      (club ? `<div class="profile-picker">${club.profiles.map(p => `<button class="profile-choice ${p.id === account.selectedProfileId ? 'selected' : ''}" data-onclick="App.chooseProfile('${esc(p.id)}')"><span class="profile-emblem">${avatarSvg(p.avatar)}</span><strong>${esc(p.name)}</strong><small>${p.id === account.selectedProfileId ? 'Il tuo profilo su questo telefono' : 'Apri il profilo'}</small></button>`).join('')}</div>` : '<div class="empty">Preparazione dei profili…</div>') +
      (account.enabled && (!account.connected || club?.id === 'local') ? `<section class="panel connection-setup"><span class="eyebrow">Allenatevi insieme</span><h2>Un gruppo. Quattro profili.</h2><p>Il primo telefono crea il gruppo. Gli altri si collegano una volta con un codice. In seguito basta aprire l’app.</p><div class="actions"><button class="btn primary" data-onclick="App.createGroupDialog()">Crea il gruppo</button><button class="btn" data-onclick="App.joinGroupDialog()">Ho un codice</button></div>${account.connectionError ? `<p class="small muted">${esc(account.connectionError.message)}</p><button class="btn small ghost" data-onclick="App.accountCommand('retry-access')">Riprova collegamento</button>` : ''}</section>` : '') +
      `<p class="profile-privacy small muted">${club?.id !== 'local' ? 'Questi profili sono condivisi solo tra i dispositivi autorizzati del vostro gruppo fidato. Ogni profilo mantiene il proprio storico.' : 'I profili locali restano su questo dispositivo finché non colleghi il gruppo.'}</p>`;
  }
  function createGroupDialog() {
    ctx.modal('Crea il vostro gruppo', `<p>Quattro profili, senza email e password. I dispositivi collegati potranno scegliere uno dei quattro profili.</p>${field('Nome del gruppo', 'group-name', 'IRONVALE Crew', 'text', 'maxlength="80"')}<p class="small muted">L’archivio locale del profilo attualmente aperto sarà copiato nel suo nuovo profilo cloud. La copia locale originale viene conservata.</p><div id="operation-error" role="alert"></div>`, '<button class="btn" data-onclick="App.closeModal()">Annulla</button><button class="btn primary" data-onclick="App.createGroup()">Crea gruppo</button>');
  }
  function createGroup() { void command('create-group', { name: $('group-name').value }, () => ctx.closeModal()); }
  function joinGroupDialog() {
    ctx.modal('Collega questo telefono', `<p>Dal telefono già collegato: <b>Profilo → Collega un altro dispositivo</b>. Incolla qui il codice monouso.</p>${field('Codice di collegamento', 'join-code', '', 'text', 'autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="60"')}<p class="small muted">Dopo il collegamento sceglierai l’avatar. Il codice non servirà alle aperture successive.</p><div id="operation-error" role="alert"></div>`, '<button class="btn" data-onclick="App.closeModal()">Annulla</button><button class="btn primary" data-onclick="App.joinGroup()">Collega</button>');
  }
  function joinGroup() { void command('join-group', { code: $('join-code').value }, () => ctx.closeModal()); }
  async function inviteDevice() {
    await command('invite', {}, result => {
      if (!result?.code) return;
      ctx.modal('Il codice per l’altro telefono', `<p>Apri IRONVALE sull’altro telefono e scegli <b>Ho un codice</b>. Il codice vale per un solo collegamento e scade alle ${esc(new Date(result.expiresAt).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }))}.</p><label class="field">Codice monouso<input id="invite-code" class="invite-code" readonly value="${esc(result.code)}"></label><p class="small muted">Condividilo solo con le persone del tuo gruppo. Dopo il collegamento potranno aprire i quattro profili.</p>`, '<button class="btn primary" data-onclick="App.copyInvite()">Copia codice</button><button class="btn" data-onclick="App.closeModal()">Fatto</button>');
    });
  }
  async function copyInvite() {
    const value = $('invite-code')?.value; if (!value) return;
    try { await navigator.clipboard.writeText(value); ctx.toast('Codice copiato.'); } catch { $('invite-code')?.select?.(); ctx.toast('Tieni premuto sul codice e scegli Copia.'); }
  }
  function accountSection() {
    const a = ctx.getAccount();
    const labels = { 'signed-out': 'Salvato su questo telefono', synced: 'Sincronizzato', pending: 'Salvato sul telefono · invio in corso', offline: 'Offline · copia sul telefono', conflict: 'Due versioni da confrontare', loading: 'Caricamento del profilo', error: 'Sincronizzazione da verificare' };
    return `<section class="panel account-panel" id="cloud-account-panel"><div class="row"><h3>${a.club?.id !== 'local' ? esc(a.club?.name || 'Il tuo gruppo') : 'Il tuo dispositivo'}</h3>${pill(labels[a.phase] || 'Salvataggio locale', 'neutral')}</div><p>${a.connected ? 'Questo telefono è collegato. Il profilo selezionato viene ricordato.' : a.enabled ? 'Collega il gruppo per ritrovare i profili anche sugli altri telefoni.' : 'Le tue registrazioni vengono conservate su questo dispositivo.'}</p>${a.lastSyncedAt ? `<p class="small muted">Ultimo salvataggio cloud: ${esc(date(a.lastSyncedAt))} · ${esc(new Date(a.lastSyncedAt).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }))}</p>` : ''}<div class="actions"><button class="btn" data-onclick="App.openProfiles()">Cambia profilo</button>${a.connected ? '<button class="btn" data-onclick="App.inviteDevice()">Collega un altro dispositivo</button><button class="btn small ghost" data-onclick="App.accountCommand(\'sync\')">Sincronizza ora</button>' : a.enabled ? '<button class="btn primary" data-onclick="App.openProfiles()">Collega il gruppo</button>' : ''}</div>${a.connectionError ? `<p class="small muted">${esc(a.connectionError.message)}</p>` : ''}</section>`;
  }
  function renderProfile() {
    const s = state(), p = prefs(), a = ctx.getAccount(), main = s.plans.find(plan => plan.id === s.profile.mainPlanId);
    const progression = [{ id: 'gradual', label: 'Graduale · 3 conferme' }, { id: 'balanced', label: 'Bilanciato · 2 conferme' }, { id: 'dynamic', label: 'Dinamico · 1 conferma' }, { id: 'custom', label: 'Personalizzato' }];
    $('screen').innerHTML = ctx.heading('Il tuo profilo', 'Le impostazioni del tuo percorso.') +
      `<section class="panel profile-identity"><span class="profile-emblem">${avatarSvg(a.profile?.avatar)}</span><div><span class="eyebrow">IRONVALE ATHLETE</span><h2>${esc(s.profile.name || 'Il tuo profilo')}</h2><button class="btn small ghost" data-onclick="App.renameProfileDialog()">Nome e avatar</button></div></section>` + accountSection() +
      `<section class="panel"><div class="section-head"><h3>La tua scheda principale</h3></div>${select('Proponi all’apertura', 'primary-plan', s.plans.map(plan => ({ id: plan.id, label: plan.name })), main?.id, 'data-onchange="App.setMain(this.value)"')}${main ? `<div class="actions"><button class="btn" data-onclick="App.edit('${esc(main.id)}')">Modifica</button><button class="btn" data-onclick="App.edit('${esc(main.id)}',true)">Modifica una copia</button></div>` : '<button class="btn primary" data-onclick="App.generatorSetup(\'program\')">Crea un programma</button>'}</section>` +
      `<section class="panel"><h3>Il tuo modo di crescere</h3><p class="small muted">La soglia stabilisce quante sedute confrontabili servono prima di proporre un aumento. Il carico resta sempre una tua scelta.</p><div class="form-grid two">${select('Progressione', 'pref-progression', progression, p.progressionMode, 'data-onchange="App.preferenceChanged(\'progressionMode\',this.value)"')}${field('Conferme (solo personalizzato)', 'pref-confirmations', p.qualifyingSessions, 'number', `min="1" max="6" step="1" ${p.progressionMode !== 'custom' ? 'disabled' : ''} data-onchange="App.preferenceChanged('qualifyingSessions',this.value)"`)}${select('Obiettivo', 'pref-goal', GOALS, p.goal, 'data-onchange="App.preferenceChanged(\'goal\',this.value)"')}${field('Allenamenti a settimana', 'pref-frequency', p.frequency, 'number', 'min="1" max="7" step="1" data-onchange="App.preferenceChanged(\'frequency\',this.value)"')}${field('RPE massimo per proposte di aumento', 'pref-rpe', p.targetRpe, 'number', 'min="5" max="9.5" step="0.5" data-onchange="App.preferenceChanged(\'targetRpe\',this.value)"')}${select('Esperienza', 'pref-experience', [{ id: 'beginner', label: 'Principiante' }, { id: 'intermediate', label: 'Intermedio' }, { id: 'advanced', label: 'Avanzato' }], p.experience, 'data-onchange="App.preferenceChanged(\'experience\',this.value)"')}${field('Tempo disponibile (minuti)', 'pref-duration', p.duration, 'number', 'min="20" max="120" step="5" data-onchange="App.preferenceChanged(\'duration\',this.value)"')}</div><label class="check"><input type="checkbox" ${p.restTimer ? 'checked' : ''} data-onchange="App.preferenceChanged('restTimer',this.checked)">Avvia il recupero dopo una serie</label><details><summary>Attrezzatura e gruppi prioritari</summary><h4>Attrezzatura disponibile</h4>${checkGroup(EQUIPMENT, p.equipment, 'pref-equipment')}<h4>Gruppi prioritari</h4>${checkGroup(MUSCLES, p.priorities, 'pref-muscle')}<button class="btn" data-onclick="App.saveTrainingChoices()">Salva preferenze</button></details><button class="btn small ghost" data-onclick="App.method()">Regole, RPE e fonti</button></section>` +
      `<section class="panel"><h3>Aspetto</h3><div class="theme-controls">${[['auto','Automatico'],['dark','Scuro'],['light','Chiaro']].map(([value,label]) => `<button class="btn" aria-pressed="${p.theme === value}" data-onclick="App.setTheme('${value}')">${label}</button>`).join('')}</div>${select('Sagoma del riepilogo muscolare', 'pref-anatomy', [{ id: 'male', label: 'Maschile' }, { id: 'female', label: 'Femminile' }], p.anatomy, 'data-onchange="App.preferenceChanged(\'anatomy\',this.value)"')}</section>` +
      `<section class="panel"><h3>Backup e ripristino</h3><p>${s.plans.length} schede · ${s.exercises.length} esercizi personali · ${s.sessions.filter(x => !ExerciseLibrary.isLegacyDemoSession(x)).length} sedute.</p><div class="actions"><button class="btn" data-onclick="App.exportData()">Esporta tutti i miei dati</button><button class="btn" data-onclick="App.importData()">Ripristina da backup</button>${a.connected ? '<button class="btn small ghost" data-onclick="App.findLegacy()">Cerca il mio archivio precedente</button>' : ''}</div><p class="small muted">Il file JSON serve al backup. Per una scheda nuova usa la compilazione manuale o il generatore.</p></section>` +
      `<section class="panel"><span class="eyebrow">IRONVALE 2.0</span><h3>Built around your strength.</h3><p id="update-description">${esc(updateStatus.message || 'Il tuo archivio resta intatto durante gli aggiornamenti.')}</p><div class="actions" id="update-actions"><button class="btn" data-onclick="App.accountCommand('check-update')">Controlla aggiornamenti</button>${updateStatus.available ? '<button class="btn primary" data-onclick="App.accountCommand(\'apply-update\')">Aggiorna app</button>' : ''}</div><details><summary>Informazioni per il recupero</summary><p class="small muted">Gruppo: ${esc(a.club?.id || 'locale')}<br>Profilo: ${esc(a.selectedProfileId || 'nessuno')}<br>Dispositivo: ${esc(a.deviceUserId || 'locale')}</p><p class="small muted">Per collegare un nuovo telefono usa un codice da un dispositivo autorizzato. Se tutti i dispositivi sono stati scollegati, il proprietario del progetto può ripristinare il collegamento da Supabase seguendo la guida inclusa.</p></details></section>`;
  }
  function preferenceChanged(key, value) {
    const next = copy(state());
    const numbers = ['frequency','qualifyingSessions','targetRpe','duration'];
    const result = numbers.includes(key) ? Number(String(value).replace(',','.')) : value;
    const limits = { frequency: [1,7], qualifyingSessions: [1,6], targetRpe: [5,9.5], duration: [20,120] };
    if (limits[key] && (!Number.isFinite(result) || result < limits[key][0] || result > limits[key][1] || (['frequency','qualifyingSessions'].includes(key) && !Number.isInteger(result)))) { ctx.toast('Valore fuori intervallo.'); renderProfile(); return; }
    next.profile.preferences = Training.normalizePreferences({ ...prefs(), [key]: result });
    if (Training.validateState(next).length) { ctx.toast('Impostazione non valida.'); return; }
    ctx.setState(next); commit('Preferenza salvata.'); if (key === 'progressionMode') renderProfile();
  }
  function saveTrainingChoices() {
    const next = copy(state()); next.profile.preferences = { ...prefs(), equipment: checked(EQUIPMENT, 'pref-equipment'), priorities: checked(MUSCLES, 'pref-muscle') };
    if (!next.profile.preferences.equipment.length) { ctx.toast('Scegli almeno un tipo di attrezzatura.'); return; }
    ctx.setState(next); commit('Attrezzatura e priorità salvate.');
  }
  function renameProfileDialog() {
    const a = ctx.getAccount(); ctx.modal('Il tuo nome. Il tuo simbolo.', `${field('Nome', 'profile-new-name', state().profile.name, 'text', 'maxlength="60"')}<label class="field">Avatar<select id="profile-new-avatar">${options([{id:'iron',label:'Iron'},{id:'wolf',label:'Wolf'},{id:'eagle',label:'Eagle'},{id:'bull',label:'Bull'}], a.profile?.avatar || 'iron')}</select></label><div id="operation-error" role="alert"></div>`, '<button class="btn" data-onclick="App.closeModal()">Annulla</button><button class="btn primary" data-onclick="App.saveProfileIdentity()">Salva profilo</button>');
  }
  function saveProfileIdentity() { void command('rename-profile', { name: $('profile-new-name').value, avatar: $('profile-new-avatar').value }, () => { ctx.closeModal(); renderProfile(); }); }
  function findLegacy() { void command('legacy-preview', {}, result => { if (!result?.state) return; ctx.confirm('Importare il tuo archivio precedente?', `<p>Trovate ${result.state.plans.length} schede e ${result.state.sessions.length} sedute. Sostituiranno l’archivio del profilo aperto. Esporta prima i dati correnti se vuoi conservarli.</p>`, () => { void command('legacy-import', {}); }, 'Importa archivio'); }); }
  function setUpdateStatus(value) { updateStatus = { ...updateStatus, ...value }; if (ctx.getView() === 'profile') { const label = $('update-description'); if (label) label.textContent = updateStatus.message;const actions=$('update-actions');if(actions)actions.innerHTML='<button class="btn" data-onclick="App.accountCommand(\'check-update\')">Controlla aggiornamenti</button>'+(updateStatus.available?'<button class="btn primary" data-onclick="App.accountCommand(\'apply-update\')">Aggiorna app</button>':''); } }

  function sharePlan(planId) {
    const a = ctx.getAccount(), targets = a.club?.profiles.filter(p => p.id !== a.selectedProfileId) || [];
    ctx.modal('Condividi la scheda', `<p>La persona riceverà una copia modificabile della scheda. I vostri allenamenti, progressi e dati corporei resteranno separati.</p>${select('A chi', 'share-profile', targets.map(p => ({id:p.id,label:p.name})), targets[0]?.id)}<div id="operation-error" role="alert"></div>`, `<button class="btn" data-onclick="App.closeModal()">Annulla</button><button class="btn primary" data-onclick="App.confirmShare('${esc(planId)}')">Copia nel profilo</button>`);
  }
  function confirmShare(planId) { void command('share-plan', { planId, profileId: $('share-profile').value }, () => ctx.closeModal()); }

  // Remaining views and API are defined below.
  function openCatalog(type = 'library', dayIndex = -1, exerciseIndex = -1) {
    catalogTarget = { type, dayIndex, exerciseIndex, previousView: ctx.getView() };
    catalogLimit = 24; show('catalog');
  }
  function renderCatalog() {
    $('screen').innerHTML = ctx.heading('Libreria IRONVALE', `${CATALOG.length} esercizi. Scegli un movimento e costruisci il tuo allenamento.`, '<button class="btn small" data-onclick="App.leaveCatalog()">Indietro</button>') +
      `<div class="catalog-tools"><label class="field"><span class="sr-only">Cerca esercizio</span><input id="catalog-search" type="search" value="${esc(catalogQuery)}" placeholder="Cerca panca, manubri, squat…" data-oninput="App.searchCatalog(this.value)"></label>${select('Gruppo muscolare', 'catalog-muscle', [{ id:'', label:'Tutti i gruppi' }, ...MUSCLES], catalogMuscle, 'data-onchange="App.filterCatalog(this.value)"')}</div><div id="catalog-results"></div>`;
    renderCatalogResults();
  }
  function renderCatalogResults() {
    const query = catalogQuery.trim().toLocaleLowerCase('it');
    const list = CATALOG.filter(ex => (!catalogMuscle || ex.primaryMuscle === catalogMuscle) && (!query || [ex.name, ex.variant, muscleLabel(ex.primaryMuscle), ...ex.equipment.map(equipmentLabel)].join(' ').toLocaleLowerCase('it').includes(query)));
    $('catalog-results').innerHTML = `<p class="small muted">${list.length} esercizi${catalogTarget.type !== 'library' ? ' · scegli quello da aggiungere' : ''}</p><div class="catalog-grid">${list.slice(0, catalogLimit).map(ex => {
      const history = ExerciseLibrary.currentReference(state(), toOccurrence(ex), { asOf: now() });
      return `<button class="catalog-card" data-onclick="App.catalogDetail('${esc(ex.id)}')"><span class="catalog-symbol">${ctx.icon('workout')}</span><span class="catalog-description"><small>${esc(muscleLabel(ex.primaryMuscle))}</small><strong>${esc(ex.name)}</strong><span>${esc(ex.equipment.map(equipmentLabel).join(' · '))}</span>${history.source === 'history' ? `<em>Ultima volta: ${esc(date(history.date))}</em>` : ''}</span>${ctx.icon('arrow')}</button>`;
    }).join('')}</div>${list.length > catalogLimit ? '<button class="btn full-width" data-onclick="App.moreCatalog()">Mostra altri esercizi</button>' : ''}${!list.length ? '<div class="empty compact"><h3>Nessuna corrispondenza</h3><p>Puoi sempre scrivere il tuo esercizio liberamente.</p><button class="btn" data-onclick="App.newLibraryExercise()">Crea un esercizio personale</button></div>' : ''}`;
  }
  function leaveCatalog() { show(catalogTarget.previousView === 'catalog' ? 'plans' : catalogTarget.previousView || 'plans'); }
  function catalogDetail(id) {
    const ex = getCatalogExercise(id); if (!ex) return;
    const target = prescription(ex, prefs().goal, { experience: prefs().experience });
    const reference = ExerciseLibrary.currentReference(state(), toOccurrence(ex), { asOf: now() });
    const button = catalogTarget.type === 'editor' ? 'Aggiungi alla scheda' : catalogTarget.type === 'workout' ? 'Aggiungi alla seduta' : catalogTarget.type === 'replace' ? 'Sostituisci per oggi' : 'Salva nei miei esercizi';
    ctx.modal(ex.name, `<div class="row">${pill(muscleLabel(ex.primaryMuscle))}${pill(ex.difficulty === 'beginner' ? 'Base' : ex.difficulty === 'advanced' ? 'Avanzato' : 'Intermedio', 'neutral')}</div><p>${esc(ex.equipment.map(equipmentLabel).join(' · '))}</p><ol class="exercise-cues">${ex.instructions.map(cue => `<li>${esc(cue)}</li>`).join('')}</ol><div class="notice"><b>${esc(goalLabel(prefs().goal))}</b><p>${target.sets} × ${target.min}–${target.max}${ex.mode === 'time' ? ' secondi' : ' ripetizioni'} · recupero ${target.rest} s · RPE obiettivo ${target.targetRPE}</p></div><p class="small muted">${ex.unit === 'kg-each' ? 'Registra il peso di un singolo manubrio.' : ex.mode === 'assist' ? 'Registra i kg di assistenza: meno assistenza significa maggiore difficoltà.' : ex.mode === 'weight' ? 'Registra i kg totali dell’attrezzo o il valore indicato dalla macchina.' : ex.mode === 'time' ? 'Il risultato viene registrato in secondi.' : 'Movimento a corpo libero: registra le ripetizioni.'}</p>${reference.source === 'history' ? ctx.referencePanel(reference) : '<p class="small muted">Il carico iniziale lo scegli tu. Non è presente uno storico personale per questa variante.</p>'}`, `<button class="btn" data-onclick="App.closeModal()">Chiudi</button><button class="btn primary" data-onclick="App.useCatalog('${esc(ex.id)}')">${button}</button>`);
  }
  function currentOccurrence(exercise) {
    const result = ctx.sessionExercise(exercise), ref = ExerciseLibrary.currentReference(state(), exercise, { asOf: now() });
    if (ref.source === 'history' && ref.canApply && !ref.needsConfirmation && !ref.stale) {
      result.sets = ref.actual.length;
      if (ref.load !== null) result.load = ref.load;
      result.actual = ref.actual.map(row => ({ load: ['weight','assist'].includes(result.mode) ? row.load : null, reps: null, rir: null, rpe: null, done: false }));
    }
    return result;
  }
  function useCatalog(id) {
    const ex = getCatalogExercise(id); if (!ex) return;
    const occurrence = toOccurrence(ex, { goal: prefs().goal, experience: prefs().experience, id: uid('ex') });
    ctx.closeModal();
    if (catalogTarget.type === 'editor') { ctx.addEditorExercise(catalogTarget.dayIndex, occurrence); show('editor'); return; }
    if (['workout','replace'].includes(catalogTarget.type)) {
      if (!state().draft) { ctx.toast('La seduta non è più aperta.'); show('home'); return; }
      let next = ctx.register([occurrence]);
      const current = currentOccurrence(occurrence), old = next.draft.exercises[catalogTarget.exerciseIndex];
      const entered = old?.actual.some(row => row.done || row.reps !== null || row.rpe != null || row.rir != null || Boolean(row.note));
      if (next.draft.exercises.length >= 30 && (catalogTarget.type !== 'replace' || entered)) { ctx.toast('Hai raggiunto il limite di 30 esercizi.'); return; }
      if (catalogTarget.type === 'replace' && old) {
        if (entered) {
          old.skipped = true; next.draft.exercises.splice(catalogTarget.exerciseIndex + 1, 0, current);
        } else next.draft.exercises[catalogTarget.exerciseIndex] = current;
      } else next.draft.exercises.push(current);
      if (next.draft.clock?.stoppedAt) next.draft = Training.resumeClock(next.draft, now());
      ctx.setState(next); commit('Esercizio aggiunto. I risultati già inseriti sono conservati.'); show('session'); return;
    }
    ctx.setState(ctx.register([occurrence])); commit('Salvato in Schede → I miei esercizi. Da lì puoi inserirlo nelle tue schede.');
    renderCatalogResults();
  }
  function generatorSetup(type = 'program') {
    generationType = type === 'day' ? 'day' : 'program'; const p = prefs();
    ctx.modal(generationType === 'day' ? 'Allenami oggi' : 'Il tuo nuovo programma', `<p>${generationType === 'day' ? 'Scegli i muscoli di oggi. Questa seduta non sposta il prossimo giorno della tua scheda principale.' : 'Un programma full body da rivedere e modificare prima di salvarlo come scheda principale.'}</p><div class="form-grid two">${select('Obiettivo', 'gen-goal', GOALS, p.goal)}${generationType === 'program' ? select('Giorni a settimana', 'gen-days', [1,2,3].map(n => ({id:n,label:n + (n===1?' giorno':' giorni')})), Math.min(p.frequency,3)) : ''}${select('Tempo indicativo', 'gen-duration', [30,45,60,75,90].map(n => ({id:n,label:n+' minuti'})), [30,45,60,75,90].includes(p.duration)?p.duration:60)}${select('Esperienza', 'gen-experience', [{id:'beginner',label:'Principiante'},{id:'intermediate',label:'Intermedio'},{id:'advanced',label:'Avanzato'}],p.experience)}</div><h4>${generationType === 'day' ? 'Muscoli da allenare' : 'Priorità (facoltative)'}</h4>${checkGroup(MUSCLES,p.priorities,'gen-muscle')}<details><summary>Attrezzatura disponibile</summary>${checkGroup(EQUIPMENT,p.equipment,'gen-equipment')}</details><div id="generation-error" class="form-errors" hidden role="alert"></div>`, '<button class="btn" data-onclick="App.closeModal()">Annulla</button><button class="btn primary" data-onclick="App.generateWorkout()">Mostra la proposta</button>');
  }
  function generateWorkout() {
    generationOptions = { goal:$('gen-goal').value, days:generationType==='program'?Number($('gen-days').value):1, duration:Number($('gen-duration').value), experience:$('gen-experience').value, muscles:checked(MUSCLES,'gen-muscle'), equipment:checked(EQUIPMENT,'gen-equipment'), state:state(), now:now(), seed:uid('seed') };
    if (generationType === 'day' && !generationOptions.muscles.length) { $('generation-error').hidden=false; $('generation-error').textContent='Scegli almeno un gruppo muscolare.'; return; }
    if (!generationOptions.equipment.length) { $('generation-error').hidden=false; $('generation-error').textContent='Scegli l’attrezzatura che hai a disposizione.'; return; }
    try {
      generated = generationType === 'day' ? {id:uid('preview'),name:'Allenamento di oggi',revision:1,days:[Generator.generateDay(generationOptions)]} : Generator.generateProgram(generationOptions);
      ctx.closeModal(); show('generated');
    } catch (error) { $('generation-error').hidden=false; $('generation-error').textContent=error.message; }
  }
  function renderGenerated() {
    if (!generated) { show('plans'); return; }
    const warnings = [...(generated.warnings || []),...generated.days.flatMap(d => d.warnings || [])];
    $('screen').innerHTML=ctx.heading(generationType==='day'?'La seduta di oggi':'Il tuo programma', `${goalLabel(generationOptions.goal)} · ${generated.days.length} ${generated.days.length===1?'giorno':'giorni'} · rivedi e fai tuo ogni esercizio.`, '<button class="btn small" data-onclick="App.regenerateAll()">Nuova proposta</button>')+
      `<section class="panel">${field('Nome della scheda','generated-name',generated.name,'text','maxlength="120" data-onchange="App.setGeneratedName(this.value)"')}<p class="small muted">I carichi già disponibili vengono proposti all’avvio, con data e serie dell’ultima esecuzione. Qui puoi impostare un riferimento diverso.</p></section>`+
      (warnings.length?`<div class="notice">${[...new Set(warnings)].map(esc).join('<br>')}</div>`:'')+
      generated.days.map((d,di)=>`<section class="panel generated-day"><div class="row"><h2>${esc(d.name)}</h2>${pill((d.estimatedMinutes||generationOptions.duration)+' min circa','neutral')}</div>${d.exercises.map((e,ei)=>{const ref=ExerciseLibrary.currentReference(state(),e,{asOf:now()});return `<div class="generated-exercise"><div class="row"><div><span class="eyebrow muted">${esc((e.primaryMuscles||[]).map(muscleLabel).join(' · '))}</span><h3>${esc(e.name)}</h3><p class="small muted">${esc(e.variant)}</p></div><button class="btn small" aria-label="Cambia ${esc(e.name)}" data-onclick="App.regenerateExercise(${di},'${esc(e.id)}')">↻</button></div><div class="form-grid generated-fields">${field('Serie',`g-${di}-${ei}-sets`,e.sets,'number',`min="1" max="12" step="1" data-onchange="App.setGenerated(${di},${ei},'sets',this.value)"`)}${field(e.mode==='time'?'Secondi min':'Rip. min',`g-${di}-${ei}-min`,e.min,'number',`min="1" max="1000" data-onchange="App.setGenerated(${di},${ei},'min',this.value)"`)}${field(e.mode==='time'?'Secondi max':'Rip. max',`g-${di}-${ei}-max`,e.max,'number',`min="1" max="1000" data-onchange="App.setGenerated(${di},${ei},'max',this.value)"`)}${field(e.unit==='kg-each'?'Kg / manubrio':'Kg',`g-${di}-${ei}-load`,e.load??'','number',`min="0" max="2000" step="0.25" inputmode="decimal" placeholder="Da scegliere" ${['body','time'].includes(e.mode)?'disabled':''} data-onchange="App.setGenerated(${di},${ei},'load',this.value)"`)}</div>${ref.source==='history'?`<p class="small history-reference">Ultima esecuzione · ${esc(date(ref.date))}: ${esc(ctx.referenceSummary(ref))}</p>`:'<p class="small muted">Prima esecuzione personale: scegli tu il carico iniziale.</p>'}</div>`;}).join('')}</section>`).join('')+
      `<div class="generated-actions"><button class="btn" data-onclick="App.editGenerated()">Modifica liberamente</button>${generationType==='day'?'<button class="btn primary" data-onclick="App.prepareGeneratedDay()">Inizia questa seduta</button><button class="btn" data-onclick="App.saveGenerated(false)">Salva anche come scheda</button>':'<button class="btn primary" data-onclick="App.saveGenerated(true)">Salva come scheda principale</button>'}<button class="btn ghost" data-onclick="App.go('plans')">Annulla</button></div>`;
  }
  function setGenerated(di,ei,key,value) { if(generated?.days[di]?.exercises[ei])generated.days[di].exercises[ei][key]=value===''?null:Number(String(value).replace(',','.')); }
  function regenerateAll() { if(!generationOptions)return; try {generationOptions={...generationOptions,state:state(),seed:uid('seed')};generated=generationType==='day'?{id:uid('preview'),name:generated?.name||'Allenamento di oggi',revision:1,days:[Generator.generateDay(generationOptions)]}:Generator.generateProgram(generationOptions);renderGenerated();}catch(error){ctx.toast(error.message);} }
  function regenerateExercise(di,id) { try{generated.days[di]=Generator.replaceExercise(generated.days[di],id,{...generationOptions,state:state(),seed:uid('seed')});renderGenerated();}catch(error){ctx.toast(error.message);} }
  function generatedPlan() { const result=copy(generated);delete result.warnings;delete result.generation;result.days.forEach(day=>{delete day.warnings;delete day.generation;delete day.estimatedMinutes;delete day.goal;});return result; }
  function editGenerated() { if(!generated)return;ctx.openEditor(generatedPlan(),generationType==='program');generated=null; }
  function saveGenerated(makeMain=true) { if(!generated)return;const value=generatedPlan();ctx.openEditor(value,makeMain);generated=null;ctx.saveEditor(); }
  function prepareGeneratedDay() {
    if(!generated)return;
    if(state().draft){ctx.toast('Riprendi o concludi prima la seduta già aperta.');ctx.resume();return;}
    const day=copy(generated.days[0]);day.name=generated.name||day.name;
    const errs=ctx.validatePlan({id:generated.id,name:generated.name,revision:1,days:[day]});
    if(errs.length){ctx.toast(errs[0]);return;}
    const refs=day.exercises.map(ex=>ExerciseLibrary.currentReference(state(),ex,{asOf:now()}));
    preparedDay={day,choices:refs.map(ref=>ref.source==='history'&&ref.canApply&&!ref.needsConfirmation&&!ref.stale?'latest':'plan')};
    ctx.modal('Pronto a iniziare',`<p>${esc(day.name)} · ${day.exercises.length} esercizi. Il cronometro partirà quando premi Inizia.</p>${day.exercises.map((ex,i)=>`<div class="detail-ex"><b>${esc(ex.name)}</b>${refs[i].source==='history'?ctx.referencePanel(refs[i]):`<p>${esc(ctx.prettyTarget(ex))}. Scegli il carico durante la seduta.</p>`}${refs[i].source==='history'&&refs[i].canApply?select('Riferimento di oggi',`day-reference-${i}`,[{id:'latest',label:'Ultime serie e carichi · '+date(refs[i].date)},{id:'plan',label:'Impostazione della nuova seduta'}],preparedDay.choices[i]):''}</div>`).join('')}<p class="small muted">Questa seduta aggiorna lo storico degli esercizi. La rotazione della scheda principale resta invariata.</p>`,'<button class="btn" data-onclick="App.closeModal()">Indietro</button><button class="btn primary" data-onclick="App.startGeneratedDay()">Inizia allenamento</button>');
  }
  function startGeneratedDay() {
    if(!preparedDay||state().draft)return;
    const day=preparedDay.day, next=ctx.register(day.exercises), at=now();
    next.draft={id:uid('session'),planId:null,dayId:null,planName:'Allenami oggi',dayName:day.name,startedAt:at,endedAt:null,status:'draft',advance:false,exercises:day.exercises.map((ex,i)=>{
      let result=ctx.sessionExercise(ex);const choice=$('day-reference-'+i)?.value||preparedDay.choices[i],ref=ExerciseLibrary.currentReference(state(),ex,{asOf:at});
      if(choice==='latest'&&ref.source==='history'&&ref.canApply)result=ctx.withReference(result,ref);
      return result;
    })};
    next.draft=Training.startClock(next.draft,at);ctx.setState(next);preparedDay=null;generated=null;ctx.closeModal();commit();show('session');
  }
  function updateClocks() {
    const draft=state()?.draft;
    if(!draft)return;
    const elapsed=$('workout-elapsed');if(elapsed)elapsed.textContent=durationText(Training.elapsedSeconds(draft,now()));
    const rest=$('rest-remaining');
    if(rest&&draft.restUntil){const remaining=Math.max(0,Math.ceil((Date.parse(draft.restUntil)-Date.now())/1000));rest.textContent=durationText(remaining);if(remaining===0){draft.restUntil=null;commit();const box=$('rest-timer');if(box)box.hidden=true;ctx.toast('Recupero terminato.');}}
  }
  function beginClockUpdates() { if(clockHandle===null)clockHandle=setInterval(updateClocks,1000);updateClocks(); }
  function workoutRow(ex,ei,row,si) {
    const weight=['weight','assist'].includes(ex.mode),effort=Number.isFinite(row.rpe)?row.rpe:'';
    const legacy=row.rpe==null&&Number.isFinite(row.rir)?`<small class="legacy-effort">RIR storico ${fmt(row.rir)}</small>`:'';
    return `<tr class="${row.done?'set-complete':''}"><th scope="row">${si+1}</th><td>${weight?`<input aria-label="${ex.mode==='assist'?'Assistenza':'Carico'} ${esc(ex.name)} serie ${si+1}" type="number" inputmode="decimal" min="0" max="2000" step="0.25" value="${esc(row.load??'')}" placeholder="kg" data-oninput="App.setActual(${ei},${si},'load',this.value)">`:'<span class="muted">—</span>'}</td><td><input aria-label="${ex.mode==='time'?'Secondi':'Ripetizioni'} ${esc(ex.name)} serie ${si+1}" type="number" inputmode="numeric" min="1" max="1000" step="1" value="${esc(row.reps??'')}" placeholder="${ex.min}–${ex.max}" data-oninput="App.setActual(${ei},${si},'reps',this.value)"></td><td><input aria-label="RPE ${esc(ex.name)} serie ${si+1}" type="number" inputmode="decimal" min="0" max="10" step="0.5" value="${esc(effort)}" placeholder="—" data-oninput="App.setActual(${ei},${si},'rpe',this.value)">${legacy}</td><td><button id="done-${ei}-${si}" class="done-button ${row.done?'selected':''}" aria-label="${row.done?'Riapri':'Completa'} serie ${si+1} di ${esc(ex.name)}" aria-pressed="${row.done}" data-onclick="App.toggleSet(${ei},${si})">✓</button></td></tr>`;
  }
  function renderWorkout() {
    const s=state().draft;if(!s){show('home');return;}
    const done=totalDone(s),planned=totalPlanned(s),finished=Training.allWorkDone(s),paused=s.clock&&!s.clock.runningSince;
    const restSeconds=s.restUntil?Math.max(0,Math.ceil((Date.parse(s.restUntil)-Date.now())/1000)):0;
    $('screen').innerHTML=`<section class="workout-command"><div class="row"><button class="btn small ghost" data-onclick="App.leaveWorkout()">${ctx.icon('close')} Esci</button><span class="eyebrow">${finished?'SERIE COMPLETATE':paused?'IN PAUSA':'ALLENAMENTO'}</span><button class="btn small primary" data-onclick="App.finish(false)">Concludi</button></div><div class="workout-clock-row"><div><span class="small muted">Tempo di allenamento</span><strong id="workout-elapsed" class="workout-elapsed">${durationText(Training.elapsedSeconds(s,now()))}</strong></div><button class="clock-control" aria-label="${paused&&!finished?'Riprendi cronometro':'Metti in pausa il cronometro'}" data-onclick="App.toggleWorkoutClock()" ${finished?'disabled':''}>${ctx.icon(paused?'play':'history')}<span>${paused&&!finished?'Riprendi':'Pausa'}</span></button></div><div class="progress-track"><div style="width:${planned?Math.min(100,done/planned*100):0}%"></div></div><div class="row small muted"><span>${done} / ${planned} serie${s.exercises.some(e=>e.skipped)?' · esercizi saltati presenti':''}</span><span>${esc(s.dayName)}</span></div><div class="rest-timer" id="rest-timer" ${restSeconds?'':'hidden'}><span>Recupero</span><strong id="rest-remaining">${durationText(restSeconds)}</strong><button class="btn small ghost" data-onclick="App.stopTimer()">Salta recupero</button></div></section><div class="workout-content">`+
      (finished?'<div class="notice"><b>Ultima serie registrata.</b><p>Il cronometro si è fermato. Concludi per salvare il riepilogo, oppure aggiungi del lavoro per riprenderlo.</p></div>':'')+
      (!s.exercises.length?'<div class="empty compact"><h2>Costruisci la seduta.</h2><p>Aggiungi un esercizio dalla libreria oppure scrivilo tu.</p></div>':'')+
      s.exercises.map((ex,ei)=>{
        const complete=ex.actual.length&&ex.actual.every(row=>row.done),collapsed=(complete||ex.skipped)&&!expandedExercises.has(ex.id),recommendation=Training.progression(state(),ex,{asOf:now()}),reference=ExerciseLibrary.currentReference(state(),ex,{asOf:now()});
        const history=ExerciseLibrary.timeline(state(),ex).filter(event=>event.completedSets>0).slice(0,2);
        const rowNumbers=ex.actual.filter(row=>row.done);
        return `<section class="work-exercise workout-exercise ${complete?'is-complete':''} ${ex.skipped?'is-skipped':''}"><div class="row"><div><span class="eyebrow muted">ESERCIZIO ${String(ei+1).padStart(2,'0')}</span><h2>${esc(ex.name)}</h2><p class="target">${esc(ctx.prettyTarget(ex))}</p>${ex.variant?`<p class="small muted">${esc(ex.variant)}</p>`:''}</div><button class="btn small ghost" aria-label="Opzioni ${esc(ex.name)}" data-onclick="App.workoutExerciseMenu(${ei})">•••</button></div>${collapsed?`<div class="completed-summary">${pill(ex.skipped?'Saltato':'Completato',ex.skipped?'neutral':'')}<p>${esc(rowNumbers.length?ctx.actualSummary(ex):'Nessuna serie registrata.')}</p><button class="btn small" data-onclick="App.expandWorkoutExercise('${esc(ex.id)}')">Rivedi o correggi</button></div>`:
          `${ex.note?`<p class="small muted">${esc(ex.note)}</p>`:''}${reference.source==='history'?`<details class="exercise-history"><summary>Ultima volta · ${esc(date(reference.date))}</summary>${ctx.referencePanel(reference)}${reference.canApply?`<button class="btn small" data-onclick="App.applyReference(${ei})">Riprendi queste serie e carichi</button>`:''}</details>`:'<p class="first-reference small muted">Primo riferimento: scegli un carico gestibile e registra i risultati reali.</p>'}<div class="recommendation ${esc(recommendation.status)}"><strong>${esc(recommendation.title)}</strong><details><summary>Perché</summary><p>${esc(recommendation.message)}</p></details>${recommendation.canApply?`<button class="btn small primary" data-onclick="App.applySuggestion(${ei})">Prova ${fmt(recommendation.load)} ${ex.unit==='kg-each'?'kg / manubrio':'kg'}</button>`:''}${recommendation.status==='reps'?'<p class="small">Aumenta solo quando l’esecuzione resta controllata.</p>':''}</div>${history.length?`<details class="recent-performance"><summary>Le ultime due esecuzioni</summary>${history.map(event=>`<div class="history-mini">${esc(date(event.date))}<b>${esc(ctx.actualSummary(event.exercise))}</b></div>`).join('')}</details>`:''}<table class="set-table workout-sets"><thead><tr><th>Serie</th><th>${ex.mode==='assist'?'Assist. kg':ex.unit==='kg-each'?'Kg/man.':'Kg'}</th><th>${ex.mode==='time'?'Sec.':'Rip.'}</th><th><button class="text-button" data-onclick="App.rpeHelp()">RPE ⓘ</button></th><th><span class="sr-only">Conferma serie</span></th></tr></thead><tbody>${ex.actual.map((row,si)=>workoutRow(ex,ei,row,si)).join('')}</tbody></table><div class="set-actions"><button class="btn small" data-onclick="App.addSet(${ei})">+ Serie</button><button class="btn small ghost" data-onclick="App.removeSet(${ei})">− Ultima vuota</button><button class="btn small ghost" data-onclick="App.setNotes(${ei})">Note</button>${prefs().restTimer?`<button class="btn small ghost" data-onclick="App.startTimer(${ex.rest})">Recupero ${ex.rest}s</button>`:''}</div>`}<div class="workout-quality"><label class="field">Tecnica<select data-onchange="App.setFeeling(${ei},'technique',this.value)">${options([{id:'unknown',label:'Da indicare'},{id:'ok',label:'Controllata'},{id:'hard',label:'Da rivedere'}],ex.technique)}</select></label><label class="check"><input type="checkbox" ${ex.pain?'checked':''} data-onchange="App.setFeeling(${ei},'pain',this.checked)">Fastidio / dolore</label></div>${ex.pain?'<p class="small warning-text">Fastidio registrato. Nessun aumento suggerito per questa esecuzione.</p>':''}</section>`;
      }).join('')+
      `<div class="workout-add"><button class="btn" data-onclick="App.openCatalog('workout')">${ctx.icon('plus')} Dalla libreria</button><button class="btn" data-onclick="App.pickPersonal(-1)">I miei esercizi</button><button class="btn ghost" data-onclick="App.addFreeExercise()">Scrivi esercizio</button></div><section class="workout-finish"><p class="small muted">Le serie sono salvate progressivamente. Gli obiettivi della scheda e le sedute passate restano separati dai risultati di oggi.</p><button class="btn primary full-width" data-onclick="App.finish(false)">Concludi allenamento ${ctx.icon('check')}</button><div class="actions"><button class="btn ghost" data-onclick="App.finish(true)">Salva seduta parziale</button><button class="btn small ghost" data-onclick="App.discardDraft()">Scarta seduta</button></div></section></div>`;
    beginClockUpdates();
  }
  function setActual(ei,si,key,value) {
    const s=state().draft,ex=s?.exercises[ei];if(!ex?.actual[si])return;
    if(!['load','reps','rpe','rir'].includes(key))return;
    const v=value===''?null:Number(String(value).replace(',','.')),max=key==='load'?2000:key==='reps'?1000:10;
    if(v!==null&&(!Number.isFinite(v)||v<0||v>max||(key==='reps'&&!Number.isInteger(v)))){ctx.toast('Inserisci un valore valido tra 0 e '+max+'.');return;}
    const patch=key==='rir'?{rpe:v===null?null:10-v}:{[key]:v};
    if(['load','reps'].includes(key)&&v===null)patch.done=false;
    try{state().draft=Training.recordSet(s,ex.id,si,patch,now());commit();const button=$('done-'+ei+'-'+si);if(button&&!state().draft.exercises[ei].actual[si].done){button.classList.remove('selected');button.setAttribute('aria-pressed','false');}updateClocks();}
    catch(error){ctx.toast(error.message);}
  }
  function toggleSet(ei,si) {
    const s=state().draft,ex=s?.exercises[ei],row=ex?.actual[si];if(!row)return;
    try{
      const finishing=!row.done;state().draft=Training.recordSet(s,ex.id,si,{done:finishing},now());
      if(finishing&&prefs().restTimer&&!Training.allWorkDone(state().draft)&&ex.rest>0)state().draft.restUntil=new Date(Date.now()+ex.rest*1000).toISOString();
      if(Training.allWorkDone(state().draft))state().draft.restUntil=null;
      if(finishing&&state().draft.exercises[ei].actual.every(a=>a.done))expandedExercises.delete(ex.id);
      commit();const position=window.scrollY;renderWorkout();window.scrollTo?.(0,position);
    }catch(error){ctx.toast(error.message);}
  }
  function toggleWorkoutClock() {
    const s=state().draft;if(!s||Training.allWorkDone(s))return;
    state().draft=s.clock?.runningSince?Training.pauseClock(s,now()):Training.resumeClock(s,now());commit();renderWorkout();
  }
  function leaveWorkout() {
    if(!state().draft){show('home');return;}
    ctx.modal('La tua seduta è al sicuro','<p>Puoi lasciarla in pausa e riprenderla più tardi, oppure tornare alla home lasciando scorrere il cronometro.</p>','<button class="btn" data-onclick="App.closeModal()">Resta qui</button><button class="btn" data-onclick="App.leaveWorkoutRunning()">Lascia il tempo attivo</button><button class="btn primary" data-onclick="App.pauseWorkout()">Metti in pausa ed esci</button>');
  }
  function pauseWorkout() {if(state().draft){state().draft=Training.pauseClock(state().draft,now());state().draft.restUntil=null;commit();}ctx.closeModal();show('home');}
  function resumeWorkout() {if(!state().draft)return;if(!Training.allWorkDone(state().draft)){state().draft=Training.resumeClock(state().draft,now());commit();}show('session');}
  function startTimer(seconds) {if(!state().draft||!Number.isFinite(Number(seconds))||seconds<=0){ctx.toast('Nessun recupero impostato.');return;}state().draft.restUntil=new Date(Date.now()+Number(seconds)*1000).toISOString();commit();renderWorkout();}
  function stopTimer() {if(state().draft){state().draft.restUntil=null;commit();}if($('rest-timer'))$('rest-timer').hidden=true;}
  function addSet(ei) {
    const ex=state().draft?.exercises[ei];if(!ex)return;if(ex.actual.length>=12){ctx.toast('Massimo 12 serie per esercizio.');return;}
    ex.actual.push({load:ex.actual.at(-1)?.load??ex.load,reps:null,rir:null,rpe:null,done:false});ex.sets=ex.actual.length;ex.skipped=false;expandedExercises.add(ex.id);
    if(state().draft.clock?.stoppedAt)state().draft=Training.resumeClock(state().draft,now());commit();renderWorkout();
  }
  function removeSet(ei) {
    const ex=state().draft?.exercises[ei];if(!ex||ex.actual.length<=1)return;const last=ex.actual.at(-1);
    if(last.done||last.reps!==null||last.rir!==null||last.rpe!=null||last.note){ctx.toast('L’ultima serie contiene risultati: riaprila e correggila senza perdere i dati.');return;}
    ex.actual.pop();ex.sets=ex.actual.length;if(Training.allWorkDone(state().draft))state().draft=Training.stopClock(state().draft,now());commit();renderWorkout();
  }
  function workoutExerciseMenu(ei) {
    const ex=state().draft?.exercises[ei];if(!ex)return;
    ctx.modal(ex.name,`<div class="menu-list"><button class="choice" data-onclick="App.closeModal();App.openCatalog('replace',-1,${ei})"><strong>Sostituisci per oggi</strong><small>Le eventuali serie già inserite saranno conservate.</small></button><button class="choice" data-onclick="App.skipExercise(${ei})"><strong>${ex.skipped?'Reinserisci nella seduta':'Salta questo esercizio'}</strong><small>La scheda principale resta invariata.</small></button><button class="choice" data-onclick="App.moveWorkoutExercise(${ei},-1)"><strong>Sposta prima</strong></button><button class="choice" data-onclick="App.moveWorkoutExercise(${ei},1)"><strong>Sposta dopo</strong></button><button class="choice" data-onclick="App.closeModal();App.openDraftHistory(${ei})"><strong>Storico e progressi</strong></button></div>`);
  }
  function skipExercise(ei) {const ex=state().draft?.exercises[ei];if(!ex)return;ex.skipped=!ex.skipped;if(Training.allWorkDone(state().draft))state().draft=Training.stopClock(state().draft,now());else if(state().draft.clock?.stoppedAt)state().draft=Training.resumeClock(state().draft,now());commit();ctx.closeModal();renderWorkout();}
  function moveWorkoutExercise(ei,delta) {const list=state().draft?.exercises;if(!list?.[ei+delta])return;[list[ei],list[ei+delta]]=[list[ei+delta],list[ei]];commit();ctx.closeModal();renderWorkout();}
  function setNotes(ei) {const ex=state().draft?.exercises[ei];if(!ex)return;ctx.modal('Note · '+ex.name,`<label class="field">Note della seduta<textarea id="exercise-notes" maxlength="10000">${esc(ex.note||'')}</textarea></label>${ex.actual.map((row,si)=>`<label class="field">Serie ${si+1}<input id="set-note-${si}" maxlength="1000" value="${esc(row.note||'')}"></label>`).join('')}`,`<button class="btn primary" data-onclick="App.saveNotes(${ei})">Salva note</button>`);}
  function saveNotes(ei) {const ex=state().draft?.exercises[ei];if(!ex)return;ex.note=$('exercise-notes').value;ex.actual.forEach((row,si)=>row.note=$('set-note-'+si).value);commit('Note salvate.');ctx.closeModal();renderWorkout();}
  function finish(partial=false) {
    const draft=state().draft;if(!draft)return;const done=totalDone(draft);if(!done){ctx.toast('Registra almeno una serie prima di salvare.');return;}
    if(!partial&&!Training.allWorkDone(draft)){ctx.modal('Ci sono serie ancora aperte',`<p>Hai registrato ${done} serie. Puoi continuare, saltare gli esercizi che non farai oppure salvare la seduta come parziale.</p>`,'<button class="btn" data-onclick="App.closeModal()">Continua la seduta</button><button class="btn primary" data-onclick="App.closeModal();App.finish(true)">Salva parziale</button>');return;}
    const s=Training.stopClock(draft,now());s.restUntil=null;s.endedAt=s.clock?.stoppedAt||now();if(Date.parse(s.endedAt)<Date.parse(s.startedAt))s.endedAt=now();const skipped=s.exercises.some(ex=>ex.skipped);partial=partial||skipped;s.status=partial?'partial':'complete';
    s.advance=!partial&&!skipped&&Boolean(s.planId&&s.dayId);
    const next=copy(state());next.sessions.push(s);next.draft=null;next.demo=false;
    const errors=Training.validateState(next);if(errors.length){ctx.toast('Seduta non salvata: '+errors[0]);return;}
    ctx.setState(next);commit(partial?'Seduta parziale salvata.':'Allenamento salvato.');show('home');showCompletion(s.id);
  }
  function showCompletion(id) {
    const s=state().sessions.find(item=>item.id===id);if(!s)return;const summary=Training.finishSummary(state(),s,now());
    const muscles=summary.muscles||Analytics.muscleSummary(s);
    ctx.modal(s.status==='partial'?'Seduta parziale salvata':'Allenamento completato',`<p class="eyebrow">${esc(s.dayName)} · ${esc(date(s.endedAt))}</p><div class="metric-grid">${metricCard('Durata',durationText(summary.durationSeconds))}${metricCard('Serie',summary.completedSets)}${metricCard('Volume con kg totali',fmt(summary.volumeKg)+' kg·rip.')}${summary.volumeKgEach?metricCard('Volume per manubrio',fmt(summary.volumeKgEach)+' kg·rip.','Non sommato al volume con kg totali'):''}</div>${muscleMap(muscles,prefs().anatomy)}<div class="muscle-legend">${muscles.map(item=>`<span>${esc(muscleLabel(item.id))}<b>${item.primarySets} dirette${item.secondarySets?' · '+item.secondarySets+' indirette':''}</b></span>`).join('')}</div>${summary.calories?`<div class="notice"><b>Energia indicativa: ${fmt(summary.calories.low)}–${fmt(summary.calories.high)} kcal</b><p class="small">${esc(summary.calories.note)}</p></div>`:'<p class="small muted">La stima energetica richiede un peso corporeo recente. Puoi registrarlo in Progressi → Corpo.</p>'}${summary.records?.length?`<section class="completion-records"><h3>Nuovi riferimenti</h3>${summary.records.map(record=>`<p>${esc(record.name||record.exerciseName||record.title||'Esercizio')} · ${esc(record.message||record.label||(record.protocol+' · '+fmt(record.load)+' kg'))}</p>`).join('')}</section>`:''}<h3>La prossima volta</h3>${s.exercises.filter(ex=>ex.actual.some(a=>a.done)).map(ex=>{const advice=Training.progression(state(),ex,{asOf:now()});return `<div class="detail-ex"><b>${esc(ex.name)}</b><p>${esc(ctx.actualSummary(ex))}</p><p class="small">${esc(advice.title)} · ${esc(advice.message)}</p></div>`;}).join('')}<p class="small muted">${!s.planId?'Seduta libera: la rotazione della principale non cambia.':!s.advance?'La seduta è salvata; il prossimo giorno resta invariato perché il lavoro è parziale o contiene esercizi saltati.':'La prossima apertura proporrà il giorno successivo della scheda.'}</p>`,`<button class="btn" data-onclick="App.saveSessionAsPlan('${esc(id)}')">Salva come scheda</button>${s.planId?`<button class="btn" data-onclick="App.reviewLoads('${esc(id)}')">Rivedi i carichi della scheda</button>`:''}<button class="btn primary" data-onclick="App.closeModal()">Fatto</button>`);
  }
  function rpeHelp() {ctx.modal('RPE · quanto è stata impegnativa?', '<p>Usa una sola scala, da 0 a 10, per lo sforzo percepito della serie.</p><div class="rpe-scale"><p><b>6</b> · circa 4 ripetizioni ancora possibili</p><p><b>7</b> · circa 3 ripetizioni</p><p><b>8</b> · circa 2 ripetizioni</p><p><b>9</b> · circa 1 ripetizione</p><p><b>10</b> · nessuna altra ripetizione stimata</p></div><p class="small muted">È una stima personale, non una misurazione. Puoi lasciare il campo vuoto: il risultato viene salvato, ma la progressione resta da valutare. Gli eventuali vecchi valori RIR sono mostrati come storici e non trasformati in RPE misurati.</p>');}
  function rangeButtons(range, action) {return `<div class="range-picker" role="group" aria-label="Intervallo del grafico">${[['1m','1M'],['3m','3M'],['6m','6M'],['1y','1A'],['all','Tutto']].map(([value,label])=>`<button aria-pressed="${range===value}" data-onclick="App.${action}('${value}')">${label}</button>`).join('')}</div>`;}
  function renderProgress() {
    const tabs=[['exercise','Esercizi'],['sessions','Sedute'],['body','Corpo'],['coach','Consigli']];
    $('screen').innerHTML=ctx.heading('I tuoi progressi','La tua forza, nel tempo.')+`<div class="segmented-tabs progress-tabs" role="group" aria-label="Sezione progressi">${tabs.map(([value,label])=>`<button aria-pressed="${progressTab===value}" data-onclick="App.setProgressTab('${value}')">${label}</button>`).join('')}</div><div id="progress-content"></div>`;
    if(progressTab==='sessions')renderSessions();else if(progressTab==='body')renderBody();else if(progressTab==='coach')renderCoach();else renderExerciseProgress();
  }
  function renderExerciseProgress() {
    const entries=[...state().exercises].sort((a,b)=>a.name.localeCompare(b.name,'it'));
    if(!entries.length){$('progress-content').innerHTML='<div class="empty"><h2>Il primo risultato è il punto di partenza.</h2><p>Salva una seduta per vedere carichi, ripetizioni e progressi degli esercizi, attraverso tutte le tue schede.</p><button class="btn primary" data-onclick="App.go(\'home\')">Vai all’allenamento</button></div>';return;}
    if(!entries.some(ex=>ex.id===progressId))progressId=entries.find(ex=>ExerciseLibrary.timeline(state(),ex.id).length)?.id||entries[0].id;
    const entry=entries.find(ex=>ex.id===progressId),analysis=Analytics.exerciseProgress(state(),progressId,{range:progressRange,protocol,asOf:now()});
    const current=analysis.current,latest=analysis.latest;
    if(!['weight','assist'].includes(entry.mode)&&metric==='load')metric='totalReps';
    const metrics=[...( ['weight','assist'].includes(entry.mode)?[{id:'load',label:entry.mode==='assist'?'Assistenza (kg)':'Carico (kg)'}]:[]),{id:'totalReps',label:entry.mode==='time'?'Secondi totali':'Ripetizioni totali'},{id:'rpe',label:'RPE medio registrato'},...(entry.mode==='weight'?[{id:'volumeKg',label:entry.unit==='kg-each'?'Volume per manubrio':'Volume (kg × rip.)'}]:[])];
    if(!metrics.some(m=>m.id===metric))metric=metrics[0].id;
    const metricName=metrics.find(m=>m.id===metric)?.label,metricUnit=metric==='load'?(entry.unit==='kg-each'?'kg/man.':'kg'):metric==='rpe'?'RPE':metric==='volumeKg'?'kg·rip.':entry.mode==='time'?'s':'rip.';
    const selected=analysis.points[selectedPoint]||analysis.points.at(-1);
    $('progress-content').innerHTML=`<section class="panel progress-selector">${select('Esercizio','progress-exercise',entries.map(ex=>({id:ex.id,label:ex.name+(ex.variant?' · '+ex.variant:'')})),progressId,'data-onchange="App.selectProgressExercise(this.value)"')}<div class="form-grid two">${select('Confronta lo stesso lavoro','progress-protocol',analysis.protocols.map(p=>({id:p.id,label:p.label+' · '+p.count+' registrazioni'})),analysis.protocol,'data-onchange="App.selectProgressProtocol(this.value)"')}${select('Dato nel grafico','progress-metric',metrics,metric,'data-onchange="App.selectProgressMetric(this.value)"')}</div></section>`+
      (current?`<section class="level-card"><span class="eyebrow">LIVELLO REGISTRATO · ${esc(current.protocolLabel)}</span><div class="level-number">${current.load===null?(entry.mode==='time'?fmt(current.totalReps)+' s':entry.mode==='body'?fmt(current.totalReps)+' rip.':'Carichi variabili'):fmt(current.load)+' <small>'+esc(entry.unit==='kg-each'?'kg / manubrio':entry.mode==='assist'?'kg assistenza':'kg')+'</small>'}</div><p>Ultima esecuzione completa di questo protocollo · ${esc(date(current.date))}</p>${analysis.stale?'<p class="small">È un riferimento precedente a una pausa: verifica come ti senti nelle prime serie prima di incrementare.</p>':''}</section>`:'<div class="notice">Non c’è ancora un’esecuzione completa per questo protocollo e intervallo. Le serie parziali restano consultabili qui sotto.</div>')+
      (latest&&latest.sessionId!==current?.sessionId?`<p class="small muted">Ultima esposizione complessiva: ${esc(date(latest.date))} · ${esc(latest.protocolLabel)}${latest.partial?' · parziale':''}. Il livello qui sopra usa il protocollo selezionato.</p>`:'')+
      `<section class="panel">${rangeButtons(progressRange,'setProgressRange')}${lineChart(analysis.points,{value:metric,label:metricName,unit:metricUnit,id:'exercise-chart',selected:selectedPoint,action:'selectChartPoint'})}<p class="small muted">${esc(analysis.comparisonNote)}${metric==='load'&&entry.mode==='assist'?' Per l’assistenza, un valore inferiore può indicare maggiore difficoltà.':''}</p></section>`+
      `<div class="metric-grid">${metricCard('Variazione media',analysis.weeklyGain===null?'Dati insufficienti':(analysis.weeklyGain>0?'+':'')+fmt(analysis.weeklyGain)+' kg/settimana',analysis.weeklyGain!==null?'Dal '+date(analysis.gainStart)+' al '+date(analysis.gainEnd):'Servono estremi confrontabili distanti almeno 7 giorni')}${entry.mode==='assist'?metricCard('Assistenza nel protocollo','Meno kg = più difficoltà','Il grafico conserva i valori effettivi.'):metricCard('Record confrontabile',analysis.records.maxLoad?fmt(analysis.records.maxLoad.load)+' kg':'—',analysis.records.maxLoad?date(analysis.records.maxLoad.date):'Stesso protocollo e unità')}</div>`+
      (analysis.plateau.detected?`<section class="panel plateau-card"><span class="eyebrow">CONTROLLA LO STALLO</span><h3>Questo riferimento è fermo da più sedute.</h3><p>${esc(analysis.plateau.message)}</p><button class="btn" data-onclick="App.findAlternatives('${esc(entry.id)}')">Valuta un’alternativa</button><button class="btn small ghost" data-onclick="App.method()">Come viene rilevato</button></section>`:'')+
      (selected?`<section class="panel"><div class="row"><h3>${esc(date(selected.date))}</h3>${pill(selected.partial?'Parziale':'Completa',selected.partial?'neutral':'')}</div><p>${esc(selected.planName||'Allenamento libero')} · ${esc(selected.dayName)}</p><div class="history-sets">${selected.actual.map((row,index)=>`<div><span>Serie ${index+1}</span><b>${fmt(row.reps)}${entry.mode==='time'?' s':' rip.'}${['weight','assist'].includes(entry.mode)?' × '+fmt(row.load)+' '+(entry.unit==='kg-each'?'kg/man.':'kg'):''}</b><small>${row.rpe!=null?'RPE '+fmt(row.rpe):row.rir!=null?'RIR storico '+fmt(row.rir):'Sforzo non indicato'}</small>${row.note?'<p>'+esc(row.note)+'</p>':''}</div>`).join('')}</div>${selected.pain?'<p class="small">Fastidio registrato in questa esecuzione.</p>':''}<button class="btn small" data-onclick="App.showSession('${esc(selected.sessionId)}')">Apri seduta</button></section>`:'')+
      `<button class="btn ghost" data-onclick="App.showExercise('${esc(entry.id)}')">Definizione e storico completo</button>`;
  }
  function openProgress(id) {progressId=id;protocol=null;selectedPoint=-1;progressTab='exercise';ctx.closeModal();show('history');}
  function renderSessions() {
    const sessions=state().sessions.filter(s=>!ExerciseLibrary.isLegacyDemoSession(s)).sort((a,b)=>Date.parse(b.endedAt)-Date.parse(a.endedAt));
    $('progress-content').innerHTML=sessions.length?`<div class="history-stack">${sessions.map(ctx.sessionCard).join('')}</div>`:'<div class="empty compact"><h3>Le tue sedute compariranno qui.</h3><p>Ogni sessione conserva la scheda, gli obiettivi e le serie realmente eseguite.</p></div>';
  }
  function showSessionDetail(id) {
    const s=state().sessions.find(item=>item.id===id);if(!s)return;
    ctx.modal(s.dayName,`<p>${esc(s.planName)} · ${esc(date(s.endedAt))}</p><div class="row">${pill(s.status==='partial'?'Parziale':'Completata')}<b>${durationText(Training.elapsedSeconds(s,s.endedAt))}</b></div>${s.exercises.map(ex=>`<div class="detail-ex"><h3>${esc(ex.name)}${ex.skipped?' · saltato':''}</h3><p>Obiettivo di quella seduta: ${esc(ctx.prettyTarget(ex))}</p><p><b>Eseguito:</b> ${esc(ctx.actualSummary(ex))}</p><p class="small">${ex.actual.filter(row=>row.done).map((row,index)=>'Serie '+(index+1)+': '+(row.rpe!=null?'RPE '+fmt(row.rpe):row.rir!=null?'RIR storico '+fmt(row.rir):'sforzo non indicato')).map(esc).join(' · ')}</p>${ex.note?`<p>${esc(ex.note)}</p>`:''}${ex.actual.filter(row=>row.note).map(row=>`<p class="small">${esc(row.note)}</p>`).join('')}<p class="small muted">Tecnica: ${ex.technique==='ok'?'controllata':ex.technique==='hard'?'da rivedere':'non indicata'}${ex.pain?' · fastidio segnalato':''}</p></div>`).join('')}`,`<button class="btn" data-onclick="App.showCompletion('${esc(id)}')">Riepilogo</button><button class="btn" data-onclick="App.saveSessionAsPlan('${esc(id)}')">Crea scheda da questa seduta</button><button class="btn primary" data-onclick="App.closeModal()">Chiudi</button>`);
  }
  function renderCoach() {
    const insights=Analytics.coachInsights(state(),{asOf:now()});
    const recent=state().sessions.filter(s=>!ExerciseLibrary.isLegacyDemoSession(s)&&Date.parse(s.endedAt)<=Date.now()&&Date.now()-Date.parse(s.endedAt)<=28*86400000);
    const muscles=Analytics.muscleSummary({exercises:recent.flatMap(s=>s.exercises)});
    $('progress-content').innerHTML=`<section class="panel"><h2>Le ultime 4 settimane</h2>${muscleMap(muscles,prefs().anatomy)}<div class="muscle-legend">${muscles.map(item=>`<span>${esc(muscleLabel(item.id))}<b>${item.primarySets} serie dirette${item.secondarySets?' · '+item.secondarySets+' indirette':''}</b></span>`).join('')}</div></section>`+insights.map(item=>`<section class="panel coach-card"><span class="eyebrow">${item.muscle?esc(muscleLabel(item.muscle)):'DAL TUO DIARIO'}</span><h3>${esc(item.title)}</h3><p>${esc(item.message)}</p>${item.exerciseId?`<div class="actions"><button class="btn small" data-onclick="App.openProgress('${esc(item.exerciseId)}')">Vedi l’esercizio</button>${item.type==='plateau'?`<button class="btn small" data-onclick="App.findAlternatives('${esc(item.exerciseId)}')">Valuta alternativa</button>`:''}</div>`:''}</section>`).join('')+'<p class="small muted">Queste osservazioni descrivono i dati registrati. La mappa e i consigli non misurano il recupero fisiologico e non attribuiscono una causa a un calo di prestazione.</p>';
  }
  function findAlternatives(id) {
    const entry=ExerciseLibrary.findEntry(state(),id);if(!entry)return;
    const catalog=getCatalogExercise(entry.catalogId||entry.key);
    const matches=catalog?catalog.alternatives.map(getCatalogExercise).filter(Boolean):CATALOG.filter(ex=>entry.primaryMuscles?.includes(ex.primaryMuscle)).slice(0,6);
    ctx.modal('Valuta un’alternativa',`<p>Il tuo storico di <b>${esc(entry.name)}</b> resterà disponibile. Un’alternativa avrà un riferimento distinto: il vecchio carico non viene trasferito automaticamente.</p>${matches.length?matches.map(ex=>`<button class="choice" data-onclick="App.chooseAlternative('${esc(entry.id)}','${esc(ex.id)}')"><strong>${esc(ex.name)}</strong><small>${esc(ex.variant)}</small></button>`).join(''):'<p>Assegna il gruppo muscolare al tuo esercizio nell’editor, oppure scegli liberamente dalla libreria.</p>'}<p class="small muted">Mantenere una prestazione può essere coerente con il tuo obiettivo. Un cambio è una possibilità da valutare, non una sostituzione automatica.</p>`, '<button class="btn" data-onclick="App.closeModal()">Mantieni esercizio</button><button class="btn primary" data-onclick="App.closeModal();App.openCatalog()">Apri libreria</button>');
  }
  function chooseAlternative(entryId,catalogId) {
    const entry=ExerciseLibrary.findEntry(state(),entryId),cat=getCatalogExercise(catalogId);if(!entry||!cat)return;
    const found=[];for(const plan of state().plans)for(let di=0;di<plan.days.length;di++)for(let ei=0;ei<plan.days[di].exercises.length;ei++)if(ExerciseLibrary.findEntry(state(),plan.days[di].exercises[ei])?.id===entryId)found.push({plan,di,ei});
    if(!found.length){catalogTarget={type:'library'};ctx.closeModal();catalogDetail(catalogId);return;}
    ctx.modal('In quale giorno vuoi cambiarlo?',`<p>${esc(entry.name)} → <b>${esc(cat.name)}</b>. Apriremo la scheda in modifica: potrai controllare e salvare.</p>${found.map(({plan,di,ei})=>`<button class="choice" data-onclick="App.replacePlanOccurrence('${esc(plan.id)}',${di},${ei},'${esc(catalogId)}')"><strong>${esc(plan.name)}</strong><small>${esc(plan.days[di].name)}</small></button>`).join('')}`);
  }
  function replacePlanOccurrence(planId,di,ei,catalogId) {const plan=copy(state().plans.find(p=>p.id===planId)),cat=getCatalogExercise(catalogId);if(!plan||!cat)return;plan.days[di].exercises[ei]=toOccurrence(cat,{goal:prefs().goal,experience:prefs().experience,id:uid('ex')});ctx.closeModal();ctx.openEditor(plan,planId===state().profile.mainPlanId,planId);}

  const BODY_FIELDS=[{id:'weightKg',label:'Peso',unit:'kg',max:500,min:20},{id:'waistCm',label:'Vita',unit:'cm',max:300,min:10},{id:'chestCm',label:'Torace',unit:'cm',max:300,min:10},{id:'armCm',label:'Braccio',unit:'cm',max:300,min:10},{id:'thighCm',label:'Coscia',unit:'cm',max:300,min:10},{id:'hipCm',label:'Fianchi',unit:'cm',max:300,min:10}];
  function renderBody() {
    const trend=Analytics.bodyTrend(state(),{range:bodyRange,asOf:now()}),metricInfo=BODY_FIELDS.find(f=>f.id===bodyMetric)||BODY_FIELDS[0];
    const current=trend.current,sign=trend.changeKg>0?'+':'';
    $('progress-content').innerHTML=`<div class="section-head"><div><h2>Il tuo corpo, nel tempo</h2><p class="small muted">Peso e misure, senza giudizi sul singolo giorno.</p></div><button class="btn primary" data-onclick="App.editBody()">${ctx.icon('plus')} Registra</button></div><div class="metric-grid">${metricCard('Ultimo peso',current?fmt(current.weightKg)+' kg':'—',current?date(current.date):'Nessuna registrazione')}${metricCard('Variazione nel periodo',trend.changeKg===null?'—':sign+fmt(trend.changeKg)+' kg',trend.start?'Dal '+date(trend.start.date):'')}${metricCard('Media ultimi 7 giorni',trend.weeklyAverage===null?'—':fmt(trend.weeklyAverage)+' kg',trend.weeklyAverageCount+' giorni con misurazioni')}</div><section class="panel">${select('Dato da visualizzare','body-metric',BODY_FIELDS,bodyMetric,'data-onchange="App.setBodyMetric(this.value)"')}${rangeButtons(bodyRange,'setBodyRange')}${lineChart(trend.points,{value:bodyMetric,label:metricInfo.label,unit:metricInfo.unit,id:'body-chart',selected:bodyPoint,action:'selectBodyPoint',secondary:bodyMetric==='weightKg'?'average7d':null})}<p class="small muted">${esc(trend.note)}</p></section><section class="panel"><h3>Le tue registrazioni</h3>${state().body.length?`<div class="body-log">${[...state().body].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,90).map(row=>`<button class="body-row" data-onclick="App.editBody('${esc(row.id)}')"><span>${esc(date(row.date))}</span><strong>${row.weightKg==null?'Misure':fmt(row.weightKg)+' kg'}</strong><small>${BODY_FIELDS.filter(f=>f.id!=='weightKg'&&row[f.id]!=null).map(f=>f.label+' '+fmt(row[f.id])+' cm').join(' · ')||'Apri per modificare'}</small>${row.note?'<p>'+esc(row.note)+'</p>':''}</button>`).join('')}</div>`:'<p class="muted">Aggiungi il primo peso o una misura. Nessun dato dimostrativo viene inserito.</p>'}</section>`;
  }
  function editBody(id=null) {
    bodyEditorId=id||null;const row=id?state().body.find(item=>item.id===id):null;if(id&&!row)return;
    const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
    ctx.modal(row?'Modifica registrazione':'Peso e misure',`${field('Data','body-date',row?.date||today,'date','max="'+today+'"')}<div class="form-grid two">${BODY_FIELDS.map(f=>field(f.label+' ('+f.unit+')','body-'+f.id,row?.[f.id]??'','number',`inputmode="decimal" min="${f.min}" max="${f.max}" step="0.1" placeholder="Facoltativo"`)).join('')}</div><label class="field">Note<textarea id="body-note" maxlength="1000">${esc(row?.note||'')}</textarea></label><p class="small muted">Puoi registrare solo il peso, solo una misura o entrambi. Per confronti più utili, scegli condizioni di misurazione simili.</p><div id="body-error" role="alert" class="form-errors" hidden></div>`,`${row?`<button class="btn ghost" data-onclick="App.deleteBody('${esc(id)}')">Elimina registrazione</button>`:'<button class="btn" data-onclick="App.closeModal()">Annulla</button>'}<button class="btn primary" data-onclick="App.saveBody()">Salva</button>`);
  }
  function saveBody() {
    const row={id:bodyEditorId||uid('body'),date:$('body-date').value,note:$('body-note').value};for(const f of BODY_FIELDS)row[f.id]=numeric('body-'+f.id);
    const next=copy(state()),index=next.body.findIndex(item=>item.id===row.id);
    if(index>=0)next.body[index]=row;else next.body.push(row);
    const errors=Training.validateState(next);const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
    if(row.date>today)errors.push('Scegli una data non futura.');
    if(errors.length){$('body-error').hidden=false;$('body-error').textContent=errors[0];return;}
    ctx.setState(next);commit('Registrazione salvata.');ctx.closeModal();progressTab='body';show('history');
  }
  function deleteBody(id) {ctx.confirm('Eliminare questa registrazione?','<p>Verrà eliminata solo questa misura. Le altre date restano nel diario.</p>',()=>{state().body=state().body.filter(row=>row.id!==id);commit('Registrazione eliminata.');progressTab='body';show('history');},'Elimina misura');}
  function method() {
    ctx.modal('Progressioni spiegate',`<p>IRONVALE usa i tuoi risultati effettivi per la stessa variante e unità. Ogni proposta è facoltativa.</p><ol class="sources"><li><b>Il riferimento ti segue.</b> Lo stesso esercizio con la stessa variante mantiene lo storico attraverso schede e giorni diversi. Cambiare macchina, variante o unità richiede un confronto distinto.</li><li><b>RPE nelle nuove serie.</b> È lo sforzo percepito da 0 a 10. Gli eventuali RIR storici restano etichettati come tali; per le regole possono essere letti come equivalenti derivati, senza riscrivere il passato.</li><li><b>Il tuo profilo di crescita.</b> Graduale: 3 sedute confrontabili. Bilanciato: 2. Dinamico: 1. Personalizzato: da 1 a 6. Per aumentare servono serie complete al limite alto, carichi coerenti, tecnica controllata, nessun dolore e sforzo entro il limite più prudente fra il profilo e l’obiettivo RPE dell’esercizio, se indicato.</li><li><b>Prima ripetizioni, poi peso.</b> Se il range non è consolidato può essere proposta una ripetizione nella serie più debole. Il peso viene proposto soltanto dopo le conferme previste; aumenti sopra il 10% richiedono revisione manuale.</li><li><b>Dopo una pausa.</b> Il vecchio carico rimane visibile con la data. Oltre 28 giorni non viene trattato come prova che sei pronto ad aumentare.</li><li><b>Stallo.</b> Cerchiamo almeno 4 sedute comparabili su 21 giorni, considerando carico, ripetizioni e sforzo. Il mantenimento può essere il tuo obiettivo: l’alternativa non viene mai applicata da sola.</li><li><b>Grafici onesti.</b> 4×10 e 3×5 sono protocolli separati. La variazione media usa la differenza tra risultati confrontabili divisa per le settimane realmente trascorse. Non predice il futuro.</li></ol><div class="notice">Soglie, finestre temporali e randomizzazione sono regole trasparenti dell’app. La ricerca sostiene l’individualizzazione e la progressione, non certifica questo software come algoritmo clinico.</div><h3>Fonti</h3><ul class="sources"><li><a href="https://pubmed.ncbi.nlm.nih.gov/41843416/" target="_blank" rel="noopener noreferrer">ACSM 2026 · prescrizione dell’allenamento con resistenze</a></li><li><a href="https://pubmed.ncbi.nlm.nih.gov/36199287/" target="_blank" rel="noopener noreferrer">Plotkin e colleghi, 2022 · progressione del carico e delle ripetizioni</a></li><li><a href="https://pubmed.ncbi.nlm.nih.gov/26049792/" target="_blank" rel="noopener noreferrer">Zourdos e colleghi · scala RPE per l’allenamento con resistenze</a></li><li><a href="https://pacompendium.com/conditioning-exercise/" target="_blank" rel="noopener noreferrer">Compendium 2024 · scenari energetici MET</a></li></ul>`);
  }
  const api={openProfiles,chooseProfile:id=>command('select-profile',{id}),createGroupDialog,createGroup,joinGroupDialog,joinGroup,inviteDevice,copyInvite,preferenceChanged,saveTrainingChoices,renameProfileDialog,saveProfileIdentity,findLegacy,setUpdateStatus,sharePlan,confirmShare,
    openCatalog,leaveCatalog,catalogDetail,useCatalog,searchCatalog:value=>{catalogQuery=value;catalogLimit=24;renderCatalogResults();},filterCatalog:value=>{catalogMuscle=value;catalogLimit=24;renderCatalogResults();},moreCatalog:()=>{catalogLimit+=24;renderCatalogResults();},
    generatorSetup,generateWorkout,setGenerated,regenerateAll,regenerateExercise,setGeneratedName:value=>{if(generated)generated.name=value;},editGenerated,saveGenerated,prepareGeneratedDay,startGeneratedDay,
    setActual,toggleSet,toggleWorkoutClock,leaveWorkout,pauseWorkout,leaveWorkoutRunning:()=>{ctx.closeModal();show('home');},resume:resumeWorkout,startTimer,stopTimer,addSet,removeSet,workoutExerciseMenu,skipExercise,moveWorkoutExercise,setNotes,saveNotes,finish,showCompletion,rpeHelp,
    expandWorkoutExercise:id=>{expandedExercises.add(id);renderWorkout();},showSession:showSessionDetail,openProgress,
    setProgressTab:value=>{progressTab=value;renderProgress();},setProgressRange:value=>{progressRange=value;selectedPoint=-1;renderExerciseProgress();},selectProgressExercise:value=>{progressId=value;protocol=null;selectedPoint=-1;renderExerciseProgress();},selectProgressProtocol:value=>{protocol=value;selectedPoint=-1;renderExerciseProgress();},selectProgressMetric:value=>{metric=value;renderExerciseProgress();},selectChartPoint:index=>{selectedPoint=index;renderExerciseProgress();},
    setBodyRange:value=>{bodyRange=value;bodyPoint=-1;renderBody();},setBodyMetric:value=>{bodyMetric=value;renderBody();},selectBodyPoint:index=>{bodyPoint=index;renderBody();},editBody,saveBody,deleteBody,findAlternatives,chooseAlternative,replacePlanOccurrence,method,
    dispose:()=>{if(clockHandle!==null)clearInterval(clockHandle);clockHandle=null;}
  };
  return {api,checkView,renderWorkout,renderProgress,renderProfile,accountSection,beginClockUpdates,
    onAccountChanged:()=>{if(ctx.getView()==='profiles')renderProfiles();else if(ctx.getView()==='profile'){const panel=$('cloud-account-panel');if(panel)panel.outerHTML=accountSection();}},
    resetTransient:()=>{expandedExercises.clear();preparedDay=null;generated=null;progressId='';protocol=null;selectedPoint=-1;},
    hasPending:()=>Boolean(generated||preparedDay)
  };
}
