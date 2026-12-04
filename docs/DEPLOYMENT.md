# Pubblicazione dal browser

> **Consegna recuperata del 4 dicembre:** se stai usando il ramo `ironvale-2-final` già trasferito su GitHub, segui [PUBBLICAZIONE-2.0.md](PUBBLICAZIONE-2.0.md). I passaggi di caricamento ZIP descritti qui sotto riguardano il percorso alternativo tramite archivio.

La procedura principale usa **GitHub e Supabase nel browser**. Non richiede Node, GitHub Desktop, Docker o altri programmi sul PC dell'utente.

Per aggiornare il progetto esistente **rpreatoni92-collab/workout**, seguire prima [AGGIORNAMENTO.md](AGGIORNAMENTO.md). Questa pagina descrive anche la configurazione iniziale e chiarisce le differenze fra CI, database reale e pubblicazione.

## Repository e struttura

Estrarre `IRONVALE-2.0.0-completo.zip`. Nella radice del repository devono trovarsi direttamente `package.json`, `package-lock.json`, `index.html`, `config.js` e le cartelle `src`, `public`, `scripts`, `supabase`, `tests`, `docs` e `.github`.

Caricare il contenuto estratto tramite **Add file → Upload files**. Se si trascina la cartella contenitore dello ZIP, si rischia di creare un livello in più: controllare i percorsi prima del commit. GitHub consente caricamenti di cartelle e fino a cento file per operazione; se necessario, dividere il caricamento e attendere la CI dell'ultimo commit. Fonte: [GitHub — aggiungere file](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository).

I file dei workflow devono essere in `.github/workflows/ci.yml` e `.github/workflows/pages.yml`. Se la cartella non compare nel selettore di caricamento, aprire ciascun file esistente su GitHub e usare la matita **Edit** per sostituirne il contenuto con quello del pacchetto. Per un file nuovo, **Add file → Create new file** accetta il percorso completo come nome.

## Supabase: installazione nuova o aggiornamento

| Progetto | SQL da eseguire |
|---|---|
| Progetto nuovo senza tabelle IRONVALE | Tutte e tre le migrazioni, nell'ordine dei nomi, poi `supabase/seed-catalog.sql`. |
| Progetto precedente con `user_state` e registro v2 già applicati | `IRONVALE-2.0.0-AGGIORNA-SUPABASE.sql`, che contiene soltanto la nuova migrazione e il seed. |
| Progetto dove i nuovi profili sono già stati creati | Non ripetere la migrazione; il seed può essere rieseguito. Verificare l'esito prima di decidere altre modifiche. |

Nel **SQL Editor**, creare una nuova query, incollare il contenuto del file SQL appropriato ed eseguirla. Le migrazioni si eseguono una volta; non eliminare le tabelle per superare un errore «already exists». Ordine e contratto: [DATABASE-FINAL.md](DATABASE-FINAL.md).

In **Authentication**, abilitare **Anonymous Sign-Ins** nelle impostazioni dei metodi di accesso. Questo abilita la sessione tecnica senza credenziali nell'app. Il nome della pagina che ospita l'interruttore può variare, ma l'opzione è Anonymous Sign-Ins. Non occorre configurare un nuovo flusso email/password per l'uso quotidiano. Fonte: [Supabase — Anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous).

## Variabili pubbliche GitHub

Aprire **Settings → Secrets and variables → Actions → Variables** del repository. Per il progetto esistente conservare la chiave publishable già inserita e verificare:

| Variabile | Valore del progetto |
|---|---|
| `PUBLIC_SUPABASE_URL` | `https://xseasymanwszaacwsqbj.supabase.co` |
| `PUBLIC_SUPABASE_PUBLISHABLE_KEY` | La chiave publishable già configurata. |
| `PUBLIC_APP_URL` | `https://rpreatoni92-collab.github.io/workout/` |

L'URL Supabase deve essere l'origine del progetto, senza `/rest/v1/`. La build Pages verifica che tutte e tre le variabili siano valorizzate e genera la configurazione pubblica; se manca un valore si interrompe invece di pubblicare una build soltanto locale. Se si modifica una variabile dopo una pubblicazione, serve una nuova build del workflow Pages. Non inserire chiavi amministrative nei campi `PUBLIC_*`; il loro contenuto è visibile al browser. Fonte: [Supabase — API keys](https://supabase.com/docs/guides/getting-started/api-keys).

## CI e Pages

In **Settings → Pages**, la sorgente deve essere **GitHub Actions**. Attendere entrambi i job CI dell'ultimo commit completo. Poi aprire **Actions → Publish GitHub Pages → Run workflow**, scegliere il branch predefinito e confermare **Run workflow**.

Il workflow Pages incluso parte soltanto manualmente. Prima di procedere controlla con l’API GitHub Actions che la CI dello stesso commit e branch sia conclusa con successo e che siano riusciti entrambi i job richiesti. Un controllo mancante, ancora in corso, fallito o non verificabile blocca la pubblicazione. Il permesso `actions: read` serve a questa lettura; non modifica altre esecuzioni. Il workflow poi ricostruisce e pubblica `dist/`; non applica SQL al progetto Supabase e non riesegue i test PostgreSQL. Il controllo è in [require-ci.mjs](../scripts/require-ci.mjs). Implementazione: [ci.yml](../.github/workflows/ci.yml), [pages.yml](../.github/workflows/pages.yml). Fonti GitHub: [avvio manuale](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow), [sorgente Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

L'indirizzo finale resta **[https://rpreatoni92-collab.github.io/workout/](https://rpreatoni92-collab.github.io/workout/)**.

## Apertura su iPhone

Aprire il sito in Safari. Per aggiungerlo alla Home usare il menu di condivisione, **Aggiungi alla schermata Home**, quindi **Apri come app web** se proposto e **Aggiungi**. Il pulsante di condivisione può essere nel menu della pagina oppure direttamente nella barra, secondo il layout di Safari. Fonte: [Apple — usare un sito come app](https://support.apple.com/en-lamr/guide/iphone/iphea86e5236/ios).

Per il primo aggiornamento dalla vecchia PWA seguire la procedura di chiusura e riapertura di [AGGIORNAMENTO.md](AGGIORNAMENTO.md). Gli aggiornamenti successivi della nuova app hanno un comando nel profilo. La verifica su Safari e sul progetto reale è descritta in [TESTING.md](TESTING.md).
