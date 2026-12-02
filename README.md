# Passo — Allenamento personale

Passo è una web app pensata per iPhone: permette di inserire la propria scheda, anche preparata da un allenatore esterno, registrare le sedute e continuare a usarla nel tempo. I nomi degli esercizi sono liberi; non è necessario scegliere da un catalogo.

Il progetto comprende interfaccia, logica delle progressioni, salvataggio locale, integrazione opzionale con Supabase, migrazione database e test. È organizzato per essere caricato nella radice di un repository GitHub e pubblicato come sito statico. **Questo pacchetto non crea un repository remoto, un progetto Supabase o un sito già pubblicato.**

## Avvio in locale

Requisito: **Node.js 24**. Il progetto usa ES modules nativi e non dichiara dipendenze npm. I comandi sono definiti in [package.json](package.json).

```sh
npm ci
npm run dev
```

Aprire `http://127.0.0.1:5173/`. Il server genera e serve solo `dist/`; dopo una modifica al codice, riavviarlo per rigenerare la build. Non è previsto un aggiornamento automatico dei sorgenti durante lo sviluppo.

Senza configurazione cloud l'app funziona in modalità locale. La prima apertura presenta esempi dimostrativi: da **Profilo → Usa i miei dati** si può partire con un archivio personale vuoto.

| Comando | Risultato |
| --- | --- |
| `npm test` | Test di dominio, interfaccia e servizi con il runner integrato di Node |
| `npm run check` | Controlli statici del progetto |
| `npm run build` | Sito distribuibile nella cartella `dist/` |
| `npm run preview` | Serve la build già presente in `dist/` |
| `npm run standalone` | Crea `exports/passo-allenamento.html`, versione locale in un solo file |

Per l'uso ordinario servire l'app via HTTP in sviluppo e HTTPS sul sito finale. La persistenza dei file aperti direttamente con `file://` non è uniforme tra browser; l'esportazione standalone serve anche come anteprima portabile. Fonte: [MDN — localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage).

## Cosa si può fare

- Creare una scheda con nome, giorni ed esercizi personali; impostare serie, intervallo di ripetizioni, carico, variante e unità.
- Incollare una scheda da testo o foglio di calcolo, controllarla nell'editor e salvarla. Il formato guidato è `Giorno; Esercizio; Serie; Ripetizioni min; Ripetizioni max; Carico kg`.
- Importare ed esportare schede e archivi JSON nel formato Passo. Per PDF e foto occorre prima trascrivere o copiare il testo: non è presente il riconoscimento automatico dei documenti.
- Scegliere la scheda principale, modificarla, duplicarla e attivarne una nuova.
- Riprendere una seduta, scegliere un giorno diverso o iniziare un allenamento libero; registrare risultati e consultare lo storico.
- Vedere il prossimo giorno suggerito e le ultime due sedute nella schermata **Oggi**.
- Consultare suggerimenti spiegati anche per esercizi inseriti manualmente. Le regole e i loro limiti sono descritti in [SCIENCE.md](docs/SCIENCE.md).

Il suggerimento non cambia automaticamente il programma. Le identità degli esercizi e i dati registrati servono a mantenere confrontabili le esposizioni; varianti e misure diverse restano separate. Il comportamento verificato e i casi limite sono descritti in [TESTING.md](docs/TESTING.md) e implementati nel [motore di dominio](src/domain/progression.js).

## Aspetto e uso su iPhone

Navigazione in basso, controlli utilizzabili con il tocco, fogli modali, gestione dello spazio della tastiera e tema **Automatico / Scuro / Chiaro**. La palette di riferimento usa `#10151B`, `#242C34`, `#B8F77B`, `#F4F6F2` e `#778899`; i token dei temi sono in [theme.css](src/styles/theme.css).

La build include manifest, icone e un service worker per i file dell'app. Dopo un primo caricamento online riuscito, la parte locale può essere resa disponibile dalla cache del browser. L'accesso all'account e la sincronizzazione richiedono comunque la rete; il worker non archivia richieste Auth, risposte del database o il codice SDK esterno. La verifica su Safari iPhone e sull'app aggiunta alla schermata Home resta un passaggio reale di rilascio, non coperto dai test Node. Dettagli: [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Dati locali e sincronizzazione

La modalità ospite e ogni account hanno archivi locali separati. L'importazione dei dati ospite nell'account è esplicita e sostituisce l'archivio dell'account dopo conferma. Con Supabase configurato, una modifica viene prima conservata nella copia locale e poi sincronizzata; gli errori di salvataggio vengono mostrati nell'app.

Due dispositivi che tentano di salvare a partire dalla stessa revisione non si sovrascrivono silenziosamente: il secondo riceve un conflitto. È possibile **esportare la copia locale** e scegliere **Carica versione remota**. Non è previsto un merge automatico. Contratto e limiti: [DATABASE.md](docs/DATABASE.md).

**Uscire dall'account non cancella la sua copia locale, comprese le modifiche ancora in attesa.** Questa scelta evita di perdere lavoro, ma il browser non è un archivio protetto: chi ha accesso ai dati del dispositivo o a codice eseguito sulla stessa origine può accedere alla cache. Non è implementata cifratura end-to-end. Prima di cancellare i dati del sito, esportare ciò che non è sincronizzato. Vedere [SECURITY.md](docs/SECURITY.md).

## Attivare Supabase

Copiare `.env.example` in `.env.local` e compilare soltanto valori pubblici:

```dotenv
PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_WITH_YOUR_PUBLIC_KEY
PUBLIC_APP_URL=http://127.0.0.1:5173/
```

La build genera `dist/config.js`. Le variabili d'ambiente del processo hanno precedenza su `.env.local`, che ha precedenza su `.env`. Modificare la configurazione richiede una nuova build. Non inserire `sb_secret`, `service_role`, password database o token di gestione: il file generato è leggibile dal browser. Le chiavi publishable sono progettate per il client; l'isolamento dei dati dipende dai permessi e dalle policy del database. Fonte: [Supabase — API keys](https://supabase.com/docs/guides/getting-started/api-keys).

Prima di usare il cloud applicare la migrazione, verificare le policy e configurare gli URL email/Auth seguendo [DEPLOYMENT.md](docs/DEPLOYMENT.md). Il client carica l'SDK ufficiale `@supabase/supabase-js` **2.119.2** da jsDelivr solo quando il cloud è configurato. Questa dipendenza di esecuzione è distinta dall'assenza di dipendenze npm della build.

## Verifica e pubblicazione

[ci.yml](.github/workflows/ci.yml) prepara i controlli dell'app e i test PostgreSQL su Supabase locale. [pages.yml](.github/workflows/pages.yml) pubblica `dist/` su GitHub Pages **solo avviandolo manualmente**, dal branch predefinito. Non applica migrazioni al database e non viene eseguito automaticamente a ogni push.

I test dei servizi cloud usano un client iniettato: non dimostrano che email, redirect, credenziali o RLS di un progetto reale siano configurati correttamente. Le **86 asserzioni pgTAP** sono predisposte ma non sono state eseguite nell'ambiente di preparazione, dove Docker, PostgreSQL e CLI Supabase non sono disponibili. Sono inoltre da completare le verifiche su Safari iPhone e su due account reali. La presenza dei workflow non equivale a un'esecuzione riuscita. La matrice completa è in [TESTING.md](docs/TESTING.md).

## Documentazione

| Documento | Contenuto |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Moduli, flusso dei dati, cache, offline e decisioni di struttura |
| [DATABASE.md](docs/DATABASE.md) | Schema, RLS, RPC, concorrenza, validazione e limiti |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Configurazione Supabase e pubblicazione GitHub Pages |
| [SECURITY.md](docs/SECURITY.md) | Garanzie implementate, dati locali e limiti da verificare |
| [SCIENCE.md](docs/SCIENCE.md) | Fonti e scelte delle progressioni |
| [TESTING.md](docs/TESTING.md) | Test automatici, cosa coprono e controlli manuali |
| [VALIDATION.md](docs/VALIDATION.md) | Risultati effettivamente osservati nella consegna, 132 test superati e verifiche ancora da eseguire |

