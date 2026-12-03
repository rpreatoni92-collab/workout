# Database e sincronizzazione — IRONVALE v1/v2

Il database conserva **uno snapshot validato per account**. Il formato coincide con quello dell’app e dell’esportazione JSON: schede personali, esercizi liberi, risultati, sessione in corso e preferenze rimangono nello stesso documento. La versione 2 aggiunge una libreria di esercizi personali indipendente dalle schede. Ogni scrittura richiede la revisione letta in precedenza; una modifica concorrente produce un conflitto esplicito.

Implementazione iniziale, conservata senza modifiche: [`20261130000000_user_state.sql`](../supabase/migrations/20261130000000_user_state.sql). Estensione compatibile: [`20261202000000_exercise_library.sql`](../supabase/migrations/20261202000000_exercise_library.sql). Configurazione locale: [`config.toml`](../supabase/config.toml). Test: [`user_state.test.sql`](../supabase/tests/database/user_state.test.sql) e [`exercise_library.test.sql`](../supabase/tests/database/exercise_library.test.sql).

Il nuovo marchio non rinomina tabella, RPC o schema privato `passo_private`: questi nomi costituiscono il contratto tecnico distribuito. La migrazione v2 non modifica righe esistenti, storico, revisione, proprietario, RLS o permessi della tabella.

## 1. Contratto stabile con il frontend

### Tabella `public.user_state`

| Colonna | Tipo | Significato |
| --- | --- | --- |
| `user_id` | `uuid`, chiave primaria | Proprietario ricavato da `auth.uid()`; riferimento a `auth.users.id`. |
| `state` | `jsonb` | Documento applicativo completo, versione 1 o 2. |
| `revision` | `bigint` | Revisione del server: parte da 1 e aumenta di uno a ogni salvataggio riuscito. |
| `created_at` | `timestamptz` | Data assegnata dal server alla prima scrittura. |
| `updated_at` | `timestamptz` | Data assegnata dal server alla scrittura corrente. |

La revisione del server è distinta da `plan.revision`, che appartiene alla singola scheda. Il frontend deve mantenere entrambe senza sostituirle tra loro.

### Lettura

L’istanza `supabase` degli esempi è già configurata dal gateway dell’app con URL del progetto e chiave publishable. Il filtro sul proprietario rende esplicita la richiesta; la protezione effettiva è applicata anche dal database.

```js
const { data, error } = await supabase
  .from('user_state')
  .select('state,revision,updated_at')
  .eq('user_id', user.id)
  .maybeSingle();

if (error) throw error;
const expectedRevision = data?.revision ?? 0;
```

Un risultato `null` indica che quell’account non ha ancora uno snapshot. Non autorizza a sostituire automaticamente dati locali con una demo o con un archivio vuoto: la scelta iniziale deve rimanere esplicita nel flusso del frontend.

### Scrittura con confronto della revisione

```js
const { data, error } = await supabase.rpc('save_user_state', {
  p_state: state,
  p_expected_revision: expectedRevision,
});

if (error?.code === 'PT409') {
  // Conservare la copia locale, leggere quella remota e mostrare il conflitto.
  // Una nuova scrittura richiede una scelta esplicita dell’utente.
  return { kind: 'conflict' };
}
if (error) throw error;

const saved = data[0];
// saved = { state, revision, updated_at }
```

Usare `p_expected_revision: 0` soltanto per creare la prima riga. Se la riga esiste già, anche una seconda creazione viene rifiutata. Per aggiornare una riga serve la sua revisione corrente. Il database non accetta parametri `user_id`, `updated_at` o `revision` da assegnare direttamente.

La funzione restituisce **un array con una riga**. Il gateway deve verificare il risultato e aggiornare la propria revisione soltanto dopo la risposta riuscita. Serializzare i salvataggi dello stesso client evita conflitti generati da due richieste locali partite insieme.

### Errori previsti

| `error.code` | `error.message` principale | Azione del frontend |
| --- | --- | --- |
| `PT409` | `state_revision_conflict` | Conservare il lavoro locale; caricare la versione remota e richiedere una scelta esplicita. |
| `28000` | `permanent_authentication_required` | Richiedere una sessione valida di un account permanente. |
| `22023` | `invalid_expected_revision` | Correggere la revisione inviata. |
| `22023` | `invalid_app_state` | Mostrare un errore di validazione; mantenere la copia locale. |
| `22001` | `app_state_too_large` | Ridurre l’archivio o esportarlo prima di riprovare. |
| `42501` | Errore di permessi | Verificare login e uso della RPC; le scritture dirette sono vietate. |

`PT409` viene tradotto in HTTP 409 da PostgREST. È una scelta intenzionale: il codice PostgreSQL `40001` viene invece trattato come errore di rollback della transazione. Il gateway può riconoscere anche `40001` per compatibilità, ma questa migrazione restituisce `PT409`. Fonte: [errori PostgREST](https://docs.postgrest.org/en/stable/references/errors.html).

## 2. Isolamento degli account

La tabella ha RLS abilitata e forzata. Un account autenticato può selezionare soltanto la riga il cui `user_id` corrisponde a `auth.uid()`. Una seconda policy, restrittiva, esclude i token Auth con `is_anonymous: true`. Questo controllo aggiuntivo serve perché gli utenti creati con accesso anonimo di Supabase usano comunque il ruolo database `authenticated`. Fonti: [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security), [Anonymous Sign-Ins](https://supabase.com/docs/guides/auth/auth-anonymous).

| Chiamante | Lettura tabella | Scrittura diretta | RPC di salvataggio |
| --- | --- | --- | --- |
| Visitatore senza sessione (`anon`) | Negata | Negata | Negata |
| Account Auth anonimo | Nessuna riga visibile | Negata | Negata |
| Account permanente autenticato | Solo il proprio snapshot | Negata | Solo il proprio snapshot, con revisione corretta |
| Amministratore del database / credenziali privilegiate | Accesso amministrativo | Accesso amministrativo | Non è il percorso del frontend |

La RPC pubblica `public.save_user_state` è `security invoker`. Delega a `passo_private.save_user_state`, una funzione `security definer` che:

1. ricava l’identità dal JWT verificato;
2. verifica che l’account esista in `auth.users` e sia permanente;
3. applica il salvataggio soltanto alla riga di quell’identità;
4. assegna revisione e date sul server.

Tutte le funzioni fissano `search_path = ''` e qualificano gli oggetti. I permessi di esecuzione della funzione di salvataggio sono concessi soltanto ad `authenticated`; gli altri helper restano interni. Lo schema `passo_private` **deve restare fuori dagli schemi esposti dalla Data API e dal suo `extra_search_path`**. La configurazione allegata rispetta questa separazione. Fonte per il modello di privilegi: [Database functions](https://supabase.com/docs/guides/database/functions).

L’accesso amministrativo resta una responsabilità separata dalla RLS applicativa. Nel browser, nel repository e negli artefatti distribuiti usare esclusivamente la chiave publishable. Le chiavi secret e la precedente chiave `service_role` appartengono soltanto a componenti amministrativi protetti, perché possono superare la RLS. Fonte: [API keys](https://supabase.com/docs/guides/getting-started/api-keys).

## 3. Formato e limiti applicati dal database

Il server accetta due formati espliciti. La versione 1 richiede esattamente `version`, `demo`, `profile`, `plans`, `sessions` e `draft`, con `version: 1`. La versione 2 mantiene questi campi e richiede anche `exercises`, con `version: 2`. Una versione sconosciuta o un campo aggiuntivo non previsto al livello principale viene rifiutato. Le strutture interne tollerano proprietà aggiuntive per compatibilità con evoluzioni dell’interfaccia; i campi conosciuti conservano tipi e limiti verificati. È supportata la preferenza opzionale `profile.preferences.theme`, con valori `auto`, `dark` e `light`.

| Oggetto o campo | Limite |
| --- | --- |
| Snapshot completo | 4.194.304 byte, cioè 4 MiB, misurati sulla rappresentazione testuale UTF-8 di JSONB |
| Esercizi personali salvati, v2 | Fino a 1.000 definizioni; la libreria può essere vuota |
| Alias per definizione, v2 | Da 1 a 100, distinti e comprendenti la chiave principale |
| Schede | 100 |
| Giorni per scheda | Da 1 a 14 |
| Esercizi per giorno | Da 1 a 30 |
| Esercizi per sessione | Fino a 30; una bozza libera può essere vuota |
| Sessioni salvate | 2.000 |
| Serie per esercizio | Intero da 1 a 12 |
| Intervallo ripetizioni / secondi | Interi da 1 a 1.000, con minimo non superiore al massimo |
| Carico | Da 0 a 2.000 oppure `null` quando ancora da definire |
| Incremento configurato | Maggiore di 0 e non superiore a 100 |
| RIR | Da 0 a 10; valori decimali sono ammessi |
| Recupero | Da 0 a 1.800 secondi |
| Identificatori e chiavi esercizio | Da 1 a 200 caratteri: lettere ASCII, numeri, `_` e `-` |

Il limite di 4 MiB può essere raggiunto prima del limite numerico delle sessioni quando queste contengono molti esercizi e note. Il conteggio dei byte del server include la serializzazione JSONB: una stima fatta con `JSON.stringify` può differire leggermente.

Il controllo completo combina JSON Schema con verifiche relazionali nel documento: ID duplicati, scheda principale inesistente, minimo/massimo invertiti, coerenza delle unità, date impossibili e orari di fine precedenti all’inizio vengono rifiutati. La validazione JSON Schema usa l’estensione ufficialmente supportata [`pg_jsonschema`](https://supabase.com/docs/guides/database/extensions/pg_jsonschema), installata nello schema `extensions`.

Una sessione `complete` deve contenere esercizi e tutte le serie previste, marcate come eseguite, con ripetizioni o secondi numerici. Per pesi e assistenza, una serie eseguita richiede anche il carico numerico. Una sessione `partial` deve contenere almeno una serie eseguita. Le bozze appartengono soltanto a `draft`; non sono ammesse dentro `sessions`.

I risultati possono continuare a riferirsi a una scheda eliminata: nomi, obiettivi e risultati della sessione sono snapshot. La selezione `profile.mainPlanId`, invece, deve riferirsi a una scheda attualmente presente.

La validazione lato client mantiene i messaggi dettagliati utili alla compilazione. Il controllo nel database protegge anche dalle richieste che non passano attraverso l’interfaccia. Gli errori della RPC non includono il documento rifiutato.

### Libreria personale v2 e riferimenti

`state.exercises` contiene definizioni piatte. Ogni definizione ha gli stessi campi di un esercizio programmato, più `aliases`. Esempio di una voce:

```json
{
  "id": "library-example",
  "key": "movement-example",
  "aliases": ["movement-example", "legacy-movement-example"],
  "name": "Esercizio personale",
  "variant": "Attrezzo A",
  "mode": "weight",
  "unit": "kg-total",
  "sets": 3,
  "min": 8,
  "max": 12,
  "load": null,
  "step": 1,
  "rir": 2,
  "rest": 90,
  "note": ""
}
```

L'esempio illustra il formato, non propone un programma di allenamento. I parametri sono valori predefiniti riutilizzabili, distinti dai risultati effettivi delle sedute. Una definizione può essere salvata prima di inserirla in qualsiasi scheda.

| Campo o relazione | Regola |
| --- | --- |
| `definition.id` | Unico nella libreria; identifica la voce salvata |
| `definition.key` | Chiave principale, sempre presente anche in `aliases` |
| `aliases` | Chiavi sicure nel formato degli ID; nessun duplicato nella stessa definizione |
| Identità confrontabile | Tupla esatta `(alias, variant, mode, unit)` |
| Occorrenza in una scheda, seduta o bozza | Il suo `key` deve risolvere esattamente una definizione con la stessa variante, modalità e unità |
| Nome, obiettivi e carico della definizione | Non devono coincidere con il testo o gli obiettivi già conservati nelle sedute |

L'uguaglianza è esatta e distingue maiuscole, spazi, attrezzi e unità. Nomi simili non creano un collegamento. Un alias non può essere rivendicato da due definizioni con la stessa firma; può invece ricomparire per una variante, modalità o unità diversa. Il controllo SQL usa tuple JSONB, evitando ambiguità dovute a separatori concatenati o confronti testuali dipendenti dalla collazione.

Le occorrenze nei piani, nello storico e nella bozza **non acquisiscono nuovi campi obbligatori**. Continuano a conservare `id`, `key`, variante, unità e parametri originali. Gli alias permettono di collegare chiavi precedenti a una definizione personale senza riscrivere quei documenti. Gli `id` delle occorrenze restano distinti dall'identificativo della voce di libreria; la risoluzione usa la chiave e la firma.

Tutti i riferimenti di un documento v2 devono trovare una voce nella propria libreria. La rimozione di una definizione ancora usata, una modifica della firma che lasci riferimenti orfani o il trasferimento ambiguo di un alias vengono rifiutati. Un collegamento esplicito può spostare alias fra definizioni compatibili, purché il documento risultante resti coerente. Anche dopo aver eliminato una scheda, gli esercizi presenti nello storico richiedono la relativa definizione.

Il controllo riguarda sempre **lo stesso snapshot dell'account**. Non legge librerie di altri utenti e non utilizza un catalogo condiviso: conoscere un alias o un identificativo usato da un'altra persona non dà accesso ai suoi dati. Due account possono usare gli stessi identificativi nelle rispettive copie, protette dalle policy del proprietario.

La migrazione SQL non calcola consigli, non copia un vecchio carico nei risultati effettivi e non marca serie come svolte. L'eventuale riferimento all'ultima seduta appartiene alla logica client; i risultati `actual` restano dati della singola seduta, soggetti agli stessi vincoli precedenti.

## 4. Concorrenza, importazione e storico

L’aggiornamento include nella stessa istruzione SQL entrambe le condizioni: proprietario corretto e revisione attesa. Il contatore viene incrementato dalla stessa operazione. Due client che hanno letto la revisione 7 possono proporre due modifiche, ma soltanto la prima può produrre la revisione 8; l’altra riceve il conflitto. La semantica di verifica della riga aggiornata è descritta nella documentazione [PostgreSQL: Transaction Isolation](https://www.postgresql.org/docs/17/transaction-iso.html).

Un errore di rete dopo l’invio può lasciare il client incerto sull’esito. In quel caso rileggere la riga e confrontare lo stato prima di riprovare. Non aumentare localmente la revisione presumendo che il server abbia salvato, e non ritentare automaticamente un documento vecchio usando una revisione appena scaricata.

Lo snapshot unico preserva il formato locale esistente e rende atomico il passaggio completo da una versione dell’app all’altra. Il costo è che una modifica invia l’intero documento e che due cambiamenti indipendenti dello stesso account possono entrare in conflitto. Non viene eseguito un merge automatico di serie, schede o sessioni.

**Questa versione non garantisce immutabilità dello storico a livello database.** Il comportamento ordinario dell’app conserva i risultati originali, ma un’importazione o un ripristino esplicitamente scelto può sostituire il documento, comprese le sessioni precedenti. Non viene mantenuto un archivio append-only nascosto. Il contatore `revision` consente il controllo di concorrenza; il recupero di versioni precedenti richiede un’esportazione o una soluzione di backup verificata.

Se serviranno condivisione con allenatori, aggiornamenti contemporanei su singole sedute, analisi lato server o un audit permanente, la successiva evoluzione potrà separare schede, sessioni e serie in tabelle dedicate con policy per ogni entità. Quella migrazione dovrà specificare anche quali dati possono essere corretti, rimossi e conservati. Non è necessaria per importare una scheda personale e proseguirla nel flusso attuale.

L’eliminazione autorizzata di un utente da Supabase Auth elimina anche la sua riga mediante la chiave esterna `on delete cascade`. Il client non dispone di `DELETE` diretto sulla tabella. Un normale reset dell’archivio può invece salvare lo stato personale vuoto tramite la stessa RPC e la revisione corrente.

## 5. Sviluppo locale e test

La configurazione usa PostgreSQL 17 e Supabase CLI 3.4.0, la versione fissata nella pipeline. Per un progetto ospitato esistente verificare `show server_version;` e allineare `db.major_version` prima delle operazioni di sviluppo. La versione del database locale deve corrispondere a quella remota. Fonte: [Supabase CLI config](https://supabase.com/docs/guides/local-development/cli/config).

Con la CLI e un ambiente container compatibile disponibili, eseguire dalla radice del repository:

```sh
supabase start
supabase db reset
supabase test db
```

`supabase db reset` ricrea il database **locale** e ne rimuove i dati locali prima di applicare le migrazioni. Usarlo su un ambiente di sviluppo riproducibile. I test creano due account permanenti e un account anonimo nella propria transazione, poi eseguono `rollback`. Non esiste un `seed.sql` con account o allenamenti destinati al progetto reale.

La suite iniziale conserva 86 asserzioni su isolamento fra utenti, permessi anonimi, account Auth anonimi, tentativi di falsificazione del proprietario, revisione errata, conflitti fra client, limiti del documento, sessioni incomplete, date e conservazione degli esercizi personali. Include anche offset orari invalidi e numeri JSON come `1.0` equivalenti a un intero. La suite della libreria aggiunge 66 asserzioni, per **152 complessive**: v1 compatibile, v2 con esercizi indipendenti, collegamenti fra schede, alias malformati o ambigui, riferimenti orfani, limiti, storico conservato, errori CAS e isolamento di due account con alias identici.

I casi CAS verificano due tentativi con la stessa revisione; non costituiscono un benchmark con client paralleli. Le fixture sono create in transazioni poi annullate. La pipeline avvia l’intero stack locale per includere lo schema e le funzioni Auth. Fonti: [Testing Your Database](https://supabase.com/docs/guides/database/testing), [pgTAP](https://supabase.com/docs/guides/database/extensions/pgtap).

**Stato di verifica alla preparazione del repository:** schema JSON, fixture e TOML sono stati controllati staticamente. La suite pgTAP è predisposta ma non è stata eseguita nell’ambiente di preparazione, dove non sono disponibili Docker, PostgreSQL o la CLI Supabase. Il risultato effettivo della pipeline resta un requisito di verifica prima del rilascio.

Le migrazioni sono transazionali e destinate a essere applicate una volta dalla cronologia Supabase. Un tentativo manuale di riapplicarle su oggetti già esistenti fallisce deliberatamente, invece di ignorare differenze di struttura o permessi. Le modifiche successive devono arrivare in nuovi file; non modificare una migrazione già applicata a un progetto condiviso.

### Ordine di rilascio v2

1. Applicare prima `20261202000000_exercise_library.sql` al database già inizializzato con la migrazione v1. Un progetto nuovo applica entrambe nell'ordine della cronologia.
2. Eseguire entrambe le suite SQL. Il nuovo helper costruisce lo schema v2 a partire da quello v1 immutato; il validatore comune seleziona lo schema dalla versione e aggiunge l'integrità della libreria soltanto per v2.
3. Pubblicare il client aggiornato, che migra il documento in lettura. La conversione costruisce le definizioni e gli alias senza riscrivere piani, risultati o bozza; il successivo salvataggio usa la stessa revisione CAS letta dal server.
4. Verificare un account già esistente e uno nuovo. Il primo salvataggio v2 riuscito incrementa la revisione come una normale modifica. L'applicazione della sola migrazione SQL lascia invece intatti versione del documento, revisioni e timestamp esistenti.

Il validatore viene aggiornato con `CREATE OR REPLACE FUNCTION`, mantenendo identità, proprietario, permessi e riferimento del vincolo `CHECK` già installato. Le regole v1 non vengono ristrette e non è necessario trasformare o risalvare in massa gli archivi esistenti. Cambiamenti futuri che restringano il contenuto ammesso richiederanno invece una verifica esplicita dei documenti già conservati. Fonti: [PostgreSQL — CREATE FUNCTION](https://www.postgresql.org/docs/17/sql-createfunction.html), [CHECK constraints](https://www.postgresql.org/docs/17/ddl-constraints.html).

**Se il client v2 viene pubblicato prima della migrazione, il vecchio database rifiuta il suo documento con `22023 / invalid_app_state`.** La copia locale va conservata ed esportata se necessario; applicare la migrazione e riprovare con la normale verifica della revisione. Non eliminare la libreria né abbassare artificialmente `version` per forzare il salvataggio.

L'accettazione server di v1 durante il rollout non rende il vecchio frontend capace di leggere v2. Dopo che un account ha salvato una libreria, usare un client aggiornato: un ritorno al vecchio frontend può produrre errori di formato. Il protocollo non effettua una conversione inversa né un merge fra le due versioni. Il limite complessivo di 4 MiB resta invariato; la nuova libreria contribuisce alla dimensione del documento.

## 6. Applicazione a un progetto Supabase

La cartella contiene configurazione e migrazione, senza credenziali e senza un collegamento predefinito a un progetto reale. Per un progetto nuovo, dopo la verifica locale:

```sh
supabase login
supabase link <PROJECT_REF>
supabase migration list --remote
supabase db push --dry-run --remote
supabase db push --remote
```

La revisione del dry run deve mostrare la migrazione attesa e nessuna modifica inattesa. Le opzioni `--remote` rendono esplicito il progetto ospitato nella CLI v3. Fonte: [comandi su progetti locali e ospitati](https://supabase.com/docs/guides/local-development/local-and-hosted-projects).

Nel progetto ospitato configurare inoltre gli URL Auth corrispondenti all’app effettivamente pubblicata. Per GitHub Pages includere il percorso del repository e la barra finale, per esempio `https://<OWNER>.github.io/<REPOSITORY>/`. Gli URL localhost del file TOML riguardano lo sviluppo e non vanno usati come URL finali. Impostare una lunghezza minima password di **12 caratteri**, coerente con il client e il TOML. Mantenere disattivato l’accesso Auth anonimo e confermare le impostazioni email nel progetto reale; la configurazione locale non dimostra che il servizio email ospitato sia pronto. Fonte: [Auth e redirect nella configurazione CLI](https://supabase.com/docs/guides/local-development/cli/config).

Prima di rendere disponibile l’app agli utenti, verificare nel browser il percorso con due account reali distinti: registrazione, conferma email, accesso, salvataggio, lettura da una seconda sessione e risoluzione di un conflitto. Il test delle policy SQL e quello del flusso browser verificano livelli diversi dello stesso contratto.

## Fonti tecniche

Documentazione ufficiale consultata il 30 novembre 2026, con verifica delle modifiche alle funzioni e ai vincoli il 2 dicembre 2026:

- [Supabase — Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase — Database functions](https://supabase.com/docs/guides/database/functions)
- [Supabase — API keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Supabase — Anonymous Sign-Ins](https://supabase.com/docs/guides/auth/auth-anonymous)
- [Supabase — pg_jsonschema](https://supabase.com/docs/guides/database/extensions/pg_jsonschema)
- [Supabase — Testing Your Database](https://supabase.com/docs/guides/database/testing)
- [Supabase — pgTAP](https://supabase.com/docs/guides/database/extensions/pgtap)
- [Supabase — CLI configuration](https://supabase.com/docs/guides/local-development/cli/config)
- [Supabase — Local and hosted projects](https://supabase.com/docs/guides/local-development/local-and-hosted-projects)
- [PostgREST — Errors](https://docs.postgrest.org/en/stable/references/errors.html)
- [PostgreSQL 17 — Transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html)
- [PostgreSQL 17 — CREATE FUNCTION](https://www.postgresql.org/docs/17/sql-createfunction.html)
- [PostgreSQL 17 — Constraints](https://www.postgresql.org/docs/17/ddl-constraints.html)
