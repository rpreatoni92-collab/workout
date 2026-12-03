# Architettura

IRONVALE è un'app statica con moduli JavaScript nativi. L'interfaccia e il dominio funzionano senza account; Supabase aggiunge autenticazione e sincronizzazione dello stesso formato dati. La release 1.0.0 usa il modello dati v2 e mantiene la lettura degli archivi v1 di Passo.

## 1. Moduli e responsabilità

| Percorso | Responsabilità |
| --- | --- |
| [`src/main.js`](../src/main.js) | Avvio, identità attiva, passaggio fra ospite/account, callback Auth e coordinamento della sincronizzazione |
| [`src/app.js`](../src/app.js) | Schermate, editor, seduta, import/export e persistenza della modalità ospite |
| [`src/domain/progression.js`](../src/domain/progression.js) | Validazione dello stato, continuità dei giorni, storico e suggerimenti; nessuna dipendenza da DOM o rete |
| [`src/domain/exercises.js`](../src/domain/exercises.js) | Migrazione v1/v2, registro degli esercizi personali, alias, collegamenti espliciti, cronologia e ultimo riferimento eseguito |
| [`src/services/actions.js`](../src/services/actions.js) | Collegamento delle azioni dichiarate nel markup alle funzioni consentite dell'app |
| [`src/services/cloud.js`](../src/services/cloud.js) | SDK Supabase, metodi Auth, lettura del documento e RPC di salvataggio |
| [`src/services/sync.js`](../src/services/sync.js) | Validazione e migrazione, cache per account, coda delle scritture, revisione attesa, errori e conflitti |
| [`src/styles/`](../src/styles/) | Layout iPhone e token dei temi automatico, scuro e chiaro |
| [`scripts/`](../scripts/) | Configurazione pubblica, build statica, server locale, controlli ed esportazione standalone |
| [`public/`](../public/) | Manifest, icone e worker della cache dei file statici |
| [`supabase/`](../supabase/) | Migrazione, configurazione locale e test SQL |

Le factory dei servizi e dell'avvio ammettono dipendenze iniettate. I test possono simulare reti lente, errori, risposte fuori ordine e cambi di account senza contattare un progetto reale. Questo rende controllabili i casi di concorrenza; non sostituisce i test d'integrazione indicati in [TESTING.md](TESTING.md).

## 2. Stato applicativo

Lo stato versione 2 contiene `demo`, `profile`, `plans`, `sessions`, `draft` ed `exercises`. Una scheda contiene giorni e occorrenze degli esercizi; una seduta contiene anche i risultati effettivi delle serie. Il registro `exercises` conserva le definizioni personali e gli alias delle identità già usate. Il profilo identifica la scheda principale e può conservare la preferenza di tema. Formato completo, intervalli numerici e regole di integrità sono in [DATABASE.md](DATABASE.md).

Un alias insieme a variante, modalità e unità appartiene a una sola definizione del registro. Tutte le occorrenze di schede, sedute e bozza devono risolversi in una definizione. Nomi uguali sono soltanto possibili candidati al collegamento: non fondono automaticamente le identità. Il nome resta testo libero.

Le sedute conservano una copia dei dati usati al momento dell'allenamento, così la normale modifica di una scheda o di una base personale non riscrive i risultati già registrati. Per calcolare una progressione fra alias collegati, `progressionContext` prepara una copia con chiavi confrontabili; i dati salvati restano intatti. La rotazione considera soltanto sedute complete, della stessa scheda e marcate per proseguire il programma. Regole e motivazioni: [SCIENCE.md](SCIENCE.md).

`currentReference` cerca l'ultima esecuzione con almeno una serie confermata. Restituisce i risultati per serie, il contesto e le informazioni da verificare; non sceglie un massimo né calcola un carico medio. Un riferimento ripreso nella bozza prepara serie e carichi, lasciando ripetizioni, RIR e conferme da compilare. Timeline e confronto ignorano le sedute dimostrative legacy riconosciute senza eliminarle dall'archivio.

La migrazione v1/v2 costruisce il registro dalle occorrenze esistenti senza modificare schede, risultati o bozza. La validazione dello stato accetta entrambi i formati e per v2 richiama anche `validateRegistry`. Nel coordinatore cloud l'input viene validato, copiato, migrato attraverso la funzione iniettata e validato nuovamente. Un errore non autorizza a riparare o sovrascrivere una cache illeggibile. Implementazione: [exercises.js](../src/domain/exercises.js), [progression.js](../src/domain/progression.js), [sync.js](../src/services/sync.js).

Il server conserva **un documento JSONB per account**, non una tabella per ogni esercizio. La scelta rende atomico il salvataggio dell'archivio e conserva la compatibilità con import ed esportazioni locali. Ha tre costi espliciti:

- Ogni salvataggio trasmette l'intero documento, anche se cambia una sola serie.
- Modifiche indipendenti su due dispositivi possono entrare in conflitto.
- Lo storico non è un audit immutabile: ripristinare un archivio può sostituire anche le sedute precedenti.

La versione attuale accetta al massimo **4 MiB** di JSONB serializzato, **2.000 sedute** e **1.000 definizioni personali** per account, con al massimo **100 alias per definizione**, oltre ai limiti di schede, giorni e serie. Il contatore di revisione controlla la concorrenza e non conserva da solo le versioni precedenti. Un futuro modello normalizzato sarebbe utile per condivisione, analisi sul server o aggiornamenti indipendenti di singole sedute; richiederebbe una migrazione e nuove policy, non una semplice modifica dell'interfaccia.

## 3. Ospite e account

| Contenitore | Uso |
| --- | --- |
| `passo-personal-v1` | Archivio ospite conservato nel browser |
| `passo:account:<userId>` | Stato, revisione e modifiche in attesa di un singolo account |
| `passo-auth-v1` | Storage della sessione gestito dall'SDK Auth |
| Cache Storage `passo-shell-v1:…` | File statici della build, separati dai documenti personali |

Questi nomi persistenti restano invariati dopo il passaggio a IRONVALE. Il suffisso storico `v1` della chiave non determina la versione del documento: dentro la stessa chiave può essere conservato lo stato v2. Una nuova installazione parte da un archivio vuoto; il caricamento dei dati esistenti segue la migrazione descritta sopra.

All'accesso, il bootstrap rimuove immediatamente la schermata dell'identità precedente, carica la cache dell'account selezionato e verifica il documento remoto. Risposte asincrone appartenenti a un contesto precedente vengono ignorate. Tornando ospite si ripristina il suo archivio separato. I dati ospite passano nell'account solo attraverso l'azione di importazione esplicitamente confermata.

Il logout usa lo scope Auth `local` e disconnette il coordinatore, ma conserva le cache degli account sul dispositivo. Non equivale a cancellare i dati del sito o a terminare tutte le sessioni su altri dispositivi. La separazione per chiave serve alla correttezza dell'app; non cifra i dati e non crea una barriera contro chi controlla lo stesso browser. Dettagli: [SECURITY.md](SECURITY.md), [SDK cloud](../src/services/cloud.js), [coordinatore](../src/services/sync.js).

## 4. Salvataggio e conflitti

Una modifica valida viene prima copiata nella cache dell'account; il coordinatore accoda la scrittura remota. Se lo storage non è disponibile, l'interfaccia distingue i dati solo in memoria dai dati conservati. Le richieste di scrittura sono serializzate e una modifica arrivata durante una richiesta resta in attesa della scrittura successiva.

Leggere un documento v1 converte la rappresentazione usata dall'app senza imporre una scrittura cloud. La revisione del server rimane la base del successivo salvataggio effettivo. Una cache v1 con modifiche pendenti può essere migrata in memoria anche offline; quando la riconciliazione riesce, viene salvata in v2 con il normale controllo della revisione. Se la migrazione della cache fallisce, i byte originali rimangono disponibili e la sincronizzazione si ferma.

La RPC `save_user_state(p_state, p_expected_revision)` accetta la scrittura soltanto se la revisione del server corrisponde a quella letta dal client. Il primo salvataggio attende revisione `0`; il server assegna proprietario, revisione e timestamp. Un conflitto restituisce `PT409` / HTTP `409` e sospende gli aggiornamenti automatici.

L'app conserva allora la copia locale e offre l'esportazione. Il caricamento della versione remota è una scelta esplicita; sostituisce lo stato soltanto dopo una lettura riuscita. Non viene aumentata artificialmente la revisione per ritentare un vecchio documento e non viene scelto automaticamente il dispositivo che ha scritto per ultimo. Per i dettagli delle operazioni atomiche e dei permessi vedere [DATABASE.md](DATABASE.md).

La sincronizzazione non usa Supabase Realtime e non effettua un merge continuo fra dispositivi. La riconciliazione avviene all'accesso, nelle operazioni previste dal coordinatore e su richiesta dell'utente. Le azioni automatiche di ripresa non scavalcano uno stato di conflitto.

## 5. Build e dipendenze di esecuzione

Node 24 esegue gli script con sole API standard. La build copia una lista definita di sorgenti e risorse, genera `dist/config.js`, aggiunge la policy CSP alla pagina e produce una lista versionata di file per il worker. Non pubblica l'intero repository, file `.env`, test o migrazioni. Il server di sviluppo serve esclusivamente `dist/` e rifiuta percorsi che escano da quella directory. Implementazione: [build.mjs](../scripts/build.mjs), [lib.mjs](../scripts/lib.mjs), [dev.mjs](../scripts/dev.mjs).

La configurazione è pubblica e letta a build time. Il browser non può leggere le variabili del runner GitHub dopo la pubblicazione: ogni variazione di URL o chiave richiede una nuova build.

`npm run standalone` genera `exports/ironvale.html` per la modalità locale. L'esportatore include, nell'ordine, registro esercizi, motore delle progressioni, app e azioni; ogni modulo mantiene un ambito separato. Gli import locali vengono risolti contro gli export dei moduli inclusi, anche quando usano un alias. Il file incorpora i tre fogli di stile e le icone come data URI; non carica Auth o SDK cloud. Un import non supportato o una risorsa ancora esterna interrompe l'esportazione. Il codice generato viene controllato sintatticamente, senza eseguirlo in un browser durante quel passaggio. Fonte: [standalone.mjs](../scripts/standalone.mjs).

Con il cloud configurato, il gateway importa `@supabase/supabase-js@2.119.2/+esm` da jsDelivr. La versione è fissata per rendere esplicito l'aggiornamento dell'SDK; non sono presenti una copia locale vendorizzata o una verifica d'integrità SRI del modulo importato. Questa scelta semplifica la build, ma introduce disponibilità e fiducia nel CDN. Se il caricamento fallisce, il bootstrap mantiene disponibile la modalità locale e mostra l'errore di accesso.

## 6. Offline, aggiornamenti e iPhone

Il worker conserva solo i file della build appartenenti alla sua origine e al proprio scope. Esclude query string, callback Auth, API e moduli esterni. Non forza l'attivazione con `skipWaiting`: una seduta aperta può mantenere la versione corrente finché il browser non completa il normale ciclo di aggiornamento. La cache viene versionata tramite hash della build. Fonte: [public/sw.js](../public/sw.js).

La disponibilità offline presuppone un primo caricamento riuscito e la conservazione della cache da parte del browser. Non garantisce il ripristino di una sessione cloud dopo un riavvio senza rete: l'SDK esterno e la verifica Auth possono essere indisponibili. Gli archivi locali restano separati dal worker e vanno protetti anche con esportazioni.

Il layout è progettato per iPhone: quattro destinazioni nel dock, sezioni delle schede e degli esercizi nello stesso tab, safe area, finestre modali a foglio e adattamento al viewport durante la tastiera. L'identità IRONVALE è applicata da `ironvale.css` dopo i fogli base; icone e palette sono descritte in [DESIGN.md](DESIGN.md). L'aspetto, il focus, VoiceOver e il comportamento della tastiera richiedono la prova su Safari reale descritta in [TESTING.md](TESTING.md); le prove Node con DOM simulato non sono screenshot o test end-to-end del browser.

## Riferimenti

- [Supabase — Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security), per l'isolamento lato server.
- [Supabase — PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow), per lo scambio dei codici Auth.
- [MDN — localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage), per persistenza e confini dell'origine.
- [DATABASE.md](DATABASE.md), [SECURITY.md](SECURITY.md), [TESTING.md](TESTING.md), per il contratto effettivo del progetto e i suoi limiti.

