# Verifica della consegna — IRONVALE 1.0.0

Ricontrollo del **3 dicembre 2026**, dopo il recupero dei file di consegna. Questo documento registra i controlli realmente eseguiti e distingue la preparazione dalla pubblicazione.

## Esiti

| Controllo | Risultato |
| --- | --- |
| Installazione dal lock | `npm ci --offline --ignore-scripts --no-audit --no-fund`: riuscita |
| Sintassi, import, HTML, manifest | `npm run check`: riuscito, 14 moduli |
| Progressioni e validazione | 66 test superati |
| Esercizi personali, alias e migrazione | 26 test superati |
| UI con DOM simulato | 49 test superati |
| Gateway con client iniettato | 14 test superati |
| Sincronizzazione e cache | 17 test superati |
| Azioni delegate | 7 test superati |
| Avvio e account | 7 test superati |
| Totale | **186 test superati, 0 falliti, 0 saltati** |
| Build con configurazione pubblica del progetto esistente | Riuscita: 20 file, hash `9840fa253174d6d9ce3f` |
| HTML autonomo | Riuscito: 206.676 byte, moduli/CSS/icone incorporati, modalità locale |
| Database | Migrazioni revisionate; 152 asserzioni pgTAP predisposte, non eseguite su PostgreSQL in questo ambiente |
| Pubblicazione remota | Nessun nuovo commit, deploy o aggiornamento Supabase confermato |

## Copertura funzionale

Le prove coprono schede scritte liberamente, scelta della principale, copia dei programmi, conservazione dello storico, sessioni parziali, ripresa delle bozze e importazione con conferma. La libreria conserva gli esercizi anche senza una scheda e permette di riutilizzare la stessa identità in giorni e programmi diversi.

Il riferimento viene dall'ultima esecuzione reale per data, non dal massimo storico. Sono conservati i carichi diversi per serie e l'eventuale carattere parziale della seduta. Dopo una pausa, riprendere il riferimento richiede una scelta esplicita. Preparare una seduta non segna serie come eseguite e non compila ripetizioni o RIR inventati.

La migrazione v1/v2 e i collegamenti conservano gli snapshot originali. Modificare la base personale non viene annullato aprendo una vecchia scheda. Varianti importate con spazi significativi mantengono l'identità. Le modifiche aperte e i caricamenti degli account sono protetti dalle sostituzioni concorrenti. Il recupero di un archivio illeggibile esporta i byte originali.

I sei esempi iniziali restano esportabili e sono esclusi dai riferimenti reali. Le unità per manubrio, corpo libero e durata sono distinte e verificate. Gli account mantengono cache separate e controllo della revisione nelle scritture.

## Limiti delle verifiche

I test UI usano un DOM simulato. Non rappresentano una verifica visiva di Safari iPhone, VoiceOver, tastiera, safe area o icona Home. Il gateway usa un client iniettato: conferma email, accesso e isolamento tra due account reali devono essere verificati sul servizio configurato.

PostgreSQL, Docker e Supabase CLI non sono disponibili in questo ambiente. I test SQL vanno eseguiti nel job CI isolato, non sul database personale. Il caricamento nel browser della sessione precedente si è interrotto prima di un commit confermato. Nessuna pubblicazione è dichiarata sulla base dei soli test locali.

Le basi e i limiti delle progressioni sono documentati in [SCIENCE.md](SCIENCE.md). Le soglie applicative sono trasparenti: i test dimostrano il comportamento del codice, non l'efficacia fisiologica individuale.

Per aggiornare l'app esistente seguire [AGGIORNAMENTO.md](AGGIORNAMENTO.md): migrazione database prima del client, CI riuscita, workflow Pages manuale. L'indirizzo e le chiavi di storage rimangono quelli esistenti.
