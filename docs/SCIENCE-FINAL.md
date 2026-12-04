# IRONVALE 2 — interpretazione dei dati e criteri dei suggerimenti

## Cosa sostiene la ricerca e cosa decide il software

Le indicazioni dell’app sono regole trasparenti per organizzare registrazioni e proposte. Non sono un modello clinico, una diagnosi di affaticamento o una previsione certa degli incrementi futuri. L’utente sceglie sempre il carico della seduta.

L’aggiornamento ACSM del 2026 sostiene l’allenamento contro resistenza progressivo e descrive come carico, volume e organizzazione delle sedute possano contribuire a obiettivi diversi. Non convalida la specifica sequenza di pulsanti o le soglie temporali di IRONVALE. La costanza e un programma praticabile contano più di una falsa precisione dell’algoritmo. [1]

Uno studio randomizzato di otto settimane ha confrontato la progressione del carico con quella delle ripetizioni, osservando che entrambe possono sostenere adattamenti. Non dimostra che ogni persona debba aumentare ogni settimana. IRONVALE quindi consente un piccolo obiettivo sulle ripetizioni prima di proporre il peso successivo. [2]

## Identità dell’esercizio e livello attuale

Lo storico appartiene a un esercizio personale canonico, indipendentemente da quante schede o giorni lo contengano. Una variante diversa, un’attrezzatura diversa registrata nella variante o un’unità diversa costituiscono un’identità distinta. I nomi simili possono essere collegati solo con conferma esplicita: il sistema non unisce automaticamente due movimenti perché contengono la parola “panca”.

Il riferimento per riprendere un esercizio è l’ultima esecuzione reale, anche se parziale. Il record storico è un valore separato. Per esempio, una panca registrata a 50 kg dopo un precedente record di 60 kg mostra 50 kg come ultimo riferimento; non prescrive automaticamente il record.

Le registrazioni parziali, il dolore segnalato, la tecnica non confermata, i carichi diversi tra serie e le date lontane nel tempo rimangono visibili. Non vengono eliminati per ottenere un confronto più favorevole. I dati dimostrativi identificati come i sei esempi originali non entrano nelle statistiche personali.

## Grafici e confrontabilità

Ogni punto deriva da una seduta salvata. Non vengono aggiunte sedute fittizie, interpolate pesate mancanti o ricostruite ripetizioni dai valori programmati.

I protocolli dei grafici usano il numero di serie effettivamente registrate e le relative ripetizioni. `4×10` è separato da `3×5`; una sequenza `10 / 9 / 8 / 8` è separata da `4×10`. Variante e unità sono già separate dall’identità dell’esercizio. Il dettaglio conserva anche prescrizione e recupero originari per leggere il contesto.

Il campo “livello completato” richiede una seduta completa. L’ultima esecuzione, eventualmente parziale, è disponibile a parte e va mostrata con la relativa etichetta. Il grafico non rappresenta una misura fisiologica diretta della forza.

Se tutte le serie usano lo stesso carico, il punto può riportare un unico peso. Se i carichi sono `60, 60, 60, 55`, il peso uniforme è `null`: si mostrano i quattro valori, senza sostituirli con 60 kg o con una media.

### Aumento medio settimanale

La media usa gli estremi effettivi del periodo selezionato, con almeno sette giorni di distanza e lo stesso protocollo:

`(ultimo carico − primo carico) / ((data ultima − data prima) / 7 giorni)`

Esempio puramente esplicativo: da 40 a 60 kg in 28 giorni significa `20 / 4 = 5 kg/settimana` tra quei due punti. Non significa che ogni settimana siano stati aggiunti esattamente 5 kg e non è una previsione. La schermata deve riportare l’intervallo effettivamente usato. Punti parziali, dolore, tecnica non confermata e carichi misti non forniscono gli estremi di questo calcolo.

### Volume registrato

Per gli esercizi con peso esterno il volume riportato è la somma di `carico × ripetizioni` delle sole serie completate. Non equivale al lavoro meccanico, che richiederebbe altre misure, né quantifica da solo lo stimolo muscolare.

Il totale in kg e il totale “kg per manubrio × ripetizioni” sono separati nel riepilogo: il sistema non raddoppia automaticamente un carico per manubrio, perché un esercizio può essere unilaterale. Gli esercizi assistiti non vengono sommati come se il peso di assistenza fosse resistenza esterna; corpo libero e secondi restano misure distinte.

## RPE e dati storici RIR

L’interfaccia delle nuove serie usa **RPE da 0 a 10**, con il significato della scala specifica per l’allenamento contro resistenza: più il numero è alto, più ci si avvicina al limite percepito. RPE 10 corrisponde a nessuna ulteriore ripetizione percepita, RPE 9 a circa una e RPE 8 a circa due. La valutazione è soggettiva; la familiarità con l’esercizio influenza la capacità di stimarla. Lo studio originario della scala ha esaminato lo squat in 29 partecipanti, quindi il risultato non costituisce una validazione universale per qualunque esercizio e persona. [3]

Le vecchie serie con RIR restano identiche nell’archivio. I grafici distinguono l’RPE inserito dal RIR storico; non spacciano un valore convertito per una risposta dell’utente. Per compatibilità interna, una nuova serie che riporta RPE salva anche `rir = 10 − rpe` con origine `effortSource: 'rpe'`. La conversione non aggiunge una seconda misurazione.

## Progressione: regole applicative configurabili

| Profilo | Sedute di conferma richieste |
|---|---:|
| Graduale | 3 |
| Bilanciato | 2 |
| Dinamico | 1 |
| Personalizzato | Da 1 a 6 |

Queste soglie descrivono una preferenza operativa. Non sono promesse di miglioramento, soglie di sicurezza universali o un obbligo di aumentare.

Per proporre un carico più alto, IRONVALE richiede:

1. Identità e impostazione confrontabili: variante, modalità, unità, serie, intervallo di ripetizioni e recupero.
2. Sedute distinte e consecutive per quell’esercizio; ripeterlo due volte nella stessa seduta non vale come due conferme.
3. Nessuna data futura e riferimenti entro 28 giorni. La finestra è una scelta prudenziale del software per evitare di trattare dati vecchi come una prova attuale.
4. Serie complete, tecnica segnata come regolare e nessun dolore segnalato.
5. Sforzo disponibile e non superiore al limite RPE effettivo: il più basso tra l’obiettivo del profilo e l’eventuale obiettivo RPE esplicito dell’esercizio. Se quest’ultimo manca, vale il limite del profilo; il vecchio RIR prescritto non viene reinterpretato come un nuovo obiettivo esplicito.
6. Stesso carico nelle serie e nelle sedute di riferimento, coincidente con la base selezionata per oggi.
7. Tutte le serie al limite superiore delle ripetizioni, senza calo delle ripetizioni totali tra le ultime due sedute confrontabili.

Il passo configurato dall’utente deve inoltre essere positivo, non superare il limite del campo carico e rimanere entro il 10% della base per ottenere una proposta automatica. Il 10% è un controllo applicativo conservativo; non è un confine che renda automaticamente sicuro un aumento più piccolo o pericoloso uno più grande. La variazione manuale rimane disponibile.

Se le ripetizioni sono entro l’intervallo ma non tutte al massimo, il suggerimento può indicare una ripetizione in più nella serie più bassa. Per assistenza, corpo libero e tempo la variazione della difficoltà rimane manuale: diminuire assistenza non ha lo stesso significato di aumentare resistenza esterna.

## Segnalazioni di stallo e osservazioni del coach

Il segnale di stallo richiede da quattro a sei sedute confrontabili, distribuite su almeno 21 giorni, con tecnica regolare, nessun dolore e sforzo registrato nella stessa scala. Non scatta se aumentano peso o ripetizioni, oppure se l’RPE medio delle registrazioni più recenti diminuisce di almeno 0,5 rispetto alle precedenti. RIR storico e RPE non vengono mescolati in questo controllo. L’ultima seduta deve rientrare nei 28 giorni precedenti.

Sono criteri per invitare a una revisione, non un test validato di plateau fisiologico. Il mantenimento volontario è un obiettivo legittimo: quando il profilo è impostato su mantenimento, il coach non propone lo stallo come una criticità. Nessun esercizio viene sostituito automaticamente; cambiarlo crea o riusa un’altra identità e conserva tutto lo storico della precedente.

Il coach riporta anche continuità, priorità senza serie classificate recenti, evidenti assenze tra parte alta e bassa, variazioni di carico superiori al 10% tra punti confrontabili e aumenti dello sforzo percepito a prestazione uguale. Sono letture del diario: non diagnosticano sovrallenamento, lesioni o squilibri anatomici. Gli esercizi personali senza gruppi assegnati sono esplicitamente non classificati.

## Corpo: peso e circonferenze

Le misurazioni sono datate e conservate. La media mobile usa i valori disponibili in sette giorni di calendario, non “le ultime sette pesate” se distribuite su molti mesi. Il conteggio delle misurazioni è mostrabile insieme alla media. In caso di più pesate nello stesso giorno si usa l’ultima per non sovrappesare quella giornata; il diario originale resta integro. Una nuova pesata non cancella una circonferenza inserita prima nello stesso giorno.

Il cambiamento è la differenza tra la prima pesata del periodo visibile e l’ultima disponibile. Giorni senza pesata non diventano zero. Le circonferenze possono essere registrate anche senza peso. Questi dati, insieme ai carichi di allenamento, non permettono da soli di calcolare percentuale di grasso o massa muscolare; l’app non formula questa deduzione.

## Cronometro e stima energetica

Il cronometro usa timestamp e durata accumulata. Il tempo passato con schermo bloccato resta conteggiato se la seduta è attiva. La pausa esplicita esclude l’intervallo successivo fino alla ripresa. L’ultima serie completata ferma il conteggio; riaprire una serie può riprenderlo. Un vecchio allenamento senza campi cronometro mantiene il suo timestamp originale.

La stima calorica compare solo con una pesata reale precedente alla seduta e registrata negli ultimi 30 giorni. Usa due scenari del Compendium 2024: allenamento con pesi a più esercizi, 3,5 MET (codice 02054), e sforzo vigoroso con pesi, 6 MET (02050). I valori sono mantenuti come categorie distinte: non sono un intervallo di confidenza individuale. [4]

Il calcolo indicativo è `MET × kg × ore`, coerente con la definizione convenzionale riportata dal Compendium. Le calorie sono **lorde**, includono l’energia a riposo del periodo e non sono una lettura di un sensore. Il cronometro comprende i recuperi quando non è in pausa: applicare un MET da attività a tutto questo intervallo può sovrastimare il lavoro effettivo. Il risultato deve mantenere la dicitura “stima” e non va usato come prescrizione alimentare. [5]

## Fonti primarie e istituzionali consultate

1. American College of Sports Medicine (2026), *Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults: An Overview of Reviews*. PubMed: https://pubmed.ncbi.nlm.nih.gov/41843416/ — testo: https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/
2. Plotkin et al. (2022), *Progressive overload without progressing load? The effects of load or repetition progression on muscular adaptations*. Studio randomizzato, PeerJ 10:e14142. https://pubmed.ncbi.nlm.nih.gov/36199287/ — DOI: https://doi.org/10.7717/peerj.14142
3. Zourdos et al. (2016), *Novel Resistance Training-Specific Rating of Perceived Exertion Scale Measuring Repetitions in Reserve*. https://pubmed.ncbi.nlm.nih.gov/26049792/ — DOI: https://doi.org/10.1519/JSC.0000000000001049
4. 2024 Adult Compendium of Physical Activities, *Conditioning Exercise*, codici 02050 e 02054. https://pacompendium.com/conditioning-exercise/
5. Compendium of Physical Activities, definizioni e condizioni d’uso. https://pacompendium.com/

Consultazione: 3 dicembre 2026. Le soglie 1/2/3 sedute, 28 giorni, 21 giorni, 0,5 RPE e 10% sono scelte dichiarate dell’app; non vanno attribuite a un singolo studio come algoritmo validato.
