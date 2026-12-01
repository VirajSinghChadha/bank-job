# BANK JOB — first-person co-op heist (static site, GitHub Pages ready)

Drill the vault, bag the cash, load **$40,000** into the getaway van. Guards spot you, shooting or drilling triggers the
alarm (GTA-style wanted stars), and police arrive in waves (SWAT later). 1–4 players, or solo.

## Controls
Desktop: WASD move · Shift sprint · move cursor to screen edges to turn (Q toggles mouse-lock look) · click shoot · **E** use (hold) · R reload · 1/2/3 or wheel = pistol/SMG/shotgun.
Revive downed teammates by holding E on them.
Phone/tablet: left thumb = move, drag right side = look, FIRE / E / R / GUN / RUN buttons.

## Host on GitHub Pages
1. Push this folder to a repo (index.html at the root).
2. Settings → Pages → Deploy from branch → `main` / root.
3. Open `https://<you>.github.io/<repo>/` → "Host a crew" gives a room code + invite link.

No build step. Locally: `python3 -m http.server` in this folder. Bundled libs: three.js r147, PeerJS 1.5.4.

## How multiplayer stays smooth
- Peer-to-peer WebRTC; the public PeerJS broker is only used for the handshake.
- Host simulates NPCs/damage; your own movement and shots are instant (client-side prediction).
- 20 Hz snapshots over an unreliable channel, interpolated 100 ms behind; events over a separate reliable channel.
- Lag-compensated hits: the host rewinds NPCs to what the shooter saw.
- Host sim runs from a Web Worker timer so it keeps going with the tab in the background.

## Realistic deaths
Shots carry real height: aim at the head, torso or legs (and shots over a head miss). Hit zone sets damage and reaction —
staggers, limping, arm hits ruin aim. Kills become 12-joint verlet ragdolls that collapse and are shoved along the bullet
path, with arcing blood droplets, exit-wound floor streaks, growing/smearing pools and death twitching. Bodies persist.

## Limits
- Needs WebRTC. Strict corporate/symmetric NATs may need a TURN server (add to `iceServers` in `new Peer(...)`).
- Multiplayer netcode could not be tested peer-to-peer in my sandbox browser (it can't establish WebRTC); test with two real browsers.
- Characters/props are procedural low-poly (no external art assets).
