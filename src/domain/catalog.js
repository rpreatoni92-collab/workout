/** IRONVALE catalog v2. Stable identities, original coaching cues, no personal data. */
const freeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value); for (const child of Object.values(value)) freeze(child);
  }
  return value;
};
export const CATALOG_VERSION = 2;
export const MUSCLES = freeze([
  { id: 'chest', label: 'Petto' }, { id: 'back', label: 'Dorso' },
  { id: 'shoulders', label: 'Spalle' }, { id: 'biceps', label: 'Bicipiti' },
  { id: 'triceps', label: 'Tricipiti' }, { id: 'quadriceps', label: 'Quadricipiti' },
  { id: 'hamstrings', label: 'Femorali' }, { id: 'glutes', label: 'Glutei' },
  { id: 'calves', label: 'Polpacci' }, { id: 'core', label: 'Addome e core' },
  { id: 'forearms', label: 'Avambracci e presa' }, { id: 'posterior', label: 'Catena posteriore e lombari' }
]);
export const EQUIPMENT = freeze([
  { id: 'bodyweight', label: 'Corpo libero' }, { id: 'barbell', label: 'Bilanciere e rack' },
  { id: 'dumbbells', label: 'Manubri' }, { id: 'bench', label: 'Panca regolabile' },
  { id: 'machine', label: 'Macchine' }, { id: 'cable', label: 'Cavi' },
  { id: 'smith', label: 'Multipower' }, { id: 'pullup_bar', label: 'Sbarra per trazioni' },
  { id: 'bands', label: 'Elastici' }, { id: 'slider', label: 'Dischi scorrevoli' },
  { id: 'swiss_ball', label: 'Fitball' }
]);
export const GOALS = freeze([
  { id: 'strength', label: 'Forza' }, { id: 'hypertrophy', label: 'Massa muscolare' },
  { id: 'endurance', label: 'Resistenza muscolare' }, { id: 'maintenance', label: 'Mantenimento' },
  { id: 'toning', label: 'Tono muscolare' }, { id: 'fat_loss', label: 'Supporto al dimagrimento' }
]);
const equipmentLabel = id => EQUIPMENT.find(item => item.id === id)?.label || id;

/** Templates are conservative product choices informed by the sources in docs/PROGRAMMAZIONE.md. */
export function prescription(exercise, goal = 'hypertrophy', options = {}) {
  const ex = typeof exercise === 'string' ? getCatalogExercise(exercise) : exercise;
  if (!ex) throw new RangeError('Esercizio non presente nel catalogo.');
  const recognized = GOALS.some(item => item.id === goal);
  if (!recognized) throw new RangeError('Obiettivo non riconosciuto.');
  const effective = goal === 'toning' ? 'hypertrophy' : goal === 'fat_loss' ? 'maintenance' : goal;
  const novice = ['beginner', 'novice', 'principiante'].includes(options.experience);
  const compound = ex.mechanics === 'compound';
  let result;
  if (ex.mode === 'time') result = { sets: 2, min: 20, max: 40, rest: 60, targetRPE: 7 };
  else if (effective === 'strength') result = compound
    ? { sets: 3, min: novice ? 8 : 4, max: novice ? 10 : 6, rest: novice ? 120 : 180, targetRPE: novice ? 7 : 8 }
    : { sets: 2, min: 8, max: 12, rest: 90, targetRPE: 7 };
  else if (effective === 'endurance') result = { sets: 2, min: 15, max: 20, rest: compound ? 90 : 60, targetRPE: 7 };
  else if (effective === 'maintenance') result = { sets: 2, min: 8, max: 12, rest: compound ? 120 : 75, targetRPE: 7 };
  else result = { sets: 3, min: compound ? 8 : 10, max: compound ? 12 : 15, rest: compound ? 120 : 90, targetRPE: 8 };
  if (novice) { result.sets = 2; result.targetRPE = Math.min(result.targetRPE, 7); }
  // Complex hinges and Nordic curls are not prescribed as long fatiguing sets.
  if (ex.lowRep && ex.mode !== 'time') { result.min = Math.min(result.min, 6); result.max = Math.min(result.max, 10); result.rest = Math.max(result.rest, 120); }
  if (options.compact) result.sets = Math.min(result.sets, 2);
  return { ...result, rir: 10 - result.targetRPE, goal, effectiveGoal: effective };
}

function item(slug, name, primary, secondary, equipment, pattern, instructions, extra = {}) {
  const unit = extra.unit || (equipment.includes('dumbbells') ? 'kg-each' : 'kg-total');
  const mode = extra.mode || 'weight';
  return {
    id: `iv-${slug}`, name, primaryMuscle: primary, primaryMuscles: [primary], secondaryMuscles: secondary,
    equipment, pattern, mechanics: extra.mechanics || 'isolation', difficulty: extra.difficulty || 'beginner',
    mode, unit: mode === 'body' ? 'body' : mode === 'time' ? 'sec' : unit,
    step: equipment.includes('dumbbells') ? 1 : 2.5, variant: extra.variant || equipment.map(equipmentLabel).join(' · '),
    instructions, perSide: false, lowRep: false, ...extra, alternatives: [], catalogVersion: CATALOG_VERSION
  };
}
const C = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'chest', secondary, equipment, pattern, instructions, extra);
const B = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'back', secondary, equipment, pattern, instructions, extra);
const S = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'shoulders', secondary, equipment, pattern, instructions, extra);
const I = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'biceps', secondary, equipment, pattern, instructions, extra);
const T = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'triceps', secondary, equipment, pattern, instructions, extra);
const Q = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'quadriceps', secondary, equipment, pattern, instructions, extra);
const H = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'hamstrings', secondary, equipment, pattern, instructions, extra);
const G = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'glutes', secondary, equipment, pattern, instructions, extra);
const V = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'calves', secondary, equipment, pattern, instructions, extra);
const A = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'core', secondary, equipment, pattern, instructions, extra);
const F = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'forearms', secondary, equipment, pattern, instructions, extra);
const P = (slug, name, secondary, equipment, pattern, instructions, extra) => item(slug, name, 'posterior', secondary, equipment, pattern, instructions, extra);
const raw = [
  C('bench-press', 'Panca piana con bilanciere', ['triceps', 'shoulders'], ['barbell', 'bench'], 'horizontal_push', ['Piedi stabili a terra e scapole appoggiate alla panca.', 'Scendi verso il torace con avambracci circa verticali e risali senza rimbalzo.', 'Usa i supporti di sicurezza o uno spotter quando il carico lo richiede.'], { mechanics: 'compound', difficulty: 'intermediate' }),
  C('db-bench', 'Panca piana con manubri', ['triceps', 'shoulders'], ['dumbbells', 'bench'], 'horizontal_push', ['Porta i manubri ai lati del torace mantenendo i polsi sopra i gomiti.', 'Spingi senza urtare i manubri e torna lentamente alla profondità controllabile.', 'Registra il peso di un solo manubrio.'], { mechanics: 'compound' }),
  C('incline-db-bench', 'Panca inclinata con manubri', ['triceps', 'shoulders'], ['dumbbells', 'bench'], 'incline_push', ['Regola la panca a circa 15–30 gradi e mantieni il torace stabile.', 'Spingi verso l’alto senza sollevare le spalle verso le orecchie.', 'Mantieni la stessa inclinazione nelle sedute confrontate.'], { mechanics: 'compound' }),
  C('incline-barbell-bench', 'Panca inclinata con bilanciere', ['triceps', 'shoulders'], ['barbell', 'bench'], 'incline_push', ['Imposta una lieve inclinazione e una presa stabile e simmetrica.', 'Scendi verso la parte alta del torace senza perdere l’appoggio delle scapole.', 'Usa fermi di sicurezza adeguati.'], { mechanics: 'compound', difficulty: 'intermediate' }),
  C('chest-press', 'Chest press alla macchina', ['triceps', 'shoulders'], ['machine'], 'horizontal_push', ['Regola il sedile con le impugnature all’altezza del petto.', 'Spingi mantenendo schiena e scapole sullo schienale.', 'Annota macchina e regolazione: carichi di macchine diverse non sono equivalenti.'], { mechanics: 'compound' }),
  C('cable-fly', 'Croci ai cavi in piedi', ['shoulders'], ['cable'], 'chest_fly', ['Stabilisci una posizione sfalsata e una lieve flessione dei gomiti.', 'Avvicina le mani davanti al petto senza trasformare il gesto in una spinta.', 'Mantieni tronco fermo e apertura confortevole.'], { unit: 'kg-each' }),
  C('pec-deck', 'Pec deck', ['shoulders'], ['machine'], 'chest_fly', ['Regola il sedile per tenere i gomiti poco sotto l’altezza delle spalle.', 'Chiudi le braccia senza staccare il torace dallo schienale.', 'Apri solo fin dove mantieni controllo e comfort.']),
  C('db-fly', 'Croci su panca con manubri', ['shoulders'], ['dumbbells', 'bench'], 'chest_fly', ['Tieni i gomiti leggermente flessi e conserva quell’angolo.', 'Apri le braccia con carico contenuto e profondità controllata.', 'Riporta i manubri sopra il torace senza slancio.'], { difficulty: 'intermediate' }),
  C('push-up', 'Piegamenti a terra', ['triceps', 'shoulders', 'core'], ['bodyweight'], 'horizontal_push', ['Mani poco più larghe delle spalle e corpo in linea.', 'Avvicina il torace al pavimento senza cedere con il bacino.', 'Completa solo le ripetizioni con ampiezza controllata.'], { mechanics: 'compound', mode: 'body' }),
  C('incline-push-up', 'Piegamenti con mani su panca', ['triceps', 'shoulders', 'core'], ['bench'], 'horizontal_push', ['Appoggia le mani su una panca stabile e non scorrevole.', 'Mantieni il corpo allineato e scendi con il petto verso il bordo.', 'Per confrontare le sedute usa la stessa altezza di appoggio.'], { mechanics: 'compound', mode: 'body' }),

  B('lat-pulldown', 'Lat machine presa prona', ['biceps', 'forearms'], ['machine'], 'vertical_pull', ['Blocca le cosce e mantieni una lieve inclinazione del busto.', 'Porta la barra davanti al petto dirigendo i gomiti verso il basso.', 'Risalita controllata; evita tirate dietro la nuca e oscillazioni.'], { mechanics: 'compound' }),
  B('neutral-lat-pulldown', 'Lat machine presa neutra', ['biceps', 'forearms'], ['machine'], 'vertical_pull', ['Usa impugnature parallele e un appoggio stabile delle cosce.', 'Tira i gomiti verso i fianchi senza iperestendere il tronco.', 'Mantieni la stessa impugnatura nelle sedute confrontate.'], { mechanics: 'compound' }),
  B('pull-up', 'Trazioni presa prona', ['biceps', 'forearms', 'core'], ['pullup_bar'], 'vertical_pull', ['Parti da una sospensione controllata con addome attivo.', 'Porta il petto verso la sbarra senza slanci delle gambe.', 'Usa una variante assistita se non controlli salita e discesa.'], { mechanics: 'compound', mode: 'body', difficulty: 'intermediate' }),
  B('assisted-pull-up', 'Trazioni assistite alla macchina', ['biceps', 'forearms'], ['machine'], 'vertical_pull', ['Regola l’assistenza prima di salire sulla piattaforma.', 'Tira senza spingere con le gambe e controlla la discesa.', 'I kg registrati sono assistenza: meno assistenza significa maggiore richiesta.'], { mechanics: 'compound', mode: 'assist' }),
  B('cable-row', 'Rematore al cavo basso', ['biceps', 'shoulders', 'forearms'], ['cable'], 'horizontal_pull', ['Piedi stabili e busto fermo con colonna in posizione confortevole.', 'Porta l’impugnatura verso l’addome accompagnando le scapole.', 'Evita di produrre ogni ripetizione con un’oscillazione del tronco.'], { mechanics: 'compound' }),
  B('db-row', 'Rematore con manubrio e appoggio', ['biceps', 'forearms'], ['dumbbells', 'bench'], 'horizontal_pull', ['Appoggia una mano sulla panca e stabilizza il bacino.', 'Porta il gomito verso il fianco mantenendo il busto fermo.', 'Esegui le ripetizioni indicate per lato; kg del singolo manubrio.'], { mechanics: 'compound', perSide: true }),
  B('chest-supported-row', 'Rematore con manubri su panca inclinata', ['biceps', 'shoulders'], ['dumbbells', 'bench'], 'horizontal_pull', ['Appoggia il torace alla panca inclinata con piedi stabili.', 'Tira i gomiti indietro senza staccare il petto dal supporto.', 'Lascia muovere le scapole mantenendo controllo nella discesa.'], { mechanics: 'compound' }),
  B('machine-row', 'Rematore alla macchina con supporto toracico', ['biceps', 'shoulders'], ['machine'], 'horizontal_pull', ['Regola il supporto per raggiungere le maniglie senza arrotondare eccessivamente il tronco.', 'Tira mantenendo il petto appoggiato.', 'Registra la regolazione della macchina nelle note.'], { mechanics: 'compound' }),
  B('straight-arm-pulldown', 'Pulldown a braccia tese', ['triceps', 'core'], ['cable'], 'shoulder_extension', ['Mantieni i gomiti appena flessi e il tronco stabile.', 'Porta la barra dalle spalle verso le cosce con un arco controllato.', 'Non trasformare il movimento in un’estensione dei gomiti.']),
  B('inverted-row', 'Rematore inverso al multipower', ['biceps', 'shoulders', 'core'], ['smith'], 'horizontal_pull', ['Blocca la barra in posizione e verifica l’aggancio prima di sospenderti.', 'Tira il petto verso la barra mantenendo il corpo allineato.', 'Annota altezza della barra e posizione dei piedi per ripetere la difficoltà.'], { mechanics: 'compound', mode: 'body' }),

  S('db-shoulder-press', 'Shoulder press con manubri', ['triceps'], ['dumbbells', 'bench'], 'vertical_push', ['Siediti con schienale quasi verticale e piedi stabili.', 'Spingi i manubri sopra le spalle senza accentuare l’arco lombare.', 'Scendi alla profondità che controlli senza dolore.'], { mechanics: 'compound' }),
  S('barbell-overhead-press', 'Military press con bilanciere', ['triceps', 'core'], ['barbell'], 'vertical_push', ['Mantieni addome e glutei attivi, con barra davanti alle spalle.', 'Spingi sopra la testa lasciando passare la barra vicino al viso.', 'Evita di trasformare la spinta in un’estensione marcata della schiena.'], { mechanics: 'compound', difficulty: 'intermediate' }),
  S('machine-shoulder-press', 'Shoulder press alla macchina', ['triceps'], ['machine'], 'vertical_push', ['Regola il sedile con le impugnature poco sopra le spalle.', 'Spingi mantenendo il tronco appoggiato e i polsi allineati.', 'Non forzare l’ampiezza oltre il tuo controllo.'], { mechanics: 'compound' }),
  S('db-lateral-raise', 'Alzate laterali con manubri', [], ['dumbbells'], 'shoulder_abduction', ['Tieni i gomiti leggermente piegati e il busto fermo.', 'Solleva le braccia lateralmente con traiettoria confortevole fino a circa altezza spalle.', 'Scendi lentamente senza slancio iniziale.']),
  S('cable-lateral-raise', 'Alzata laterale al cavo', [], ['cable'], 'shoulder_abduction', ['Posiziona il cavo in basso e stabilizza il busto.', 'Allontana il braccio dal fianco senza sollevare la spalla verso l’orecchio.', 'Esegui le ripetizioni per lato mantenendo uguale distanza dal cavo.'], { perSide: true }),
  S('machine-lateral-raise', 'Alzate laterali alla macchina', [], ['machine'], 'shoulder_abduction', ['Allinea il sedile al fulcro della macchina e appoggia i gomiti ai cuscinetti.', 'Solleva senza spingere con il busto.', 'Controlla il ritorno evitando di appoggiare bruscamente i pesi.']),
  S('reverse-pec-deck', 'Reverse pec deck', ['back'], ['machine'], 'rear_delt', ['Siediti rivolto allo schienale con il torace appoggiato.', 'Apri le braccia mantenendo una lieve flessione dei gomiti.', 'Evita di sollevare le spalle o spingere in avanti la testa.']),
  S('rear-delt-db-fly', 'Alzate posteriori con manubri su panca', ['back'], ['dumbbells', 'bench'], 'rear_delt', ['Appoggia il torace alla panca inclinata.', 'Apri i gomiti lateralmente con carico contenuto.', 'Mantieni collo rilassato e discesa controllata.']),
  S('face-pull', 'Face pull al cavo', ['back'], ['cable'], 'rear_delt', ['Regola la carrucola all’altezza del viso.', 'Tira la corda verso il volto separando le mani, senza inclinare il tronco.', 'Usa un carico che consenta controllo di spalle e scapole.']),
  S('db-front-raise', 'Alzata frontale alternata con manubri', ['chest'], ['dumbbells'], 'shoulder_flexion', ['Solleva un manubrio davanti al corpo senza slanciare il busto.', 'Fermati circa all’altezza della spalla.', 'Conta le ripetizioni per braccio e alterna in modo controllato.'], { perSide: true }),

  I('barbell-curl', 'Curl con bilanciere', ['forearms'], ['barbell'], 'elbow_flexion_supinated', ['Mantieni gomiti vicini ai fianchi e polsi stabili.', 'Fletti i gomiti senza spingere il bacino in avanti.', 'Scendi fino all’estensione controllata, senza lasciar cadere la barra.']),
  I('ez-curl', 'Curl con bilanciere EZ', ['forearms'], ['barbell'], 'elbow_flexion_supinated', ['Usa una presa che lasci i polsi in posizione confortevole.', 'Solleva la barra mantenendo fermi i gomiti.', 'Registra il peso totale, inclusa la barra.'], { variant: 'Bilanciere EZ' }),
  I('db-curl', 'Curl alternato con manubri', ['forearms'], ['dumbbells'], 'elbow_flexion_supinated', ['Parti con i gomiti vicini al busto.', 'Fletti un braccio alla volta senza oscillare con il tronco.', 'Conta le ripetizioni per lato e registra i kg di un manubrio.'], { perSide: true }),
  I('incline-db-curl', 'Curl con manubri su panca inclinata', ['forearms'], ['dumbbells', 'bench'], 'elbow_flexion_supinated', ['Appoggia la schiena alla panca e lascia le braccia lungo il corpo.', 'Fletti i gomiti senza portarli in avanti.', 'Mantieni una discesa controllata e un’inclinazione ripetibile.']),
  I('hammer-curl', 'Hammer curl con manubri', ['forearms'], ['dumbbells'], 'elbow_flexion_neutral', ['Mantieni i palmi rivolti uno verso l’altro.', 'Solleva i manubri senza cambiare orientamento del polso.', 'Evita oscillazioni delle spalle.']),
  I('cable-curl', 'Curl al cavo basso con barra', ['forearms'], ['cable'], 'elbow_flexion_supinated', ['Posizionati vicino al cavo con piedi stabili.', 'Fletti i gomiti mantenendoli accanto al busto.', 'Controlla il ritorno senza trascinare le spalle in avanti.']),
  I('rope-hammer-curl', 'Curl a martello con corda', ['forearms'], ['cable'], 'elbow_flexion_neutral', ['Afferra le estremità della corda con presa neutra.', 'Fletti i gomiti lasciando il busto fermo.', 'Non separare forzatamente i polsi nella parte alta.']),
  I('preacher-curl', 'Curl alla panca Scott con EZ', ['forearms'], ['barbell', 'bench'], 'elbow_flexion_supinated', ['Appoggia bene la parte alta delle braccia al supporto Scott.', 'Fletti senza staccare i gomiti dal cuscino.', 'Nella discesa evita rimbalzi o un’estensione forzata.'], { variant: 'Bilanciere EZ · supporto Scott', difficulty: 'intermediate', requirementsNote: 'Richiede un supporto Scott, non una normale panca piana.' }),
  I('machine-curl', 'Curl alla macchina', ['forearms'], ['machine'], 'elbow_flexion_supinated', ['Allinea il gomito al perno della macchina.', 'Mantieni braccia e tronco appoggiati mentre fletti.', 'Regola sedile e ampiezza prima di aumentare il carico.']),
  I('concentration-curl', 'Curl di concentrazione', ['forearms'], ['dumbbells', 'bench'], 'elbow_flexion_supinated', ['Da seduto appoggia il braccio all’interno della coscia.', 'Fletti il gomito senza ruotare il busto.', 'Ripeti lo stesso numero di ripetizioni per lato.'], { perSide: true }),

  T('rope-pushdown', 'Pushdown con corda', [], ['cable'], 'elbow_extension', ['Tieni i gomiti vicini ai fianchi e le spalle ferme.', 'Estendi i gomiti senza spingere con il busto.', 'Ritorna lentamente mantenendo i gomiti nella stessa posizione.']),
  T('bar-pushdown', 'Pushdown con barra', [], ['cable'], 'elbow_extension', ['Afferra la barra con polsi in linea con gli avambracci.', 'Distendi le braccia senza ruotare le spalle in avanti.', 'Mantieni il tronco stabile durante tutta la serie.']),
  T('single-cable-pushdown', 'Pushdown singolo al cavo', [], ['cable'], 'elbow_extension', ['Stabilizza il gomito accanto al fianco.', 'Estendi un braccio alla volta con polso neutro.', 'Conta le ripetizioni per lato e mantieni uguale posizione del corpo.'], { perSide: true }),
  T('overhead-cable-extension', 'Estensioni sopra la testa al cavo', [], ['cable'], 'overhead_elbow_extension', ['Posizionati in appoggio stabile con il cavo dietro di te.', 'Fletti e distendi i gomiti mantenendo ferme le braccia.', 'Usa una posizione della spalla confortevole e non inarcare la schiena.']),
  T('db-overhead-extension', 'Estensione sopra la testa con un manubrio', [], ['dumbbells', 'bench'], 'overhead_elbow_extension', ['Sostieni un manubrio con entrambe le mani in posizione stabile.', 'Fletti i gomiti senza perdere l’allineamento del tronco.', 'Registra il peso dell’unico manubrio utilizzato.'], { unit: 'kg-total' }),
  T('ez-skull-crusher', 'French press con bilanciere EZ', [], ['barbell', 'bench'], 'lying_elbow_extension', ['Sdraiati sulla panca con braccia stabili sopra il torace.', 'Fletti i gomiti facendo scendere la barra in modo controllato.', 'Usa un carico gestibile e non lasciare oscillare i gomiti.'], { difficulty: 'intermediate', variant: 'Bilanciere EZ · panca' }),
  T('db-lying-extension', 'Estensioni da sdraiato con manubri', [], ['dumbbells', 'bench'], 'lying_elbow_extension', ['Tieni i manubri con presa neutra e braccia stabili.', 'Fletti i gomiti portando i manubri ai lati della testa.', 'Estendi senza urtare i pesi e controlla la discesa.']),
  T('machine-triceps-extension', 'Estensioni tricipiti alla macchina', [], ['machine'], 'elbow_extension', ['Allinea i gomiti al fulcro della macchina.', 'Distendi le braccia mantenendo il busto appoggiato.', 'Non forzare il blocco articolare a fine corsa.']),
  T('close-grip-bench', 'Panca con presa stretta', ['chest', 'shoulders'], ['barbell', 'bench'], 'horizontal_push', ['Usa una presa circa alla larghezza delle spalle, senza esasperarla.', 'Scendi mantenendo polsi e avambracci allineati.', 'Spingi con fermi di sicurezza adeguati.'], { mechanics: 'compound', difficulty: 'intermediate' }),
  T('close-grip-push-up', 'Piegamenti con presa stretta', ['chest', 'shoulders', 'core'], ['bodyweight'], 'horizontal_push', ['Posiziona le mani circa sotto le spalle.', 'Scendi con gomiti vicini al corpo mantenendo il bacino allineato.', 'Riduci la difficoltà usando un appoggio rialzato stabile.'], { mechanics: 'compound', mode: 'body' }),

  Q('back-squat', 'Squat con bilanciere', ['glutes', 'core', 'posterior'], ['barbell'], 'knee_dominant', ['Imposta piedi e presa stabili nel rack, con barre di sicurezza.', 'Scendi fino alla profondità controllabile mantenendo il piede ben appoggiato.', 'Risali senza perdere stabilità di tronco e ginocchia.'], { mechanics: 'compound', difficulty: 'intermediate' }),
  Q('goblet-squat', 'Goblet squat con manubrio', ['glutes', 'core'], ['dumbbells'], 'knee_dominant', ['Sostieni un manubrio davanti al petto.', 'Scendi mantenendo il peso distribuito sul piede e il busto stabile.', 'Registra il peso totale dell’unico manubrio.'], { mechanics: 'compound', unit: 'kg-total' }),
  Q('leg-press', 'Leg press a 45 gradi', ['glutes'], ['machine'], 'knee_dominant', ['Regola sedile e fermi prima della serie.', 'Scendi senza staccare il bacino dallo schienale.', 'Spingi senza bloccare violentemente le ginocchia; confronta solo la stessa macchina.'], { mechanics: 'compound' }),
  Q('hack-squat', 'Hack squat alla macchina', ['glutes'], ['machine'], 'knee_dominant', ['Appoggia schiena e spalle ai supporti e verifica i fermi.', 'Scendi con i talloni appoggiati e ginocchia in traiettoria stabile.', 'Scegli una profondità controllata senza sollevare il bacino.'], { mechanics: 'compound' }),
  Q('leg-extension', 'Leg extension', [], ['machine'], 'knee_extension', ['Allinea il ginocchio al fulcro e regola il cuscinetto sopra la caviglia.', 'Estendi le ginocchia con movimento controllato.', 'Evita slanci del busto o rimbalzi nella discesa.']),
  Q('single-leg-extension', 'Leg extension singola', [], ['machine'], 'knee_extension', ['Regola la macchina come nella variante bilaterale.', 'Estendi una gamba alla volta mantenendo il bacino fermo.', 'Conta le ripetizioni per gamba; non sommare i carichi dei due lati.'], { perSide: true }),
  Q('db-split-squat', 'Split squat con manubri', ['glutes', 'core'], ['dumbbells'], 'unilateral_knee', ['Assumi una posizione sfalsata stabile.', 'Scendi verticalmente flettendo entrambe le ginocchia.', 'Spingi soprattutto con la gamba davanti; ripetizioni per lato.'], { mechanics: 'compound', perSide: true }),
  Q('bulgarian-split-squat', 'Squat bulgaro con manubri', ['glutes', 'core'], ['dumbbells', 'bench'], 'unilateral_knee', ['Appoggia il piede posteriore su una panca stabile, non troppo alta.', 'Scendi mantenendo equilibrio e appoggio del piede anteriore.', 'Completa le ripetizioni per lato; riduci il carico se perdi stabilità.'], { mechanics: 'compound', difficulty: 'intermediate', perSide: true }),
  Q('db-step-up', 'Step-up con manubri', ['glutes', 'calves'], ['dumbbells', 'bench'], 'unilateral_knee', ['Usa un rialzo stabile ad altezza controllabile.', 'Sali spingendo con il piede sul rialzo, senza saltare dalla gamba a terra.', 'Scendi lentamente; conta le ripetizioni per gamba.'], { mechanics: 'compound', perSide: true }),
  Q('bodyweight-squat', 'Squat a corpo libero', ['glutes', 'core'], ['bodyweight'], 'knee_dominant', ['Piedi in una posizione stabile e confortevole.', 'Scendi mantenendo i talloni appoggiati e ginocchia controllate.', 'Risalita regolare senza rimbalzo.'], { mechanics: 'compound', mode: 'body' }),

  H('seated-leg-curl', 'Leg curl da seduto', ['calves'], ['machine'], 'knee_flexion', ['Allinea il ginocchio al fulcro e blocca le cosce con il cuscinetto.', 'Fletti le ginocchia senza sollevare il bacino.', 'Ritorna lentamente mantenendo il busto appoggiato.']),
  H('lying-leg-curl', 'Leg curl da sdraiato', ['calves'], ['machine'], 'knee_flexion', ['Allinea le ginocchia al fulcro e il cuscinetto sopra i talloni.', 'Fletti senza inarcare la zona lombare.', 'Controlla il ritorno senza perdere il contatto con il supporto.']),
  H('single-seated-leg-curl', 'Leg curl da seduto singolo', ['calves'], ['machine'], 'knee_flexion', ['Regola i supporti prima di lavorare con una gamba.', 'Mantieni il bacino fermo mentre fletti il ginocchio.', 'Ripetizioni per lato, con la stessa regolazione della macchina.'], { perSide: true }),
  H('standing-leg-curl', 'Leg curl in piedi alla macchina', ['calves'], ['machine'], 'knee_flexion', ['Appoggia il tronco al supporto e allinea il ginocchio al fulcro.', 'Porta il tallone verso il gluteo senza spostare l’anca.', 'Completa la serie per ogni lato.'], { perSide: true }),
  H('cable-leg-curl', 'Leg curl in piedi al cavo', ['calves'], ['cable'], 'knee_flexion', ['Fissa la cavigliera e tieniti a un supporto stabile.', 'Fletti il ginocchio mantenendo la coscia ferma.', 'Conta le ripetizioni per lato ed evita movimenti del bacino.'], { perSide: true }),
  H('barbell-rdl', 'Stacco rumeno con bilanciere', ['glutes', 'posterior', 'forearms'], ['barbell'], 'hip_hinge', ['Parti in piedi con ginocchia leggermente piegate.', 'Porta il bacino indietro mantenendo la barra vicina alle gambe.', 'Fermati quando perdi il controllo del bacino o della schiena e risali.'], { mechanics: 'compound', difficulty: 'intermediate', lowRep: true }),
  H('db-rdl', 'Stacco rumeno con manubri', ['glutes', 'posterior', 'forearms'], ['dumbbells'], 'hip_hinge', ['Mantieni i manubri vicini alle cosce e una lieve flessione delle ginocchia.', 'Sposta il bacino indietro senza arrotondare intenzionalmente la schiena sotto carico.', 'Risalita guidata dall’estensione dell’anca; kg di un manubrio.'], { mechanics: 'compound' }),
  H('slider-leg-curl', 'Leg curl con dischi scorrevoli', ['glutes', 'core'], ['slider'], 'knee_flexion', ['Da supino appoggia i talloni sui dischi e solleva il bacino.', 'Allontana e riavvicina i talloni mantenendo il bacino controllato.', 'Riduci l’ampiezza se la zona lombare perde stabilità.'], { mode: 'body', difficulty: 'intermediate' }),
  H('swiss-ball-leg-curl', 'Leg curl su fitball', ['glutes', 'core'], ['swiss_ball'], 'knee_flexion', ['Da supino appoggia i talloni sulla fitball e solleva il bacino.', 'Porta la palla verso di te flettendo le ginocchia.', 'Evita di spingere con il collo; usa un’ampiezza stabile.'], { mode: 'body', difficulty: 'intermediate' }),
  H('nordic-assisted', 'Nordic curl assistito con elastico', ['glutes', 'core'], ['bands'], 'knee_flexion', ['Blocca le caviglie solo con un supporto adatto e stabile.', 'Usa un elastico fissato in sicurezza per assistere la discesa e la risalita.', 'Mantieni anca estesa e ferma il gesto prima di perdere il controllo.'], { mode: 'body', difficulty: 'advanced', lowRep: true, requirementsNote: 'Richiede un ancoraggio Nordic sicuro e un punto di fissaggio adatto all’elastico.' }),

  G('barbell-hip-thrust', 'Hip thrust con bilanciere', ['hamstrings', 'core'], ['barbell', 'bench'], 'hip_extension', ['Appoggia la parte alta della schiena a una panca stabile e proteggi il bacino.', 'Spingi fino ad allineare tronco e cosce senza inarcare la schiena.', 'Tieni i piedi fermi e controlla la discesa.'], { mechanics: 'compound', difficulty: 'intermediate' }),
  G('db-hip-thrust', 'Hip thrust con manubrio', ['hamstrings', 'core'], ['dumbbells', 'bench'], 'hip_extension', ['Appoggia le scapole a una panca stabile e sostiene il manubrio sul bacino.', 'Solleva il bacino mantenendo costole e addome controllati.', 'Registra il peso totale dell’unico manubrio.'], { mechanics: 'compound', unit: 'kg-total' }),
  G('machine-hip-thrust', 'Hip thrust alla macchina', ['hamstrings'], ['machine'], 'hip_extension', ['Regola supporti e cintura prima di caricare.', 'Estendi l’anca senza spingere in iperestensione lombare.', 'Mantieni uguale posizione dei piedi tra le sedute.'], { mechanics: 'compound' }),
  G('glute-bridge', 'Ponte glutei a terra', ['hamstrings', 'core'], ['bodyweight'], 'hip_extension', ['Da supino piega le ginocchia e appoggia bene i piedi.', 'Solleva il bacino finché tronco e cosce sono allineati.', 'Scendi senza perdere il controllo della zona lombare.'], { mode: 'body', mechanics: 'compound' }),
  G('single-leg-bridge', 'Ponte glutei a una gamba', ['hamstrings', 'core'], ['bodyweight'], 'hip_extension', ['Da supino mantieni un piede a terra e l’altra gamba sollevata.', 'Solleva il bacino senza ruotarlo.', 'Esegui le ripetizioni per lato e riduci l’ampiezza se perdi allineamento.'], { mode: 'body', mechanics: 'compound', perSide: true }),
  G('barbell-glute-bridge', 'Ponte glutei con bilanciere a terra', ['hamstrings'], ['barbell'], 'hip_extension', ['Posiziona la barra protetta sul bacino e i piedi stabili.', 'Solleva il bacino senza spingere con il collo.', 'Mantieni addome attivo e appoggia la barra in modo controllato.'], { mechanics: 'compound' }),
  G('cable-kickback', 'Kickback al cavo', ['hamstrings'], ['cable'], 'hip_extension', ['Fissa la cavigliera e tieniti a un supporto.', 'Porta la gamba indietro senza ruotare il bacino o inarcare la schiena.', 'Ripetizioni per lato con ampiezza controllata.'], { perSide: true }),
  G('machine-hip-abduction', 'Abduzioni alla macchina', [], ['machine'], 'hip_abduction', ['Regola i supporti e mantieni il bacino sul sedile.', 'Apri le ginocchia senza slanciare il busto.', 'Ritorna lentamente senza lasciar chiudere di colpo i pesi.']),
  G('cable-hip-abduction', 'Abduzione dell’anca al cavo', [], ['cable'], 'hip_abduction', ['Fissa la cavigliera al cavo basso e afferra un supporto.', 'Allontana la gamba lateralmente mantenendo il bacino orizzontale.', 'Esegui la serie per ogni lato senza inclinare il tronco.'], { perSide: true }),
  G('band-lateral-walk', 'Passi laterali con elastico', ['quadriceps'], ['bands'], 'hip_abduction', ['Posiziona l’elastico in modo stabile sopra le ginocchia o alle caviglie.', 'Fai passi laterali brevi mantenendo tensione e bacino stabile.', 'Conta i passi per direzione; annota tipo e posizione dell’elastico.'], { mode: 'body', perSide: true }),

  V('standing-calf-machine', 'Calf raise in piedi alla macchina', [], ['machine'], 'calf_straight', ['Posiziona gli avampiedi sulla pedana e stabilizza i supporti.', 'Solleva i talloni senza rimbalzare o piegare le ginocchia a ogni ripetizione.', 'Scendi lentamente nel movimento controllabile.']),
  V('seated-calf-machine', 'Calf raise seduto alla macchina', [], ['machine'], 'calf_bent', ['Regola i cuscinetti sulle cosce e appoggia gli avampiedi.', 'Solleva i talloni mantenendo le ginocchia piegate.', 'Controlla la discesa senza rimbalzi.']),
  V('leg-press-calf', 'Calf press alla leg press', [], ['machine'], 'calf_straight', ['Imposta i fermi di sicurezza e appoggia bene gli avampiedi.', 'Muovi le caviglie mantenendo ginocchia e bacino stabili.', 'Usa un’escursione controllata senza perdere l’appoggio.']),
  V('db-standing-calf', 'Calf raise in piedi con manubri', ['forearms'], ['dumbbells'], 'calf_straight', ['Stai in piedi con manubri ai lati e appoggio stabile.', 'Solleva i talloni fino a un’altezza controllata.', 'Ritorna lentamente; usa un supporto per l’equilibrio se necessario.']),
  V('single-db-calf', 'Calf raise singolo con manubrio', [], ['dumbbells'], 'calf_straight', ['Tieni un manubrio e usa l’altra mano per un appoggio stabile.', 'Solleva il tallone della gamba in appoggio senza oscillare.', 'Conta le ripetizioni per lato e i kg dell’unico manubrio.'], { perSide: true, unit: 'kg-total' }),
  V('smith-calf', 'Calf raise al multipower', [], ['smith'], 'calf_straight', ['Regola fermi e posizione della barra sulle spalle.', 'Solleva i talloni con ginocchia stabili e tronco allineato.', 'Mantieni il movimento delle caviglie controllato.']),
  V('db-seated-calf', 'Calf raise seduto con manubri', [], ['dumbbells', 'bench'], 'calf_bent', ['Da seduto appoggia un manubrio su ciascuna coscia e sostienilo con le mani.', 'Solleva i talloni mantenendo i piedi paralleli.', 'Registra il peso di un manubrio e scendi lentamente.']),
  V('single-seated-calf', 'Calf raise seduto a una gamba', [], ['dumbbells', 'bench'], 'calf_bent', ['Appoggia un manubrio sulla coscia della gamba che lavora.', 'Solleva e abbassa il tallone senza far scivolare il peso.', 'Esegui le ripetizioni indicate per ogni lato.'], { perSide: true, unit: 'kg-total' }),
  V('bodyweight-calf', 'Calf raise a corpo libero', [], ['bodyweight'], 'calf_straight', ['Usa un appoggio stabile per l’equilibrio.', 'Solleva entrambi i talloni senza spingere con le braccia.', 'Scendi lentamente e mantieni l’ampiezza costante.'], { mode: 'body' }),
  V('single-bodyweight-calf', 'Calf raise singolo a corpo libero', [], ['bodyweight'], 'calf_straight', ['Appoggiati leggermente a un supporto stabile.', 'Solleva il tallone di una gamba mantenendo ginocchio e bacino fermi.', 'Conta le ripetizioni per lato, con discesa controllata.'], { mode: 'body', perSide: true }),

  A('plank', 'Plank sugli avambracci', ['shoulders', 'glutes'], ['bodyweight'], 'anti_extension', ['Appoggia gomiti sotto le spalle e mantieni il corpo allineato.', 'Respira senza lasciare cedere il bacino.', 'Registra i secondi realmente controllati e termina quando perdi la posizione.'], { mode: 'time' }),
  A('side-plank', 'Plank laterale', ['glutes', 'shoulders'], ['bodyweight'], 'anti_lateral_flexion', ['Appoggia il gomito sotto la spalla e allinea il tronco.', 'Solleva il bacino senza ruotarlo in avanti.', 'Registra i secondi per lato; usa le ginocchia piegate se necessario.'], { mode: 'time', perSide: true }),
  A('dead-bug', 'Dead bug', [], ['bodyweight'], 'anti_extension', ['Da supino solleva braccia e gambe, mantenendo la zona lombare controllata.', 'Allunga lentamente braccio e gamba opposti senza perdere la posizione del tronco.', 'Conta le ripetizioni per lato e continua a respirare.'], { mode: 'body', perSide: true }),
  A('cable-crunch', 'Crunch al cavo', [], ['cable'], 'trunk_flexion', ['In ginocchio tieni la corda stabile vicino alla testa.', 'Avvicina il torace al bacino con un movimento controllato del tronco.', 'Non trasformare il gesto in una tirata delle braccia.']),
  A('machine-crunch', 'Crunch alla macchina', [], ['machine'], 'trunk_flexion', ['Regola sedile e supporti secondo la macchina.', 'Fletti il tronco senza tirare con il collo.', 'Controlla il ritorno evitando di lasciar trascinare la schiena.']),
  A('reverse-crunch', 'Crunch inverso a terra', [], ['bodyweight'], 'trunk_flexion', ['Da supino piega le ginocchia e controlla il bacino.', 'Avvicina le ginocchia al torace sollevando il bacino di poco.', 'Evita slanci e appoggia lentamente.'], { mode: 'body' }),
  A('hanging-knee-raise', 'Sollevamento ginocchia alla sbarra', ['forearms'], ['pullup_bar'], 'hip_flexion_core', ['Parti da una sospensione stabile senza oscillare.', 'Solleva le ginocchia controllando il bacino.', 'Scendi lentamente; interrompi la serie se la presa o il controllo cedono.'], { mode: 'body', difficulty: 'intermediate' }),
  A('pallof-press', 'Pallof press al cavo', ['shoulders'], ['cable'], 'anti_rotation', ['Posizionati di lato al cavo con mani davanti al torace.', 'Distendi le braccia senza lasciare ruotare il busto.', 'Ritorna al petto e ripeti per ogni lato.'], { perSide: true }),
  A('cable-woodchop', 'Woodchop al cavo alto', ['shoulders'], ['cable'], 'controlled_rotation', ['Posizionati lateralmente al cavo alto con piedi stabili.', 'Muovi le mani in diagonale controllando rotazione di torace e anche.', 'Evita strattoni e completa le ripetizioni per lato.'], { perSide: true, difficulty: 'intermediate' }),
  A('bodyweight-crunch', 'Crunch a terra', [], ['bodyweight'], 'trunk_flexion', ['Da supino piega le ginocchia e lascia rilassato il collo.', 'Solleva le scapole di poco avvicinando torace e bacino.', 'Torna lentamente senza tirare la testa con le mani.'], { mode: 'body' }),

  F('db-wrist-curl', 'Flessioni del polso con manubrio', [], ['dumbbells', 'bench'], 'wrist_flexion', ['Appoggia l’avambraccio alla coscia o alla panca, palmo verso l’alto.', 'Fletti il polso con carico leggero senza muovere il gomito.', 'Ripetizioni per lato, con discesa lenta.'], { perSide: true }),
  F('barbell-wrist-curl', 'Flessioni dei polsi con bilanciere', [], ['barbell', 'bench'], 'wrist_flexion', ['Appoggia gli avambracci e lascia i polsi oltre il bordo.', 'Fletti entrambi i polsi mantenendo la barra sicura nella presa.', 'Usa un’escursione confortevole senza rimbalzi.']),
  F('db-reverse-wrist-curl', 'Estensioni del polso con manubrio', [], ['dumbbells', 'bench'], 'wrist_extension', ['Appoggia l’avambraccio con palmo rivolto verso il basso.', 'Solleva il dorso della mano senza muovere il gomito.', 'Usa un carico leggero e completa la serie per lato.'], { perSide: true }),
  F('barbell-reverse-wrist-curl', 'Estensioni dei polsi con bilanciere', [], ['barbell', 'bench'], 'wrist_extension', ['Appoggia gli avambracci con presa prona sulla barra.', 'Estendi i polsi lentamente senza sollevare gli avambracci.', 'Mantieni l’ampiezza entro un movimento confortevole.']),
  F('reverse-ez-curl', 'Curl inverso con bilanciere EZ', ['biceps'], ['barbell'], 'elbow_flexion_pronated', ['Usa una presa prona e polsi stabili.', 'Fletti i gomiti senza oscillare con il busto.', 'Scendi lentamente mantenendo la presa; peso totale della barra.'], { variant: 'Bilanciere EZ · presa prona' }),
  F('reverse-cable-curl', 'Curl inverso al cavo', ['biceps'], ['cable'], 'elbow_flexion_pronated', ['Afferra la barra al cavo basso con i palmi verso il basso.', 'Solleva mantenendo i gomiti accanto al busto.', 'Riduci il carico se i polsi perdono allineamento.']),
  F('db-pronation', 'Pronazione dell’avambraccio con manubrio', [], ['dumbbells', 'bench'], 'forearm_rotation', ['Appoggia l’avambraccio e tieni un manubrio molto leggero in modo sicuro.', 'Ruota lentamente il palmo verso il basso senza muovere il gomito.', 'Mantieni la stessa presa e leva; ripetizioni per lato.'], { perSide: true, difficulty: 'intermediate', step: 0.5 }),
  F('db-supination', 'Supinazione dell’avambraccio con manubrio', [], ['dumbbells', 'bench'], 'forearm_rotation', ['Appoggia l’avambraccio e afferra saldamente un manubrio leggero.', 'Ruota lentamente il palmo verso l’alto senza spostare il gomito.', 'Non forzare il fine corsa; mantieni la stessa leva nelle sedute.'], { perSide: true, difficulty: 'intermediate', step: 0.5 }),
  F('dead-hang', 'Sospensione alla sbarra', ['back', 'shoulders'], ['pullup_bar'], 'grip_hold', ['Afferra una sbarra stabile con una presa confortevole.', 'Mantieni la sospensione senza oscillazioni e con spalle controllate.', 'Registra i secondi; scendi prima di perdere la presa.'], { mode: 'time', difficulty: 'intermediate' }),
  F('cable-wrist-curl', 'Flessione del polso al cavo basso', [], ['cable', 'bench'], 'wrist_flexion', ['Da seduto appoggia l’avambraccio e afferra una maniglia al cavo basso.', 'Fletti il polso mantenendo gomito e spalla fermi.', 'Controlla il ritorno e completa le ripetizioni per lato.'], { perSide: true }),

  P('conventional-deadlift', 'Stacco da terra con bilanciere', ['glutes', 'hamstrings', 'quadriceps', 'forearms'], ['barbell'], 'hip_hinge', ['Posiziona la barra vicino alle tibie con appoggi stabili.', 'Metti in tensione il tronco e solleva mantenendo la barra vicina al corpo.', 'Riposiziona con controllo a ogni ripetizione; richiede una tecnica già appresa.'], { mechanics: 'compound', difficulty: 'advanced', lowRep: true }),
  P('trap-bar-deadlift', 'Stacco con trap bar', ['glutes', 'quadriceps', 'hamstrings', 'forearms'], ['barbell'], 'hip_hinge', ['Posizionati al centro della trap bar con presa simmetrica.', 'Spingi a terra mantenendo tronco stabile e braccia distese.', 'Usa sempre la stessa altezza delle maniglie per confrontare i carichi.'], { mechanics: 'compound', difficulty: 'intermediate', lowRep: true, variant: 'Trap bar · maniglie alte', requirementsNote: 'Richiede una trap bar con maniglie alte.' }),
  P('rack-pull', 'Rack pull sotto il ginocchio', ['glutes', 'hamstrings', 'forearms'], ['barbell'], 'hip_hinge', ['Appoggia la barra su fermi del rack alla stessa altezza a ogni seduta.', 'Metti in tensione il tronco prima di staccare la barra dai supporti.', 'Estendi l’anca senza iperestendere la schiena in chiusura.'], { mechanics: 'compound', difficulty: 'advanced', lowRep: true }),
  P('barbell-good-morning', 'Good morning con bilanciere', ['hamstrings', 'glutes', 'core'], ['barbell'], 'hip_hinge', ['Posiziona la barra sulle spalle e sblocca leggermente le ginocchia.', 'Porta indietro il bacino con un carico contenuto e tronco stabile.', 'Risalita controllata; interrompi la discesa quando perdi l’assetto.'], { mechanics: 'compound', difficulty: 'advanced', lowRep: true }),
  P('db-good-morning', 'Good morning con manubrio al petto', ['hamstrings', 'glutes', 'core'], ['dumbbells'], 'hip_hinge', ['Sostieni un manubrio vicino al petto e mantieni le ginocchia leggermente piegate.', 'Inclina il busto portando il bacino indietro senza perdere controllo.', 'Registra il peso dell’unico manubrio; risali estendendo l’anca.'], { mechanics: 'compound', difficulty: 'intermediate', unit: 'kg-total' }),
  P('back-extension', 'Estensioni su panca a 45 gradi', ['glutes', 'hamstrings'], ['machine'], 'hip_hinge', ['Regola il supporto sotto la piega dell’anca e fissa i piedi.', 'Inclina il busto con movimento controllato dell’anca.', 'Ritorna fino all’allineamento senza superarlo con la schiena.'], { mode: 'body', mechanics: 'compound', requirementsNote: 'Richiede una panca per estensioni a 45 gradi.' }),
  P('weighted-back-extension', 'Estensioni a 45 gradi con manubrio', ['glutes', 'hamstrings'], ['machine', 'dumbbells'], 'hip_hinge', ['Regola la panca e tieni un manubrio vicino al torace.', 'Muovi l’anca mantenendo il carico stabile e la schiena controllata.', 'Risalita fino all’allineamento; registra i kg dell’unico manubrio.'], { mechanics: 'compound', difficulty: 'intermediate', unit: 'kg-total', requirementsNote: 'Richiede una panca per estensioni a 45 gradi.' }),
  P('cable-pull-through', 'Pull-through al cavo', ['glutes', 'hamstrings'], ['cable'], 'hip_hinge', ['Posizionati di spalle al cavo basso con corda tra le gambe.', 'Porta indietro il bacino mantenendo il cavo in tensione.', 'Estendi l’anca senza tirare con le braccia o inarcare la schiena.'], { mechanics: 'compound' }),
  P('bird-dog', 'Bird dog', ['core', 'glutes', 'shoulders'], ['bodyweight'], 'spinal_stability', ['In quadrupedia tieni mani sotto le spalle e ginocchia sotto le anche.', 'Allunga braccio e gamba opposti senza ruotare il bacino.', 'Torna lentamente; conta le ripetizioni per lato.'], { mode: 'body', perSide: true }),
  P('prone-trunk-raise', 'Sollevamento breve del torace da prono', ['glutes'], ['bodyweight'], 'spinal_extension', ['Da prono appoggia le mani vicino al corpo e mantieni il collo allineato.', 'Solleva il torace di poco senza slanci o ricerca di massima estensione.', 'Ritorna lentamente; usa solo un movimento confortevole.'], { mode: 'body' })
];

for (const ex of raw) {
  const same = raw.filter(candidate => candidate.id !== ex.id && candidate.primaryMuscle === ex.primaryMuscle);
  ex.alternatives = same.sort((a, b) => Number(b.pattern === ex.pattern) - Number(a.pattern === ex.pattern)
    || Number(b.mode === ex.mode) - Number(a.mode === ex.mode) || a.id.localeCompare(b.id)).slice(0, 4).map(candidate => candidate.id);
  ex.prescriptions = Object.fromEntries(GOALS.map(goal => [goal.id, prescription(ex, goal.id)]));
}
export const CATALOG = freeze(raw);
const byId = new Map(CATALOG.map(ex => [ex.id, ex]));
export function getCatalogExercise(id) { return byId.get(id) || null; }

/** The key is stable across plans. The occurrence id belongs only to one day/session. */
export function toOccurrence(exercise, options = {}) {
  const ex = typeof exercise === 'string' ? getCatalogExercise(exercise) : exercise;
  if (!ex || !byId.has(ex.id)) throw new RangeError('Esercizio non presente nel catalogo.');
  const plan = prescription(ex, options.goal || 'hypertrophy', options);
  const notes = [ex.perSide ? 'Ripetizioni o secondi per lato.' : '', ex.unit === 'kg-each' ? 'Carico del singolo manubrio/cavo.' : '', ex.requirementsNote || ''].filter(Boolean).join(' ');
  return {
    id: options.id || `${ex.id}-occurrence`, key: ex.id, name: ex.name, variant: ex.variant,
    sets: plan.sets, min: plan.min, max: plan.max, load: null, mode: ex.mode, unit: ex.unit,
    step: ex.step, rir: plan.rir, targetRPE: plan.targetRPE, rest: plan.rest, note: notes,
    catalogId: ex.id, primaryMuscles: [...ex.primaryMuscles], secondaryMuscles: [...ex.secondaryMuscles],
    pattern: ex.pattern, perSide: ex.perSide, goal: plan.goal, effectiveGoal: plan.effectiveGoal
  };
}
