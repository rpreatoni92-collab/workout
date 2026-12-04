# Verifica della consegna — IRONVALE 2.0.0

Verifiche del **3 dicembre 2026** sul pacchetto completo. La versione del prodotto è 2.0.0; il formato degli archivi personali è v3. Questo documento registra ciò che è stato effettivamente eseguito, separandolo dai controlli che richiedono il progetto ospitato o un iPhone.

## Ricontrollo del 4 dicembre 2026

Dopo il recupero dei sorgenti sono stati rieseguiti `npm test` e `npm run check`: **366 test superati, zero falliti e zero saltati**, con controlli statici riusciti. La nuova consegna usa il ramo `ironvale-2-final` del repository esistente e conserva il `config.js` pubblico di 305 byte già presente su GitHub. Le impronte in `RELEASE.json` descrivono questa copia di lavoro, comprese la guida e la query SQL combinata.

La tabella seguente conserva gli esiti della preparazione del **3 dicembre**. L’hash `8027876100cce6909db5` identifica la build di produzione verificata allora: non dichiara una nuova pubblicazione o una prova sul backend ospitato. Il ricontrollo del 4 dicembre non aggiunge una verifica su PostgreSQL o su Safari reale.

Per pubblicare il codice trasferito direttamente su GitHub, seguire [PUBBLICAZIONE-2.0.md](PUBBLICAZIONE-2.0.md).

## Esiti osservati il 3 dicembre 2026

| Controllo | Risultato |
|---|---|
| Runtime | Node.js 24.22.3 |
| Installazione dal lock | `npm ci --offline --ignore-scripts --no-audit --no-fund`: riuscita; nessuna dipendenza npm |
| Controlli statici | `npm run check`: riuscito; sintassi di 25 moduli, import locali, HTML, manifest e preflight database |
| Suite applicativa completa | **366 test superati, 0 falliti, 0 saltati** |
| Build di produzione | Riuscita con URL e chiave publishable del progetto esistente; 29 file, hash `8027876100cce6909db5` |
| Catalogo | 120 esercizi; 10 per ciascuno dei 12 gruppi principali; 720 combinazioni esercizio/obiettivo controllate dai test |
| Generatori | 54 combinazioni di generazione controllate, oltre ai flussi UI di modifica, salvataggio e avvio |
| Schema degli archivi | 17 snapshot reali prodotti dal dominio e dalla UI accettati dallo schema JSON estratto dalle migrazioni; 8 mutazioni non valide rifiutate |
| HTML autonomo | `npm run standalone`: riuscito, 447.996 byte; stessa app con quattro profili locali |
| Smoke test del bundle effettivo | Riuscito in VM con DOM minimo: profili, scheda manuale, seduta, RPE, peso, full body su tre giorni, isolamento e riapertura |
| Database PostgreSQL | **234 asserzioni pgTAP incluse, non eseguite qui**: 86 originali + 66 registro esercizi + 82 nuovi profili |
| GitHub/Supabase reali | Nessun nuovo commit, deploy o aggiornamento del database eseguito da questa consegna |
| Safari/iPhone reale | Non verificato in questo ambiente |

I conteggi delle combinazioni del catalogo, del generatore e degli scenari sono parte dei test indicati, non ulteriori test da sommare ai 366. Il controllo dello schema JSON non esegue SQL, policy, trigger o funzioni PostgreSQL.

## Copertura funzionale significativa

### Allenamento e storico

Le prove esercitano creazione, modifica e duplicazione delle schede, esercizi personali e alias espliciti, scelta della principale, ripresa delle bozze e identità dell'esercizio fra giorni e programmi. I risultati storici restano snapshot dell'esecuzione originale. Varianti e unità diverse non vengono unite automaticamente.

Le nuove sedute salvano kg, ripetizioni, RPE e note. I vecchi RIR rimangono riconoscibili. La soglia RPE per la progressione è il minimo fra l'obiettivo del profilo e l'eventuale obiettivo esplicito dell'esercizio. Sono verificati dati assenti, registrazioni parziali, carichi misti, date future, riferimento vecchio, tecnica non confermata e dolore segnalato.

Il cronometro usa timestamp: pausa, ripresa, intervalli trascorsi, fine dell'ultima serie e aggiunta di lavoro sono verificati con un orologio controllato. Le serie concluse possono essere riaperte e corrette. Saltare un esercizio produce una seduta parziale e non fa avanzare la rotazione. Una seduta libera conserva lo storico senza spostare il giorno della scheda principale.

Grafici e confronti separano i protocolli effettivi: 4×10 non equivale a 3×5 né a 10/9/8/8. La variazione media usa date e carichi reali, senza inserire punti mancanti. Peso corporeo, circonferenze, decimali con virgola e media su sette giorni di calendario sono coperti.

### Profili e conservazione

I test verificano quattro archivi distinti, selezione ricordata, migrazione degli archivi precedenti, conservazione dei byte originali non leggibili, cambio di profilo, collegamento del gruppo, inviti, risposte tardive e copia della sola scheda tra profili. Non vengono copiati gli allenamenti o le misure personali insieme alla scheda.

Le scritture usano la revisione del documento. Sono verificati offline, ritorno della rete, conflitti, cambio di identità durante una richiesta e mancata persistenza locale. L'uguaglianza strutturale evita che un diverso ordine delle chiavi JSON provochi il riavvio della schermata. Gli eventi di rete non sostituiscono la schermata di un allenamento in corso.

### Aggiornamenti e pubblicazione

Quattro test eseguono il contenuto effettivo del service worker: installazione coerente, messaggio esplicito di attivazione, pulizia limitata alle vecchie cache della stessa applicazione e acquisizione del client dopo l'attivazione. Il controller gestisce richieste ripetute, salvataggio prima del ricaricamento e risposte tardive. Nessun aggiornamento elimina i dati dei profili.

Il gate Pages è provato con risposte API simulate: richiede una CI riuscita sullo stesso commit/branch e l'esito positivo effettivo di entrambi i job. I casi mancanti, falliti, saltati e non verificabili bloccano la pubblicazione. Questa prova non è un'esecuzione reale delle GitHub Actions.

## Verifiche da completare sul rilascio ospitato

Il job **Database isolation and revision checks** applica l'intera catena a un Supabase isolato e lancia i test pgTAP. In questo ambiente non erano disponibili PostgreSQL, Docker o la CLI Supabase: le 234 asserzioni sono predisposte e revisionate, non dichiarate superate. Pages verifica il risultato della CI prima di pubblicare, ma non aggiorna il database ospitato.

L'app sul telefono richiede una verifica breve ma reale: selezione del profilo dopo riapertura, seduta con blocco dello schermo, salvataggio delle serie, ritorno della rete e collegamento del secondo telefono. Il DOM simulato non verifica rendering Safari, tastiera, VoiceOver, safe area o comportamento del sistema operativo.

Nessun vecchio account è stato recuperato dal database reale durante questo lavoro. La migrazione conserva le tabelle precedenti; le procedure di recupero sono in [PROFILI-E-RECUPERO.md](PROFILI-E-RECUPERO.md). Un dato mai sincronizzato e già cancellato dal browser richiede un backup precedente.

## Fonti e riproducibilità

I risultati derivano dai test inclusi in [tests](../tests/), dal preflight [check-database.mjs](../scripts/check-database.mjs), dalla build e dalle verifiche del bundle. I criteri di progressione e le fonti scientifiche sono in [SCIENCE-FINAL.md](SCIENCE-FINAL.md); i test dimostrano il comportamento del software, non l'efficacia fisiologica individuale delle sue soglie.

L'aggiornamento operativo è descritto in [AGGIORNAMENTO.md](AGGIORNAMENTO.md). Chi sviluppa può ripetere `npm ci`, `npm test`, `npm run check`, `npm run build` e, disponendo della CLI e di Docker, `supabase start` seguito da `supabase test db`. La procedura per il proprietario dell'app rimane interamente da browser.
