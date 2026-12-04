# Pubblicare IRONVALE 2.0 dal repository recuperato

Il rilascio è nel ramo **`ironvale-2-final`**, preparato a partire dal commit `4ba05f2` del repository **rpreatoni92-collab/workout**. Questa procedura usa i file già trasferiti su GitHub: non occorre scaricare allegati dalla chat, caricare altri ZIP o installare programmi sul PC.

L’ordine è: **conservare i dati → aggiornare Supabase → completare la pull request → attendere la CI di main → pubblicare Pages**. L’indirizzo dell’app resta [https://rpreatoni92-collab.github.io/workout/](https://rpreatoni92-collab.github.io/workout/).

## 1. Conserva i dati accessibili

Se l’app attuale contiene schede o allenamenti da mantenere, apri **Profilo → Esporta tutti i miei dati** e conserva il backup fuori dal repository. Non cancellare i dati di Safari e non eliminare le tabelle Supabase per aggiornare.

Gli archivi dei vecchi account restano nel database. Se un account è già inaccessibile, il percorso di recupero è in [PROFILI-E-RECUPERO.md](PROFILI-E-RECUPERO.md); non è stato recuperato automaticamente durante la preparazione del codice.

## 2. Aggiorna Supabase una sola volta

Apri [AGGIORNA-IRONVALE-2.0.0.sql](../supabase/AGGIORNA-IRONVALE-2.0.0.sql) nel repository. Usa **Raw**, seleziona tutto il testo e copialo. Il file unisce la nuova migrazione dei profili e il catalogo dei 120 esercizi, nell’ordine corretto.

Nel [progetto Supabase esistente](https://supabase.com/dashboard/project/xseasymanwszaacwsqbj), apri **SQL Editor → New query**, incolla il testo e premi **Run**.

Il progetto deve avere già le due migrazioni precedenti, come la versione IRONVALE attualmente pubblicata. La nuova migrazione va eseguita **una volta**. Se un oggetto risulta già esistente, controlla se il precedente tentativo è riuscito: non cancellarlo per forzare l’esecuzione. Il solo [seed-catalog.sql](../supabase/seed-catalog.sql) è ripetibile, se la migrazione è riuscita ma occorre ricaricare il catalogo.

In **Authentication**, apri le impostazioni dei metodi di accesso e abilita **Anonymous Sign-Ins**. È la sessione tecnica che consente di riconoscere il telefono senza chiedere email o password. La configurazione dei test nel repository non attiva da sola l’opzione sul progetto ospitato. Fonte: [Supabase — Anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous).

## 3. Completa la pull request

Apri **Pull requests** nel repository e seleziona la proposta dal ramo **`ironvale-2-final`** verso **`main`**. Se non è ancora stata aperta, usa [questo confronto](https://github.com/rpreatoni92-collab/workout/compare/main...ironvale-2-final) e **Create pull request**.

Attendi il risultato positivo di entrambi i job:

- **Application tests and build**;
- **Database isolation and revision checks**.

Il job database lavora in un ambiente isolato e non modifica il tuo Supabase. Se un job fallisce, apri il passaggio rosso e leggi l’errore concreto sopra “exit code 1”. Quando entrambi sono riusciti, completa **Merge pull request → Confirm merge**. Se il rilascio è già stato unito a `main`, passa al punto successivo.

## 4. Attendi la CI su main

Dopo il merge, apri **Actions → CI** e seleziona l’esecuzione sul nuovo commit di **`main`**. Entrambi i job devono riuscire anche lì: il controllo della pubblicazione richiede la CI dello stesso commit e branch che sta per distribuire.

In **Settings → Secrets and variables → Actions → Variables**, conserva i valori già funzionanti:

| Variabile | Valore |
|---|---|
| `PUBLIC_SUPABASE_URL` | `https://xseasymanwszaacwsqbj.supabase.co` |
| `PUBLIC_SUPABASE_PUBLISHABLE_KEY` | La chiave publishable già inserita. |
| `PUBLIC_APP_URL` | `https://rpreatoni92-collab.github.io/workout/` |

Nell’URL Supabase non inserire `/rest/v1/`. La build genera la configurazione dell’app; non serve modificare a mano `config.js`. Se manca una variabile, il workflow si ferma prima della pubblicazione.

## 5. Pubblica GitHub Pages

In **Settings → Pages**, la sorgente resta **GitHub Actions**. Vai su **Actions → Publish GitHub Pages → Run workflow**, scegli **main** e avvia. Attendi la conclusione di build e deploy. Fonte: [GitHub — avvio manuale di un workflow](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow).

Il workflow verifica automaticamente la CI del commit scelto. Se è ancora in corso, attendila e rilancia Pages. Questo passaggio pubblica il sito; non applica il SQL di Supabase.

## 6. Apri la nuova versione sul telefono

Dopo il deploy, chiudi l’app e le schede Safari aperte su `github.io/workout/`. Riapri l’indirizzo online e lascia completare il caricamento. Se appare ancora la vecchia versione, chiudi nuovamente tutte le finestre dell’app e le relative schede, poi riapri: il vecchio worker può aver appena scaricato il nuovo codice e attendere questa chiusura per attivarlo.

Nel nuovo **Profilo** trovi **IRONVALE 2.0**. Gli aggiornamenti successivi sono gestiti da **Controlla aggiornamenti → Aggiorna app**. Non occorre cancellare i dati di Safari.

Sul primo telefono scegli il tuo profilo e **Crea il gruppo**. Sugli altri telefoni scegli **Ho un codice**, usando quello generato da **Profilo → Collega un altro dispositivo** sul telefono già collegato. Dopo il collegamento iniziale, la selezione dell’avatar viene ricordata. I telefoni autorizzati al gruppo possono scegliere tutti e quattro i profili.

Verifica una breve seduta sul telefono: profilo ricordato, serie salvate, cronometro dopo il blocco dello schermo e ripresa dopo la chiusura. I test automatizzati e i loro limiti sono descritti in [VALIDATION.md](VALIDATION.md).

## Copia facoltativa del codice

Per conservare una copia sul PC, GitHub può generarla con **Code → Local → Download ZIP**, scegliendo il ramo desiderato. Questa copia arriva da GitHub; non è necessaria per completare i passaggi sopra. Fonte: [GitHub — scaricare gli archivi dei sorgenti](https://docs.github.com/en/repositories/working-with-files/using-files/downloading-source-code-archives).
