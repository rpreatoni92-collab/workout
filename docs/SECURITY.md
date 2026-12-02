# Sicurezza e limiti operativi

Questo documento descrive i controlli presenti nel codice e le verifiche ancora necessarie sul servizio reale. Non costituisce una certificazione, un audit indipendente o una garanzia che la configurazione di un progetto ospitato sia corretta. Le verifiche automatiche disponibili sono riepilogate in [TESTING.md](TESTING.md).

## 1. Confini di accesso

| Rischio | Controllo implementato | Limite da considerare |
| --- | --- | --- |
| Un account legge il documento di un altro | RLS su `user_state` con proprietario derivato dall'identità Auth | Verificare la migrazione e le policy nel progetto realmente pubblicato |
| Il client dichiara un proprietario arbitrario | La RPC non accetta `user_id`; il server usa `auth.uid()` | Chi amministra il database dispone di privilegi diversi dal client |
| Scrittura diretta che aggira validazione o revisione | Permessi diretti di mutazione revocati; unica RPC autorizzata | Non aggiungere in seguito grant o endpoint che scavalchino questo contratto |
| Accesso senza account o tramite Auth anonimo | Grants, policy restrittiva e verifica dell'utente reale nella RPC | Gli account Auth anonimi usano comunque il ruolo `authenticated`: il solo nome del ruolo non basta |
| Sovrascrittura da un dispositivo rimasto indietro | Aggiornamento atomico condizionato alla revisione attesa | Il conflitto richiede scelta dell'utente; non esiste un merge automatico |
| Importazione di dati fuori formato | Validazione nel dominio e validazione strutturale/semantica nel database | La validità dei dati non certifica che una scheda sia adatta alla persona |

Implementazione: [migrazione SQL](../supabase/migrations/20261130000000_user_state.sql), [motore di validazione](../src/domain/progression.js), [coordinatore di sincronizzazione](../src/services/sync.js). Motivazione delle policy: [Supabase — Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security), [Anonymous Sign-Ins](https://supabase.com/docs/guides/auth/auth-anonymous).

`passo_private` contiene gli helper privilegiati e non deve essere esposto dalla Data API. Le funzioni privilegiate usano uno `search_path` vuoto e riferimenti qualificati. La funzione pubblica conserva un'interfaccia limitata al documento e alla revisione. Vedere [DATABASE.md](DATABASE.md) e [Supabase — Database functions](https://supabase.com/docs/guides/database/functions).

## 2. Cache sul dispositivo e logout

L'app conserva nel browser nomi di schede ed esercizi, risultati, carichi, note e gli indicatori compilati durante una seduta. Supabase Auth gestisce separatamente l'identità e la sessione; il client usa uno storage persistente per poter mantenere l'accesso.

**Il logout non elimina le cache degli account.** Le modifiche non sincronizzate restano disponibili per evitare perdita di lavoro. L'interfaccia torna all'archivio ospite, ma i byte dell'account restano nello storage del sito. Anche le copie già sincronizzate possono restare sul dispositivo. Non sono cifrate dall'app e non sono protette da una password separata.

Questa versione **non implementa cifratura end-to-end**. La separazione per `userId` evita mescolamenti nel normale flusso dell'app; non difende i dati locali da chi accede al browser, dagli strumenti di sviluppo, da estensioni con accesso sufficiente o da codice eseguito sulla stessa origine.

Per rimuovere una copia dal dispositivo occorre usare le funzioni del browser per cancellare i dati del sito. **Prima esportare le modifiche ancora in attesa**: cancellare lo storage rimuove anche copie non presenti sul server e può coinvolgere l'archivio ospite, altre cache di account e la sessione Auth. Le esportazioni JSON contengono dati personali leggibili e vanno conservate di conseguenza.

`localStorage` è associato all'origine, non alla sottocartella del sito. Più progetti pubblicati sotto `https://OWNER.github.io/` condividono quindi il contenitore del browser. Le chiavi attuali di Passo non isolano due installazioni della stessa app su percorsi diversi. Un dominio dedicato evita collisioni fra installazioni e riduce la condivisione dell'origine con altre applicazioni; non trasforma lo storage in un archivio cifrato. Fonte: [MDN — localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage).

Il pulsante Esci usa `signOut({ scope: 'local' })`: termina la sessione di questo contesto client, non tutte le sessioni su altri dispositivi. Implementazione: [cloud.js](../src/services/cloud.js). L'app non fornisce una pagina di gestione di tutti i dispositivi o una cancellazione autonoma dell'account.

## 3. Chiavi, Auth e dipendenze esterne

`PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `PUBLIC_APP_URL` finiscono nella build e sono pubblici. Una chiave publishable identifica il progetto e non sostituisce l'autorizzazione dell'utente; sono JWT, grant e RLS a delimitare le operazioni. Non inserire nel client chiavi segrete, `service_role`, password database o token di gestione. Le chiavi privilegiate possono aggirare RLS. Fonte: [Supabase — API keys](https://supabase.com/docs/guides/getting-started/api-keys).

Le password inserite nell'interfaccia vengono passate all'SDK Auth; l'app non le include nello stato delle schede o nelle esportazioni. Registrazione, conferma email e recupero dipendono dalla configurazione del progetto Supabase. Il flusso PKCE richiede il verificatore creato nel browser iniziale; un link aperto su un altro dispositivo o in un altro contesto di storage può non completare il flusso. Fonte: [Supabase — PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow).

L'SDK `@supabase/supabase-js` è fissato alla versione **2.119.2** e viene importato da jsDelivr. Non viene scaricato durante `npm ci`, perché è una dipendenza del browser. Non è presente una copia vendorizzata né un controllo SRI per quell'importazione dinamica. Una modifica a versione o provenienza richiede revisione del codice, test e nuova pubblicazione. Il funzionamento del CDN è anche una dipendenza di disponibilità per il cloud; la modalità ospite resta indipendente dall'SDK.

## 4. Browser, contenuti e hosting

La build aggiunge una Content Security Policy tramite meta tag: limita script e connessioni alle origini previste, disabilita gli oggetti incorporati e non abilita `eval` o gestori JavaScript inline. Gli stili inline restano ammessi perché il rendering attuale li usa. Le azioni dell'app passano attraverso un parser con metodi ammessi, e il testo utente viene codificato prima di essere inserito nel markup. Questi controlli riducono la superficie di esecuzione; non equivalgono a una prova formale di assenza di XSS. Fonti del progetto: [lib.mjs](../scripts/lib.mjs), [actions.js](../src/services/actions.js), [app.js](../src/app.js).

Distribuire l'app via HTTPS. La CSP inserita nel documento non configura gli header del provider e non definisce una protezione `frame-ancestors` per l'incorporamento del sito: eventuali restrizioni del framing vanno configurate a livello hosting con header adeguati. GitHub Pages viene usato qui come hosting statico, senza un backend applicativo personalizzato.

Il server di sviluppo serve soltanto `dist/`, accetta GET/HEAD e controlla i percorsi. La build distribuisce le risorse previste, senza includere file `.env`, test SQL o documentazione operativa. Il service worker conserva soltanto il codice e gli asset statici; non intercetta API, richieste Auth o query string. Queste proprietà sono verificabili in [dev.mjs](../scripts/dev.mjs), [build.mjs](../scripts/build.mjs) e [sw.js](../public/sw.js).

## 5. Integrità, backup e cancellazione

I limiti server includono 4 MiB di documento, 100 schede, 14 giorni per scheda, 30 esercizi per giorno o seduta e 2.000 sedute. Il limite del selettore di import locale è distinto da quello del database: un file accettato dal browser può comunque eccedere il limite cloud dopo la serializzazione. In quel caso il server rifiuta il salvataggio; la copia locale va esportata e corretta senza aggirare la validazione. Tutti i limiti sono dettagliati in [DATABASE.md](DATABASE.md).

Il documento conserva gli snapshot delle sedute nel flusso ordinario, ma non è append-only. Un'importazione, un reset o un client autorizzato possono sostituire lo storico. Il numero di revisione impedisce aggiornamenti obsoleti; non consente di recuperare automaticamente una vecchia versione. Esportazioni e backup del progetto vanno verificati con prove di ripristino.

Eliminare un utente tramite una procedura amministrativa autorizzata di Supabase Auth elimina la riga `user_state` per vincolo `ON DELETE CASCADE`. Non elimina automaticamente i file JSON già esportati o le cache conservate nei suoi browser. La rimozione di tutti questi dati richiede azioni distinte sui rispettivi contenitori.

## 6. Verifiche prima del rilascio

La suite SQL controlla isolamento di due utenti, utenti anonimi, proprietario falsificato, permessi, revisione e validazione. Le sue 86 asserzioni sono predisposte ma non eseguite nell'ambiente di preparazione. I test JavaScript dei servizi usano dipendenze simulate, senza contattare Supabase, inviare email o guidare Safari. La documentazione di verifica deve essere aggiornata con i risultati effettivi della CI e dei test sul sito reale, non con il solo numero di test presenti.

Prima di rendere disponibile un progetto cloud, completare [DEPLOYMENT.md](DEPLOYMENT.md) e [TESTING.md](TESTING.md), verificando soprattutto account distinti, conflitti sullo stesso account, recupero password e persistenza dopo logout. La gestione di backup, aggiornamenti, configurazione Auth e accessi amministrativi rimane responsabilità di chi pubblica il servizio.

Per segnalare un problema, fornire commit/build, passaggi riproducibili e dati fittizi sufficienti a ricrearlo. Non allegare token di sessione, chiavi privilegiate o esportazioni personali in un issue pubblico. Il repository non include un servizio di ricezione privato o un indirizzo di contatto preconfigurato.

