# Pubblicazione su GitHub Pages e configurazione Supabase

Il frontend si pubblica come sito statico; Supabase è opzionale e gestisce account e documenti personali. Questo documento descrive operazioni da eseguire sul proprio repository e sul proprio progetto. Non sono stati creati servizi remoti o effettuati deploy durante la preparazione del pacchetto.

**Per aggiornare il repository esistente `rpreatoni92-collab/workout` con Supabase già configurato, seguire [AGGIORNAMENTO.md](AGGIORNAMENTO.md).** La guida usa soltanto GitHub e Supabase dal browser: backup, nuova migrazione SQL, ZIP di aggiornamento, CI e pubblicazione manuale allo stesso URL. Le sezioni seguenti documentano anche la preparazione tecnica di nuove installazioni e l'alternativa con strumenti locali; non sono necessarie per completare quella procedura dal browser.

## 1. Preparare il repository

Caricare **il contenuto** di `passo-app/` nella radice del repository GitHub: `package.json`, `src/`, `public/`, `scripts/`, `supabase/`, `docs/` e i workflow devono essere allo stesso livello previsto dai percorsi. Conservare il lockfile e i file di configurazione forniti. Usare `main` come branch predefinito, oppure aggiornare il filtro `push.branches` di `ci.yml` se si sceglie un nome diverso.

Con Node 24, verificare localmente:

```sh
npm ci
npm test
npm run check
npm run build
npm run preview
```

Aprire `http://127.0.0.1:5173/`. `npm ci` usa il lockfile; il progetto non dichiara pacchetti npm da installare. La build pubblicabile è solo `dist/`. La variante `npm run standalone` produce invece un singolo HTML locale, senza accesso all'account o sincronizzazione.

È possibile pubblicare subito la sola modalità locale lasciando vuoti URL e chiave Supabase. Per attivare il cloud completare anche i passaggi successivi prima di invitare utenti reali.

## 2. Verificare e applicare il database

Usare la CLI Supabase **3.4.0**, fissata anche nella CI, e un ambiente container compatibile. I test richiedono il database e lo schema Auth del normale stack locale:

```sh
supabase start
supabase db reset
supabase test db
```

`db reset` elimina i dati del database **locale** di sviluppo. Non serve per aggiornare il progetto ospitato. Le suite contengono **152 asserzioni pgTAP: 86 sul contratto iniziale e 66 sul registro esercizi v2**; nell'ambiente di preparazione non sono state eseguite, perché mancavano Docker, PostgreSQL e CLI Supabase. Attendere il risultato effettivo del job database in CI o eseguirle in un ambiente locale adatto prima di attivare il cloud. Fonte: [Supabase — Testing Your Database](https://supabase.com/docs/guides/database/testing), [test iniziali](../supabase/tests/database/user_state.test.sql), [test v2](../supabase/tests/database/exercise_library.test.sql).

Creare il proprio progetto Supabase. Verificarne la versione PostgreSQL e allineare `db.major_version` se differisce dal valore 17 della configurazione locale. Controllare poi il progetto scelto e le migrazioni previste:

```sh
supabase login
supabase link YOUR_PROJECT_REF
supabase migration list --remote
supabase db push --dry-run --remote
supabase db push --remote
```

Sostituire `YOUR_PROJECT_REF` con il riferimento del progetto. Rivedere il dry run prima del comando che applica la migrazione. Le opzioni `--remote` indicano esplicitamente il progetto ospitato nella CLI v3. La migrazione iniziale è transazionale e si applica una volta; per cambiamenti successivi aggiungere nuovi file, senza alterare una migrazione già condivisa. Fonti: [progetti locali e ospitati](https://supabase.com/docs/guides/local-development/local-and-hosted-projects), [configurazione CLI](https://supabase.com/docs/guides/local-development/cli/config).

La Data API deve esporre `public`, **non** `passo_private`. L'app usa `public.user_state` per la lettura e `public.save_user_state` per il salvataggio; non richiede privilegi di scrittura diretta sulle tabelle. Contract, policy, limiti e verifica con due utenti sono in [DATABASE.md](DATABASE.md).

L'installazione completa comprende prima `20261130000000_user_state.sql`, poi `20261202000000_exercise_library.sql`. Su un progetto che usa già la prima versione applicare soltanto la nuova migrazione, prima di pubblicare il client IRONVALE che salva documenti v2. La migrazione mantiene la lettura degli archivi v1 e non riscrive i documenti personali esistenti. Per l'operazione nel SQL Editor usare [la guida di aggiornamento](AGGIORNAMENTO.md#2-aggiorna-prima-supabase).

## 3. Configurare Auth ed email

Nel progetto Supabase ospitato configurare:

| Impostazione | Valore da verificare |
| --- | --- |
| Provider email/password | Attivo |
| Lunghezza minima password | 12 caratteri, coerente con il client e la configurazione locale |
| Conferma email | Attiva, con flusso effettivamente provato |
| Anonymous Sign-Ins | Disattivati |
| Site URL | URL finale esatto dell'app |
| Redirect URLs | URL finale esatto; localhost solo se serve ancora allo sviluppo |
| Servizio email | Invio, template e limiti verificati per gli utenti previsti |

Per un sito di repository Pages l'URL è normalmente `https://YOUR_OWNER.github.io/YOUR_REPOSITORY/`. Includere **percorso del repository e barra finale** anche in `PUBLIC_APP_URL`. Per un dominio personalizzato usare invece il suo URL effettivo. Le impostazioni locali di `supabase/config.toml` non dimostrano che il progetto ospitato sia configurato allo stesso modo.

L'app usa PKCE con rilevamento del codice nel redirect. Il verificatore viene creato nel browser che avvia il flusso: aprire il link di conferma o recupero nello **stesso browser e dispositivo**. Su iPhone provare esplicitamente anche il passaggio fra app Mail, Safari e app aggiunta alla schermata Home; i test con client simulato non coprono questi passaggi. Fonti: [Supabase — Password-based Auth](https://supabase.com/docs/guides/auth/passwords), [PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow), [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

## 4. Configurazione pubblica della build

Per lo sviluppo copiare `.env.example` in `.env.local`. Per GitHub Actions impostare le corrispondenti **repository Variables**, non credenziali amministrative:

| Variabile | Esempio |
| --- | --- |
| `PUBLIC_SUPABASE_URL` | `https://YOUR_PROJECT_REF.supabase.co` |
| `PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Chiave `sb_publishable_…` del progetto |
| `PUBLIC_APP_URL` | `https://YOUR_OWNER.github.io/YOUR_REPOSITORY/` |

URL e chiave Supabase vanno forniti insieme; lasciarli entrambi vuoti mantiene la modalità locale. Impostare l'URL finale esplicitamente per il cloud. Il builder legge prima `.env`, poi `.env.local`, poi le variabili d'ambiente del processo. Genera un `config.js` pubblico dentro `dist/`; non esegue sostituzioni a runtime sul sito già pubblicato.

**Non usare** chiavi `sb_secret`, `service_role`, password database o access token Supabase nei valori `PUBLIC_*`, nei file distribuiti o nel codice client. Il gateway rifiuta le chiavi privilegiate riconoscibili, ma questo controllo non rende sicuro pubblicare un segreto in altri file. Fonte: [Supabase — API keys](https://supabase.com/docs/guides/getting-started/api-keys).

## 5. Pubblicare manualmente su GitHub Pages

Il file [`pages.yml`](../.github/workflows/pages.yml) è predisposto con un unico trigger: `workflow_dispatch`. Esegue test, controlli e build, carica solo `dist/` e pubblica l'artefatto tramite GitHub Pages. Non esegue `supabase db push` e non contiene chiavi di gestione.

1. In **Settings → Pages**, scegliere **GitHub Actions** come sorgente.
2. In **Settings → Secrets and variables → Actions → Variables**, inserire i valori pubblici del punto precedente.
3. Verificare la CI sul commit da pubblicare. Per una build cloud devono riuscire anche i test database; il workflow Pages non li riesegue.
4. Assicurarsi che `pages.yml` sia nel branch predefinito. In **Actions → Publish GitHub Pages → Run workflow**, selezionare quel branch e avviare il workflow.
5. Aprire l'URL restituito dall'ambiente `github-pages` e verificare il sito reale.

Il job di build accetta soltanto il branch predefinito; le pubblicazioni sono serializzate. Il job di deploy ha i permessi `pages: write` e `id-token: write` richiesti da GitHub. Configurare l'ambiente `github-pages` perché consenta il branch previsto; eventuali regole di approvazione dipendono dalle impostazioni del repository. Fonti: [workflow Pages personalizzati](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), [sorgente di pubblicazione](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), [avvio manuale](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow).

### Azioni fissate nel workflow Pages

Gli SHA sono stati verificati sulle pagine ufficiali dei commit il 30 novembre 2026. Aggiornarli con una revisione esplicita, senza sostituirli con tag mobili.

| Azione | Versione e commit ufficiale |
| --- | --- |
| `actions/checkout` | [v7.0.1 — 3d3c42e5…](https://github.com/actions/checkout/commit/3d3c42e5aac5ba805825da76410c181273ba90b1) |
| `actions/setup-node` | [v7.1.0 — 949feb24…](https://github.com/actions/setup-node/commit/949feb2413d6458794dcd2491c4babbbce0c15c1) |
| `actions/configure-pages` | [v6.0.0 — 45bfe019…](https://github.com/actions/configure-pages/commit/45bfe0192ca1faeb007ade9deae92b16b8254a0d) |
| `actions/upload-pages-artifact` | [v5.0.0 — fc324d35…](https://github.com/actions/upload-pages-artifact/commit/fc324d3547104276b827a68afc52ff2a11cc49c9) |
| `actions/deploy-pages` | [v5.0.1 — 368f8252…](https://github.com/actions/deploy-pages/commit/368f82528645a54fb793d4d04e342629a3f51346) |

## 6. Verifiche sul sito effettivo

La preparazione dei file e i test con servizi simulati non certificano il servizio ospitato. Prima del rilascio verificare almeno:

- Su iPhone: scheda personale, tastiera, dialoghi, navigazione in basso, tema chiaro/scuro, registrazione e ripresa di una seduta, esportazione.
- Con due account distinti: ciascuno legge solo il proprio archivio; logout e accesso all'altro account cambiano anche cache e schermata.
- Con lo stesso account su due browser: il secondo salvataggio obsoleto genera un conflitto; esportazione locale e caricamento remoto funzionano senza sovrascritture automatiche.
- Email: conferma, accesso e recupero password terminano sull'URL corretto nello stesso contesto del flusso PKCE.
- Rete e storage: modifiche in attesa, riapertura, messaggi di errore e persistenza della copia locale dopo il logout corrispondono alle aspettative.
- Offline: dopo la prima apertura e l'installazione del worker, verificare la parte locale su dispositivo; non presumere che il login o il riavvio dell'account cloud funzionino senza rete.

La checklist completa e i confini dei test automatici sono in [TESTING.md](TESTING.md). Conservare un'esportazione prima di provare ripristini che sostituiscono dati.

## 7. Aggiornamenti e ripristino

Ogni variazione a codice o variabili pubbliche richiede una build e un nuovo avvio manuale del workflow. Il service worker non forza l'aggiornamento durante una seduta già aperta; chiudere e riaprire l'app può essere necessario per completare il normale ciclo del browser.

Per ripristinare il frontend, riportare nel branch predefinito una versione compatibile e pubblicarla nuovamente. Questo non ripristina il database né i documenti degli utenti. Le migrazioni successive, l'evoluzione dello schema JSON e i backup del progetto vanno gestiti separatamente. La revisione CAS non è un archivio delle versioni precedenti. Dettagli e responsabilità sui dati: [DATABASE.md](DATABASE.md), [SECURITY.md](SECURITY.md).

