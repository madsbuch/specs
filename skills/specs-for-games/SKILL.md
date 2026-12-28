---
name: specs-for-games
description: >-
  Write, review, or maintain `.spec` specifications for video games, tabletop games, and interactive fiction: experiential pillars, mechanics and tuning values, storylines, quest and progression dependency graphs, and visual or audio mood boards. Use whenever creating, updating, or auditing a game's `.spec` folder.
---

# Specs for Games

Apply the generic `.spec` format (`spec-llms.txt` and `schema/spec.schema.json`) to games without adding game-specific schema keys. Keep `.spec` strictly for **decided canon and rules**—never a brainstorming backlog, task tracker, or raw asset dump.

## 1. Outline by Game Pillars, Not Engine Directories

Organize `.spec/` around what the game is and how its systems and world behave, never around `src/ecs/`, `prefabs/`, or `shaders/`:

```text
.spec/
  index.json              # Premise, core loop, and target player experience
  mechanics/              # Movement, combat, economy, stealth, controls
  progression/            # Unlocks, pacing gates, skill trees, difficulty
  world/                  # Setting rules, factions, biomes/regions
  story/                  # Acts, quests, branching arcs
  characters/             # Playable roles, companions, bosses, behavioral rules
  visuals/                # Art direction, UI readability, biome mood boards
  audio/                  # Leitmotifs, adaptive music rules, SFX direction
  assets/                 # Concept images, animatic clips, motif/SFX audio sketches
```

Start flat (`mechanics.json`, `story.json`, `visuals.json`) on small games; split an item into a folder only when it grows distinct sub-parts.

## 2. Player-Experience Pillars (`stories`)

Use the two `stories` shapes intentionally:

- **Direct experiential intent (`{ id, text, requirements }`)** for game-feel, pacing, narrative tone, and aesthetic pillars where `"As a player, I want…"` reads awkwardly:
  ```json
  {
    "id": "EXP-combat-1",
    "text": "Combat rewards reading enemy recovery windows rather than trading hits.",
    "requirements": ["#CMB-2", "#CMB-4", "#STA-2"]
  }
  ```
- **User story (`{ id, as, want, soThat, requirements }`)** for concrete player UX, session flow, controls, and accessibility (*"As a player returning after a break, I want my active quest step summarized on the map, so that I don't lose the thread"*).

Every live story must list the live `requirements` that make it true.

## 3. Mechanics, State Dependencies & Tuning (`requirements`, `dependsOn`, `values`)

- **One rule per requirement**: State exact behavior and limits (*"Stamina pauses regeneration while sprinting or dodging and resumes after `stamina.regen-delay`"*), never vague praise (*"Movement feels responsive"*).
- **Model coupled states with `dependsOn`**:
  - If rule B only exists or triggers because of mechanic/state A (e.g. `#STA-regen` depends on `#MOV-sprint`; `#CMB-riposte` depends on `#CMB-parry`), add `"dependsOn": ["#MOV-sprint"]`.
  - Deprecating `#MOV-sprint` will then automatically flag `#STA-regen` as a broken dependency to update or deprecate.
- **Extract tuning and balance numbers into `values`**:
  - `duration` for timing windows (`jump.coyote-time`: `"110ms"`, `jump.buffer`: `"130ms"`, `stamina.regen-delay`: `"800ms"`).
  - `number` + `unit` for game quantities and music/audio metrics (`combat.riposte-damage`: `2.5`, `unit`: `"x"`, `audio.boss-tempo`: `152`, `unit`: `"bpm"`).
  - `list` for closed vocabularies (`damage.elements`: `["physical", "fire", "frost", "void"]`).
  - Reference value IDs in backticks inside requirements. When playtesting changes a value, push the previous value into `history` with what playtesting revealed as the `reason`.

## 4. Storylines, Quests & Progression Gates (`dependsOn` DAGs)

Model narrative beats, quest steps, and progression gates as regular `requirements` (or child parts) connected by `dependsOn`:

- **Linear beats**: `#ACT1-2` sets `"dependsOn": ["#ACT1-1"]`.
- **Parallel subplots & multi-lock gates**: `#ACT1-finale` sets `"dependsOn": ["#SUB-heist-3", "#SUB-betrayal-2"]`; `#WLD-sunken-vault` sets `"dependsOn": ["#ABL-diving-bell", "#QST-drain-canal"]`.
- **Keep `dependsOn` strictly acyclic (DAG)**:
  - Never wire a `dependsOn` cycle (`A -> B -> A`).
  - For repeating loops (e.g. core loop *Scout → Extract → Craft → Upgrade → Scout*), wire the forward steps `LOOP-1` → `LOOP-2` → `LOOP-3` → `LOOP-4` with `dependsOn`, and state the return to `LOOP-1` in `LOOP-4`'s `text` with `"related": ["#LOOP-1"]`.
- **Avoid hub-and-spoke clutter**: Use `dependsOn` for narrative/progression prerequisites (`#ACT2-4` depends on `#ACT1-7` and `#ABL-grapple`), and use `related` for timeless definitions a beat references (`#CHR-protagonist`, `#MOT-main-theme`) unless deprecating that definition should hard-invalidate the beat.

## 5. Mood Boards, Storyboards & Audio Direction (`"layout": "board"`, `figures`, `palette`)

- **Visual storyboards (two clean patterns)**:
  1. **Beat-driven storyboard**: Wire narrative or cutscene requirements with `dependsOn` (`#CUT1-2` `dependsOn: ["#CUT1-1"]`) and link each beat to its keyframe image or animatic clip in `figures` via `related: ["#FIG-cut1-2"]`. Spec browsers render the linked image or clip directly inside each beat card of the dependency flow.
  2. **Panel-driven storyboard**: Set `"layout": "board"` on the part and chain identified `figures` directly with `dependsOn` (`#FIG-shot-2` `dependsOn: ["#FIG-shot-1"]`), giving each panel a `src` image/clip and a `caption` describing framing, action, or audio cue.
- **Mood & biome boards**: Set `"layout": "board"` on the part so spec readers display its `figures` and `color`/`palette` values as a cohesive reference board:

```json
{
  "$schema": "https://raw.githubusercontent.com/madsbuch/specs/main/schema/spec.schema.json",
  "title": "Ashlands",
  "summary": "Wind-scoured basalt flats lit by ember fissures and low brass drones.",
  "layout": "board",
  "description": "The mid-game surface region after the foundry collapse. Silhouettes stay stark and readable against ash haze.",
  "stories": [
    {
      "id": "EXP-ash-1",
      "text": "Crossing the Ashlands feels exposed and industrial rather than medieval.",
      "requirements": ["#ASH-1", "#ASH-2"]
    }
  ],
  "requirements": [
    {
      "id": "ASH-1",
      "text": "Environment materials draw from `palette.ashlands`, reserving `#e05a2b` for active heat hazards and traversal vents.",
      "dependsOn": ["story/act-1#ACT1-foundry-collapse"],
      "related": ["#FIG-ash-vista"]
    },
    {
      "id": "ASH-2",
      "text": "Exploration ambience layers wind grit with the low brass motif in `#FIG-ash-drone` at `ashlands.idle-tempo`.",
      "related": ["#FIG-ash-drone"]
    }
  ],
  "values": [
    {
      "id": "palette.ashlands",
      "type": "palette",
      "value": ["#181619", "#3a3335", "#7a6a63", "#e05a2b", "#f2cfa0"],
      "description": "Basalt shadow, ash midtone, rust dust, hazard ember, fissure glare."
    },
    {
      "id": "ashlands.idle-tempo",
      "type": "number",
      "value": 64,
      "unit": "bpm"
    }
  ],
  "figures": [
    {
      "id": "FIG-ash-vista",
      "src": "assets/ashlands-keyframe.webp",
      "alt": "Slagged iron aqueducts rising out of black basalt flats with orange vents",
      "caption": "Take silhouette scale and rim-lit haze; ignore foreground foliage."
    },
    {
      "id": "FIG-ash-drone",
      "src": "assets/ashlands-brass-sketch.ogg",
      "alt": "Slow bowed metal and contrabass trombone pedal on D",
      "caption": "Timbre and swell envelope for open-field exploration."
    }
  ]
}
```

- **State what each reference is for** in `caption` (composition, timbre, lighting, silhouette—and what to ignore).
- **Deprecate rejected directions instead of deleting**: When an art or audio direction is cut, keep the asset file and add `deprecation` (`reason` + optional `replacedBy`) on the figure or palette so future passes don't revive a rejected look or sound.

## 6. Citations & Verification

- **Cite requirement IDs in text sources**: Add standalone `Spec:` comment lines in gameplay code (`// Spec: CMB-4`), shaders (`// Spec: ASH-1`), balance/data files (`# Spec: STA-2`), and dialogue/quest scripts (`// Spec: ACT1-2` in Ink, Yarn, or Lua).
- **Verify appropriately by medium**: Write automated tests with `Spec:` citations for deterministic mechanics, math, state machines, and tuning constants matching `values`. Check narrative scripts, level layouts, visuals, and audio directly against their spec requirements without inventing artificial unit tests.
- **Reconcile on cuts**: Whenever a mechanic, item, character, or early plot setup changes or is deprecated, trace every incoming `dependsOn` and `related` link across `story/`, `progression/`, `mechanics/`, `visuals/`, and `audio/` before finishing.
