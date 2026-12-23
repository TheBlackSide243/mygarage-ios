# Il tuo server MyGarage · Your own MyGarage server

[Italiano](#italiano) · [English](#english)

## Italiano

L'app sull'iPhone funziona anche da sola. Il server serve per avere **lo stesso garage su più
dispositivi**, per vederlo dal **computer** con il sito e per la **scheda tecnica cercata dall'IA**.
Ogni server ha un account e quindi un garage.

### Cosa serve
- Un computer sempre acceso con **Docker**: NAS (TrueNAS, Synology, Unraid, QNAP), Raspberry Pi, mini PC,
  VPS. L'immagine va su Intel/AMD e su ARM.
- Circa 100 MB di RAM, più lo spazio per foto e fatture.
- Facoltativo: [Ollama](https://ollama.com) con un modello che scrive bene in italiano (per esempio
  qwen3 o gemma3), per la scheda tecnica. Facoltativo anche [SearXNG](https://docs.searxng.org), per
  cercare oltre Wikipedia.

### 1. Avviarlo
Con **Docker Compose**: scarica [`server/deploy/docker-compose.yml`](../server/deploy/docker-compose.yml)
in una cartella vuota e, in quella cartella:

```sh
docker compose up -d
```

Oppure con un solo comando:

```sh
docker run -d --name mygarage --restart unless-stopped -p 30350:8080 -v "$PWD/mygarage-data:/data" ghcr.io/theblackside243/mygarage-server:latest
```

**TrueNAS**: Apps → Discover → Custom App → *Install via YAML*, con
[`server/deploy/truenas-app.yaml`](../server/deploy/truenas-app.yaml). Prima crea il dataset per i dati
e scrivi il suo percorso nel file. L'indirizzo sarà `http://<NAS>:30350`.

Variabili facoltative:

| Variabile | A cosa serve |
| --- | --- |
| `OLLAMA_URL` | Indirizzo di Ollama, per esempio `http://192.168.1.10:11434` (si può scegliere anche dal sito, in Impostazioni) |
| `SEARXNG_URL` | Indirizzo di un tuo SearXNG con il formato JSON acceso (si può scegliere anche dal sito) |
| `SETUP_CODE` | Il codice per creare il primo account da internet (senza, il server ne scrive uno nel log) |
| `TZ` | Fuso orario, per esempio `Europe/Rome` |

### 2. Creare l'account
Apri `http://<indirizzo del server>:30350` e scegli **nome utente** e **password** (almeno 10
caratteri). Lo puoi fare anche dall'app: **Usa un server** al primo avvio, oppure Impostazioni → Server.

Finché non c'è un account, chiunque potrebbe sceglierlo: per questo il primo account si crea **dalla rete
di casa**, oppure **da internet** solo con il **codice di installazione** che il server scrive nel suo log
(`docker logs mygarage`).

### 3. Collegare gli altri dispositivi
- **iPhone/iPad**: Impostazioni → Server → *Collega al server*, con indirizzo, nome utente e password.
- **Senza scrivere la password**: dal sito, Impostazioni → *Collega un dispositivo*: il codice vale
  10 minuti, una volta sola, e c'è il QR che l'app (o la fotocamera dell'iPhone) sa leggere.

### 4. L'IA
Sul sito, Impostazioni → *Intelligenza artificiale*: scrivi l'indirizzo di Ollama (e, se vuoi, quello di
SearXNG), premi *Prova*, scegli un modello e *Salva*. Poi nella pagina di un veicolo, *Scheda tecnica* → **Cerca con l'IA**. La
risposta può metterci qualche minuto: più il modello è grande, meno sbaglia.

### 5. Usarlo fuori casa (HTTPS)
In casa basta `http://`. Da fuori serve **HTTPS**: un proxy come Nginx Proxy Manager o Caddy, o un
tunnel Cloudflare, che porta il tuo dominio a `http://<server>:30350`. Non aprire la porta del server
direttamente su internet.

La ricerca con l'IA può durare qualche minuto: mentre il modello scrive il server tiene viva la
risposta, così funziona anche dietro i proxy che chiudono le richieste rimaste in silenzio
(Cloudflare lo fa dopo 100 secondi).

### 6. Backup
Tutto è nella cartella dei dati (`/data` nel container): `garage.json`, la cartella `files` con foto e
fatture, e `auth.json` con l'account. Basta copiarla, a server fermo o anche acceso.

### Aggiornare
`docker compose pull && docker compose up -d`, oppure su TrueNAS l'app → *Update* / *Pull image*.

## English

The iPhone app works on its own. The server keeps **the same garage on all your devices**, gives you the
**web site** for the computer and the **AI technical sheet**. One server, one account, one garage.

1. **Start it** with [`server/deploy/docker-compose.yml`](../server/deploy/docker-compose.yml)
   (`docker compose up -d`), with `docker run -d --name mygarage -p 30350:8080 -v "$PWD/mygarage-data:/data"
   ghcr.io/theblackside243/mygarage-server:latest`, or on TrueNAS as a Custom App with
   [`server/deploy/truenas-app.yaml`](../server/deploy/truenas-app.yaml).
   Optional variables: `OLLAMA_URL`, `SEARXNG_URL`, `SETUP_CODE`, `TZ`.
2. **Create the account** at `http://<server>:30350` (or from the app). From the home network no code is
   needed; from the internet, use the setup code the server prints in its log.
3. **Connect other devices** with user name and password, or with a one-time code and QR from the site
   (Impostazioni → Collega un dispositivo).
4. **AI**: on the site, Impostazioni → Intelligenza artificiale, choose an Ollama model; then
   *Cerca con l'IA* on a vehicle's technical sheet.
5. **From outside the house** put a reverse proxy with HTTPS (or a Cloudflare tunnel) in front of it.
   The AI search can take minutes: the server keeps its answer alive while the model writes, so it
   also works behind proxies that drop silent requests (Cloudflare does after 100 seconds).
6. **Back up** the data folder: `garage.json`, `files/` and `auth.json`.
