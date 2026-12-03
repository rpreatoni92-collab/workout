# Aggiornare workout a IRONVALE 1.0 dal browser

Questa guida aggiorna **[rpreatoni92-collab/workout](https://github.com/rpreatoni92-collab/workout)** usando il progetto Supabase già configurato. Si lavora con GitHub e Supabase nel browser, senza installare programmi sul PC.

L'ordine è **backup → Supabase → caricamento del codice → CI → pubblicazione manuale**. Il database deve riconoscere il modello v2 prima che il nuovo client lo salvi; continua ad accettare gli archivi v1.

## File da usare

| File | Destinazione |
| --- | --- |
| `IRONVALE-1.0.0-aggiornamento.zip` | Codice da estrarre e caricare nel repository |
| `IRONVALE-aggiornamento-Supabase.sql` | Nuova migrazione da eseguire in Supabase |
| `IRONVALE-1.0.0.html` | Versione locale autonoma, senza account cloud |

Per aggiornare il sito usa lo ZIP, non l'HTML autonomo.

## 1. Esporta i dati dell'app

Apri l'app attuale e seleziona **Profilo → Esporta tutti i dati**. Conserva il JSON scaricato fuori dal repository. Se ci sono modifiche non sincronizzate o un conflitto, usa anche **Esporta copia locale** prima di chiudere quella finestra.

Il backup contiene i tuoi dati personali: non caricarlo insieme al codice su GitHub.

## 2. Aggiorna prima Supabase

1. Apri [Supabase Dashboard](https://supabase.com/dashboard) e seleziona **il progetto già collegato a workout**.
2. Vai in **SQL Editor → New query**.
3. Apri l'anteprima testuale di `IRONVALE-aggiornamento-Supabase.sql`, copia tutto il contenuto e incollalo nella query.
4. Premi **Run** e attendi un esito senza errori. Conserva query e data di esecuzione.

Il file contiene soltanto la [migrazione aggiuntiva v2](../supabase/migrations/20261202000000_exercise_library.sql). Si esegue **una volta**, dopo la configurazione iniziale già presente. Non ricreare progetto o tabelle. Se appare un errore, compreso «funzione già esistente», conserva il messaggio e verifica l'esito prima di pubblicare: non eliminare oggetti per forzare l'operazione.

L'esecuzione dal SQL Editor va registrata separatamente da eventuali future distribuzioni tramite CLI. Fonti: [procedura Supabase](https://supabase.com/docs/guides/database/functions), [contratto del database](DATABASE.md).

## 3. Carica i file nella radice di workout

1. Estrai lo ZIP e apri la cartella che contiene direttamente `index.html`, `package.json`, `src`, `public`, `scripts`, `supabase`, `tests` e `docs`.
2. Nel repository apri **Code**, seleziona **main** e resta nella pagina principale.
3. Scegli **Add file → Upload files**.
4. Trascina **i contenuti della cartella estratta**, comprese le cartelle intere. Mantieni tutte le sottocartelle.
5. Verifica che il caricamento contenga **`src/domain/exercises.js`**, `src/styles/ironvale.css` e `public/icons/icon.svg`.
6. Scrivi `Aggiorna a IRONVALE 1.0.0` e conferma con **Commit changes** su `main`, se consentito. Se GitHub richiede una pull request, completa il caricamento su un nuovo branch e uniscilo a `main` dopo i controlli.

Lo ZIP di aggiornamento esclude **`config.js` e `.github/workflows/`**: conserva quelli già presenti, insieme alle variabili Actions e agli URL Auth. Non occorre cancellare cartelle prima dell'upload.

Non caricare lo ZIP come singolo file, la cartella contenitore o i file interni di `src` separati dalle loro cartelle. Il risultato corretto è **`src/domain/exercises.js`**, con `package.json` e `index.html` nella radice. Fonte: [upload dal browser, GitHub](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository).

## 4. Attendi entrambi i job CI

Apri **[Actions](https://github.com/rpreatoni92-collab/workout/actions) → CI** e controlla l'ultimo commit su `main`. Devono diventare verdi entrambi:

- **Application tests and build**.
- **Database isolation and revision checks**.

Se hai usato una pull request, controlla il commit in `main` dopo l'unione. Se un job fallisce, apri il primo passaggio rosso prima di pubblicare. La CI usa un database temporaneo: **non applica la migrazione al tuo Supabase**, quindi il punto 2 resta necessario. Fonte: [workflow CI](../.github/workflows/ci.yml).

## 5. Pubblica allo stesso URL

In **Actions → Publish GitHub Pages**, premi **Run workflow**, seleziona **main** e conferma. Attendi build e deploy verdi, poi apri l'indirizzo dell'ambiente **github-pages**.

Continua a usare l'URL già configurato: quello standard è **https://rpreatoni92-collab.github.io/workout/**. Il repository, le chiavi pubbliche e gli URL Auth restano quelli esistenti. Caricare i file non pubblica automaticamente il sito. Fonti: [workflow Pages](../.github/workflows/pages.yml), [avvio manuale GitHub](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow).

## 6. Verifica i tuoi dati

Controlla nome IRONVALE, scheda principale, ultime sedute e **Schede → I miei esercizi**. Apri un esercizio già allenato e verifica carichi, ripetizioni, date e sincronizzazione.

Se appare la vecchia versione, chiudi le schede dell'app e l'eventuale app nella schermata Home, poi riapri online. Conserva i dati del sito: cancellarli può eliminare copie locali non sincronizzate. Se mancano dati, verifica account e URL prima di un ripristino, che sostituisce l'archivio corrente.

Questi sono passaggi da eseguire: la consegna non attesta un deploy già effettuato. Risultati e verifiche ancora necessarie: [TESTING.md](TESTING.md) e [VALIDATION.md](VALIDATION.md).
