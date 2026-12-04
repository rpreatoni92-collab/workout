# Catalogo IRONVALE 2

Il catalogo contiene **120 esercizi e varianti, 10 per ciascuna delle 12 categorie principali**. È disponibile nel pacchetto dell’app anche senza connessione. La stessa versione è caricabile in Supabase con `supabase/seed-catalog.sql` dopo la migrazione che crea `public.exercise_catalog`.

| Categoria | Identificatore | Definizioni |
| --- | --- | ---: |
| Petto | `chest` | 10 |
| Dorso | `back` | 10 |
| Spalle | `shoulders` | 10 |
| Bicipiti | `biceps` | 10 |
| Tricipiti | `triceps` | 10 |
| Quadricipiti | `quadriceps` | 10 |
| Femorali | `hamstrings` | 10 |
| Glutei | `glutes` | 10 |
| Polpacci | `calves` | 10 |
| Addome e core | `core` | 10 |
| Avambracci e presa | `forearms` | 10 |
| Catena posteriore e lombari | `posterior` | 10 |

Le categorie sono un indice pratico. Un esercizio può coinvolgere più gruppi e la “catena posteriore” non è un singolo muscolo. Il catalogo indica separatamente muscolo principale e gruppi secondari; questi ultimi non sono automaticamente equivalenti a una serie diretta per quel gruppo. Cambiare il disegno anatomico del profilo non cambia le prescrizioni.

## Identità e misurazione

Ogni definizione ha un identificatore stabile `iv-...`, il nome italiano, la variante, modalità e unità, schema del movimento, attrezzatura, livello, tre indicazioni pratiche originali e quattro alternative. Una nuova scheda può riusare lo stesso identificatore; un esercizio personale con un nome simile non viene accorpato automaticamente.

`toOccurrence()` crea una presenza dell’esercizio in una scheda con un proprio `id`, mantenendo `key` e `catalogId` canonici. La creazione non inventa un carico: `load` nasce `null`. Il livello effettivamente registrato appartiene all’archivio personale e viene proposto dall’app con data e contesto, separatamente dalla prescrizione della nuova scheda.

Le unità hanno significato preciso:

- `kg-total`: peso totale del bilanciere, della macchina o dell’unico manubrio indicato. Per un bilanciere si include il peso della barra.
- `kg-each`: peso di un singolo manubrio o di un singolo lato del cavo. Non sommare due manubri nei campi di registrazione.
- `body`: ripetizioni a corpo libero; il carico non viene espresso in kg inventati.
- `sec`: durata controllata dell’esercizio isometrico.
- Modalità `assist`: i kg rappresentano assistenza. La direzione del progresso è inversa rispetto al carico esterno.

Per un esercizio unilaterale si registrano ripetizioni o secondi **per lato**. Confrontare macchine diverse, elastici diversi, differenti altezze di appoggio o diverse impugnature richiede una variante personale distinta o note sufficientemente esplicite; lo stesso numero sulla pila di una macchina non certifica la stessa resistenza su un’altra.

## Prescrizioni e disponibilità

Ogni esercizio contiene le prescrizioni per forza, massa muscolare, resistenza, mantenimento, tono muscolare e supporto al dimagrimento. Il metodo e le fonti sono in `docs/PROGRAMMAZIONE.md`. Sono punti di partenza modificabili: non certificano la capacità di eseguire un esercizio o il carico adatto alla persona.

Il generatore filtra l’attrezzatura necessaria e non aggiunge una panca quando sono stati selezionati solo i manubri. Le stazioni particolari — supporto Scott, trap bar, ancoraggio Nordic o panca per estensioni — hanno una nota esplicita e sono escluse dalla generazione ordinaria salvo attivazione tecnica di `includeSpecialEquipment`. Restano consultabili e aggiungibili manualmente.

Un’attrezzatura “macchine” indica la disponibilità generale di macchine da palestra; la schermata di revisione permette di sostituire quella non presente nella propria struttura. Senza strumenti per una tirata, il generatore non dichiara completa una full body sostituendo il rematore con un movimento non equivalente: chiede di rivedere l’attrezzatura o usare la creazione manuale.

## Dati in Supabase

La tabella pubblica contiene esclusivamente le definizioni del catalogo. Non contiene nomi dei profili, allenamenti, pesi corporei o risultati degli utenti. Il seed è riapplicabile: aggiorna le stesse chiavi fino alla versione 2 e non sovrascrive una versione maggiore già presente. L’accesso in lettura del catalogo non autorizza la modifica né l’accesso agli archivi personali.

La verifica automatica confronta le 120 definizioni del modulo con il payload SQL, controlla tutte le alternative e valida tutte le combinazioni esercizio/obiettivo come esercizi di una scheda. Non sostituisce la verifica dell’effettiva esecuzione della migrazione nel proprio progetto Supabase.
