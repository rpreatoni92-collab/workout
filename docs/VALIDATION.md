# Verifica della consegna — Passo 0.2.0

Data: **30 novembre 2026**. Questa pagina registra le prove eseguite durante la preparazione del progetto; non attesta l'esito di futuri job GitHub Actions o di una distribuzione remota.

## Esiti osservati

| Controllo | Esito |
| --- | --- |
| Installazione dal lock, Node 24, senza dipendenze esterne | `npm ci --offline --ignore-scripts --no-audit --no-fund` riuscito |
| Sintassi dei 13 moduli, import locali, riferimenti HTML, manifest | `npm run check` riuscito |
| Progressioni e validazione degli archivi | 63 test superati |
| Flussi della UI eseguiti in un DOM simulato | 30 test superati |
| Gateway Supabase con client simulato | 14 test superati |
| Controller di sincronizzazione, cache e conflitti | 13 test superati |
| Azioni delegate senza esecuzione di stringhe JavaScript | 6 test superati |
| Avvio e transizioni di account con composizione reale e gateway simulato | 6 test superati |
| Totale `npm test` | **132 superati, 0 falliti, 0 saltati** |
| Build statica | `npm run build` riuscito, 17 file; hash della build locale `bb8dd164060897e8c407` |
| Esportazione autonoma | `npm run standalone` riuscito, 140.349 byte, senza risorse esterne |
| Server HTTP locale | HTML, JS, CSS, manifest e PNG serviti con MIME corretti; HEAD corretto; POST rifiutato |
| Esposizione dei file di sviluppo | `.env` e traversal rifiutati; documentazione e `package.json` non serviti |
| Configurazione pubblica | Chiavi privilegiate rifiutate; CSP con origine Supabase esplicita |
| Database | Migrazione e 86 asserzioni pgTAP revisionate staticamente; **non eseguite** |

Il runtime npm ha emesso un avviso relativo a una configurazione `http-proxy` dell'ambiente, senza impedire installazione o build. Non è una configurazione inclusa nel progetto.

## Cosa coprono le prove

Le prove principali esercitano la creazione di una scheda di tre giorni con esercizi liberi; la selezione della scheda principale; la ripresa di una seduta; il salvataggio parziale; lo storico indipendente dalle modifiche alla scheda; l'importazione con conferma; il recupero dopo errori di rete e di autenticazione; la conservazione di una cache illeggibile e i conflitti tra scritture.

Le progressioni sono verificate anche con dati mancanti, varianti diverse, carichi non uniformi, tecnica dichiarata difficile, fastidio registrato, date future, registrazioni oltre la finestra prevista, cambi di recupero e cali delle ripetizioni. Questo dimostra il comportamento del codice, **non l'efficacia fisiologica dell'algoritmo**. Le basi e i limiti delle regole sono in [SCIENCE.md](SCIENCE.md).

La suite e i suoi limiti sono descritti in [TESTING.md](TESTING.md). Il contratto del database è in [DATABASE.md](DATABASE.md).

## Verifiche da completare prima dell'uso con dati reali

1. Eseguire la migrazione e le 86 asserzioni pgTAP nello stack Supabase, localmente o attraverso il job CI predisposto.
2. Collegare un progetto Supabase di prova e verificare con due account reali l'isolamento, la conferma email, il recupero della password, la scadenza della sessione e i conflitti tra dispositivi.
3. Verificare su Safari iPhone e dalla schermata Home: tastiera, safe area, modali, scorrimento, esportazione/importazione, perdita di rete e aggiornamento del service worker durante una seduta.
4. Controllare la distribuzione effettiva, gli URL di ritorno Auth e il recapito delle email prima di trasferire l'archivio personale.

In questo ambiente non erano disponibili Docker/PostgreSQL, un browser Safari o connessioni autorizzate per pubblicare su GitHub e Supabase. Il client tramite CDN, il servizio email, i workflow remoti e l'installazione iPhone non sono stati esercitati. Nessun progetto remoto è stato creato o modificato.
