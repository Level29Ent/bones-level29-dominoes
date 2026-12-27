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

Create a private table and share the four-letter code or `?room=XXXX` invitation. The included BroadcastChannel transport synchronizes tabs in the same browser profile. It does not connect separate devices.

To support cross-device multiplayer, implement `RoomTransport` from `src/net/transport.ts` and pass a factory as `transportFactory` to `RoomController`. The host is authoritative; guest snapshots hide opponents' hands and the boneyard.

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
