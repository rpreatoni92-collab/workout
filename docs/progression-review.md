> **Documento storico.** Questa revisione riguarda il motore precedente ed è conservata per tracciabilità. Le regole correnti di IRONVALE 2.0 sono in [SCIENCE-FINAL.md](SCIENCE-FINAL.md) e nei moduli `training.js` e `analytics.js`.

# Revisione del motore delle progressioni

Data: **30 novembre 2026**. File esaminato: `/workspace/scratch/60dcacf86cff/core.js`. SHA-256 dello snapshot: `33bd070312916f3f9004ef30f715dab7cbdb11622d217437228f00522dbb2e29`.

Questa revisione documenta risultati osservati nella **versione precedente alla policy 1.1.0** e le relative decisioni. Non modifica il motore. I numeri seguenti sono fixture sintetiche per il software, non suggerimenti di allenamento per una persona.

## Decisioni accolte per la policy 1.1.0

Sono stati accolti: `options.asOf` come riferimento temporale esplicito, esclusione delle evidenze future, età massima predefinita di 28 giorni configurabile, recupero programmato in `sameTarget`, calo confrontabile → `hold` e versione 1.1.0. I 28 giorni sono una scelta del software e non una soglia derivata dagli studi. Il contratto aggiornato è in `SCIENCE.md`; l’esecuzione dei test del repository deve attestare il comportamento effettivamente integrato.

## Esito

Il motore contiene controlli utili e spiegabili: identità stabile, configurazione e unità, due sedute distinte, evidenze parziali non scartate, tecnica riferita, RIR mancante, uniformità del carico, limite di incremento e nessuna mutazione dei dati. Non è stato rilevato un percorso evidente che applichi direttamente un incremento senza scelta dell’utente.

Sono stati riprodotti quattro limiti in stati che **superano `validateState`**. Il caso di date future è un problema concreto di ammissione dell’evidenza. Gli altri sono lacune della policy rispetto a un uso continuativo, non dimostrazioni di danno o dell’erroneità di una prescrizione clinica.

## Riproduzioni effettivamente eseguite

Configurazione comune: tre serie, intervallo 8–12, base 50, passo 2,5, RIR obiettivo 2, recupero programmato 90 secondi, modalità carico esterno in kg totali. Tutte le serie sono confermate, tecnica dichiarata regolare, nessun dolore segnalato, RIR riportato 2. Il motore è stato eseguito con Node mediante `vm` sul file originale.

| Caso | Dati sintetici | Esito osservato nello snapshot | Perché rivederlo |
| --- | --- | --- | --- |
| Date future | Due sessioni completate il 1° e l’8 gennaio 2099 | `increase`, `canApply: true`, proposta 52,5; validazione senza errori | Risultati successivi alla valutazione non sono storia eseguita |
| Dati molto vecchi | Due sessioni completate il 1° e l’8 gennaio 2020 | `increase`, `canApply: true`, proposta 52,5; validazione senza errori | Il consiglio non segnala quanto sia remota la base |
| Calo della prestazione | Prima seduta 12/12/12; ultima seduta 8/8/8, stesso carico | `reps`, proposta testuale 9 nella prima serie | Il consiglio di crescita non rende visibile il calo osservato |
| Recupero cambiato | Storico con recupero programmato 90; esercizio corrente con recupero 10 | `increase`, `canApply: true`, proposta 52,5 | `sameTarget` non include `rest`, quindi cambia un parametro senza nuova base |

Le fixture utilizzano ID diversi per le due sessioni. Non sono casi causati da doppie registrazioni della stessa seduta o da campi omessi. I test esistenti coprono diversi controlli di base, ma non questi quattro scenari nello snapshot esaminato.

## Dettaglio delle revisioni e test di accettazione

### 1. Data di valutazione esplicita — priorità alta

Aggiungere un contesto di valutazione con `options.asOf`. Passare esplicitamente il riferimento mantiene ripetibilità e consente test deterministici; in sua assenza la policy usa la data corrente. Non leggere nuovamente l’orologio dentro ogni ramo.

Una registrazione futura deve portare a `confirm` o `caution` con motivo `future_evidence`. Per l’interfaccia online, usare il riferimento temporale della sessione di applicazione e considerare esplicitamente lo scarto del dispositivo; la tolleranza è una decisione tecnica documentata. Non correggere una data sostituendola silenziosamente con «oggi».

Test: una data futura oltre la tolleranza non produce crescita; le date valide conservano l’ordinamento; fusi orari diversi dello stesso istante sono equivalenti; il confine della tolleranza è definito.

### 2. Attualità della base — priorità alta

Introdurre una policy documentata per l’età massima delle esposizioni. Il valore accolto è **28 giorni per impostazione predefinita, configurabile**. La soglia temporale scelta non deve essere presentata come momento universale di perdita di forza. Il comportamento è richiedere una nuova base, senza imporre un decremento percentuale.

Test: dati oltre il limite restituiscono `confirm`, con data e motivo; il confine è deterministico; il risultato non varia quando non cambia `asOf`; l’app non cerca automaticamente registrazioni vecchie più favorevoli.

### 3. Andamento descrittivo prima del ramo ripetizioni — priorità media

Con serie, variante, carico e contesto confrontabili, confrontare almeno le ripetizioni totali e rendere visibili i due risultati. Se l’ultima prestazione è inferiore alla precedente, una scelta prudente di prodotto è `hold`, accompagnata da «L’ultima registrazione è inferiore alla precedente; verifica il contesto prima di aumentare».

La regola di bloccare la crescita in questo caso è una nuova policy. Il dato non dimostra affaticamento, sovrallenamento o necessità di scarico. Non prescrivere percentuali di riduzione a partire da due righe di storico.

Test: 12/12/12 → 8/8/8 non produce una proposta di incremento; 8/8/8 → 9/9/9 continua a seguire le regole esistenti; dati incompleti non diventano un calo numerico; una diversa distribuzione con stesso totale va spiegata senza dedurre un trend univoco.

### 4. Recupero programmato nella confrontabilità — priorità media

Includere `rest` nel confronto della prescrizione o introdurre un identificatore esplicito di protocollo. Nella versione più semplice, un cambiamento del recupero programmato richiede conferma della nuova base. Precisare che questo campo riguarda quanto pianificato: non misura il recupero realmente rispettato.

Test: recupero diverso → `confirm`; recupero invariato → comportamento conservato; uno stesso valore numerico salvato con precisione equivalente non crea false differenze.

### 5. Tracciabilità del consiglio — prima del rilascio continuativo

Restituire `policyVersion`, `reasonCodes`, ID delle sessioni usate e parametro temporale di valutazione. Conservare i dati necessari a ricostruire la proposta accettata, senza riscrivere lo storico se la policy cambia. Le date mostrate attualmente non identificano univocamente le registrazioni.

Test: esito ricostruibile dallo snapshot; cambio versione esplicito; chiamata pura e nessuna mutazione; testo dell’interfaccia separato dai codici motivo per evitare test fragili sulle traduzioni.

## Confini da mantenere

- Non applicare formule di carico esterno agli esercizi assistiti.
- Non sintetizzare RIR, tecnica o risultati non registrati.
- Non unire esercizi solo perché hanno lo stesso nome.
- Non dichiarare che due sedute, una particolare soglia RIR o il limite del 10% costituiscano un protocollo universalmente validato.
- Non calcolare un «rischio di infortunio» o diagnosticare un problema dai segnali del diario.
- Non trasformare «calo osservato» in un piano di scarico automatico.
- Non usare un valore di volume aggregato come prova autonoma di progresso quando esercizi, modalità o unità cambiano.

## Accettazione della revisione

Prima di descrivere un nuovo comportamento come disponibile occorre modificare il motore, aggiungere i test dei rami cambiati ed eseguirli. `SCIENCE.md` riporta il contratto accolto per 1.1.0. Questo documento conserva le motivazioni e la baseline precedente; da solo non attesta l’esecuzione dei test della nuova versione.

Le basi e i limiti delle fonti sono documentati in [SCIENCE.md](SCIENCE.md). I problemi sopra derivano dall’esecuzione del codice esaminato, non da risultati clinici attribuiti alle pubblicazioni.
