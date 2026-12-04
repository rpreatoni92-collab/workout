# Database IRONVALE 2.0

La guida di riferimento del rilascio è **[DATABASE-FINAL.md](DATABASE-FINAL.md)**. Descrive lo schema v3, i quattro profili, le appartenenze dei dispositivi, gli inviti, la validazione e le scritture con controllo di revisione.

## Mappa dei dati

- `public.exercise_catalog` contiene il catalogo comune, leggibile senza esporre dati personali.
- `public.ironvale_clubs`, `ironvale_club_members` e `ironvale_profiles` definiscono gruppi fidati, dispositivi e quattro profili.
- `public.ironvale_profile_state` contiene uno snapshot distinto per profilo, con schede, esercizi, sedute, bozza e misure corporee.
- `ironvale_private.invites` contiene digest e scadenza dei codici monouso.
- `public.user_state` conserva gli archivi dei vecchi account e le relative regole di accesso; non viene eliminata dalla nuova migrazione.

La prima migrazione crea il modello v1; la seconda aggiunge il registro v2; la terza aggiunge il nuovo sistema di profili e accetta archivi v1/v2/v3 nel nuovo store. Le tre migrazioni devono restare nel repository, anche quando il database ospitato ha già applicato le prime due.

Per aggiornare il progetto esistente usare [AGGIORNAMENTO.md](AGGIORNAMENTO.md). Per autorizzare un nuovo telefono o recuperare un vecchio archivio consultare [PROFILI-E-RECUPERO.md](PROFILI-E-RECUPERO.md). I conteggi e gli esiti dei controlli realmente eseguiti sono in [VALIDATION.md](VALIDATION.md).
