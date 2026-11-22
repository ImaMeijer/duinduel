// Vragensets voor Duinduel.
// mock: testvragen, bewust niets over Schoorl, om de spelmechaniek thuis te testen.
// real: de echte vragen, versleuteld (AES-GCM, sleutel via PBKDF2 uit de startcode).
//       Tot fase 3 is dit null.
//
// Vraagtypen:
//   mc       meerkeuze, 2 tot 4 opties, answer = index
//   tf       waar/niet waar, answer = true/false
//   estimate schatvraag, answer = getal, tolerance = afwijking waarbij je 0 punten krijgt
//   search   wie ziet het eerst, punten op erewoord
// finale: true geeft dubbele punten. stop: nummer van de stop (alleen bij de echte set).

window.QUIZ = {
  mock: {
    id: 'mock',
    title: 'Testvragen',
    questions: [
      { type: 'mc', category: 'Test', prompt: 'Hoeveel poten heeft een spin?',
        options: ['6', '8', '10', '12'], answer: 1, time: 20,
        explain: 'Spinnen hebben acht poten. Insecten hebben er zes.' },
      { type: 'tf', category: 'Test', prompt: 'Een tomaat is botanisch gezien een vrucht.',
        answer: true, time: 15,
        explain: 'Klopt. Alles met zaadjes dat uit een bloem groeit is botanisch een vrucht.' },
      { type: 'estimate', category: 'Test', prompt: 'Hoeveel minuten duurt een voetbalwedstrijd, zonder blessuretijd?',
        answer: 90, tolerance: 45, unit: 'minuten', time: 25,
        explain: 'Twee helften van 45 minuten.' },
      { type: 'search', category: 'Test', prompt: 'Wie ziet als eerste een hond?',
        explain: 'Op erewoord: wie hem echt als eerste zag, tikt op "Ik was eerst".' },
      { type: 'mc', category: 'Test', prompt: 'Welke kleur krijg je als je blauw en geel mengt?',
        options: ['Paars', 'Groen', 'Oranje', 'Bruin'], answer: 1, time: 20,
        explain: 'Blauw en geel geven groen.' },
      { type: 'mc', category: 'Finale', finale: true, prompt: 'Wat is de hoofdstad van Australië?',
        options: ['Sydney', 'Melbourne', 'Canberra', 'Perth'], answer: 2, time: 20,
        explain: 'Canberra. Een compromis tussen Sydney en Melbourne.' }
    ]
  },
  real: null
};
