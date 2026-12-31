# Sázení a nákup podle zisku – návrh

Zadání (uživatel, 2026-12-31): třetí režim sázení „podle zisku“, možnost nesázet
rostliny, které jdou sklízet opakovaně, a nakupovat jen nejvýdělečnější semínka.

## Zisk za hodinu na jednom políčku

- Cena plodu: velikost 75, bez mutací, aktuální bonus za hráče.
- Jednorázové rostliny: (cena plodu − cena semínka) / doba růstu.
- Rostliny na víc sklizní: cena všech plodů / doba dorůstání. Semínko se nepočítá –
  hráč ho už má a skript tyhle druhy nekupuje.

## Sázení

- `plantSkipMulti` (výchozí vypnuto): sází se jen druhy s `harvest === "Single"`.
  Platí ve všech režimech i pro „Zasadit teď“. Neznámý druh se nezasadí.
- `plantMode: "profit"`: nejvýnosnější povolené semínko první; rezerva a vypnuté druhy platí.
- Jednorázový druh s neznámou dobou růstu, který na plodu vydělá a ještě neroste, se
  zasadí nejdřív v jednom kuse (naučí se doba). Zbytek jde za druhy se známým ziskem.
- Pak prodělečné druhy, rostliny na víc sklizní s neznámou dobou a neznámé druhy.
- Seznam semínek ukazuje zisk za hodinu místo šipek; ruční pořadí se nemění.

## Nákup

- `buyBest` (výchozí zapnuto; samotný nákup je dál ve výchozím stavu vypnutý) a
  `buyBestCount` (výchozí 3): jen N nejvýnosnějších jednorázových druhů, které jsou
  skladem, nejsou vyřazené a hráč má aspoň na jeden kus.
- Druh s plným cílem v batohu své místo mezi N drží – nenahradí ho horší druh.
- Prodělečné druhy se nekupují.
- Neznámá doba růstu: až po nejlepších druzích se koupí jen tolik, aby šel jeden kus
  zasadit (rezerva semínek + 1, nejvýš cíl). Ne, když druh už roste nebo se nesmí sázet.
- S vypnutým `buyBest` funguje nákup jako dřív (ruční pořadí).

## Přístupy

Vybráno: samostatná čistá logika `game/planting.ts` nad `cropValue` a naučenými časy.
Přímé použití `rankPlants` z kalkulačky nevyhovuje: počítá zadaný počet sklizní a druhy
s neznámou dobou vynechává, takže by se nikdy nenaučily.

## Mimo rozsah

Kácení rostlin, které už rostou; šance na mutace; nákup keřů a stromů.

## Doplněk: sázení do řádků

Zadání: „ať farma vypadá hezky, řádky stejných plodin“. `plantRows` (výchozí zapnuto) platí
ve všech režimech. Řádek = souvislá vodorovná řada políček (ulička ho dělí). Načatý řádek
se doplní druhem, který v něm roste, i když je jiný výnosnější; prázdný řádek dostane druh
podle režimu (střídání střídá po řádcích). Zkušební kusy jdou na konec zahrady. Když nejde
zjistit poloha políček, sází se podle čísla. Rostoucí rostliny se nepřesazují.

## Doplněk: lopata a jídlo pro mazlíčky

Zadání: možnost ničit rostliny lopatou při předělání farmy a počítat s jídlem pro mazlíčky.

- Tlačítko „Předělat farmu…“, nikdy automaticky: seznam → potvrzení → kopání → sázení.
  Druhé kliknutí zastaví.
- Kope se jen v řádcích, na které stačí semínka jednoho druhu.
- Nikdy: zralé, zmutované a preserved plody, druh bez ceny semínka nebo mimo katalog,
  `digProtected`, jídlo mazlíčků; rostliny na víc sklizní jen s `digMulti` (výchozí vypnuto).
- `petReserve` (výchozí 2 na mazlíčka): na poli zůstane tolik zralých plodů, chybějící
  jídlo se přednostně koupí (nejlevnější jednorázové) a zasadí na konec zahrady.
  Respektuje „nikdy nekrmit“, vypnuté druhy a volbu nesázet rostliny na víc sklizní.
