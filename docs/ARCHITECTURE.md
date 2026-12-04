# Architettura IRONVALE 2.0

Il frontend è una PWA statica con moduli JavaScript nativi. GitHub Pages distribuisce l'app; Supabase autorizza i dispositivi e conserva snapshot distinti dei profili. Senza configurazione cloud sono disponibili quattro profili locali. Il catalogo è incluso nella build e nello script SQL di seed della medesima versione.

## Moduli

| Modulo | Responsabilità |
|---|---|
| [`src/app.js`](../src/app.js) | Editor delle schede, archivio degli esercizi personali, avvio delle sedute, importazione/esportazione e composizione delle viste. |
| [`src/ui/experience.js`](../src/ui/experience.js) | Profili, catalogo e generazione; schermata allenamento; progressi, corpo e riepiloghi. |
| [`src/ui/primitives.js`](../src/ui/primitives.js) | Elementi SVG, avatar, grafici, sagome muscolari e formattazione. |
| [`src/domain/exercises.js`](../src/domain/exercises.js) | Identità, alias, registro personale, timeline e ultimo riferimento dell'esercizio. |
| [`src/domain/training.js`](../src/domain/training.js) | Migrazione v3, preferenze, RPE, cronometro, proposte e riepilogo. |
| [`src/domain/analytics.js`](../src/domain/analytics.js) | Protocolli confrontabili, progressi, corpo, osservazioni e stime descritte nel metodo. |
| [`src/domain/catalog.js`](../src/domain/catalog.js), [`generator.js`](../src/domain/generator.js) | Definizioni comuni e composizione delle proposte secondo obiettivo e vincoli. |
| [`src/main.js`](../src/main.js) | Avvio, sessione tecnica, profilo selezionato e coordinamento del salvataggio. |
| [`src/services/profiles.js`](../src/services/profiles.js) | Profili locali, conservazione dell'archivio precedente e copia delle sole schede fra profili. |
| [`src/services/club.js`](../src/services/club.js) | Gateway Supabase del gruppo e archivi dei profili. |
| [`src/services/sync.js`](../src/services/sync.js) | Copia locale, revisioni, rete assente, conflitti e richieste in sospeso. |
| [`src/services/updates.js`](../src/services/updates.js), [`public/sw.js`](../public/sw.js) | Rilevamento e attivazione esplicita degli aggiornamenti della PWA. |

Il precedente [`progression.js`](../src/domain/progression.js) conserva la validazione condivisa e la compatibilità del motore storico. Il gateway [`cloud.js`](../src/services/cloud.js) rimane per le definizioni SDK e la compatibilità degli account precedenti; la nuova esperienza quotidiana usa `club.js`.

## Stato v3

Un archivio contiene `profile`, `plans`, `exercises`, `sessions`, `draft` e `body`, oltre a `version` e `demo`. I risultati sono snapshot della seduta: modificare una scheda o una definizione di base non modifica le sessioni già salvate.

La relazione fra le occorrenze nelle schede e il registro personale usa chiavi e alias, confrontati insieme a variante, modalità e unità. Nomi simili non bastano a fondere gli storici. Gli ID del catalogo forniscono identità stabili ai movimenti selezionati dal catalogo.

La migrazione legge prima un archivio valido, aggiunge il formato necessario e convalida il risultato. Non converte i RIR storici in RPE dichiarati dall'utente. I campi del cronometro usano timestamp e durata accumulata: il conteggio non dipende dalla frequenza di esecuzione di un timer JavaScript.

## Dispositivo e profilo

Supabase Auth identifica il browser autorizzato; il profilo selezionato identifica l'archivio aperto. Il cambio di avatar non esegue un logout. Una membership autorizza il dispositivo a tutti e quattro i profili del gruppo fidato, mentre i dati dei gruppi diversi rimangono isolati.

Le chiavi locali sono documentate dal codice: `ironvale-device-v2` per configurazione e scelta del profilo, `ironvale:profile:<id>` per archivi locali e `passo:account:<id-profilo>` per copie sincronizzate. `passo-personal-v1` viene conservata per recuperare il precedente archivio; `passo-auth-v1` mantiene la compatibilità della sessione tecnica.

## Salvataggio e concorrenza

Il controller salva la copia locale e invia uno snapshot con la revisione attesa. Il server accetta una prima scrittura soltanto con revisione zero; gli aggiornamenti devono corrispondere alla revisione corrente. Una modifica concorrente provoca un conflitto visibile. Non esiste un merge automatico degli allenamenti.

Le richieste sono legate al contesto di profilo che le ha avviate: una risposta tardiva non può diventare l'archivio del nuovo avatar. Durante una bozza attiva i tentativi automatici inviano le modifiche senza sostituire la seduta mediante una rilettura. Il confronto dei documenti non dipende dall'ordine delle chiavi JSON.

La copia di una scheda verso un altro profilo trasferisce obiettivi e definizioni necessarie, non sessioni o misure corporee. Per il contratto SQL completo vedere [DATABASE-FINAL.md](DATABASE-FINAL.md).

## Build, offline e aggiornamenti

[`scripts/build.mjs`](../scripts/build.mjs) produce `dist/`, genera la configurazione pubblica e identifica la cache con l'hash della build. I tre CSS esistenti sono parte della distribuzione. L'SDK Supabase è esterno e viene richiesto quando serve il cloud; non è archiviato dal service worker.

Il worker conserva soltanto i file statici esplicitamente inclusi nella build. Non intercetta risposte Supabase, Auth o richieste esterne. La nuova versione attende l'attivazione esplicita; il controller verifica lo stato del lavoro prima di applicarla. L'aggiornamento non cancella localStorage o gli archivi cloud.

L'uso offline dipende dall'effettivo primo caricamento e dalla cache del browser. Un telefono nuovo deve collegarsi online prima di accedere al gruppo. La verifica su Safari reale è distinta dai test Node: vedere [TESTING.md](TESTING.md) e [VALIDATION.md](VALIDATION.md).
