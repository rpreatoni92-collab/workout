# Aggiornare workout a IRONVALE 2.0 dal browser

> **Consegna recuperata del 4 dicembre:** se stai usando il ramo `ironvale-2-final` già trasferito su GitHub, segui [PUBBLICAZIONE-2.0.md](PUBBLICAZIONE-2.0.md). I passaggi di caricamento ZIP descritti qui sotto riguardano il percorso alternativo tramite archivio.

Questa procedura riguarda il repository già esistente **[rpreatoni92-collab/workout](https://github.com/rpreatoni92-collab/workout)** e il progetto Supabase già configurato. Si lavora dal browser: non occorre installare applicazioni sul PC.

L'ordine è **conservare i dati → aggiornare Supabase → caricare il codice completo → controllare la CI → pubblicare**.

## 1. Conserva i dati già presenti

Se l'app attuale contiene schede o allenamenti accessibili, apri **Profilo → Esporta tutti i miei dati** e conserva il backup fuori dal repository. Non cancellare i dati di Safari e non eliminare l'app dalla Home per aggiornare.

Se il vecchio account non è più accessibile, non è necessario ricordarne la password per usare i nuovi profili. Per recuperare un vecchio archivio nel database, però, occorre verificare che esista e seguire [PROFILI-E-RECUPERO.md](PROFILI-E-RECUPERO.md). Il nuovo codice non può ricostruire risultati rimasti soltanto su un browser già cancellato.

## 2. Usa i tre file del rilascio

| File | Uso |
|---|---|
| `IRONVALE-2.0.0-completo.zip` | Estrarre e caricare i file del repository. Contiene anche le cartelle e le migrazioni precedenti. |
| `IRONVALE-2.0.0-AGGIORNA-SUPABASE.sql` | Nuova migrazione dei profili e seed del catalogo per il progetto già alla versione precedente. |
| `IRONVALE-2.0.0-GUIDA.html` | Guida leggibile nel browser, da tenere accanto durante l'aggiornamento. |

Lo ZIP non va caricato come unico file nel repository. La guida HTML non sostituisce `index.html` dell'app.

## 3. Aggiorna Supabase una volta

Apri il progetto Supabase già utilizzato. Nel **SQL Editor**, crea una nuova query, incolla il contenuto di `IRONVALE-2.0.0-AGGIORNA-SUPABASE.sql` ed eseguila.

Lo script presuppone che le due migrazioni precedenti siano presenti, come nel progetto che pubblica già IRONVALE. Aggiunge le tabelle dei profili e carica il catalogo; non elimina l'archivio precedente. Se segnala la mancanza dello schema o della funzione v2, verifica l'ordine in [DATABASE-FINAL.md](DATABASE-FINAL.md) prima di proseguire.

**Esegui la migrazione una sola volta.** Se il pannello segnala che un oggetto esiste già, non cancellarlo e non riscrivere le vecchie tabelle: controlla se la migrazione è già riuscita. Se è riuscita la migrazione ma non il caricamento del catalogo, si può eseguire separatamente `supabase/seed-catalog.sql`, che è ripetibile.

In **Authentication**, abilita **Anonymous Sign-Ins**. È il collegamento tecnico che permette all'app di usare i profili senza email/password. L'impostazione di test contenuta nel repository non modifica automaticamente questo interruttore nel progetto reale. Fonte: [Supabase](https://supabase.com/docs/guides/auth/auth-anonymous).

## 4. Carica tutto il codice nella posizione corretta

Estrai `IRONVALE-2.0.0-completo.zip`. Apri la pagina principale del repository e usa **Add file → Upload files**. Seleziona il **contenuto** della cartella estratta, così `package.json` e `index.html` rimangono direttamente nella radice di `workout`.

Sostituisci i file corrispondenti e aggiungi quelli nuovi. **Non cancellare `src/styles/app.css`, `src/styles/theme.css` o `src/styles/ironvale.css`: il pacchetto contiene tutti e tre.** Le cartelle caricate mantengono i propri sottopercorsi; non occorre creare a mano ciascuna sottocartella.

Controlla questi percorsi prima di considerare completo il caricamento:

- `src/ui/experience.js` e `src/ui/primitives.js`;
- `src/services/club.js`, `profiles.js` e `updates.js`;
- tutte e tre le migrazioni dentro `supabase/migrations/`;
- `supabase/seed-catalog.sql`;
- `.github/workflows/ci.yml` e `.github/workflows/pages.yml`.

Se `.github` non viene caricata dal selettore, apri i due workflow già presenti su GitHub, premi la matita **Edit** e sostituisci il testo con quello dei rispettivi file del pacchetto. Non creare una cartella chiamata `github` senza il punto.

GitHub accetta fino a cento file per operazione: se necessario completa il caricamento in più passaggi, mantenendo i percorsi. Attendi poi la CI dell'ultimo commit. Fonte: [GitHub — caricamento di file e cartelle](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository).

Le variabili `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `PUBLIC_APP_URL` già funzionanti restano quelle del progetto; i valori previsti sono riepilogati in [DEPLOYMENT.md](DEPLOYMENT.md).

## 5. Controlla entrambe le parti della CI

Apri **Actions → CI** e seleziona l'esecuzione dell'ultimo commit completo. Devono risultare riusciti:

- **Application tests and build**;
- **Database isolation and revision checks**.

Il secondo job usa un database isolato di test: non modifica il tuo Supabase reale. Il primo verifica anche che non manchino le migrazioni iniziali, evitando il problema del precedente caricamento parziale.

Se un job fallisce, apri il passaggio rosso e leggi le righe dell'errore effettivo; «exit code 1» è soltanto il risultato finale. Attendi la CI completa prima di avviare Pages. Il workflow di pubblicazione verifica automaticamente entrambi i job sullo stesso commit e branch e si ferma se non risultano riusciti; un vecchio risultato verde non vale per il nuovo codice.

## 6. Pubblica allo stesso indirizzo

Apri **Actions → Publish GitHub Pages → Run workflow**, seleziona il branch predefinito e avvia. Attendi la conclusione di build e deploy. Il workflow verifica automaticamente la CI del commit scelto; se è ancora in corso, attendi che finisca e riavvia Pages. Non ripete la prova PostgreSQL e non aggiorna il database ospitato. Verifica inoltre che le tre variabili `PUBLIC_*` siano presenti, per evitare una pubblicazione cloud incompleta.

L'app resta qui: **[https://rpreatoni92-collab.github.io/workout/](https://rpreatoni92-collab.github.io/workout/)**.

## 7. Passa dalla vecchia PWA alla nuova

Prima controlla sul sito che il deploy sia terminato. Poi, sull'iPhone:

1. Chiudi la vecchia app dal selettore delle applicazioni e chiudi le schede Safari aperte su `github.io/workout/`.
2. Riapri lo stesso indirizzo online in Safari e lascia completare il caricamento.
3. Se compare ancora la vecchia interfaccia, chiudi nuovamente tutte le finestre dell'app e le relative schede, quindi riapri. Il vecchio worker può aver appena scaricato la nuova versione e attendere questa chiusura per attivarla.
4. Quando compare IRONVALE 2.0, apri o aggiungi l'icona della Home e scegli il tuo profilo nel contesto che userai abitualmente.

Questa procedura non richiede la cancellazione dei dati Safari. Nella nuova app, **Profilo → Controlla aggiornamenti → Aggiorna app** gestisce i rilasci successivi dopo aver salvato il lavoro in corso.

Sul primo telefono crea il gruppo. Sugli altri telefoni scegli **Ho un codice** e usa quello generato dal dispositivo già collegato. Dopo questo collegamento iniziale basta scegliere l'avatar; la scelta viene ricordata.

## Esito e verifiche effettive

Il rilascio comprende le funzionalità richieste e i test descritti in [TESTING.md](TESTING.md). I conteggi e gli esiti osservati sono in [VALIDATION.md](VALIDATION.md). Le prove Node e del formato dati non sostituiscono il job PostgreSQL né la verifica della PWA sul tuo iPhone e sul tuo Supabase reale.
