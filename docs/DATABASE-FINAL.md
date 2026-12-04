# Database del rilascio IRONVALE 2.0

## Ordine dei file

Il repository completo include **tutte** le migrazioni; nessun file storico va rimosso.

1. `supabase/migrations/20261130000000_user_state.sql`: archivio originale per account permanente, validazione v1, isolamento e scrittura con revisione.
2. `supabase/migrations/20261202000000_exercise_library.sql`: estensione v2 con identità personali degli esercizi e alias.
3. `supabase/migrations/20261203000000_trusted_profiles.sql`: dispositivi autorizzati, quattro profili, inviti e archivio v3.
4. `supabase/seed-catalog.sql`: catalogo condiviso, aggiornabile senza cancellare la storia personale.

Le migrazioni si eseguono **una sola volta** e nell'ordine indicato. Se i primi due file sono già stati applicati sul progetto, eseguire soltanto la terza migrazione e il seed. Un ambiente di CI nuovo deve invece eseguire tutte le migrazioni. Il seed usa un upsert ripetibile.

Non incollare di nuovo le migrazioni iniziali in un progetto dove sono già applicate: la creazione di oggetti esistenti si interrompe intenzionalmente. Non eliminare tabelle per superare questo controllo.

Per l'uso senza password occorre abilitare **Anonymous Sign-Ins** nel pannello Supabase: è una configurazione Auth del progetto e non può essere ottenuta creando soltanto tabelle SQL. Fonte: [Supabase, Anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous).

## Modello di accesso

| Oggetto | Contenuto | Lettura client | Scrittura client |
|---|---|---|---|
| `public.exercise_catalog` | Definizioni comuni, istruzioni e prescrizioni | Pubblica, senza dati personali | Nessuna; seed amministrativo |
| `public.ironvale_clubs` | Nome del gruppo | Solo membri del gruppo | RPC con dispositivo verificato |
| `public.ironvale_club_members` | Associazione fra Auth UID e gruppo | Nessuna lettura diretta | RPC creazione/collegamento |
| `public.ironvale_profiles` | Quattro slot con nome e avatar | Solo membri del gruppo | RPC rinomina con verifica di appartenenza |
| `public.ironvale_profile_state` | Schede, storico, bozza e misure di ciascun profilo | Solo membri del gruppo | RPC con controllo della revisione |
| `ironvale_private.invites` | Digest dei codici, scadenza e consumo | Nessuna | Soltanto helper interni verificati |
| `public.user_state` | Archivi dei vecchi account | Vecchie regole invariate | Vecchio endpoint invariato |

I membri del medesimo gruppo sono persone fidate e possono selezionare tutti i suoi profili. Gruppi distinti non condividono dati. Nessuna RPC usa come prova di autorizzazione un nome, un UUID fornito nel documento o il contenuto modificabile dei metadati utente.

La selezione del profilo conserva la stessa sessione Auth del browser. Il gateway `forProfile(profileId)` chiude l'identificativo nella propria istanza: una scrittura rimasta in sospeso per un profilo non viene riassegnata al nuovo avatar.

## Inviti e concorrenza

L'invito contiene 20 byte da `extensions.gen_random_bytes(20)`. Si salva soltanto il digest SHA-256; il codice originale viene restituito una volta al dispositivo che lo genera. Il server imposta la scadenza a venti minuti. Il consumo avviene sotto blocco della riga dell'invito, nella medesima transazione dell'inserimento della nuova appartenenza. Due telefoni che presentano lo stesso codice non possono consumarlo entrambi.

Un dispositivo appartiene a un solo gruppo (`user_id` è chiave primaria). La creazione/adesione blocca la riga del dispositivo Auth prima di modificare l'associazione; chiamate simultanee non creano due gruppi attivi per lo stesso dispositivo. I profili hanno `slot BETWEEN 1 AND 4` e `UNIQUE(club_id,slot)`: il limite di quattro è imposto dal database.

Le scritture dello snapshot usano `expectedRevision`: zero solo per creare il primo documento; per aggiornare serve la revisione corrente. L'UPDATE include il confronto nella condizione SQL. Una risposta `PT409` richiede la gestione esplicita del conflitto; non autorizza il client a riprovare sovrascrivendo senza confronto.

## Validazione v3

La nuova funzione `ironvale_private.is_valid_profile_state` accetta gli archivi storici v1/v2 attraverso il validatore originale. Per v3 deriva il JSON Schema v2, aggiunge il registro corporeo e verifica i nuovi dati RPE, preferenze e cronometro. Verifica poi nuovamente tutti i vincoli storici su una proiezione v2 in memoria: riferimenti degli esercizi, alias, unità, serie completate, ID univoci e scheda principale.

Questo passaggio **non riscrive il documento** e non cambia i vecchi risultati. La tabella originale conserva il proprio CHECK e continua ad accettare soltanto v1/v2, come prima.

Limiti principali: 4 MiB per documento, 100 schede, 2.000 sessioni, 1.000 definizioni personali, 10.000 misure corporee. Per ciascuna misura occorrono un ID, una data reale e almeno un valore numerico valido. I risultati contrassegnati `effortSource:'rpe'` mantengono coerente il RIR derivato `10 − RPE`; i vecchi risultati senza tale origine non vengono reinterpretati.

## Sicurezza delle funzioni

Gli endpoint pubblici sono wrapper `SECURITY INVOKER`. Gli helper `SECURITY DEFINER` stanno nello schema non esposto `ironvale_private`, con `search_path=''`, riferimenti qualificati e controllo esplicito di identità/appartenenza. Tutte le nuove funzioni revocano gli accessi predefiniti e concedono soltanto i permessi necessari. RLS è abilitata sulle tabelle; le scritture dirette dei client sono revocate.

Queste scelte seguono la documentazione Supabase: fissare il `search_path` non sostituisce la verifica delle righe cui il chiamante ha diritto; grants e RLS sono livelli distinti di controllo. Fonti: [Database functions](https://supabase.com/docs/guides/database/functions), [Securing your API](https://supabase.com/docs/guides/api/securing-your-api), [RLS e helper privati](https://supabase.com/kb/troubleshooting/do-i-need-to-expose-security-definer-functions-in-row-level-security-policies-iI0uOw).

## Test inclusi e verifica di rilascio

- `tests/club.test.js`: 19 test eseguibili con Node; verificano persistenza della sessione, assenza di password nella nuova API, profili distinti, errori, inviti, revisioni e recupero limitato al vecchio proprietario autenticato.
- `supabase/tests/database/trusted_profiles.test.sql`: 82 asserzioni pgTAP; verificano schema v3, isolamento di gruppi, accesso fra dispositivi autorizzati, impossibilità di leggere tramite un UUID noto, CAS, validità/scadenza/riuso degli inviti e compatibilità del vecchio endpoint.
- Restano inclusi i test database storici. Ogni file usa una transazione finale `ROLLBACK`, così le identità e i dati sintetici non restano nel database di test.

Il comando previsto nell'ambiente locale di Supabase/CI è `supabase test db`, dopo aver applicato l'intera catena di migrazioni. Il preflight `node scripts/check-database.mjs`, eseguito anche da `npm run check`, rileva file mancanti, riferimenti JSON Schema non risolti e cataloghi incompleti prima di avviare lo stack. Cinque test mirati simulano i caricamenti parziali e una configurazione non corretta. La verifica di contratto del rilascio ha inoltre estratto il JSON Schema e accettato diciassette archivi, inclusi tredici ottenuti tramite i flussi UI reali di generazione, modifica e completamento, respingendo otto tipi di dati non validi. Questa verifica riguarda il formato dei documenti e non esegue PL/pgSQL.

Il superamento dei test JavaScript non dimostra da solo che Postgres abbia eseguito le migrazioni: il gate database deve risultare verde prima della pubblicazione.

## Recupero non distruttivo

La procedura per collegare un nuovo dispositivo a un gruppo rimasto senza telefoni autorizzati e quella per copiare un vecchio archivio sono descritte in `PROFILI-E-RECUPERO.md`. Entrambe richiedono il proprietario del progetto nel SQL Editor. Non esiste un endpoint pubblico per reclamare dati indicando soltanto una vecchia email o un UUID.
