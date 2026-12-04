# Verifica di IRONVALE 2.0

I risultati e i conteggi finali effettivamente osservati sono in **[VALIDATION.md](VALIDATION.md)**. Questo documento descrive le verifiche e il loro ambito; non afferma che la presenza di un test equivalga al suo superamento sul backend ospitato o su iPhone.

## Verifica dal browser

Per il proprietario dell'app non serve installare strumenti sul PC. Dopo aver caricato l'intero pacchetto, aprire **Actions → CI** nel [repository](https://github.com/rpreatoni92-collab/workout/actions) e controllare l'esecuzione relativa all'ultimo commit completo.

Devono riuscire entrambi i job:

| Job | Verifica |
|---|---|
| **Application tests and build** | Test Node, controlli statici, completezza del pacchetto database e build del frontend. |
| **Database isolation and revision checks** | Preflight, avvio di Supabase isolato, applicazione di tutte le migrazioni e del seed, esecuzione dei test pgTAP. |

Il workflow **Publish GitHub Pages** verifica automaticamente, tramite l’API GitHub Actions, che entrambi i job siano riusciti sullo stesso commit e branch. Se la CI è incompleta, fallita o non verificabile, interrompe la pubblicazione. Ripete test e build del frontend, ma non riesegue PostgreSQL. Attendere quindi la CI completa prima di avviarlo. In caso di errore, aprire il passaggio fallito e leggere il messaggio precedente a `Process completed with exit code 1`: quel codice, da solo, non identifica la causa. I workflow effettivi sono in [ci.yml](../.github/workflows/ci.yml) e [pages.yml](../.github/workflows/pages.yml).

## Copertura automatica

| Area | Casi verificati |
|---|---|
| Registro e migrazione | Archivi v1/v2/v3, alias, riferimenti fra schede, varianti/unità distinte, storia e copie non leggibili conservate. |
| Catalogo e generatore | Copertura dei gruppi, disponibilità degli attrezzi, proposte e alternative, obiettivi e validità dei piani prodotti. |
| Allenamento | Timestamp, pausa/ripresa, arresto all'ultima serie, risultati RPE, serie aggiunte/corrette, lavoro parziale e progressioni. |
| Analisi e corpo | Protocolli confrontabili, dati parziali/misti, crescita media, segnali descrittivi, pesate e medie su giorni di calendario. |
| Flussi UI | Creazione manuale e generata, salvataggio, ripristino, seduta libera, aggiornamento dello storico e rotazione della principale. |
| Profili e cloud | Cache separate, profilo ricordato, sessione tecnica, inviti, risposte tardive, errori, revisioni e conflitti. |
| Aggiornamenti | Rilevamento del worker, richiesta esplicita di attivazione, protezione del lavoro in corso e conservazione dei dati. |
| Pubblicazione | Controllo CI del commit corrente, presenza ed esito dei due job, gestione di esecuzioni ancora in corso o API non accessibile; servizi GitHub simulati nei test. |
| Pacchetto | Mancanza delle vecchie migrazioni, seed incompleto, riferimenti JSON Schema non risolti e configurazione locale errata. |

I test UI utilizzano un DOM minimo: eseguono le funzioni dell'app, ma non simulano fedelmente tastiera iOS, impaginazione, Safari o il ciclo completo del service worker di un browser reale. I gateway sono verificati anche con servizi iniettati: questi test non configurano il progetto Supabase dell'utente.

La suite database include i test storici e [trusted_profiles.test.sql](../supabase/tests/database/trusted_profiles.test.sql). Le transazioni dei test terminano con `ROLLBACK`; utenti e risultati sintetici non sono dati di allenamento reali. I controlli SQL comprendono isolamento fra gruppi, accesso fra telefoni autorizzati, inviti, revisioni e validazione del formato v3.

## Verifica sul sito pubblicato

Dopo CI e pubblicazione, il controllo finale richiede l'app effettiva:

1. Aprire il profilo sull'iPhone, chiudere e riaprire: deve ritrovare quello selezionato.
2. Creare o modificare una scheda e verificare che un esercizio salvato sia disponibile in **Schede → I miei esercizi**.
3. Avviare una seduta, inserire una serie, bloccare e sbloccare il telefono: risultati e tempo trascorso devono restare coerenti. Verificare anche la pausa esplicita.
4. Concludere una seduta e controllare storico, riepilogo e grafico; una seduta «Allenami oggi» deve lasciare invariata la rotazione della principale.
5. Collegare un altro telefono con il codice e scegliere il profilo previsto. La sincronizzazione deve risultare completata; un altro gruppo non deve vedere questi archivi.
6. Provare una modifica offline e il successivo invio quando torna la rete. Prima di esperimenti di ripristino conservare un backup esportato.

Questi controlli sul dispositivo e sul progetto ospitato non sono stati sostituiti dai test Node. Vedere [PROFILI-E-RECUPERO.md](PROFILI-E-RECUPERO.md) per collegamento e recupero.

## Comandi per chi sviluppa

Sono facoltativi per il proprietario che usa GitHub dal browser. Richiedono Node.js 24:

```sh
npm ci
npm test
npm run check
npm run check:database
npm run build
```

Con uno stack Supabase di sviluppo disponibile, usare `supabase start` e `supabase test db`. Il file [config.toml](../supabase/config.toml) riguarda soltanto l'ambiente locale/CI: non attiva Anonymous Sign-Ins nel progetto ospitato. La preparazione locale senza PostgreSQL non consente di dichiarare superata la suite pgTAP.
