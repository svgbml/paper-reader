# Paperlezer

Zet je markeringen en notities uit pdf's in één tabel per onderzoeksvraag, voor een literatuuronderzoek.

*English: puts your highlights and notes from PDFs in one table per research question, for a literature review. Click English at the bottom left. Your papers stay on your computer.*

<!-- screenshots:start -->
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png"><img src="docs/screenshots/overview.png" alt="Drie verzonnen papers in Paperlezer: links de tabel van een onderzoeksvraag met citaten, rechts de opengeslagen paper" width="1366"></picture>
<!-- screenshots:end -->

## Gebruiken

1. Download `Paper-Reader.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser.
3. Typ je onderzoeksvragen en sleep je pdf's in het venster.

Installeren is niet nodig. Op het startscherm staat een voorbeeld met drie verzonnen papers.

## Wat het kan

- Leest markeringen, onderstrepingen en notities die je in een ander programma in de pdf hebt gezet, met het paginanummer.
- Deelt ze in per vraag: met een knop, per kleur (bijvoorbeeld alles wat geel is bij vraag 1), of vanzelf als je notitie begint met `V2:`. Een citaat kan bij meer vragen staan.
- Opent de paper naast de tabel. Selecteer daar tekst om die aan een vraag toe te voegen.
- Raadt auteur, jaar, titel, DOI en het eerste paginanummer uit de pdf. Je kunt alles verbeteren.
- Laat per paper zien over welke vragen je nog niets hebt.
- Slaat de tabellen op als Word- of Excel-bestand, in Word met een literatuurlijst in APA-stijl.
- Maakt een bestand voor Zotero, en een Word-bestand met Zotero-verwijzingen.
- Vult aan als je dezelfde pdf later opent met nieuwe markeringen. Wat je hier hebt ingedeeld of getypt, blijft staan.

## Naar Zotero en Word

*Naar Zotero* geeft je twee bestanden:

- **Bestand voor Zotero** (`.rdf`): je papers, per vraag een notitie met je citaten, en een collectie per vraag. Kies in Zotero *Bestand > Importeren*.
- **Word met Zotero-verwijzingen**: de tabellen met bij elk citaat een verwijzing zoals de Zotero-plug-in die schrijft. Met *Refresh* werkt Zotero de stijl en de literatuurlijst bij.

Een pdf bevat vaak niet alle gegevens voor een bronvermelding. Het programma kan ze met de DOI opzoeken bij [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/): alle auteurs, tijdschrift, volume en pagina's. Hoort de DOI bij een andere titel, dan vraagt het programma eerst of dat klopt.

## Uit Zotero en Mendeley

Zotero bewaart markeringen [in de eigen database en niet in de pdf](https://www.zotero.org/support/kb/annotations_in_database). Exporteer de pdf daar met annotaties en open die kopie. Ook uit Mendeley Reference Manager kun je [pdf's met annotaties exporteren](https://www.elsevier.support/mendeley/answer/how-do-i-export-pdf-files-and-annotations-from-mrm).

Werk je al helemaal in Zotero, dan is [LitMatrix](https://forums.zotero.org/discussion/134265/litmatrix-plugin-view-and-filter-annotations-across-your-zotero-library) misschien handiger: die plug-in filtert annotaties uit je hele bibliotheek binnen Zotero.

## Internet en updates

Je papers en notities blijven op je eigen computer. Zodra je een bestand opent, blokkeert de browser elke verbinding, tot je de pagina opnieuw laadt. Klik je op opzoeken bij Crossref, dan laadt de pagina opnieuw en gaan alleen de DOI's van je papers naar Crossref. Het programma kijkt hoogstens één keer per dag bij GitHub of er een nieuwe versie is; uitzetten kan bij *Uitleg*. Met *Bijwerken* vervangt het zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand.

De browser bewaart je project op je computer, maar niet de pdf's. Open die opnieuw als je erin wilt lezen. *Project opslaan* maakt een bestand voor een andere computer of als reservekopie.

## Getest op 28 december 2026

Met 60 willekeurig gekozen artikelen uit [PubMed Central](https://pmc.ncbi.nlm.nih.gov/), van verschillende uitgevers. De eerste 30 zijn ook gebruikt om het raden bij te stellen.

| Wat | Goed |
| --- | --- |
| Tekst van 188 markeringen, gezet met PyMuPDF | 177. Bij de meeste andere stond er tekst van de regel erboven bij; soms ontbrak een minteken. |
| DOI | 58 van 60 |
| Jaar | 53 van 60 |
| Titel, letterlijk gelijk aan PubMed Central | 49 van 60 |

Van dezelfde 60 papers zijn er 53 met een DOI opgezocht bij Crossref: 51 gevonden. Bij één hoorde de DOI bij een andere titel dan de geraden titel, en één stond niet bij Crossref. In [Zotero 11](https://www.zotero.org/download/) kwamen alle 60 papers, 132 notities en 4 collecties goed over. Zotero herkende ook alle 220 verwijzingen uit het Word-bestand en werkte ze bij; daarvoor speelde een script de rol van Word.

Ook getest met voorbeeldbestanden van [pdf.js](https://github.com/mozilla/pdf.js/tree/master/test/pdfs) die in Adobe Acrobat en andere programma's zijn gemarkeerd, en met gescande pagina's.

## Waar je op moet letten

- Vergelijk een citaat met de pdf voordat je het overneemt, vooral bij formules, tabellen en scans.
- Kijk auteur, jaar en titel na. Ze zijn geraden. Ook bij Crossref staan soms fouten, zoals een omgewisselde voor- en achternaam.
- In de literatuurlijst blijven hoofdletters in titels zoals ze zijn. APA wil in titels van artikelen alleen de eerste letter als hoofdletter.
- Zotero en het Word-bestand weten na het importeren niet van elkaar. Citeer je dezelfde paper ook uit je bibliotheek, dan kan die twee keer in de literatuurlijst komen.
- Een woord dat aan het eind van een regel is afgebroken, wordt aan elkaar gezet. Een echt streepje op die plek kan verdwijnen.
- In een scan zonder tekstlaag is geen tekst te lezen. Je krijgt dan een lege regel met het paginanummer.
- Wat je in dit programma markeert, komt in de tabel en niet in de pdf.
- Niet getest: de knop *Refresh* in Word zelf, Firefox, Safari, en exports uit Zotero en Mendeley.

## Voor ontwikkelaars

Het programma is geschreven in JavaScript, omdat het dan zonder installatie als één bestand in de browser werkt en pdf.js kan gebruiken. `calc.js` bevat alles over papers, notities en vragen, `reader.js` leest de pdf's, `export.js` schrijft Word en Excel, `cite.js` maakt de bronvermeldingen en het Zotero-bestand, `app.js` is de interface en `text.js` bevat de teksten. `example.js` wordt gemaakt door `tools/make-example.py`. De bestanden die met `kit` beginnen zijn in elke tool uit [tool-starter](https://github.com/svgbml/tool-starter) hetzelfde; `build.js` en `look.js` zijn aangepast.

In `vendor/` staan [pdf.js](https://github.com/mozilla/pdf.js) 6.5.438 (Apache 2.0) en de lettertypen [Literata](https://github.com/googlefonts/literata) en [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) (OFL), met hun licenties.

```
node --test       # tests
node build.js     # maakt dist/Paper-Reader.html
node look.js      # opent het programma in een browser en maakt schermafbeeldingen (heeft Playwright nodig)
```

Nieuwe versie uitbrengen: verhoog `version` in `tool.js`, schrijf in `NEWS.md` wat er nieuw is en start bij *Actions* de workflow *Release*. Die maakt de release en zet het programma op de branch `program`, waar de updater kijkt. De updater werkt alleen als de repository openbaar is.
