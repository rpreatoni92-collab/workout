# Profili IRONVALE: accesso quotidiano e recupero

## Cosa vede chi si allena

Sul telefono si sceglie un avatar tra i quattro del gruppo. La scelta resta sul dispositivo; alla successiva apertura IRONVALE torna direttamente al profilo selezionato. Cambiare avatar non esegue un logout e non richiede email o password. Le schede, le misure e gli allenamenti sono archivi distinti per profilo.

Il gruppo è pensato per Riccardo e poche persone fidate: **tutti i telefoni autorizzati al gruppo possono selezionare e modificare tutti e quattro i profili**. I quattro avatar non sono quattro account protetti da password. Un altro gruppo, un visitatore del sito o una persona che conosce soltanto il nome/UUID di un profilo non ottiene accesso ai dati.

## Attivazione iniziale in Supabase

1. Aprire il progetto Supabase e applicare le migrazioni nell'ordine indicato nel documento `DATABASE-FINAL.md`.
2. In **Authentication**, aprire le impostazioni dei metodi di accesso e abilitare **Anonymous Sign-Ins**. A seconda della versione del pannello, il comando appare nella pagina **Sign In / Providers** o nelle impostazioni generali di Auth. Cercare l'interruttore esattamente denominato *Anonymous Sign-Ins*.
3. Conservare nelle variabili GitHub le chiavi `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `PUBLIC_APP_URL` già usate per la pubblicazione. Nel browser si usa soltanto la chiave publishable.
4. Sul primo telefono creare il gruppo e personalizzare i nomi degli avatar. Per gli altri telefoni usare il collegamento descritto sotto.

L'accesso tecnico anonimo è una funzione di Supabase: crea un'identità Auth persistente senza chiedere credenziali personali. Ha il ruolo database `authenticated`, distinto dal visitatore pubblico `anon`. Il nuovo database controlla quindi anche l'appartenenza al gruppo; non si limita al fatto che qualcuno sia autenticato. Fonte: [Supabase, Anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous).

Non attivare cancellazioni automatiche indiscriminate degli utenti anonimi: in questa app rappresentano telefoni autorizzati, non dimostrazioni usa e getta.

## Collegare un altro telefono

Dal telefono già collegato, generare il codice nella sezione di collegamento del gruppo. Copiarlo e inserirlo sul nuovo telefono scegliendo **Entra nel gruppo**. Il codice dura **20 minuti**, autorizza **un solo nuovo telefono** e non serve per gli accessi successivi. Generare un nuovo codice invalida l'ultimo codice non usato generato dallo stesso dispositivo.

La lunghezza del codice protegge l'accesso senza introdurre password da ricordare: 20 byte casuali, rappresentati come 40 caratteri esadecimali, con digest SHA-256 nel database. Spazi e trattini di impaginazione sono ignorati quando viene incollato. La scadenza e il consumo del codice sono verificati sul server, non nell'orologio del telefono.

Chi deve allenarsi su un telefono già collegato sceglie soltanto il proprio avatar. Chi usa un nuovo telefono effettua questo collegamento una volta.

## Dati e cambio dispositivo

La sessione tecnica e la preferenza del profilo sono salvate nel browser/PWA del telefono. Non cancellare i dati di Safari per aggiornare l'app: utilizzare il comando di aggiornamento dell'app. L'aggiornamento della cache non richiede la cancellazione dell'archivio locale o della sessione.

Se Safari perde tutti i dati, l'identità anonima precedente non può essere ricostruita dal solo nome. Supabase documenta espressamente questo limite: una nuova installazione o la cancellazione dei dati del browser fa perdere l'accesso all'identità anonima originaria. Fonte: [Supabase, Users](https://supabase.com/docs/guides/auth/users).

I dati già sincronizzati restano nel database. Per riaprire lo stesso gruppo:

- Se esiste un altro telefono autorizzato, generare da quello un nuovo codice di collegamento.
- Se non esiste più alcun telefono autorizzato, il proprietario del progetto Supabase può ricollegare il nuovo dispositivo con la procedura amministrativa seguente.
- Per dati rimasti soltanto offline sul browser cancellato, serve un backup esportato in precedenza. Il backend non può recuperare dati che non ha mai ricevuto.

## Recupero amministrativo del gruppo

Questa procedura è destinata al proprietario del progetto nel **SQL Editor di Supabase**, non è un'API pubblica dell'app. Prima di eseguire modifiche, leggere gli identificativi e verificare il gruppo corretto.

Il nuovo telefono deve aver tentato il collegamento per ottenere la sua nuova identità tecnica; l'UUID del dispositivo è disponibile nella diagnostica dell'app. Non pubblicare identificativi, inviti o estratti degli allenamenti in un repository pubblico.

```sql
-- Lettura amministrativa: scegliere il gruppo originale, non crearne uno a caso.
select c.id as club_id, c.name as club_name,
       p.id as profile_id, p.slot, p.name as profile_name,
       s.revision, s.updated_at
from public.ironvale_clubs c
join public.ironvale_profiles p on p.club_id = c.id
left join public.ironvale_profile_state s on s.profile_id = p.id
order by c.created_at, p.slot;
```

Sostituire **entrambi** i segnaposto UUID prima di eseguire. Il blocco si interrompe se il nuovo dispositivo appartiene già a un altro gruppo. Non cancella né sposta allenamenti.

```sql
begin;
do $recovery$
declare
  v_device uuid := 'INSERIRE-UUID-NUOVO-DISPOSITIVO';
  v_club uuid := 'INSERIRE-UUID-GRUPPO-ORIGINALE';
  v_existing uuid;
begin
  if not exists (select 1 from auth.users where id = v_device) then
    raise exception 'Dispositivo Auth non trovato';
  end if;
  if not exists (select 1 from public.ironvale_clubs where id = v_club) then
    raise exception 'Gruppo originale non trovato';
  end if;
  select club_id into v_existing from public.ironvale_club_members where user_id = v_device for update;
  if v_existing is not null and v_existing <> v_club then
    raise exception 'Il dispositivo appartiene già a un altro gruppo: verificare gli identificativi';
  end if;
  insert into public.ironvale_club_members(user_id, club_id)
  values (v_device, v_club)
  on conflict (user_id) do nothing;
end;
$recovery$;
commit;
```

Riaprire l'app e ricaricare il collegamento al gruppo. La procedura non richiede di ricordare una vecchia password.

## Recuperare un vecchio account con email

Le tabelle originali `public.user_state` e `auth.users` rimangono inalterate. Se la vecchia sessione è ancora valida, il gateway può leggere esclusivamente la riga dell'utente effettivamente autenticato e proporre la copia nel profilo selezionato. Il trasferimento non elimina l'archivio originale.

Se la sessione non esiste più, il solo nome dell'account non autorizza il browser a leggerlo. Il proprietario del progetto può verificare nel SQL Editor quali dati esistono:

```sql
select u.id as legacy_user_id, u.email, s.revision, s.updated_at,
       jsonb_array_length(s.state->'sessions') as sessioni,
       jsonb_array_length(s.state->'plans') as schede
from public.user_state s
join auth.users u on u.id = s.user_id
order by s.updated_at desc;
```

Dopo aver verificato il vecchio utente e il profilo di destinazione, il seguente blocco copia l'archivio **solo in un profilo ancora senza snapshot**. Se il profilo contiene già dati, si interrompe: esportare e confrontare le due copie prima di decidere come unirle. Anche una riga di profilo apparentemente vuota richiede una decisione esplicita, così non si sovrascrivono modifiche recenti.

```sql
begin;
do $restore_legacy$
declare
  v_old_user uuid := 'INSERIRE-UUID-VECCHIO-UTENTE';
  v_target uuid := 'INSERIRE-UUID-PROFILO-DESTINAZIONE';
  v_state jsonb;
begin
  perform 1 from public.ironvale_profiles where id = v_target for update;
  if not found then raise exception 'Profilo di destinazione non trovato'; end if;
  if exists (select 1 from public.ironvale_profile_state where profile_id = v_target) then
    raise exception 'La destinazione contiene già un archivio: nessuna sovrascrittura eseguita';
  end if;
  select state into v_state from public.user_state where user_id = v_old_user;
  if v_state is null then raise exception 'Archivio precedente non trovato'; end if;
  if not ironvale_private.is_valid_profile_state(v_state) then
    raise exception 'Archivio precedente non valido: conservare la copia originale';
  end if;
  insert into public.ironvale_profile_state(profile_id, state, revision)
  values(v_target, v_state, 1);
end;
$restore_legacy$;
commit;
```

L'app converte lo schema v1/v2 in v3 quando legge il profilo. Le sessioni storiche conservano i risultati originali; un vecchio RIR non viene presentato come un RPE misurato.

## Significato dei messaggi di sincronizzazione

| Situazione | Comportamento |
|---|---|
| Connessione assente | L'archivio locale resta utilizzabile; il cloud non viene dichiarato aggiornato. |
| Due telefoni modificano lo stesso profilo | Il controllo di revisione rifiuta la seconda scrittura basata su una versione vecchia. La copia locale si conserva per scegliere come proseguire. |
| Codice scaduto o già usato | Il server non autorizza il telefono; generare un nuovo codice dal gruppo. |
| Auth anonimo disabilitato | Il collegamento mostra il passaggio da abilitare nel pannello Supabase. |
| Schema database non aggiornato | Il gateway segnala la configurazione; non invia dati a endpoint alternativi e non elimina l'archivio locale. |

Le revisioni sono per profilo. Cambiare avatar non mescola gli archivi e non modifica il controllo di accesso degli altri dispositivi.
