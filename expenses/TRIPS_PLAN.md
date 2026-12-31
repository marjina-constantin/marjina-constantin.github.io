# Plan: Locație și Trips pentru Expenses App

> Status: **pașii 1–5 din §9 sunt implementați**. Filtrul pe trip din lista de pe Home nu e făcut: logica lui stă în `context/reducer.ts`, care nu e în §8.
> Datele geografice stau în `public/geo/`: granițe din `world-atlas` 50m (Natural Earth; Crimeea la UA) și orașe din GeoNames `cities5000` fără cartiere (CC BY 4.0). La o versiune nouă se schimbă numele fișierului, fiindcă cele vechi rămân în cache.
> Țara vine din granițe, nu din cel mai apropiat oraș: pe 206 localități mici din Moldova, prima variantă a greșit 8, a doua 23.
> `field_location` se trimite doar pentru itemele care au (sau au avut) locație, deci restul trimit exact același body ca înainte.

**Scop:** fiecare cheltuială sau venit poate ști unde s-a întâmplat, fără efort din partea userului. Din asta construim trips, hărți și statistici.

**Principii:**

1. **Colectarea nu încurcă.** Salvarea nu așteaptă GPS-ul, iar un refuz al permisiunii nu blochează nimic.
2. **Locația e dată sensibilă.** La conturile blocate pleacă spre Drupal doar criptată. Țara și orașul se calculează pe device.
3. **Nimic pierdut.** Editarea, sync-ul, lock-ul și unlock-ul păstrează locația și trip-ul.
4. **Userul are ultimul cuvânt.** Orice e detectat automat se poate edita sau șterge.

---

## 1. Decizii

| # | Decizie | Stare |
|---|---|---|
| 1 | Cât timp un trip e activ, itemele noi intră automat în el. Userul poate scoate sau adăuga iteme | decis |
| 2 | Userul creează câmpurile în Drupal, apoi dă acces la backend pentru modificarea API-ului | decis |
| 3 | Cheltuielile vechi se atașează la trips din trecut, după perioadă și cu confirmare (§5) | decis |
| 4 | Trip-ul e o entitate separată, afișată ca un tag, nu un hashtag în descriere | propus |
| 5 | MapLibre pentru glob, hartă plată și heat map | propus |

De ce nu hashtag: `extractHashtags` citește `#Romania 2027 cafea` ca un singur tag și nu acceptă diacritice. În plus, redenumirea ar cere modificarea fiecărei descrieri.

---

## 2. Câmpuri noi în Drupal

| Unde | Machine name | Tip | Setări |
|---|---|---|---|
| Content type `transaction` | `field_location` | Text (plain, long) | o valoare, non-required |
| Content type `incomes` | `field_location` (re-use existing field) | Text (plain, long) | o valoare, non-required |
| User (Account settings) | `field_trips` | Text (plain, long) | o valoare, non-required |
| User (Account settings) | `field_home_country` | Text (plain), max length 2 | o valoare, non-required |

- „Plain” e important: un câmp formatat ar cere și un text format.
- Permisiuni: `field_location` ca `field_encrypted_payload`, iar câmpurile de pe user ca `field_custom_tags` (doar userul însuși și adminul).

**API:** `/api/expenses` întoarce în plus `loc`, cu valoarea din `field_location` sau `null`. `/node/{id}` și `/user/{uid}` ar trebui să expună câmpurile noi automat; de verificat.

**Ordinea de deploy e obligatorie:** câmpuri → API → frontend. Dacă frontend-ul trimite un câmp inexistent, Drupal poate refuza operația, iar coada o elimină după 50 de încercări eșuate.

---

## 3. Model de date

`field_location` (JSON), pe item ca `loc`:

```json
{ "v": 1, "lat": 45.6427, "lng": 25.5887, "acc": 18, "cc": "RO", "city": "Brașov", "src": "gps", "trip": "t_k3f9" }
```

- Toate câmpurile în afară de `v` sunt opționale. Un item vechi atașat la un trip poate avea doar `cc` și `trip`.
- `src`: `gps` · `manual` · `trip` (dedus din trip, fără coordonate).

`field_trips` (JSON):

```json
{ "v": 1, "trips": [
  { "id": "t_k3f9", "name": "Romania Brașov 2027", "countries": ["RO"], "start": "2027-02-10",
    "end": null, "from": "2027-01-27", "budget": 6000, "updated": 1800000000000 }
] }
```

- `end: null` înseamnă trip activ. Un singur trip activ odată.
- `start`/`end` sunt zilele de călătorie (cost pe zi). `from`/`to` sunt opționale: intervalul cheltuielilor (cazare plătită înainte). Lipsă = aceleași ca trip-ul.
- Două device-uri: merge pe trip după `updated`. Ștergerea lasă un marcaj `deleted`, ca trip-ul să nu reapară.
- La conturile blocate, valoarea e criptată cu aceeași cheie, cu AAD `exp:v1:<uid>:trips`.
- `field_home_country` rămâne în clar.

Pe device, în `localStorage`: locație automată on/off și câmp manual on/off. Permisiunea de locație e oricum per device.

---

## 4. Colectare

1. Prima activare e un gest explicit (Profile sau un card scurt), nu un prompt de browser la pornire.
2. La deschiderea formularului de adăugare cerem poziția în fundal. Acceptăm și o poziție din ultimele 10 minute.
3. Apare chip-ul „📍 Brașov, România”, cu editare și ștergere.
4. Dacă poziția nu e gata la salvare, itemul se salvează fără ea și apare la „fără locație”.
5. Dacă data itemului nu e azi, nu punem poziția curentă. Propunem trip-ul care acoperă acea dată.
6. La editare, locația existentă se păstrează și nu se înlocuiește automat.

**Țara și orașul, pe device:** granițe Natural Earth și orașe GeoNames, încărcate lazy și ținute în cache. Prima încărcare cere internet. Lângă graniță, precizia hărții contează; testăm explicit localități de pe Prut.

**Limite:** un PWA nu primește locația în fundal, iar iOS poate cere permisiunea repetat.

---

## 5. Trips

**Pornire:** țara detectată ≠ țara de acasă și niciun trip activ → „Ești în România. Începem *Romania 2027*?”, cu nume editabil. „Nu acum” nu mai întreabă pentru aceeași vizită.

**Final:** la prima detecție acasă, propunem închiderea, cu data editabilă. O țară nouă în timpul unui trip se adaugă la el, cu opțiunea de a începe altul.

**Trips din trecut:**

1. Userul alege numele, țara și perioada. Opțional, app-ul propune perioade în care există mai multe cheltuieli `Travel` apropiate.
2. App-ul caută local itemele cu `dt` între start și final.
3. Le arată într-o listă, bifate. Cele care se repetă lunar cu aceeași descriere (chirie, abonamente) apar debifate.
4. După confirmare, fiecare item primește `trip` și `cc`, prin coada offline existentă. Suma, data și descrierea nu se schimbă.

Itemele au doar ziua, nu și ora cheltuielii, deci zilele de plecare și de întoarcere trebuie verificate de user. Fără coordonate, ele apar în totaluri și pe harta țărilor, nu în heat map.

Fiecare item atașat înseamnă un GET și un PATCH la sync.

---

## 6. Ecrane

- **Formular:** chip de locație și chip de trip. Câmpul manual apare doar dacă e activat.
- **Detaliu item:** loc, trip și hartă mică, dacă există coordonate.
- **Listă:** pin pe fiecare cheltuială cu GPS; deschide harta străzii la locul exact.
- **Home:** card de trip activ (ziua, total, medie pe zi, buget rămas) și card „My Trips”. Switch List / Map: heatmap-ul filtrează lista după zona vizibilă.
- **Trips** (`/expenses/trips`): glob / hartă, apoi trips, zile, țări, orașe.
- **Charts:** totaluri și medii. Heat map-ul e pe Home, în modul Map.
- **Trip:** total, cost pe zi, traseu, buget, comparație cu alte trips.
- **Filtru per trip** în lista de cheltuieli.
- **Profile → Location:** țara de acasă, cele două toggle-uri, ștergerea locațiilor.

**Hărți:** MapLibre, încărcat doar unde apare o hartă. Globul și harta plată de pe Trips folosesc doar granițele locale. Heat map-ul de pe Home și pin-ul din listă folosesc OpenFreeMap (fără cheie); serverul vede zona privită.

---

## 7. Idei pentru mai târziu

- Lângă un loc cunoscut, propunem categoria și tag-ul folosite de obicei acolo. **făcut**
- Recap de trip, tip „Wrapped”, exportabil ca imagine.
- Sume introduse în valuta locală, convertite în valuta contului.
- Import din Google Maps Timeline, pentru coordonate la itemele vechi. **nu vrem**
- Locația în Assistant, cu toggle separat (implicit pornit; coordonatele rămân pe device). **făcut**

---

## 8. Fișiere sensibile atinse

Conform `data-integrity.mdc`, acestea cer aprobare explicită (aprobate pe 30 decembrie 2026):

| Fișier | Schimbare |
|---|---|
| `crypto/cipher.ts` | `loc` în `PlainPayload`; `decryptPayload` îl păstrează (azi ignoră orice câmp necunoscut); `samePlain` îl compară |
| `crypto/nodeCodec.ts` | `loc` în `toPlain`, `plainFromFormData`, `plainNodeBody`, `decodeServerItem`; `encryptedNodeShell` golește `field_location` |
| `crypto/migration.ts` | `plainOf` include `loc`; `field_trips` se convertește la lock și unlock |
| `utils/offlineAPI.ts` | `convertFormDataToItem` include `loc` și păstrează valoarea existentă dacă formularul nu o trimite |
| `utils/syncService.ts` | `convertNodeDataToItem` și `toBaseItem` citesc `loc` |

Nu se schimbă: ordinea cozii, id-urile temporare, last-write-wins, `processData` și totalurile existente. Totalurile per trip și țară stau într-un modul nou.

**Risc:** un device cu versiunea veche a app-ului, pe un cont blocat, rescrie payload-ul fără `loc` când editează un item. De aceea partea de citire și păstrare se livrează înaintea celei de colectare.

---

## 9. Ordinea de implementare

1. Câmpuri în Drupal (user), apoi `loc` în `/api/expenses`.
2. `loc` prin codec, sync, editare și migrare, fără UI.
3. Colectare: Profile, chip în formulare, țară și oraș pe device.
4. Trips: detecție, trip activ, trips din trecut, filtru, card pe Home.
5. Pagina Trips și pagina unui trip, cu hărți.
6. Ideile din §7, alese pe rând.

---

## 10. Verificare

Pe un user de test, nu pe contul real:

- item fără `loc`: add, edit, delete și sync identice cu azi;
- item cu `loc`: rămâne după editare, sync, reload și relogare, pe cont `off` și pe cont `on`;
- lock și unlock: `loc` și trips identice înainte și după; pe cont blocat, nimic în clar în `field_location` și `field_trips`;
- offline: add cu locație, apoi sync;
- permisiune refuzată, GPS lent, dată din trecut;
- atașarea unui trip vechi: totalurile generale nu se schimbă;
- `yarn build` și `yarn lint`.
