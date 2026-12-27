# Bones: Level 29 Dominoes

A mobile-first 2–4 player double-six dominoes game by Level 29 Entertainment.

## Development

Requires Node.js 24 or later.

```sh
npm install
npm run dev
npm test
npm run build
npm run preview
```

The production bundle is written to `dist/`.

## Game

- **All Fives:** score whenever the open ends total a positive multiple of five. The first double becomes a four-way spinner after both of its main sides are covered. End-of-round pips round to the nearest five.
- **Cutthroat:** every player competes independently. The round winner receives the exact pips remaining in opponents' hands. Choose Draw or Block.
- Two or three players draw from the boneyard in Draw mode. Four-player games and Block mode pass when a player cannot move.
- A locked board is won by the lowest remaining pip count. Tied lowest hands receive no round bonus.
- Default matches are a three-minute Blitz or first to 100 points. The timer can be disabled and the target changed to 150.
- Ten selectable character portraits are available. Daily leaderboard results are stored locally alongside seeded daily challengers.

## Private rooms

Choose **Play with Friends → Create private table** to create an online table. Share the five-character room code or the invitation `https://level29ent.github.io/bones-level29-dominoes/?room=CODE`. Friends open the invitation on their own devices, choose a name and portrait, and join.

The host can start at any time with **Start Match (Fill Empty Seats with Bots)**. Every empty seat is filled with a named Level 29 AI bot. **Quick Play vs Bots** works offline.

Online tables run on a Cloudflare Worker with one SQLite-backed Durable Object per room at `wss://bones-multiplayer.l3v3l29.workers.dev/v1/ws`. The server validates moves and sends each player only their own hand. If a player disconnects, a bot takes over after four seconds; the player can reconnect using the same browser and room code. If the host disconnects, hosting passes to another connected player.

### Deploying the multiplayer server

```sh
npm run build:worker
npx wrangler deploy --config worker/wrangler.jsonc
```

The worker is named `bones-multiplayer`. No API tokens are stored in this repository.

Other Level 29 tabletop games can use the same service as a generic relay:
- Create a room with `POST /v1/rooms` and JSON `{"game":"spades","name":"Host","capacity":4}`. The response contains the room code and the host's private token.
- Connect to `/v1/ws?game=spades&room=CODE` and send `{"type":"hello","token":"..."}`, or omit the token and send a name to join.
- Send `{"type":"relay","to":"optional-player-id","data":{...}}` to forward a message. The server adds the authenticated sender.
- The host can send `{"type":"state","state":{...}}` to store and broadcast shared public state. Use directed relay messages for private hands.
- The server sends `presence` updates when players join, disconnect, or leave.

### Browser verification

With Playwright installed, run the two-context test against the live relay:

```sh
npm run build
npm run preview
PLAYWRIGHT_MODULE=/path/to/playwright node scripts/e2e-multiplayer.mjs http://127.0.0.1:4350/
```

Pass the live GitHub Pages URL to test the published game.

## Capacitor

`capacitor.config.json` defines app ID `com.level29ent.bones`.

```sh
npm run build
npx cap add android
npx cap add ios
npm run cap:sync
```

iOS builds require macOS and Xcode. The source app icon is `assets/app-icon-1024.png`; regenerate icons with `python3 scripts/generate-icons.py` (Pillow and NumPy). Apply the custom icon to native launcher assets before submitting a store build.

## Privacy

No advertising or tracking SDKs. See `privacy.html` and `support.html`.

Level 29 Entertainment · Houston, TX · admin@level29ent.com · https://level29ent.com
