# Accesso e integrità dei dati — IRONVALE 2.0

## Confine di accesso del gruppo

Un dispositivo autorizzato può selezionare tutti e quattro i profili del suo gruppo. È una scelta deliberata per poche persone fidate: gli avatar mantengono archivi distinti, ma non sono separati da password individuali. Un visitatore del sito o un dispositivo appartenente a un altro gruppo non riceve accesso conoscendo il nome o l'UUID di un profilo.

La sessione tecnica usa Supabase Auth; anche un utente Auth anonimo assume il ruolo database `authenticated`. Le nuove RPC verificano quindi l'appartenenza al gruppo, oltre all'identità. Le vecchie politiche di `user_state`, riservate agli account permanenti, restano invariate. Fonti: [Supabase — Anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous), [migrazione del rilascio](../supabase/migrations/20261203000000_trusted_profiles.sql).

## Collegamento dei telefoni

Il codice di invito contiene 160 bit casuali, scade dopo venti minuti ed è monouso. Il database conserva il digest SHA-256 e ne consuma la riga nella stessa transazione che autorizza il nuovo dispositivo. Un nuovo codice invalida quello precedente non usato, generato dallo stesso dispositivo.

La scelta di un avatar non cambia la sessione Auth. La separazione fra gruppo, dispositivo e profilo è implementata in [`club.js`](../src/services/club.js) e [`main.js`](../src/main.js). Nessun endpoint pubblico consente di reclamare un vecchio account indicando soltanto email o identificativo.

## Database e revisioni

RLS è abilitata sulle nuove tabelle. I client non possono scrivere direttamente gli archivi: devono usare le RPC che controllano membership, formato e revisione. Gli helper con privilegi elevati sono nello schema privato, con `search_path` fissato e riferimenti qualificati. Il catalogo pubblico contiene definizioni di esercizi, non registrazioni personali. Questi controlli seguono la distinzione fra grants, RLS e verifica di autorizzazione descritta da [Supabase](https://supabase.com/docs/guides/api/securing-your-api).

Il controllo di revisione protegge dalle sovrascritture concorrenti, ma non conserva automaticamente tutte le precedenti versioni dello snapshot. Una copia locale in conflitto resta esportabile; il caricamento remoto deve essere scelto esplicitamente. Dettagli: [DATABASE-FINAL.md](DATABASE-FINAL.md).

## Dati sul dispositivo

La cache dei profili e la sessione tecnica risiedono nel browser/PWA. Non è implementata cifratura end-to-end degli archivi locali. Il possesso del dispositivo e l'accesso ai suoi dati restano parte del modello di fiducia.

Gli errori di lettura non vengono corretti sostituendo silenziosamente i dati originali. Se il salvataggio locale fallisce, l'app lo segnala e consente l'esportazione della copia disponibile. Un aggiornamento della PWA non deve richiedere la cancellazione dei dati Safari.

La cancellazione completa del browser fa perdere la sua identità anonima. I dati già sincronizzati restano recuperabili collegando nuovamente il dispositivo attraverso un altro telefono autorizzato oppure con l'intervento del proprietario del progetto. Dati mai sincronizzati e senza backup non possono essere ricostruiti dal server. Fonte e procedura: [PROFILI-E-RECUPERO.md](PROFILI-E-RECUPERO.md).

## Configurazione e contenuti

Il browser riceve soltanto URL e chiave Supabase publishable. Password del database, chiavi `service_role`, `sb_secret` o token amministrativi non appartengono alle variabili `PUBLIC_*` o al repository distribuito. Il build e i gateway rifiutano i formati privilegiati riconoscibili; il controllo non sostituisce la cura nella selezione dei file da caricare. Fonte: [Supabase — API keys](https://supabase.com/docs/guides/getting-started/api-keys).

I testi inseriti dall'utente sono sottoposti a escaping; i comandi UI passano dal gestore delle azioni senza `eval`. Il worker conserva soltanto il contenuto statico previsto dalla build e non archivia le risposte degli endpoint personali. Implementazioni: [`actions.js`](../src/services/actions.js), [`primitives.js`](../src/ui/primitives.js), [`sw.js`](../public/sw.js).

## Controllo della pubblicazione

Il workflow Pages dispone di `actions: read` per consultare lo stato della CI con l'API GitHub Actions. Richiede il successo dei due job applicazione e database sullo stesso commit e branch; se non riesce a verificarlo si interrompe. Il token del workflow viene usato nel job e non viene inserito nella configurazione dell'app. Vedere [require-ci.mjs](../scripts/require-ci.mjs), [pages.yml](../.github/workflows/pages.yml) e [GitHub — workflow runs API](https://docs.github.com/en/rest/actions/workflow-runs).

La build Pages richiede inoltre URL Supabase, chiave publishable e URL dell'app. Questo controllo previene una distribuzione involontaria senza cloud; non applica migrazioni al progetto ospitato e non certifica la sua configurazione Auth.

## Verifiche

I test automatici comprendono isolamento del contesto, conflitti, cache non leggibili e inviti. La suite pgTAP verifica grants, RLS e RPC quando viene eseguita sullo stack Supabase della CI. L'esistenza dei test non equivale alla loro esecuzione sul progetto reale: consultare [VALIDATION.md](VALIDATION.md) per gli esiti effettivamente osservati.
