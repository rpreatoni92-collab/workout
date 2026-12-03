# IRONVALE 1.0 — Allenamento personale

IRONVALE è una web app pensata per iPhone: permette di inserire la propria scheda, anche preparata da un allenatore esterno, registrare le sedute e continuare a usarla nel tempo. I nomi degli esercizi sono liberi. La sezione **Schede → I miei esercizi** conserva il proprio archivio di movimenti e collega il loro storico anche quando vengono usati in giorni o programmi diversi.

La release **1.0.0**, identificata come `ironvale-workout` in [package.json](package.json), comprende interfaccia, registro degli esercizi, logica delle progressioni, salvataggio locale, integrazione opzionale con Supabase, migrazioni database e test. È organizzata per essere caricata nella radice di un repository GitHub e pubblicata come sito statico. **Questo pacchetto non crea un repository remoto, un progetto Supabase o un sito già pubblicato.**

## Avvio in locale

Requisito: **Node.js 24**. Il progetto usa ES modules nativi e non dichiara dipendenze npm. I comandi sono definiti in [package.json](package.json).

```sh
npm ci
npm run dev
```

Aprire `http://127.0.0.1:5173/`. Il server genera e serve solo `dist/`; dopo una modifica al codice, riavviarlo per rigenerare la build. Non è previsto un aggiornamento automatico dei sorgenti durante lo sviluppo.

Senza configurazione cloud l'app funziona in modalità locale. Una nuova installazione parte con un archivio personale vuoto: si può creare la propria scheda, importarne una o iniziare una seduta libera. Non vengono aggiunte sedute dimostrative all'avvio.

| Comando | Risultato |
| --- | --- |
| `npm test` | Test di dominio, interfaccia e servizi con il runner integrato di Node |
| `npm run check` | Controlli statici del progetto |
| `npm run build` | Sito distribuibile nella cartella `dist/` |
| `npm run preview` | Serve la build già presente in `dist/` |
| `npm run standalone` | Crea `exports/ironvale.html`, versione locale in un solo file con CSS, logica e icone incorporati |

Per l'uso ordinario servire l'app via HTTP in sviluppo e HTTPS sul sito finale. La persistenza dei file aperti direttamente con `file://` non è uniforme tra browser; l'esportazione standalone serve anche come anteprima portabile. Fonte: [MDN — localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage).

## Cosa si può fare

- Creare una scheda con nome, giorni ed esercizi personali; impostare serie, intervallo di ripetizioni, carico, variante e unità.
- Incollare una scheda da testo o foglio di calcolo, controllarla nell'editor e salvarla. Il formato guidato è `Giorno; Esercizio; Serie; Ripetizioni min; Ripetizioni max; Carico kg`.
- Importare ed esportare schede e archivi JSON, compresi quelli della versione Passo precedente. Per PDF e foto occorre prima trascrivere o copiare il testo: non è presente il riconoscimento automatico dei documenti.
- Scegliere la scheda principale, modificarla, duplicarla e attivarne una nuova.
- Riprendere una seduta, scegliere un giorno diverso o iniziare un allenamento libero; registrare risultati e consultare lo storico.
- Vedere il prossimo giorno suggerito e le ultime due sedute nella schermata **Oggi**.
- Salvare un esercizio in **I miei esercizi**, cercarlo e riutilizzarlo nelle schede o nell'allenamento libero.
- Consultare l'ultima esecuzione reale e lo storico dell'esercizio, con serie, ripetizioni, carichi, data e scheda di provenienza.
- Consultare suggerimenti spiegati anche per esercizi inseriti manualmente. Le regole e i loro limiti sono descritti in [SCIENCE.md](docs/SCIENCE.md).

Il suggerimento non cambia automaticamente il programma. Le identità degli esercizi e i dati registrati servono a mantenere confrontabili le esposizioni; varianti e misure diverse restano separate. Il comportamento verificato e i casi limite sono descritti in [TESTING.md](docs/TESTING.md) e implementati nel [motore di dominio](src/domain/progression.js).

## Uno storico che segue l'esercizio

Le schede organizzano l'allenamento; **I miei esercizi** conserva l'identità dei movimenti. Se si sceglie la stessa panca dal proprio archivio in una nuova scheda, sono ancora disponibili i risultati delle sedute precedenti. Il riferimento mostrato è l'ultima esecuzione con serie confermate, anche se era in un altro programma: non viene ricavato da un massimale o da una media dei carichi.

Prima di iniziare una seduta si possono confrontare gli obiettivi della scheda e i riferimenti registrati. Riprendere un riferimento prepara serie e carichi; ripetizioni effettive, RIR e conferme delle serie restano da compilare. Dopo una pausa o in presenza di dati parziali, carichi diversi, tecnica da rivedere o fastidio, l'app rende esplicite le informazioni da verificare. Lo storico rimane consultabile.

Nomi uguali non uniscono automaticamente due esercizi. L'interfaccia consente un collegamento esplicito quando variante, modalità e unità coincidono; le sedute originali conservano nomi e risultati. Cambiare la base salvata di un esercizio non riscrive gli obiettivi già inseriti nelle schede. Implementazione: [exercises.js](src/domain/exercises.js); regole e limiti: [SCIENCE.md](docs/SCIENCE.md).

## Compatibilità con gli archivi precedenti

Il modello dati attuale è **v2** e aggiunge il registro `exercises`. Gli archivi **v1** vengono validati e migrati durante il caricamento o l'importazione. La migrazione conserva schede, identità delle occorrenze, sedute, serie effettive e bozza; costruisce il registro senza riscrivere quei dati.

Le chiavi locali già utilizzate da Passo sono mantenute, così il cambio di nome non crea un archivio separato nello stesso browser e nella stessa origine. Anche il formato di esportazione precedente resta compatibile. Le sedute dimostrative riconosciute della vecchia versione rimangono conservate, ma sono escluse dallo storico personale degli esercizi e dai consigli. Se un archivio non supera validazione o migrazione, il salvataggio viene sospeso per conservarne la copia originale.

Per un progetto Supabase esistente occorre applicare anche la [migrazione del registro v2](supabase/migrations/20261202000000_exercise_library.sql) prima di salvare il nuovo formato. Il contratto e l'ordine delle migrazioni sono documentati in [DATABASE.md](docs/DATABASE.md) e [DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Aspetto e uso su iPhone

La navigazione mantiene quattro destinazioni in basso; dentro Schede si passa fra **Le mie schede** e **I miei esercizi**. Controlli per il tocco, fogli modali, gestione dello spazio della tastiera e tema **Automatico / Scuro / Chiaro** completano il layout. L'identità usa un monogramma IV con bilanciere e la palette `#10151B`, `#242C34`, `#B8F77B`, `#F4F6F2`, `#778899`. I token finali sono in [ironvale.css](src/styles/ironvale.css); asset e scelte visive sono descritti in [DESIGN.md](docs/DESIGN.md).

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

Prima di usare il cloud applicare le migrazioni nell'ordine previsto, verificare le policy e configurare gli URL email/Auth seguendo [DEPLOYMENT.md](docs/DEPLOYMENT.md). Il client carica l'SDK ufficiale `@supabase/supabase-js` **2.119.2** da jsDelivr solo quando il cloud è configurato. Questa dipendenza di esecuzione è distinta dall'assenza di dipendenze npm della build.

## Verifica e pubblicazione

[ci.yml](.github/workflows/ci.yml) prepara i controlli dell'app e i test PostgreSQL su Supabase locale. [pages.yml](.github/workflows/pages.yml) pubblica `dist/` su GitHub Pages **solo avviandolo manualmente**, dal branch predefinito. Non applica migrazioni al database e non viene eseguito automaticamente a ogni push.

I test dei servizi cloud usano un client iniettato: non dimostrano che email, redirect, credenziali o RLS di un progetto reale siano configurati correttamente. Le suite pgTAP per il database e il registro v2 sono predisposte ma non sono state eseguite nell'ambiente di preparazione, dove Docker, PostgreSQL e CLI Supabase non sono disponibili. Sono inoltre da completare le verifiche su Safari iPhone e su due account reali. La presenza dei workflow non equivale a un'esecuzione riuscita. La matrice è in [TESTING.md](docs/TESTING.md); i risultati effettivi della release sono in [VALIDATION.md](docs/VALIDATION.md).

## Documentazione

| Documento | Contenuto |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Moduli, flusso dei dati, cache, offline e decisioni di struttura |
| [DESIGN.md](docs/DESIGN.md) | Identità IRONVALE, palette, icone e regole dell'interfaccia |
| [DATABASE.md](docs/DATABASE.md) | Schema, RLS, RPC, concorrenza, validazione e limiti |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Configurazione Supabase e pubblicazione GitHub Pages |
| [SECURITY.md](docs/SECURITY.md) | Garanzie implementate, dati locali e limiti da verificare |
| [SCIENCE.md](docs/SCIENCE.md) | Fonti e scelte delle progressioni |
| [TESTING.md](docs/TESTING.md) | Test automatici, cosa coprono e controlli manuali |
| [VALIDATION.md](docs/VALIDATION.md) | Risultati effettivamente osservati nella release e verifiche ancora da eseguire |

