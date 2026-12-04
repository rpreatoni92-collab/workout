# IRONVALE 2.0

Allenamento personale per iPhone: le tue schede, il livello attuale di ogni esercizio e una schermata dedicata alla seduta. Il nome, l'icona IV con bilanciere e la palette grafite/lime restano quelli di IRONVALE.

**App:** [rpreatoni92-collab.github.io/workout](https://rpreatoni92-collab.github.io/workout/)  
**Repository:** [rpreatoni92-collab/workout](https://github.com/rpreatoni92-collab/workout)

## Pubblicare il rilascio recuperato dal browser

Per questa consegna segui **[PUBBLICAZIONE-2.0.md](docs/PUBBLICAZIONE-2.0.md)**. Il codice viene trasferito nel ramo `ironvale-2-final` del repository esistente: non servono download dalla chat, caricamenti manuali di ZIP o programmi da installare sul PC.

Lo script completo per il progetto Supabase esistente è **[AGGIORNA-IRONVALE-2.0.0.sql](supabase/AGGIORNA-IRONVALE-2.0.0.sql)**. Aprilo su GitHub e usa **Raw** per copiarne il contenuto nel SQL Editor. Esegui la migrazione una sola volta, poi completa la pull request, attendi la CI di `main` e avvia la pubblicazione Pages come indicato nella guida.

I tre fogli di stile `app.css`, `theme.css` e `ironvale.css` sono tutti necessari e inclusi. Le migrazioni iniziali restano nel repository anche quando il progetto Supabase le ha già applicate. Per il database già alla versione precedente si esegue soltanto la nuova migrazione e il seed; non si ricreano né eliminano le tabelle storiche.

La procedura alternativa da un pacchetto ZIP è conservata in [AGGIORNAMENTO.md](docs/AGGIORNAMENTO.md). Per una nuova installazione vedi [DEPLOYMENT.md](docs/DEPLOYMENT.md).

## L'esperienza completa

| Sezione | Funzioni |
|---|---|
| **Oggi** | Scheda principale, giorno successivo, ultime due sedute, ripresa della bozza e «Allenami oggi». |
| **Schede** | Compilazione manuale, esercizi personali, modifica e duplicazione, catalogo di 120 esercizi, programmi full body da uno a tre giorni, copia di una scheda in un altro profilo. |
| **Allenamento** | Schermata dedicata, tempo trascorso, pausa e recupero; kg, ripetizioni, RPE e note; aggiunta, sostituzione, riordino e salto degli esercizi; serie correggibili e salvataggio progressivo. |
| **Progressi** | Storico per esercizio attraverso tutte le schede, protocolli confrontabili, grafici e variazione media settimanale; sedute, peso corporeo, circonferenze e osservazioni del coach. |
| **Profilo** | Avatar, scheda principale, crescita graduale/bilanciata/dinamica/personalizzata, obiettivo, attrezzatura, tema, collegamento dei telefoni, backup e aggiornamento dell'app. |

Il catalogo comprende dodici gruppi principali, con almeno dieci esercizi per gruppo. Una proposta del generatore si può modificare prima di salvarla. Una seduta «Allenami oggi» aggiorna lo storico personale senza spostare la rotazione della principale. I dati del catalogo sono inclusi nell'app per l'uso locale e nel seed Supabase della stessa versione. Dettagli: [CATALOGO.md](docs/CATALOGO.md), [PROGRAMMAZIONE.md](docs/PROGRAMMAZIONE.md).

Le schede ricevute da allenatori si inseriscono manualmente, con nomi liberi. Non è previsto il riconoscimento di fotografie o fogli scritti a mano. Il JSON è uno strumento di **backup e ripristino**, non il percorso necessario per creare una scheda.

## Quattro profili, senza password da ricordare

Si sceglie un avatar e il telefono ricorda la scelta. Il primo dispositivo crea il gruppo; gli altri si collegano una volta con un codice temporaneo. La sessione tecnica Supabase lavora in background. Per abilitarla, il proprietario del progetto deve attivare **Anonymous Sign-Ins** nel pannello Auth.

Il gruppo è destinato a persone fidate: i suoi dispositivi autorizzati possono scegliere tutti e quattro i profili. Gli archivi dei profili sono distinti; altri gruppi e visitatori del sito non possono leggerli. Scelta dell'avatar e autorizzazione del telefono sono due operazioni diverse. Accesso e recupero sono spiegati in [PROFILI-E-RECUPERO.md](docs/PROFILI-E-RECUPERO.md).

## Progressi basati sui risultati registrati

L'identità dell'esercizio collega le sue esecuzioni fra giorni e schede. Varianti e unità diverse mantengono confronti distinti. Il riferimento corrente viene dai risultati effettivi più recenti; una vecchia prestazione massima non diventa automaticamente il carico di oggi.

I grafici separano protocolli come 4×10 e 3×5. I carichi misti delle serie restano visibili. Le nuove serie usano RPE; eventuali RIR storici conservano il significato originario. Le proposte non cambiano da sole i carichi o gli esercizi. Soglie e limiti sono dichiarati in [SCIENCE-FINAL.md](docs/SCIENCE-FINAL.md), insieme alle fonti primarie.

## Conservazione e aggiornamenti

Ogni modifica viene conservata nella copia del profilo e, con cloud disponibile, inviata tramite controllo di revisione. Un conflitto non autorizza una sovrascrittura automatica: la copia locale resta esportabile. Gli archivi precedenti v1/v2 vengono letti e migrati al formato v3; i risultati storici non sono riscritti. Un vecchio account non più accessibile richiede il percorso di recupero documentato.

Gli aggiornamenti si avviano dal profilo e conservano i dati. Per il primo passaggio dalla vecchia PWA può essere necessario chiudere tutte le finestre dell'app e le relative schede Safari, riaprire online e ripetere una chiusura/apertura dopo il caricamento della nuova versione. **Non cancellare i dati di Safari per aggiornare.**

## Verifiche e sviluppo

Il workflow Pages controlla automaticamente che entrambi i job CI siano riusciti sullo stesso commit e branch che sta per pubblicare. Se mancano o sono ancora in corso, la pubblicazione si ferma. Verifica inoltre la presenza delle tre variabili pubbliche del cloud, evitando di pubblicare per errore una build solo locale. Implementazione: [require-ci.mjs](scripts/require-ci.mjs) e [pages.yml](.github/workflows/pages.yml).

Il riepilogo delle esecuzioni effettive e i conteggi finali sono in **[VALIDATION.md](docs/VALIDATION.md)**. I test Node comprendono dominio, flussi UI in un DOM minimo, profili, sincronizzazione e aggiornamento; non equivalgono a una prova su Safari reale. I test PostgreSQL sono inclusi e devono essere eseguiti dalla CI. Il rilascio preparato non certifica la configurazione del backend ospitato o l'esito di un allenamento reale su iPhone.

Chi sviluppa il codice può usare Node.js 24. Questa possibilità è separata dalla procedura interamente via browser per il proprietario dell'app. Il progetto non dichiara dipendenze npm; l'SDK Supabase viene caricato a runtime quando il cloud è configurato.

```sh
npm ci
npm test
npm run check
npm run build
npm run dev
```

Il server di sviluppo è disponibile su `http://127.0.0.1:5173/`. Altri comandi sono descritti in [TESTING.md](docs/TESTING.md) e [package.json](package.json).

## Documentazione tecnica

- [Architettura](docs/ARCHITECTURE.md): moduli, stato v3 e persistenza.
- [Database](docs/DATABASE-FINAL.md): migrazioni, permessi, revisione e catalogo.
- [Sicurezza](docs/SECURITY.md): accesso dei gruppi, cache e recupero.
- [Test](docs/TESTING.md): copertura automatica e verifica del sito reale.
- [Design](docs/DESIGN.md): palette e identità grafica.
- [Revisione del contratto di rilascio](docs/RELEASE-CONTRACT-REVIEW.md): incompatibilità individuate e corrette.
