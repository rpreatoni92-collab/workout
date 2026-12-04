# Generazione e prescrizioni IRONVALE 2

## Base scientifica e scelte dell’app

Il riferimento principale è il position stand ACSM 2026, che sintetizza 137 revisioni su oltre 30.000 partecipanti adulti. Le indicazioni rilevanti per questo prodotto sono la progressività, la regolarità, la specificità del lavoro e l’adattamento della dose all’obiettivo. Carichi più elevati favoriscono la forza massimale; per la crescita muscolare conta anche il volume settimanale. Non è necessario rendere ogni serie un test a cedimento. La scelta dell’attrezzatura dipende anche da disponibilità, capacità e preferenze. [1–2]

Il documento ACSM 2009 offre ulteriore contesto sulla resistenza muscolare locale, sul riposo e sull’ordine degli esercizi. Distingue il lavoro a ripetizioni più alte e carichi relativamente leggeri da quello orientato alla forza. Nella presente versione il documento 2026 ha priorità quando aggiorna quello precedente. [3]

I range precisi sotto sono **scelte trasparenti dell’app**, informate da questi principi. Non sono una prescrizione clinica, non stimano automaticamente il massimale e non applicano percentuali a un peso mai misurato.

## Template iniziali

| Obiettivo | Esercizi principali | Complementari | Recupero iniziale | Sforzo indicativo |
| --- | --- | --- | --- | --- |
| Forza, esperienza intermedia/avanzata | 3 × 4–6 | 2 × 8–12 | 180 s principali, 90 s complementari | RPE 8 / 7 |
| Forza, principiante | 2 × 8–10 | 2 × 8–12 | 120 s principali, 90 s complementari | RPE 7 |
| Massa muscolare | 3 × 8–12 | 3 × 10–15 | 120 s principali, 90 s complementari | RPE 8 |
| Resistenza muscolare | 2 × 15–20 | 2 × 15–20 | 90 s principali, 60 s complementari | RPE 7 |
| Mantenimento | 2 × 8–12 | 2 × 8–12 | 120 s principali, 75 s complementari | RPE 7 |

Per i principianti il generatore parte da due serie e limita il target a RPE 7. Gli esercizi a tempo partono da 2 × 20–40 secondi con 60 secondi di recupero. Nordic e alcuni esercizi di cerniera dell’anca tecnicamente impegnativi mantengono serie più brevi anche se si seleziona resistenza. Il livello del profilo esclude gli esercizi più avanzati dalla scelta automatica.

“Tono muscolare” utilizza la base per massa muscolare. “Supporto al dimagrimento” utilizza la base per mantenimento del lavoro muscolare: non genera una dieta o un deficit calorico e non attribuisce a un esercizio la capacità di togliere grasso dalla zona allenata. Queste etichette descrivono il motivo per allenarsi, non nuove categorie fisiologiche di ripetizioni.

Il campo tecnico `rir = 10 - targetRPE` conserva la compatibilità delle **prescrizioni** con i dati preesistenti. Non converte retroattivamente un valore RIR storico in una RPE misurata. La conversione non trasforma una scala soggettiva in una misura esatta.

## Programma completo: 1, 2 o 3 giorni

Ogni giorno full body contiene una flessione del ginocchio sotto controllo, una spinta e una tirata della parte superiore, lavoro per femorali/catena posteriore e tronco. Il giorno B favorisce spinta e tirata verticali; A e C favoriscono i corrispondenti movimenti orizzontali. Se un’attrezzatura non consente la prima scelta, viene cercata una variante compatibile per lo stesso ruolo. Se manca proprio un ruolo, il generatore comunica il limite invece di aggiungere attrezzatura inesistente.

Le priorità dell’utente e il tempo aggiungono complementari. I fondamentali precedono i complementari. Il risultato è una scheda completa da **rivedere, modificare, nominare e salvare**. Dopo il salvataggio non viene rigenerata casualmente a ogni apertura. La scelta di un solo giorno viene accompagnata dall’indicazione che un programma da due o tre giorni distribuisce meglio l’allenamento dei gruppi principali durante la settimana. Il template non promette il volume ottimale per ogni muscolo in una seduta breve.

## Allenami oggi

L’utente sceglie da uno a sei gruppi. La seduta contiene da uno a tre esercizi per gruppo, entro la selezione disponibile e un massimo di otto esercizi. Ogni gruppo selezionato ha almeno un esercizio principale; non si aggiungono duplicati della stessa identità. Per i grandi gruppi si preferisce un movimento composto all’inizio e poi variazioni di schema. Il catalogo viene filtrato per attrezzatura e livello prima della scelta.

La casualità è controllata da un seme ed è riproducibile nei test. Lo storico recente influenza la preferenza senza pretendere di misurare il recupero fisiologico. Un esercizio con dolore registrato negli ultimi 14 giorni è escluso dalla proposta automatica; l’avviso lo spiega. Sei serie effettive per un gruppo nelle ultime 48 ore attivano un promemoria sul carico recente. **Queste soglie di 14 giorni, 48 ore e 6 serie sono regole del prodotto**, non confini medici validati.

La seduta del giorno non contiene un identificativo di scheda o una decisione di avanzamento. Il chiamante la avvia come allenamento libero, con `planId: null`, `dayId: null`, `advance: false`. Questo evita che petto e bicipiti scelti fuori programma facciano saltare il successivo giorno della scheda principale.

La sostituzione casuale di un esercizio conserva il suo posto, cerca prima lo stesso schema e poi lo stesso gruppo principale, esclude gli altri esercizi già presenti e non riscrive risultati inseriti. L’utente può comunque usare la modifica manuale per scelte che il generatore non conosce.

## Tempo e carico

La stima di durata comprende cinque minuti iniziali indicativi, tempo di esecuzione, recuperi tra le serie e piccoli trasferimenti tra stazioni. Il tempo effettivo è misurato dal cronometro dell’allenamento. Se la proposta supera il tempo selezionato, vengono ridotte prima le serie da tre a due. Se ancora non entra, viene mostrata la durata stimata; i recuperi non vengono abbreviati in silenzio.

Il generatore **non assegna kg di fantasia**. Ogni nuova prescrizione parte da `load: null`; lo storico personale dell’esercizio è un passaggio distinto. Il livello di oggi deve indicare la data dell’ultima prestazione e distinguere variante, unità, protocollo, carichi diversi tra serie e pause prolungate. Una prestazione 3 × 5 non viene resa equivalente a 4 × 10 dal generatore.

## API e test

```js
Generator.generateProgram({
  goal: 'hypertrophy', days: 3, duration: 45,
  equipment: ['dumbbells', 'bench', 'machine', 'cable'],
  experience: 'intermediate', muscles: ['chest'],
  state, seed: 'scelta-1', now: '2026-12-03T12:00:00Z'
});

Generator.generateDay({
  goal: 'maintenance', duration: 45,
  muscles: ['chest', 'biceps'], equipment: 'gym',
  experience: 'intermediate', state, seed: 'oggi-1', now
});

Generator.replaceExercise(day, occurrenceId, { seed: 'alternativa-2', state, now });
```

`duration` accetta 15–180 minuti; `days` accetta interi 1–3. Attrezzatura omessa, `gym` o `all` indica tutte le categorie ordinarie. I campi `warnings` vanno mostrati nella revisione del risultato. Le definizioni esportate e le istruzioni sono dati immutabili; i risultati generati sono copie modificabili.

I test verificano validità delle schede, riproducibilità, filtri di attrezzatura e livello, gruppi selezionati, preservazione dell’originale, esclusione dei risultati dimostrativi e futuri, dolore recente, durata e input non validi. Sono test del comportamento del software: non dimostrano l’efficacia clinica o sportiva individuale del programma.

## Fonti

1. Currier BS et al. **Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults: An Overview of Reviews.** ACSM Position Stand. *Medicine & Science in Sports & Exercise*, 2026;58(4):851–872. DOI: [10.1249/MSS.0000000000003897](https://doi.org/10.1249/MSS.0000000000003897). [PubMed 41843416](https://pubmed.ncbi.nlm.nih.gov/41843416/).
2. American College of Sports Medicine. **5 Things to Know About Creating an Effective Resistance Training Plan**, 2026. [Infografica ufficiale](https://acsm.org/wp-content/uploads/2026/03/Resistance-Training-Position-Stand-infographic.pdf).
3. American College of Sports Medicine. **Progression Models in Resistance Training for Healthy Adults.** *Medicine & Science in Sports & Exercise*, 2009;41(3):687–708. DOI: [10.1249/MSS.0b013e3181915670](https://doi.org/10.1249/MSS.0b013e3181915670). [PubMed 19204579](https://pubmed.ncbi.nlm.nih.gov/19204579/).

Fonti consultate il 3 dicembre 2026. Le istruzioni sintetiche degli esercizi sono testi originali di orientamento del prodotto, non citazioni delle fonti né un sostituto dell’apprendimento del movimento.
