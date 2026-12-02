# Passo — basi scientifiche e regole delle progressioni

Data di verifica delle fonti: **30 novembre 2026**. Versione del documento: **1.1**.

Questo documento distingue tre livelli: risultati della ricerca, scelte di prodotto e contratto del motore. La policy documentata è **1.1.0**. Comprende le revisioni accettate dopo l’esame della versione precedente: data di valutazione, controllo delle date future e dell’età delle evidenze, confronto del recupero programmato e rilevazione descrittiva di un calo. Codice e test del repository devono corrispondere a questo contratto; la revisione della versione precedente è conservata in `progression-review.md`. Eventuali cambiamenti successivi richiedono aggiornamento della versione, della documentazione e dei test.

## 1. Obiettivo del prodotto

L’utente sceglie gli esercizi, scrive la propria scheda e decide quale scheda seguire. Passo registra quello che viene eseguito, confronta dati omogenei e propone un passo successivo motivato. La provenienza dalla libreria o dall’inserimento personale non cambia il trattamento dei dati.

Il consiglio deve essere ricostruibile: quali registrazioni sono state usate, quali condizioni risultano soddisfatte, quale regola ha prodotto l’esito e quale scelta resta all’utente. Il nome di un esercizio, da solo, non permette di conoscere attrezzo, tecnica, capacità individuale o carico appropriato.

L’implementazione esaminata è un supporto di registrazione e decisione. Non è stata validata per prescrivere allenamenti individuali, valutare una tecnica osservata, diagnosticare condizioni o prevenire infortuni. Le conferme sulla tecnica e il RIR sono dichiarazioni dell’utente.

## 2. Cosa sostengono le fonti

### ACSM 2026: riferimento generale aggiornato

Il position stand ACSM 2026 aggiorna quello del 2009 e sintetizza 137 revisioni su adulti sani. Sostiene programmi progressivi e individualizzati; la progressione può modificare carico o altre variabili. Non identifica un algoritmo universale basato su due sedute. Il cedimento non è necessario per ottenere benefici; il documento segnala limiti nell’identificazione di target RIR esatti. Le conclusioni a livello di gruppo non determinano il carico corretto di una singola persona. [Fonte: ACSM 2026, sezioni Discussion e Limitations](https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/).

### Aumentare carico e ripetizioni: entrambe sono opzioni studiate

Plotkin e colleghi hanno confrontato per otto settimane progressioni di carico e di ripetizioni in 43 persone allenate, osservando adattamenti con entrambe. Il campione, la durata e gli esercizi studiati delimitano la generalizzabilità; lo studio non convalida la specifica regola software di Passo. [Fonte: studio randomizzato, 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9528903/).

### RIR: informazione utile, con errore di stima

Uno studio del 2026 su 26 partecipanti ha osservato un miglioramento della stima RIR attraverso sei sedute controllate, con risultati dipendenti dal contesto. È uno studio circoscritto, non una certificazione dell’accuratezza delle stime inserite in un’app. Il prodotto deve accettare «non so», spiegare il significato del campo e trattare la stima come informazione riferita. La familiarizzazione sperimentale comprendeva procedure supervisionate che Passo non replica. [Fonte: Wiedenmann et al., 2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC13499321/).

### Autoregolazione: nessuna superiorità universale da promettere

Un crossover randomizzato del 2026 con otto uomini allenati ha confrontato un particolare protocollo autoregolato con carichi percentuali: non ha dimostrato una superiorità generale dell’autoregolazione. Il protocollo usava serie iniziali a cedimento; non è quello implementato in Passo e non viene trasferito nell’app. La piccola dimensione del campione e il tipo di intervento impediscono conclusioni universali. [Fonte: Barnes et al., abstract dell’articolo originale](https://pubmed.ncbi.nlm.nih.gov/42497844/).

## 3. Dall’evidenza al prodotto e ai test

I collegamenti identificano le basi scientifiche. Le condizioni operative nella seconda colonna sono decisioni di progetto e non soglie scientifiche dimostrate.

| Evidenza o limite | Decisione di prodotto | Verifica richiesta |
| --- | --- | --- |
| Progressione individualizzata, senza formula universale [ACSM 2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/) | Obiettivi e incremento sono espliciti; il consiglio richiede una scelta | Due esecuzioni della stessa funzione restituiscono lo stesso esito e non mutano i dati; accettazione separata |
| Carico e ripetizioni sono modalità studiate [Plotkin 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9528903/) | Proposte distinte di carico o di una ripetizione, mantenute entro i limiti impostati | Il ramo ripetizioni non cambia il carico e non supera il massimo |
| RIR soggetto a errore e apprendimento [Wiedenmann 2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC13499321/) | Dato mancante distinto da zero; soglia configurata dall’utente | `null` non diventa RIR 0; un dato mancante impedisce aumenti |
| Il software conosce solo i dati registrati | Identità, variante, modalità, unità e obiettivi devono essere confrontabili | Cambio macchina, unità o variante invalida la vecchia base |
| Nessuno studio citato convalida una soglia del 10% per questo motore | Il tetto dell’incremento è dichiarato limite della policy | Passo pari al limite gestito coerentemente; passo superiore non applicabile |
| Nessuno studio citato convalida la regola delle due esposizioni | Si richiedono due sessioni distinte come controllo di consistenza | Due registrazioni nella stessa sessione non bastano |
| Il campione registrato può essere incompleto | Una seduta parziale non viene saltata per recuperare sedute migliori | Due successi vecchi e una seduta recente parziale non producono aumento |
| Un’etichetta di dolore non è una diagnosi | Sospensione dei suggerimenti di crescita quando il segnale è presente | Nessun incremento dopo segnalazione nelle registrazioni considerate |
| Prestazione e prescrizione sono oggetti differenti | Storico immutabile; il cambio della scheda riguarda il futuro | Modificare la scheda o accettare un carico non riscrive sedute concluse |
| Una data valida sintatticamente può essere futura o molto vecchia | Separare validità del timestamp e utilizzabilità come evidenza, usando `asOf` | Nessun incremento basato su futuro o su dati oltre il limite configurato |
| Il diario descrive prestazioni e non ne identifica le cause | Un calo a pari condizioni porta a `hold`, senza prescrivere uno scarico | 12/12/12 → 8/8/8 non genera crescita; dati mancanti non diventano calo |

## 4. Policy 1.1.0

### 4.1 Precondizioni e identità

Gli archivi in ingresso devono superare `validateState`; le schede devono superare `validatePlan`. `recommend` effettua ulteriori controlli, ma non sostituisce una validazione completa dei dati ricevuti. Non si devono introdurre valori predefiniti al posto di risultati mancanti.

Il confronto usa `key`, variante testuale, modalità e unità. La semplice modifica del nome mostrato mantiene l’identità. Un nuovo esercizio o una nuova macchina deve ricevere una nuova identità o variante. Cambiare serie, intervallo di ripetizioni o recupero programmato richiede una nuova base confrontabile.

La valutazione riceve `options.asOf` come riferimento temporale; in sua assenza usa la data corrente. La UI deve passare il riferimento esplicitamente, e i test devono fissarlo. A parità di dati, policy e `asOf`, il risultato deve essere ripetibile. Il limite predefinito dell’età delle evidenze è **28 giorni**, configurabile: è una scelta prudente del software e non una soglia fisiologica ricavata dagli studi. Date future e registrazioni oltre il limite non possono motivare un incremento.

La home può mostrare le ultime due sessioni generali. La progressione usa invece le ultime due esposizioni dell’esercizio interessato. Queste due selezioni hanno scopi differenti e non vanno confuse.

### 4.2 Ordine delle decisioni

1. Verificare i parametri della scheda e i segnali dichiarati nella sessione corrente.
2. Cercare la storia della stessa identità, verificare la validità temporale rispetto ad `asOf` e controllare l’ultima configurazione usata.
3. Conservare nel confronto eventuali esposizioni parziali o con segnali che impediscono l’aumento.
4. Richiedere due esposizioni in sessioni distinte e obiettivi confrontabili.
5. Per modalità corpo libero, assistita e a tempo, mostrare lo storico e lasciare manuale la progressione.
6. Per il carico esterno, richiedere tecnica dichiarata regolare, RIR completo almeno pari all’obiettivo, carichi numerici uniformi e corrispondenti alla base corrente.
7. Se una serie è sotto il minimo programmato, mantenere la base. Un calo delle ripetizioni totali nell’ultima esposizione a condizioni confrontabili porta a `hold`, rendendo visibili i due risultati.
8. Se tutte le serie di entrambe le esposizioni raggiungono il massimo e nessun controllo precedente impedisce l’aumento, valutare il passo di carico configurato.
9. Se l’ultima esposizione ha una serie sotto il massimo e non è stato osservato un calo che sospende la crescita, proporre testualmente una ripetizione in più nella sua serie meno elevata, entro l’intervallo.
10. Se solo l’ultima esposizione raggiunge il massimo, richiedere conferma della prestazione.

L’ordine produce una sola spiegazione principale. L’esito comprende stato, titolo, motivazione, eventuale carico o ripetizioni, applicabilità, date considerate e versione della policy. Una motivazione leggibile non sostituisce gli identificativi delle prove: codici motivo stabili e ID delle sessioni sono raccomandati per completare la tracciabilità.

### 4.3 Soglie e limiti: significato esatto

| Parametro | Comportamento attuale | Significato |
| --- | --- | --- |
| Due esposizioni | Esattamente le due ultime confrontabili, con controllo di continuità della configurazione | Regola di consistenza del prototipo; non certifica adattamento o recupero |
| Età massima delle evidenze | 28 giorni per impostazione predefinita, con parametro configurabile | Scelta del software; non indica un tempo universale di deallenamento |
| Data di valutazione | `asOf` esplicito o data corrente in sua assenza | Serve alla riproducibilità; le prestazioni future non costituiscono evidenza |
| Calo confrontabile | Ripetizioni totali recenti inferiori alle precedenti → `hold` | Decisione prudente della policy; non diagnosi di fatica o prescrizione di scarico |
| RIR obiettivo | Valore impostato per l’esercizio; tutte le serie considerate devono raggiungerlo | Preferenza esplicita; non target universale |
| Incremento | Passo assoluto scelto dall’utente | Deve corrispondere a una regolazione realmente disponibile sull’attrezzo |
| Incremento massimo del 10% | Nessuna proposta applicabile se il passo supera il 10% della base | Limite di policy, non soglia che garantisce sicurezza |
| Carico uniforme | Tutte le serie considerate hanno lo stesso carico | Restrizione del modello; piramidali, top set e back-off richiedono un modello differente |
| Unità e limiti numerici | kg totali, kg per lato/manubrio, secondi o corpo libero; massimi di campo espliciti | Limiti del formato e dell’interfaccia, non limiti fisiologici |
| Tecnica | `unknown`, `ok` o `hard` dichiarati dall’utente | Nessun riconoscimento automatico dell’esecuzione |
| Dolore | Un segnale vero impedisce il suggerimento di crescita | Non identifica causa, gravità, recupero o idoneità all’esercizio |

### 4.4 Stati che l’interfaccia deve spiegare

| Stato | Interpretazione |
| --- | --- |
| `start` | Non c’è una registrazione precedente utile |
| `confirm` | Serve una seconda esposizione, una nuova base o un’altra sessione distinta |
| `hold` | Dati incompleti, prestazione da consolidare o limite della policy |
| `caution` | Parametri da correggere o segnalazioni che sospendono l’aumento |
| `manual` | Modalità non coperta dal suggerimento numerico |
| `reps` | Piccolo obiettivo testuale sulle ripetizioni; carico invariato |
| `increase` | Passo disponibile da accettare, modificare o ignorare |

Gli stati intermedi sono esiti corretti del prodotto. «Dati insufficienti» è preferibile a un numero inventato o a una falsa percentuale di affidabilità.

## 5. Qualità dei dati prima della complessità

- **Unità non ambigue.** Il formato attuale `kg-each` mostra «per lato/manubrio». Prima di impiegarlo per confronti professionali occorre distinguere questi significati o renderne obbligatoria la precisazione nella variante. Un bilanciere caricato per lato non equivale al peso di un manubrio.
- **Assistenza distinta dal carico.** I kg di assistenza non devono seguire la formula del carico esterno. Il motore attuale lascia questa progressione manuale.
- **Serie allenanti e riscaldamento.** Lo snapshot attuale non dispone di una classificazione strutturata delle serie. I dati usati per la policy devono rappresentare serie allenanti; supportare esplicitamente riscaldamento, top set e back-off richiede una revisione dello schema e dei confronti.
- **Tempo separato dalle ripetizioni.** Il formato conserva la modalità, ma usa lo stesso campo numerico. Le etichette e i grafici devono sempre rendere visibile l’unità effettiva.
- **Risultati effettivi.** Le caselle predisposte con il target non sono una prestazione: servono conferma e salvataggio. I risultati di una sessione non si ricostruiscono dalla scheda corrente.
- **Cronologia attendibile.** Una seduta con data futura deve essere corretta o esclusa dall’evidenza. Una lunga interruzione richiede conferma della base, senza dedurre automaticamente una perdita di capacità.
- **Recupero e contesto.** La policy 1.1.0 include il recupero programmato nel confronto degli obiettivi. Questo campo descrive la prescrizione, non la durata realmente osservata fra le serie. Un contesto modificato deve essere visibile e trattato esplicitamente.

Questi sono requisiti di integrità e interpretabilità del dato, non nuove conclusioni cliniche.

## 6. Evoluzione raccomandata e confini delle affermazioni

La versione 1.1.0 recepisce pochi controlli verificabili: data di valutazione iniettata, esclusione di dati futuri, conferma dopo cronologia troppo vecchia secondo una policy esplicita, confronto del recupero programmato, gestione descrittiva di un calo e versionamento. I casi che hanno motivato la revisione e i test di accettazione sono in `progression-review.md`. La copertura effettiva è attestata dai test eseguiti nel repository, non dalla sola presenza di questo documento.

Un andamento in calo non dimostra sovrallenamento, scarso recupero, malattia o necessità di uno scarico. Un record in crescita non dimostra che un ulteriore incremento sia adatto oggi. Il prodotto deve mostrare l’andamento osservato e consentire la decisione, senza trasformare correlazioni descrittive in diagnosi o garanzie.

L’aggiunta di obiettivi, esperienza, frequenza, disponibilità di attrezzi e preferenze può rendere il sistema più pertinente. Non rende automaticamente validato un prescrittore di carichi. Una futura policy differente deve avere versione, test, documentazione delle modifiche e possibilità di ricostruire il consiglio ricevuto in una seduta passata.

## 7. Bibliografia primaria e istituzionale

1. Currier BS et al. **American College of Sports Medicine Position Stand. Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults: An Overview of Reviews.** 2026. DOI: [10.1249/MSS.0000000000003897](https://doi.org/10.1249/MSS.0000000000003897). [Testo integrale](https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/). Documento ufficiale di sintesi; distinto dagli esperimenti primari seguenti.
2. Plotkin D et al. **Progressive overload without progressing load? The effects of load or repetition progression on muscular adaptations.** PeerJ. 2022;10:e14142. DOI: [10.7717/peerj.14142](https://doi.org/10.7717/peerj.14142). [Testo integrale](https://pmc.ncbi.nlm.nih.gov/articles/PMC9528903/).
3. Wiedenmann T et al. **Trainability of repetitions-in-reserve estimation in younger and older adults: a parallel-group repeated-measures study.** BMC Sports Sci Med Rehabil. 2026;18:375. DOI: [10.1186/s13102-026-01997-y](https://doi.org/10.1186/s13102-026-01997-y). [Testo integrale](https://pmc.ncbi.nlm.nih.gov/articles/PMC13499321/).
4. Barnes MJ et al. **A Comparison of Traditional and Autoregulated Periodized Strength Training in Resistance-Trained Men: A Randomized, Crossover Study.** J Strength Cond Res. Pubblicato online il 24 luglio 2026. DOI: [10.1519/JSC.0000000000005617](https://doi.org/10.1519/JSC.0000000000005617). [Abstract originale indicizzato](https://pubmed.ncbi.nlm.nih.gov/42497844/). Per questa verifica è stato consultato l’abstract, non il testo integrale a pagamento.

Le fonti sono state selezionate per pertinenza alle funzioni richieste. La verifica non è una revisione sistematica completa della letteratura e non dimostra efficacia o sicurezza della combinazione di regole implementata.
