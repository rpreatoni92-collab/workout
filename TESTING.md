# Verifica del progetto

## Controllo locale riproducibile

Usare Node.js 24 dalla radice del repository:

```sh
npm ci
npm run check
npm test
npm run build
```

Il progetto usa moduli ESM e strumenti Node senza dipendenze npm di produzione o di sviluppo. Il lockfile è parte del repository. `npm test` esegue i test con il runner integrato in Node; non richiede un account Supabase, non invia email e non legge credenziali personali. Il build produce i file statici destinati alla pubblicazione. Il client Supabase viene caricato dall'app solo quando il collegamento cloud è configurato: il build locale non dimostra che il CDN, il servizio Auth o il progetto remoto siano raggiungibili.

## Cosa verificano i test

| Area | Verifica |
| --- | --- |
| Motore delle progressioni | Rotazione dei giorni, ultime esposizioni dello stesso esercizio, varianti e unità, dati mancanti, risultati parziali, margine e tecnica dichiarati, limiti del carico e integrità dello storico. |
| Regole temporali | Date future, storico troppo vecchio, cambio del recupero e andamento delle prestazioni. L'orario di riferimento viene fissato nei test per evitare dipendenze dalla data del computer. |
| Flussi dell'app | Creazione libera di schede, giorni ed esercizi; copia; scelta della principale; persistenza; ripresa e conclusione della seduta; allenamento libero; aggiornamento volontario dei carichi di riferimento. |
| Importazione e contenuti | Validazione dei dati, identificativi sicuri, testo libero reso come testo, importazione da testo/JSON e conferma prima del ripristino di un archivio. |
| Collegamento cloud | Chiamate al client iniettato, autenticazione, gestione degli errori, lettura dello stato e salvataggio con revisione attesa. I test usano un provider simulato. |
| Sincronizzazione | Cache separata per utente, modifiche pendenti, errori di rete, salvataggi concorrenti e risoluzione esplicita dei conflitti. |
| Avvio e cambio account | Avvio locale senza caricare il client cloud, archivio ospite importato solo su richiesta, rimozione immediata della vista dell'account precedente, risposte Auth tardive, primo accesso offline senza cache e recupero delle modifiche dopo una nuova autenticazione. |
| Azioni dell'interfaccia | Eventi delegati alle sole funzioni dichiarate, testo libero trattato come valore, tipi numerici e checkbox, controlli disabilitati e rimozione degli eventi. |

I test dell'app riusano le funzioni reali con un DOM minimo e una memoria locale controllata. Verificano stato, azioni e markup; non sono prove del layout in Safari, di VoiceOver o del comportamento reale della tastiera iOS. I test del gateway e del coordinatore di sincronizzazione non sostituiscono i test SQL delle policy.

## Database e isolamento tra utenti

La suite SQL si trova in `supabase/tests/database/` e usa pgTAP. Eseguirla con Docker disponibile e Supabase CLI **3.4.0**, in un ambiente locale destinato ai test:

```sh
supabase start
supabase test db
supabase stop --no-backup
```

Lo stack locale comprende i prerequisiti Auth utilizzati dalle migrazioni e dai test. Questi comandi non richiedono di collegare il repository a un progetto Supabase ospitato. Le fixture della suite sono sintetiche; non usare un database di produzione come destinazione dei test.

La suite verifica utenti distinti, chiamante senza autenticazione, account Auth anonimo, scrittura diretta non concessa, controllo dell'identità da parte del server, validazione dello stato e confronto atomico della revisione. Il salvataggio attraverso `save_user_state` deve respingere una revisione superata, senza sostituire i dati già accettati.

L'archivio cloud della versione iniziale è uno snapshot revisionato. Un ripristino o una sostituzione esplicita può cambiarne il contenuto: il database non è un registro immutabile degli allenamenti. Consultare [DATABASE.md](DATABASE.md) per il contratto esatto e le migrazioni.

## GitHub Actions

Il workflow [ci.yml](../.github/workflows/ci.yml) separa due controlli:

1. **Application tests and build** esegue `npm ci`, `npm run check`, `npm test` e `npm run build` su Node.js 24. Il controllo statico verifica sintassi, import locali, riferimenti alle risorse, HTML e manifest.
2. **Database isolation and revision checks** avvia uno stack Supabase temporaneo, esegue la suite pgTAP e lo arresta anche quando un passaggio fallisce.

I job usano runner Ubuntu 24.04, permessi GitHub `contents: read` e non hanno bisogno delle chiavi del progetto di produzione. Le azioni sono fissate a commit verificati nelle release ufficiali:

| Azione | Release | Commit |
| --- | --- | --- |
| `actions/checkout` | 7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `actions/setup-node` | 7.1.0 | `949feb2413d6458794dcd2491c4babbbce0c15c1` |
| `supabase/setup-cli` | 3.2.0 | `689adcfb80d947100a1eab127289b97d1fb07b13` |

La presenza del workflow nel repository non equivale a un'esecuzione riuscita: verificare entrambi i job nella prima pull request. Una futura modifica delle dipendenze o delle versioni richiede un nuovo `npm ci` e un nuovo passaggio dei controlli.

## Prova dell'integrazione prima dell'uso reale

Su un progetto Supabase di prova configurato secondo il README:

1. Aprire l'app con due account di test distinti. Verificare che ciascuno recuperi esclusivamente le proprie schede, sedute e preferenze.
2. Completare registrazione, eventuale conferma email, accesso, uscita e recupero password. Verificare gli URL di ritorno configurati nel servizio Auth.
3. Con lo stesso account in due finestre, modificare da entrambe a partire dalla stessa revisione. Dopo il primo salvataggio, verificare che il secondo mostri il conflitto e conservi le modifiche locali.
4. Modificare una scheda durante una disconnessione; ripristinare la rete e verificare il comportamento delle modifiche pendenti. Provare anche l'uscita dall'account quando esiste lavoro non sincronizzato.
5. Su Safari per iPhone, controllare inserimento dei carichi, tastiera, pannelli modali, barra inferiore, sospensione e ripresa di una seduta. Verificare almeno le larghezze 375, 390 e 430 px e un nome di esercizio lungo.

Queste prove richiedono i servizi e i dispositivi reali; non vanno dichiarate completate sulla base dei soli mock o del build statico.

## Fonti tecniche

- [Runner di test integrato in Node.js](https://nodejs.org/api/test.html).
- [Supabase: panoramica dei test, pgTAP e integrazione continua](https://supabase.com/docs/guides/local-development/testing/overview).
- [Supabase CLI 3.4.0: release ufficiale](https://github.com/supabase/cli/releases/tag/v3.4.0).
- [Checkout 7.0.1: commit della release](https://github.com/actions/checkout/commit/3d3c42e5aac5ba805825da76410c181273ba90b1).
- [Setup Node 7.1.0: commit della release](https://github.com/actions/setup-node/commit/949feb2413d6458794dcd2491c4babbbce0c15c1).
- [Setup Supabase CLI 3.2.0: commit della release](https://github.com/supabase/setup-cli/commit/689adcfb80d947100a1eab127289b97d1fb07b13).
- [GitHub: permessi dei workflow e riferimenti alle azioni](https://docs.github.com/en/actions/reference/security/secure-use).
