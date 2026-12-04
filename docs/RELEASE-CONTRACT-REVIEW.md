# Verifica dei contratti del rilascio

Data: 3 dicembre 2026. Ambito: interfaccia applicativa, archivio v3, profili, gateway e aggiornamento della PWA.

## Esito della revisione

I flussi verificati usano le funzioni reali dell'applicazione con un DOM minimo di test. Non costituiscono una prova di rendering su Safari/iPhone, né un'esecuzione di PostgreSQL.

Il controllo del formato ha estratto il JSON Schema dalle migrazioni e lo ha verificato con un validatore Draft 7. Sono stati accettati **17 archivi**: quattro prodotti direttamente dai moduli e tredici ottenuti attraverso i flussi UI effettivi. I tredici archivi UI comprendono un programma e una seduta completata per ciascuno dei sei obiettivi e una seduta parziale con esercizi saltati. Sono state respinte otto alterazioni non valide, fra cui RPE e misure corporee fuori intervallo, cronometri negativi, tipi errati e campi proprietario aggiunti all'envelope.

I campi aggiuntivi delle schede, dei giorni e degli esercizi, come `goal` e `targetRPE`, sono compatibili con gli schemi originali: questi oggetti consentono proprietà aggiuntive. L'envelope principale conserva invece il vincolo sulle proprietà consentite. La presenza dei metadati generati non è stata quindi trattata erroneamente come incompatibilità SQL.

## Problemi individuati e corretti durante la revisione

| Flusso | Problema individuato | Correzione verificata |
|---|---|---|
| Conclusione dopo aver saltato esercizi | La seduta veniva proposta come completa, ma conteneva serie non eseguite e il validatore la rifiutava. | La conclusione conserva una seduta parziale valida, senza avanzare la scheda. |
| Aggiornamento dell'app | Il controller inviava il comando di attivazione, ma mancava il relativo gestore nel worker. | Il worker riceve `IRONVALE_ACTIVATE`, attiva la nuova versione e acquisisce il controllo delle pagine. |
| Pulsante di aggiornamento nel profilo | Il nuovo stato cambiava il testo ma non rendeva disponibile il pulsante. | L'area delle azioni viene aggiornata insieme al messaggio. |
| Sostituzione dell'esercizio al limite di trenta | Una serie digitata ma non confermata poteva richiedere la conservazione del vecchio esercizio e creare il trentunesimo. | Il limite usa lo stesso controllo dei dati inseriti impiegato dal ramo che conserva l'esercizio. |
| Rilettura del cloud durante una seduta | Il confronto testuale del JSON poteva considerare diverse due copie con lo stesso contenuto e ordine delle chiavi diverso. | Confronto strutturale; durante una bozza attiva i tentativi automatici inviano le modifiche senza sostituire la seduta con una rilettura. |
| Recupero amministrativo | Nella diagnostica mancava l'identificativo tecnico necessario per riassociare il dispositivo. | L'identificativo è presente nella sezione di recupero, separata dall'uso quotidiano. |

## Test di percorso aggiunti

`tests/release-contract.test.js` contiene dieci test eseguiti con esito positivo:

- generazione, modifica manuale, salvataggio e ripristino di un programma di tre giorni per ciascuno dei sei obiettivi;
- conclusione di un allenamento con RPE registrati, cronometro fermo e scheda originale invariata;
- seduta «Allenami oggi» con aggiornamento dello storico e rotazione principale invariata;
- conclusione con esercizi saltati e conservazione delle serie già registrate;
- ripresa di una bozza con valori RPE e durata trascorsa conservati.

I test gateway e pacchetto database rimangono in `tests/club.test.js` e `tests/database-package.test.js`. La suite pgTAP aggiuntiva contiene ottantadue asserzioni e richiede uno stack Supabase reale di test.

## Limite della verifica database

Non sono stati eseguiti PostgreSQL o pgTAP nell'ambiente di preparazione. Il controllo del JSON Schema e dei documenti dimostra compatibilità del formato, non dimostra l'esecuzione delle funzioni SQL, dei grant o delle politiche RLS. Queste ultime verifiche appartengono al job **Database isolation and revision checks** della CI, che applica l'intera catena di migrazioni e il seed.

Per aggiornare un progetto già alla versione precedente occorre la nuova migrazione, seguita dal seed. Le migrazioni originali restano nel repository per consentire alla CI e alle nuove installazioni di partire da zero; non vanno eseguite nuovamente su un progetto dove sono già presenti.
