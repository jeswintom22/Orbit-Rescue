# Orbit Rescue

Start on Earth and unlock five more planets as you defend them through endless waves of asteroids. A small push can turn an impact into a near miss. A well-aimed collision can save two asteroids with one shot.

[Play the published version](https://orbit-rescue.vercel.app) · [Source](https://github.com/jeswintom22/Orbit-Rescue) · [Licensing and commercial enquiries](#license-and-commercial-use)

![Orbit Rescue title screen](screenshot.png)

## Play

Open `index.html` in a modern browser. For a local web server, run `python -m http.server 4173 --bind 127.0.0.1` from this directory and visit [localhost](http://127.0.0.1:4173/).

- Choose **How to play → Practice shot** to try a collision with no time pressure. Drag from the marked asteroid toward the other one until the preview says **Both safe**, then release. Practice doesn't affect scores.
- Choose **Start game** to begin. When the red threats clear, recover 32 fuel and face the next wave after a short break. Waves grow to seven new asteroids. At wave boundaries, older non-threatening rocks are retired as needed to keep the active field at 16 rocks.
- After waves **10, 20, 30** and every ten thereafter, a **Titan** and two smaller asteroids attack. Deflect or destroy the Titan and clear the remaining threats for **50 extra points**. A Titan impact costs 42–50 hull before armor and forfeits the bonus. Each of the first five Titans is bigger and faster than the last. Boss encounters do not advance the wave counter or trigger a second resupply.
- Hold an asteroid to slow time. Drag in the direction you want to push, then release. A full push costs 25 of your 100 fuel. Small nudges early in an orbit can save fuel.
- A red dotted arc warns of an impact if nothing interferes. Amber means a close pass. Green means safe within the forecast. While aiming, cyan dots show the initial path and gold dots show the first asteroid you hit. The forecast simulates the current rocks and their subsequent collisions. New waves can change the outcome.
- Press **Esc** to cancel a drag. Press **P**, press **Esc** when idle, or tap pause to pause and resume. Switching tabs pauses the game.
- The run ends when the hull reaches zero or you choose **Pause → End run**. Both routes bank the points earned in that run. Practice is unscored.

## Unlock planets

Choose **Planets** on the title screen or the progress panel after a run to see how close you are to the next planet. Select an unlocked planet to defend it in future runs. Each has its own rotating pixel art. Gravity, impact radius, deflections and upgrade effects stay the same.

| Planet | Lifetime points |
| --- | ---: |
| Earth | 0 |
| Mars | 100 |
| Venus | 250 |
| Jupiter | 500 |
| Saturn | 850 |
| Neptune | 1,300 |

Unlocks happen automatically when a run ends. Your lifetime total counts every point you bank, including points you later spend. Older saves recover this total from your unspent balance plus the original cost of each upgrade level you own. Each unlocked planet also gives the orbiting satellite a matching visual skin.

## Points and upgrades

Earn 10 points per wave cleared, 5 per threat you turn into a miss, 10 extra when a player-driven collision deflects a threat, and 8 per asteroid destroyed by your defenses. Each rock pays each reward at most once. Spending points leaves the high score intact. Choose **Best score** to see your top five runs.

Open **Shop** on the title screen or after a run. Purchases equip automatically. Points and upgrades are saved on this device in the current browser for this site. Clearing site data resets them.

| Upgrade | Effect | Level costs |
| --- | --- | --- |
| Arc cannon | Press **1** or tap **Arc** to push the nearest threat sideways | 25 / 55 / 100 |
| Shockwave | Press **2** or tap **Pulse** to push all threats outward | 45 / 90 / 150 |
| Fuel scoop | Recover 8 extra fuel per level after each wave | 20 / 45 / 80 |
| Hull armor | Reduce impact damage by 10% per level | 30 / 60 / 110 |
| Orbit turret | Fires five-round bursts, chipping rocks and nudging them sideways | 35 / 75 / 125 |
| Missile bay | Launches two seeking missiles per salvo | 50 / 105 / 175 |

The cannon and shockwave each start with one charge per purchased level and regain one charge every three cleared waves, up to their capacity. Manual weapon shots cost no fuel. They change velocity, so gravity and asteroid collisions continue to affect the result.

Each turret or missile bay starts on one of six orbital pads. Set your starting positions in **Shop → Layout**. During play, drag a defense between the dashed rings and release when its outline turns green. Each defense can move once per run. A red outline or a canceled drag leaves the move available. The next run restores your saved layout.

Placement locks a defense into a circular orbit for the run. Inner orbits are faster. The planet blocks shots, so watch for gaps in coverage while your weapons reload. Shots break off when you grab the target or it leaves the red threat state.

The amber bar shows remaining asteroid strength. Ordinary rocks take 12–16 damage to destroy and Titans take 64–80. Each turret round deals 1 damage, each missile deals 3, and both weapons can chip away at the same rock. Use manual nudges and bank shots to save the planet when a volley falls short.

## Satellite skins

Open **Shop → Skins** from the title screen or the run report. Planet match is free and follows your planet. Ember (40 points), Manta (65), Orchid (90), Wasp (120) and Aurora (160) work on every planet. Buying a skin equips it immediately. You can switch between owned skins for free. Purchases and your equipped skin are saved in this browser.

## Deploy on Vercel

This is a static site. All art, sound generation, code and fonts run locally in the browser. There are no dependencies to install, server functions, databases, environment variables or API keys.

1. Import the repository into Vercel or use the existing linked project.
2. Use the repository root, select **Other** as the framework preset, leave the build command empty and serve the root (`.`) as the output directory.
3. Deploy. Check that the title art loads and the practice shot works on the deployment URL.

Vercel documents [static HTML deployments](https://vercel.com/docs/builds/configure-a-build) and [Hobby plan limits](https://vercel.com/docs/plans/hobby). The free Hobby plan is for [personal or non-commercial use](https://vercel.com/legal/terms).

## Development

- `physics.js` contains the fixed 120 Hz gravity integration, asteroid contacts, fuel limits and trajectory prediction.
- `game.js` handles waves, impacts, deflections and score storage. The original `orbitRescueScores` and `orbitRescueBest` keys are retained.
- `progression.js` handles points, upgrades, weapons and resupply. Progress is stored under `orbitRescueProgress`.
- `title.js` animates the selected planet, orbiting satellite, stars and meteors on the title screen. It pauses during gameplay and when the tab is hidden. The system reduced-motion preference keeps the title scene still.
- `renderer.js` draws the starfield, rotating planets, asteroids, satellite and flight paths on a pixel framebuffer.
- `ui.js` handles menus, mouse and touch targeting, the frame loop and practice. `audio.js` synthesizes sound with Web Audio.

Run the simulation checks with `node --test` on Node.js 20 or newer. Node is only needed for tests.

## License and commercial use

Orbit Rescue is free to play. Individuals can also study the code, make their own versions, and host or share them for noncommercial purposes. The same permission covers noncommercial activities such as a nonprofit school's coding class. If you share a copy, include its license and credits and identify any changes you made. See the [full license](LICENSE).

**For businesses and commercial projects**, request a paid license before using the game, even if players will have free access. This includes an ad-supported games portal, a company promotion, an internal company deployment, or a version made for a paying client. Copyright in the original game stays with **jeswintom22**.

To discuss pricing, open a [commercial licensing enquiry on GitHub](https://github.com/jeswintom22/Orbit-Rescue/issues/new?title=Commercial%20license%20enquiry). Briefly describe where the game will run and how you plan to use it. Keep private business details out of the public issue. The owner and buyer agree on scope and price in writing before commercial use begins.

The bundled Press Start 2P typeface has its own copyright notice and terms under the [SIL Open Font License 1.1](assets/OFL.txt).
