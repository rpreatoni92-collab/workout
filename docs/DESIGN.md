# IRONVALE — identità e interfaccia

## Direzione

IRONVALE usa un linguaggio sportivo essenziale: lettere solide, allineamenti precisi, numeri leggibili e un accento lime riservato soprattutto all'azione. Il riferimento è l'allenamento della forza, senza fotografie, fiamme, texture metalliche o imitazioni di marchi esistenti.

Il marchio è un disegno vettoriale originale di questo progetto: una **I** con estremità orizzontali e una **V** geometrica, sopra una barra con due coppie di piastre. La barra rende esplicito il contesto dell'allenamento; il monogramma resta l'elemento dominante. Il nome completo si compone come testo, in maiuscolo, nell'intestazione dell'app. La geometria dell'icona non dipende da un font.

## Palette

I cinque colori provengono dalla palette richiesta per il progetto. Non sono stati aggiunti altri colori di marca. Superfici secondarie, bordi e overlay sono ottenuti mescolando questi valori o usando trasparenze.

| Colore | Valore | Uso principale |
| --- | --- | --- |
| Antracite | `#10151B` | Sfondo scuro, testo sui pulsanti lime, fondo dell'icona |
| Acciaio | `#242C34` | Pannelli, schede, superficie dell'icona |
| Lime | `#B8F77B` | Azione principale, monogramma, indicazione di avanzamento |
| Gesso | `#F4F6F2` | Testo principale scuro, fondo del tema chiaro, barra del marchio |
| Ardesia | `#778899` | Bordi e base per i toni secondari |

Il tema chiaro mantiene il lime come riempimento dei pulsanti principali e usa l'antracite per testi, link e simboli. Non usa testo lime su fondo chiaro. Gli errori e le cautele conservano un'indicazione testuale esplicita, rinforzata dal bordo: il significato non dipende da un colore aggiuntivo.

I rapporti di contrasto calcolati sui colori pieni sono **16,86:1** per gesso su antracite, **13,01:1** per gesso su acciaio e **14,52:1** per antracite su lime. Ardesia su acciaio produce **3,88:1**, perciò il testo secondario del tema scuro usa una miscela più chiara, definita dal token `--muted`. Questi calcoli sui valori sRGB non costituiscono una verifica completa dell'accessibilità dell'app.

## File del marchio

| File | Destinazione |
| --- | --- |
| [`icon.svg`](../public/icons/icon.svg) | Sorgente vettoriale quadrata, favicon e intestazione |
| [`mark.svg`](../public/icons/mark.svg) | Monogramma senza fondo, da usare su una superficie scura |
| [`apple-touch-icon.png`](../public/icons/apple-touch-icon.png) | Icona iPhone da 180 × 180 px |
| [`icon-192.png`](../public/icons/icon-192.png) | Icona app da 192 × 192 px |
| [`icon-512.png`](../public/icons/icon-512.png) | Icona app da 512 × 512 px |

I PNG derivano dal medesimo SVG, hanno fondo completamente opaco e non contengono testo rasterizzato da font esterni. La parte essenziale del marchio rimane nella zona centrale; il riquadro di sfondo può essere tagliato dalla maschera del sistema. Il [manifest](../public/manifest.webmanifest) mantiene percorsi relativi e usa il nome IRONVALE.

Per rigenerare un PNG con Inkscape locale:

```sh
inkscape public/icons/icon.svg --export-type=png --export-filename=public/icons/icon-512.png --export-width=512 --export-height=512
```

Ripetere con le dimensioni 192 e 180 e i nomi indicati nella tabella. Non deformare il marchio, separare i suoi elementi o aggiungere ombre e gradienti all'icona.

## Struttura dell'interfaccia

Il foglio [`ironvale.css`](../src/styles/ironvale.css) si carica dopo `app.css` e `theme.css`. Conserva la struttura mobile esistente e rifinisce gerarchie, superfici e spaziature. La tipografia usa i caratteri di sistema già disponibili sul dispositivo; non richiede un servizio font esterno.

- **Navigazione:** quattro destinazioni nella barra inferiore. La libreria degli esercizi vive dentro Schede, accanto a «Le mie schede», nella sezione «I miei esercizi».
- **Esercizi:** righe a larghezza fluida, nomi liberi su più righe e azioni separate dai dati. Nessuna larghezza minima impone lo scorrimento orizzontale.
- **Storico:** date, risultati e unità restano distinguibili. I valori numerici usano cifre a larghezza uniforme dove previsto dal CSS.
- **Primo utilizzo:** un pannello di benvenuto guida la creazione o l'importazione della propria scheda. L'archivio vuoto non viene presentato come se contenesse risultati reali.
- **Sessione e moduli:** restano i campi da almeno 48 px, i caratteri di input da 16 px e la gestione dello spazio inferiore per la barra e l'area sicura dell'iPhone, definite nel foglio base.

Le classi dedicate sono `brandicon`, `segmented-tabs` o `segmented`, `exercise-library`, `exercise-row`, `exercise-history`, `timeline`, `summary-strip` e `welcome-panel`. I testi dei pulsanti e gli stati selezionati devono restare espliciti nel markup; il CSS non aggiunge informazioni attraverso immagini decorative.

## Verifiche e limiti

Le icone sono state renderizzate localmente da SVG con Inkscape e ispezionate alle dimensioni 512 e 180 px. Sono state controllate dimensioni e opacità dei tre PNG. La composizione della pagina richiede ancora una prova in Safari su iPhone: nell'ambiente di preparazione non era disponibile un browser locale eseguibile per ottenere screenshot dell'HTML reale.

Per il rilascio verificare almeno le larghezze 375, 390 e 430 px, entrambi i temi, un nome di esercizio lungo, la tastiera aperta, i pannelli modali e l'icona aggiunta alla schermata Home. Le verifiche della logica dell'app sono documentate separatamente in [TESTING.md](TESTING.md).

Le fonti verificabili dell'identità sono i file SVG, il manifest e i token CSS collegati in questo documento. La descrizione dell'interfaccia si riferisce ai fogli [`app.css`](../src/styles/app.css), [`theme.css`](../src/styles/theme.css) e [`ironvale.css`](../src/styles/ironvale.css), non a una simulazione grafica separata.
