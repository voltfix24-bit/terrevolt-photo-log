# Fotoverzending: hercontrole 8 december 2026

## Regel
Een lokaal bewaarde stationsfoto mag bij een vastgelopen verzending niet verdwijnen. Hervatten gebruikt hetzelfde bestand en pad, bevestigt pas opslag plus registratie en laat andere foto’s doorgaan. Bestaande verstuurde dossiers, rechten en instellingen blijven ongewijzigd.

## Vastgesteld
- Lovable Cloud bereikbaar; Bronkhorsterweg heeft 35 geregistreerde foto’s, laatste 11:14:14 UTC. De categorie ‘Zekering waarde voedende strook’ uit de ontvangen screenshot staat niet in de geregistreerde categorielijst; de twee lokale bestanden kunnen vanaf hier niet worden uitgelezen.
- Gepubliceerde hoofdcode bevat de eerdere 90-secondenbegrenzing. Een al geopende telefoontab kan nog oudere code draaien; dat is niet bevestigd.
- Geïsoleerde browsertegenproef: na timeout hervatte een focusgebeurtenis de foutfoto niet. Na correctie wel, met hetzelfde pad.

## Gelezen paden
- `useStationUpload`: camera/bibliotheek via WizardView; voorbereiding, duurzame queue-write en gedeelde sync. Geen tweede stationsuploadpad gevonden. Bevestigingsgrens behouden.
- `App`: opstart/online en beheerherstel; uitgebreid met zichtbaarheid, focus en pageshow. Overlappende verzoeken wachten op actieve uitkomst; bij afgebroken lokale lees/claim/opruimactie blijft gevraagd vervolg gepland.
- `sync-service`, `foto-verzendpoging`, `fotos-service`, `offline-queue`: timeout, eigenaarsclaim, bevroren pad, retry, fout en bevestiging; geen onbevestigde foto verwijderd. Bestaande opruiming van reeds bevestigde items ongewijzigd.
- `useWachtrijCategorie`, `useStationWachtrij`: lokale status/preview en overname door serverpad; behouden.
- `StationDetail` en `WizardView`: hervatknop en reservekopie voor lokale wachtrij toegevoegd, zonder queue-mutatie.
- `Index`, `AppHeader`: wachtrijleesfout niet meer als nul/gesynct behandelen; header vernieuwt op queue-events.
- `require-pin` en `useOnline`: bestaande servertoestemming en online-events behouden. `public/sw.js`: bestaande cache-kill-switch behouden; geen lokale fotodatabase gewist.
- `CategorieSettings`, `CategorieenBeheren`, `Instellingen`: aparte voorbeeld-/brandinguploads, geen stationswachtrij; ongewijzigd.
- Geen serverfunctie verstuurt de telefoonwachtrij. PDF/SharePoint en bestaande geregistreerde dossiers vallen buiten deze herstelwijziging; geen productiemutaties, permissiewijzigingen of SharePoint-tests uitgevoerd.

## Controles
- 303 tests geslaagd, 40 lokale integratietests overgeslagen.
- Browser: timeout houdt foto 1 vast; foto 2 gaat door; ZIP werkelijk gedownload en beide exacte bytes gecontroleerd; status niet veranderd door export; focus hervat foto 1; startpagina toont onleesbare wachtrij eerlijk.
- Mobiele controle 402×725; screenshots en testscript onder `/tmp/browser/foto-hercontrole` (tijdelijk bewijs, geen gebruikersbestanden).
- Onafhankelijke reviewer controleerde reservekopie/foreground/overlap. Gevraagd vervolg na lokale leesfout aanvullend hersteld en getest.
- Werkelijke iPhonewachtrij, Safari-deelblad en succes van de echte resterende uploads niet gecontroleerd. Publicatie wacht op toestemming/controle van root; niet automatisch gepubliceerd.

## Gebruik na publicatie
Open dezelfde app/tab zonder websitegegevens te wissen. Kies op het fotoscherm ‘Fotoreservekopie maken’, daarna ‘Reservekopie bewaren’ en op iPhone ‘Bewaar in Bestanden’. Kies daarna ‘Versturen hervatten’ en houd de app op de voorgrond. Een reservekopie bevestigt geen upload en bevat alleen wat nog lokaal aanwezig is.