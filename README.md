# Duinduel

Quizduel voor twee tijdens een wandeling door de Schoorlse Duinen. Elke speler gebruikt de eigen telefoon. De app toont de route, opent bij elke stop een vraag en houdt de score bij. Geen server, geen account.

## Gebruik

Open de app op de telefoon en kies "Zet op beginscherm". Open hem thuis op wifi een keer en tik in het menu op "Kaart klaarzetten", dan werkt de kaart ook zonder bereik.

`?sim=1` start de simulatie, waarmee je zonder GPS over de route loopt.

## Opbouw

- `route.js`: route over bestaande wandelpaden (OpenStreetMap, berekend met BRouter), met de stops.
- `questions.js`: testvragen en de versleutelde echte vragen (AES-GCM, sleutel via PBKDF2 uit de startcode).
- `app.js`: kaart (Leaflet), GPS, quiz, puntentelling en opslag op het toestel.
- `sw.js`: offline-schil en kaartcache. Verhoog `CACHE` bij elke release.

Kaartgegevens © OpenStreetMap-bijdragers.
