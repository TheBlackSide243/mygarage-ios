<p align="center">
  <img src="docs/readme/hero.svg" width="100%" alt="MyGarage: il garage in tasca · the garage in your pocket">
</p>

<p align="center">
  <img src="docs/readme/ticker.svg" width="100%" alt="SwiftUI · iPhone · iPad · server da tenere in casa · Node.js · Docker · web">
</p>

<p align="center">
  <a href="#italiano"><b>Italiano</b></a> · <a href="#english"><b>English</b></a>
</p>

<a name="italiano"></a>
<p align="center">
  <img src="docs/readme/h-it.svg" width="100%" alt="Italiano">
</p>

**Il garage in tasca.** Le tue auto e le tue moto, i tagliandi e le manutenzioni, le scadenze e quanto
spendi: un'app per iPhone e iPad e un server da tenere sulla tua NAS, con il sito da aprire sul computer.

### Cosa fa
- **Garage**: tutti i tuoi mezzi (auto, moto, scooter, furgone, camper) con foto, targa e km.
- **Piano di manutenzione**: ogni veicolo parte con il piano tipico del suo tipo e della sua
  alimentazione (tagliando, filtri, candele, cinghia, freni, gomme…). Per ogni voce vale il limite che
  arriva prima, km o mesi; dai km che fai di solito l'app calcola anche **il giorno** in cui ci arriverai.
- **Quanti km mancano** al prossimo tagliando, in grande sulla pagina del veicolo.
- **Storico dei lavori**: tagliandi, sostituzioni e riparazioni, ordinari e straordinari, anche quelli
  vecchi, con **foto dei lavori e fatture** (PDF, scansione con la fotocamera, foto).
- **Scadenze**: revisione (calcolata dall'immatricolazione), bollo, assicurazione, gomme, con un
  promemoria qualche giorno prima. Con *Pagata* la spesa va nelle spese e la scadenza si sposta da sola.
- **Spese e statistiche**: mese per mese, per tipo, per mezzo, il costo al km.
- **Scheda tecnica cercata dall'IA**: il server cerca il modello su Wikipedia (e su SearXNG, se ce l'hai)
  e la fa leggere al tuo [Ollama](https://ollama.com). Escono solo marca, modello, versione, anno e
  alimentazione: mai targa o telaio. I valori sono indicativi, fa fede il libretto.
- **Il sito**: lo stesso garage dal computer, con il QR per collegare l'iPhone senza scrivere la password.
- Temi: Garage, Power, Ombra, Bosco, Carta.

### Installare l'app
- **Feather / AltStore / Sideloadly**: l'.ipa è nelle [release](https://github.com/TheBlackSide243/mygarage-ios/releases);
  per Feather c'è anche la sorgente `https://raw.githubusercontent.com/TheBlackSide243/feather-repo/main/apps.json`.
- **TestFlight**: con il link pubblico, quando c'è.

### Il server
Facoltativo: l'app funziona anche da sola, sull'iPhone. Il server serve per avere lo stesso garage su
più dispositivi, il sito e la scheda tecnica con l'IA. È un'immagine Docker
(`ghcr.io/theblackside243/mygarage-server`) senza dipendenze: vedi la
[guida](docs/self-hosting.md).

### Licenza
Tutti i diritti riservati: il codice è pubblico perché si possa leggere. Puoi usare l'app e il server per
te e per la tua famiglia; il resto è nella [licenza](LICENSE).

<a name="english"></a>
<p align="center">
  <img src="docs/readme/h-en.svg" width="100%" alt="English">
</p>

**Your garage in your pocket.** Your cars and motorbikes, services and maintenance, deadlines and what you
spend: an app for iPhone and iPad and a server for your own NAS, with a web site for the computer.
The app is in Italian.

### What it does
- **Garage**: all your vehicles with photo, plate and odometer.
- **Maintenance plan**: each vehicle starts with the typical plan for its kind and fuel; every entry is due
  by km or by time, whichever comes first, and the app works out the day you will get there.
- **Km left** to the next service, big on the vehicle's page.
- **Job history**: services, replacements and repairs, old ones too, with **photos and invoices** (PDF,
  scanned with the camera, photos).
- **Deadlines**: inspection (worked out from the registration date), road tax, insurance, tyres, with a
  reminder a few days before. *Paid* puts the expense in the spending and moves the deadline on.
- **Spending**: month by month, by kind, by vehicle, cost per km.
- **Technical sheet by AI**: the server looks the model up on Wikipedia (and SearXNG, if you run one) and
  has your [Ollama](https://ollama.com) read it. Only make, model, version, year and fuel leave the house:
  never the plate or the VIN.
- **Web site**: the same garage from the computer, with a QR code to connect the iPhone.

### Install
- **Feather / AltStore / Sideloadly**: the .ipa is in the [releases](https://github.com/TheBlackSide243/mygarage-ios/releases),
  and in the Feather source `https://raw.githubusercontent.com/TheBlackSide243/feather-repo/main/apps.json`.
- **TestFlight**: through the public link, when there is one.

### The server
Optional: the app also works on its own. The server keeps the garage the same on all your devices, gives
you the web site and the AI technical sheet. See the [guide](docs/self-hosting.md).

### License
All rights reserved: the source is public so it can be read. You may use the app and the server for
yourself and your household; see the [license](LICENSE).

<p align="center"><img src="docs/readme/footer.svg" width="100%" alt=""></p>

<p align="center">
  <sub>Le altre mie app · More of my apps: <a href="https://github.com/TheBlackSide243"><b>github.com/TheBlackSide243</b></a> · <a href="https://link.tbsgaming.win">link.tbsgaming.win</a></sub>
</p>
