import { useEffect, useRef, useState } from "react";
import { sfx, unlockAudio } from "./lib/sfx";
import queenSpriteUrl from "./assets/queen_idle.png";
import knightIdleUrl from "./assets/knight_idle.png";
import knightWalkUrl from "./assets/knight_walk.png";
import knightAttackUrl from "./assets/knight_attack.png";
import knightJumpUrl from "./assets/knight_jump.png";
import knightRollUrl from "./assets/knight_roll.png";
import knightBowUrl from "./assets/knight_bow.png";

/* =========================================================
 * QUEEN OF ECHOES
 * You play as the gigantic armored vampire queen.
 * The knight is an AI bot that LEARNS from your habits and
 * UPGRADES across 10 levels.
 * Pure HTML/CSS/JS canvas implementation in a React shell.
 * =======================================================*/

const W = 960;
const H = 540;
const GROUND_Y = 460;
const GRAVITY = 0.9;

type AttackKind = "swing" | "thrust" | "slam";

type Particle = {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number;
  color: string; size: number; gravity: number;
};

type FloatingText = {
  x: number; y: number; vy: number; life: number; text: string; color: string;
};

type Shockwave = {
  x: number; y: number; r: number; maxR: number;
  damage: number; hit: boolean; color: string;
};

type SwordArc = {
  x: number; y: number; dir: 1 | -1;
  reach: number; arc: number; life: number; maxLife: number;
  damage: number; hit: boolean;
};

type Knight = {
  x: number; y: number; vx: number; vy: number;
  w: number; h: number;
  hp: number; maxHp: number;
  facing: 1 | -1;
  onGround: boolean;
  // Behaviour
  state: "idle" | "approach" | "attack" | "retreat" | "dodge" | "shoot" | "cast";
  stateTimer: number;
  attackCd: number;
  dodgeCd: number;
  shootCd: number;
  castCd: number;
  invuln: number;
  hitFlash: number;
  magicFlash: number;
  // Adaptive learned tolerances - reduce dmg from over-used attacks
  resist: { swing: number; thrust: number; slam: number };
  // Level-driven upgrades
  level: number;
  speed: number;
  damage: number;
  dodgeChance: number; // 0..1
  hasJump: boolean;
  hasBow: boolean;
  hasMagic: boolean;
  jumpsLeft: number;
  // Predictions (learned)
  preferredDodgeDir: -1 | 1;
};

type Arrow = {
  x: number; y: number; vx: number; vy: number;
  life: number; damage: number;
  poison: boolean; // poison arrows tick DoT after 3s
};

type Fireball = {
  x: number; y: number; vx: number; vy: number;
  life: number; damage: number; r: number;
};

type Poison = { remaining: number; tickAt: number; damage: number; };

type GameState = "menu" | "intro" | "playing" | "levelClear" | "victory" | "defeat";

type Dialogue = { queen: string; knight: string };

// Each death: queen begins arrogant, slowly becomes humble.
// The knight grows from grief to grim resolve.
const DEATH_DIALOGUES: Dialogue[] = [
  { queen: "Pathetic. A child playing with a sword.",          knight: "I will not yield, monster." },
  { queen: "Crawled back already? You bore me.",                knight: "Every fall sharpens my blade." },
  { queen: "Persistent little gnat...",                          knight: "I am learning your every move." },
  { queen: "Hmm. There is iron in you after all.",               knight: "I will end your reign, Queen." },
  { queen: "Why will you not stay dead?",                        knight: "Because you cannot break me." },
  { queen: "I... begin to feel your fire.",                      knight: "Then face me without your throne." },
  { queen: "Forgive my arrogance, knight.",                      knight: "Forgiveness is for the dead." },
  { queen: "You are no mere mortal anymore.",                    knight: "I am the answer to a tyrant." },
  { queen: "I am... afraid of you.",                             knight: "Now you know how my people felt." },
  { queen: "Strike true. End this echo.",                        knight: "For all who fell before me." },
];

// Spoken when the QUEEN kills the knight at the end of a level.
// Same arc: queen begins arrogant, ends solemn. Knight is the *next* one
// stepping forward to take the fallen knight's place.
const LEVEL_CLEAR_DIALOGUES: Dialogue[] = [
  { queen: "One down. Nine more toys to break.",      knight: "He was my brother. I am next." }, // after L1
  { queen: "Are they sending children now?",           knight: "I was not ready. I will be." }, // after L2
  { queen: "Your blood is so warm on the stones.",     knight: "We are many. You are one." },   // after L3
  { queen: "Your armor cracks like an eggshell.",      knight: "Each crack lets in more light." }, // after L4
  { queen: "Stop. You smell of fear, knight.",         knight: "Fear is a friend in this hall." },  // after L5
  { queen: "...Why do you keep coming?",               knight: "Because she did. Because he did." }, // after L6
  { queen: "Your magic was... beautiful.",             knight: "Save your kindness for the dead." }, // after L7
  { queen: "I begin to mourn each of you.",            knight: "Save your tears for yourself." },    // after L8
  { queen: "Forgive me. I do not wish this anymore.",  knight: "Then lay down your crown." },        // after L9
];

// Final words when the queen finally falls — used in the ending screen.
const ENDING_DIALOGUE: Dialogue = {
  queen: "So this is silence... it is not so cruel.",
  knight: "Sleep, Queen. The echoes are quiet now.",
};

type AdaptStats = {
  totalSwing: number;
  totalThrust: number;
  totalSlam: number;
  hitsLanded: number;
  attemptsByAttack: { swing: number; thrust: number; slam: number };
  hitsByAttack: { swing: number; thrust: number; slam: number };
};

const CFG = {
  queen: {
    maxHp: 500,
    speed: 3.4,
    flySpeed: 2.6,
    jumpV: 16,
    w: 110,
    h: 200,
    swingDmg: 22,
    thrustDmg: 36,
    slamDmg: 60,
    swingCd: 28,
    thrustCd: 60,
    slamCd: 110,
  },
  knight: {
    w: 44,
    h: 80,
    jumpV: 14,
    // Sword damage = 5% of queen max HP
    swordDmgPct: 0.05,
    // Poison: 5% direct, then 15% DoT after 3s (180 frames @ 60fps)
    poisonDirectPct: 0.05,
    poisonDotPct: 0.15,
    poisonDelay: 180,
    // Fireball
    fireballDmgPct: 0.12,
  },
};

// ---------- helpers ----------
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const dist = (ax: number, ay: number, bx: number, by: number) =>
  Math.hypot(ax - bx, ay - by);

function makeKnight(level: number, learned: AdaptStats): Knight {
  // ---- HP progression: easier early, gradually tougher ----
  // L1: very gentle. Each level adds a smooth increment.
  // L10: still the climactic boss.
  const QHP = CFG.queen.maxHp;
  // Smooth curve: ~70 at L1, ~100 at L3, ~165 at L6, ~265 at L9, big jump at L10.
  let maxHp: number;
  if (level <= 9) {
    // Quadratic ramp keeps early levels light and late levels meaty.
    maxHp = 60 + (level - 1) * 12 + Math.pow(level - 1, 2) * 2.2;
  } else {
    maxHp = QHP * 1.4; // L10 boss = 1.4x queen HP (was 1.5x)
  }

  // Slower early speed, gradual ramp.
  const speed = 1.6 + level * 0.22;

  // Sword damage: noticeably softer in early levels, climbs steadily.
  // ~3.5% of queen HP at L1 → ~7% at L10.
  const dmgPct = 0.035 + (level - 1) * 0.0038;
  const damage = QHP * dmgPct;

  // Resistances grow as the queen leans on one attack — but with a softer ceiling
  // and a generous "free" allowance so early fights don't feel punishing.
  const total =
    learned.attemptsByAttack.swing +
    learned.attemptsByAttack.thrust +
    learned.attemptsByAttack.slam +
    1;
  const resistCeiling = clamp(0.25 + level * 0.035, 0.25, 0.55);
  const resist = {
    swing: clamp(learned.attemptsByAttack.swing / total - 0.3, 0, resistCeiling),
    thrust: clamp(learned.attemptsByAttack.thrust / total - 0.3, 0, resistCeiling),
    slam: clamp(learned.attemptsByAttack.slam / total - 0.3, 0, resistCeiling),
  };

  const preferredDodgeDir: -1 | 1 = Math.random() < 0.5 ? -1 : 1;

  // Cooldowns: longer pauses early, tighter later → fight feels chill at first.
  const attackCd = Math.max(30, 80 - level * 4);
  const shootCd = Math.max(70, 160 - level * 8);
  const castCd = Math.max(160, 280 - level * 10);

  return {
    x: 800,
    y: GROUND_Y - CFG.knight.h,
    vx: 0,
    vy: 0,
    w: CFG.knight.w,
    h: CFG.knight.h,
    hp: maxHp,
    maxHp,
    facing: -1,
    onGround: true,
    state: "approach",
    stateTimer: 0,
    attackCd,
    dodgeCd: 0,
    shootCd,
    castCd,
    invuln: 0,
    hitFlash: 0,
    magicFlash: 0,
    resist,
    level,
    speed,
    damage,
    // Push abilities one level later than before so early fights are simpler.
    dodgeChance: level >= 5 ? Math.min(0.28, 0.12 + (level - 5) * 0.04) : 0,
    hasJump: level >= 5,
    hasBow: level >= 5,
    hasMagic: level >= 8,
    jumpsLeft: 1,
    preferredDodgeDir,
  };
}

function emptyAdapt(): AdaptStats {
  return {
    totalSwing: 0,
    totalThrust: 0,
    totalSlam: 0,
    hitsLanded: 0,
    attemptsByAttack: { swing: 0, thrust: 0, slam: 0 },
    hitsByAttack: { swing: 0, thrust: 0, slam: 0 },
  };
}

export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [uiState, setUiState] = useState<GameState>("menu");
  const [uiLevel, setUiLevel] = useState(1);
  const [uiQueenHp, setUiQueenHp] = useState(CFG.queen.maxHp);
  const [uiKnightHp, setUiKnightHp] = useState(0);
  const [uiKnightMax, setUiKnightMax] = useState(0);
  const [uiLearned, setUiLearned] = useState<AdaptStats>(emptyAdapt());
  const [, setDialogueTick] = useState(0);

  // refs for the live game loop (avoid React re-render churn)
  const stateRef = useRef<GameState>("menu");
  const levelRef = useRef(1);
  const learnedRef = useRef<AdaptStats>(emptyAdapt());
  const queenRef = useRef({
    x: 200, y: GROUND_Y - CFG.queen.h, vx: 0, vy: 0,
    w: CFG.queen.w, h: CFG.queen.h,
    hp: CFG.queen.maxHp, maxHp: CFG.queen.maxHp,
    facing: 1 as 1 | -1,
    onGround: true,
    swingCd: 0, thrustCd: 0, slamCd: 0,
    flying: false, flyTimer: 0,
    invuln: 0, hitFlash: 0,
    dashing: 0, // frames left of dash thrust
    floatPhase: 0,
    walkPhase: 0,        // animation cycle while moving on the ground
    swingAnim: 0,        // frames since swing start (for sprite swing animation)
    slamAnim: 0,         // frames since slam (for impact squash)
    deathFlash: 0,       // brief red veil right after queen dies
  });
  const deathsRef = useRef(0);
  const dialogueRef = useRef<{ queen: string; knight: string; life: number; maxLife: number } | null>(null);
  const respawnLockRef = useRef(0); // frames of "respawn invulnerability"
  const advanceLevelAtRef = useRef<number | null>(null); // tickRef.current at which to start the next level
  const knightDeadRef = useRef(false); // suppress further hit logic between knight death and next level
  const queenDeathAtRef = useRef<number | null>(null); // tickRef.current at which to show ending overlay
  const queenDeadRef = useRef(false); // queen has died — playing out ending sequence
  const knightRef = useRef<Knight>(makeKnight(1, emptyAdapt()));
  const particlesRef = useRef<Particle[]>([]);
  const textsRef = useRef<FloatingText[]>([]);
  const shockwavesRef = useRef<Shockwave[]>([]);
  const swordArcsRef = useRef<SwordArc[]>([]);
  const arrowsRef = useRef<Arrow[]>([]);
  const shakeRef = useRef(0);
  const keysRef = useRef<Record<string, boolean>>({});
  const tickRef = useRef(0);
  const queenImgRef = useRef<HTMLImageElement | null>(null);
  const queenImgReadyRef = useRef(false);
  type KnightSpriteKey = "idle" | "walk" | "attack" | "jump" | "roll" | "bow";
  const knightSpritesRef = useRef<Record<KnightSpriteKey, HTMLImageElement | null>>({
    idle: null, walk: null, attack: null, jump: null, roll: null, bow: null,
  });
  const knightSpritesReadyRef = useRef(false);
  const fireballsRef = useRef<Fireball[]>([]);
  const poisonRef = useRef<Poison[]>([]);

  // Load sprites once
  useEffect(() => {
    const q = new Image();
    q.src = queenSpriteUrl;
    q.onload = () => { queenImgRef.current = q; queenImgReadyRef.current = true; };

    const knightUrls: Record<KnightSpriteKey, string> = {
      idle: knightIdleUrl,
      walk: knightWalkUrl,
      attack: knightAttackUrl,
      jump: knightJumpUrl,
      roll: knightRollUrl,
      bow: knightBowUrl,
    };
    let loaded = 0;
    const total = Object.keys(knightUrls).length;
    (Object.keys(knightUrls) as KnightSpriteKey[]).forEach((key) => {
      const img = new Image();
      img.src = knightUrls[key];
      img.onload = () => {
        knightSpritesRef.current[key] = img;
        loaded++;
        if (loaded === total) knightSpritesReadyRef.current = true;
      };
    });
  }, []);

  // ---------- keyboard ----------
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = true;
      if (["arrowleft", "arrowright", "arrowup", " ", "w", "a", "d"].includes(e.key.toLowerCase())) {
        e.preventDefault();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, []);

  // ---------- screen shake helper ----------
  const shake = (n: number) => {
    shakeRef.current = Math.max(shakeRef.current, n);
  };

  // ---------- spawn helpers ----------
  const burst = (x: number, y: number, color: string, n = 14, power = 6) => {
    for (let i = 0; i < n; i++) {
      particlesRef.current.push({
        x, y,
        vx: rand(-power, power),
        vy: rand(-power, power),
        life: rand(20, 40), maxLife: 40,
        color, size: rand(2, 5), gravity: 0.2,
      });
    }
  };

  const floatText = (x: number, y: number, text: string, color: string) => {
    textsRef.current.push({ x, y, vy: -1.4, life: 60, text, color });
  };

  // ---------- attacks (queen) ----------
  const queenSwing = () => {
    const q = queenRef.current;
    if (q.swingCd > 0) return;
    q.swingCd = CFG.queen.swingCd;
    q.swingAnim = 18;
    sfx.swing();
    swordArcsRef.current.push({
      x: q.x + q.w / 2 + q.facing * 40,
      y: q.y + 70,
      dir: q.facing,
      reach: 130,
      arc: 0,
      life: 14, maxLife: 14,
      damage: CFG.queen.swingDmg,
      hit: false,
    });
    learnedRef.current.attemptsByAttack.swing++;
    learnedRef.current.totalSwing++;
    setUiLearned({ ...learnedRef.current });
    burst(q.x + q.w / 2 + q.facing * 50, q.y + 70, "rgba(180, 110, 255, 0.9)", 8, 3);
    shake(4);
  };

  const queenThrust = () => {
    const q = queenRef.current;
    if (q.thrustCd > 0) return;
    q.thrustCd = CFG.queen.thrustCd;
    q.dashing = 16;
    q.vx = q.facing * 18;
    sfx.thrust();
    learnedRef.current.attemptsByAttack.thrust++;
    learnedRef.current.totalThrust++;
    setUiLearned({ ...learnedRef.current });
    shake(5);
  };

  const queenSlam = () => {
    const q = queenRef.current;
    if (q.slamCd > 0 || !q.onGround) return;
    q.slamCd = CFG.queen.slamCd;
    q.slamAnim = 28;
    sfx.slam();
    const cx = q.x + q.w / 2;
    shockwavesRef.current.push({
      x: cx, y: GROUND_Y, r: 20, maxR: 260,
      damage: CFG.queen.slamDmg, hit: false,
      color: "rgba(255, 200, 90, 0.9)",
    });
    shockwavesRef.current.push({
      x: cx, y: GROUND_Y, r: 10, maxR: 220,
      damage: 0, hit: true,
      color: "rgba(180, 110, 255, 0.5)",
    });
    burst(cx, GROUND_Y, "rgba(255, 220, 120, 0.95)", 30, 9);
    burst(cx, GROUND_Y, "rgba(180, 110, 255, 0.9)", 22, 7);
    learnedRef.current.attemptsByAttack.slam++;
    learnedRef.current.totalSlam++;
    setUiLearned({ ...learnedRef.current });
    shake(14);
  };

  const queenFly = () => {
    const q = queenRef.current;
    if (!q.flying && q.flyTimer <= 0) {
      q.flying = true;
      q.flyTimer = 180; // 3s @ 60fps
    }
  };

  // ---------- knight AI ----------
  const knightThink = () => {
    const k = knightRef.current;
    const q = queenRef.current;
    if (k.hp <= 0) return;

    const dx = q.x + q.w / 2 - (k.x + k.w / 2);
    const distance = Math.abs(dx);
    k.facing = dx > 0 ? 1 : -1;

    // Cooldowns tick
    if (k.attackCd > 0) k.attackCd--;
    if (k.dodgeCd > 0) k.dodgeCd--;
    if (k.shootCd > 0) k.shootCd--;
    if (k.castCd > 0) k.castCd--;
    if (k.invuln > 0) k.invuln--;
    if (k.hitFlash > 0) k.hitFlash--;
    if (k.magicFlash > 0) k.magicFlash--;
    k.stateTimer--;

    // ----- ANTICIPATION (the "learning"): if queen is mid-attack, react -----
    const queenIsThrusting = q.dashing > 0;
    const queenIsSlamWindup = q.slamCd > CFG.queen.slamCd - 8 && q.slamCd < CFG.queen.slamCd;
    const liveSlam = shockwavesRef.current.find((s) => !s.hit && s.r < 80);
    const liveArc = swordArcsRef.current.find((s) => !s.hit && s.life > 6);

    // ----- REACTIVE BEHAVIOUR (dodge/jump only at L4+) -----
    if (k.dodgeChance > 0) {
      // 1) Dash thrust incoming: roll out
      if (queenIsThrusting && distance < 260 && k.dodgeCd <= 0) {
        if (Math.random() < k.dodgeChance) {
          k.state = "dodge";
          k.stateTimer = 18;
          k.dodgeCd = 50;
          k.invuln = 14;
          k.vx = -k.facing * (k.speed + 4);
        }
      }
      // 2) AOE shockwave incoming: jump out (requires hasJump)
      if ((queenIsSlamWindup || liveSlam) && k.hasJump && k.onGround && k.dodgeCd <= 0) {
        if (Math.random() < 0.5 + k.dodgeChance) {
          k.vy = -CFG.knight.jumpV;
          k.onGround = false;
          k.dodgeCd = 30;
          k.state = "dodge";
          k.stateTimer = 20;
        }
      }
      // 3) Sword arc incoming: backstep dodge
      if (liveArc && distance < 180 && k.dodgeCd <= 0) {
        if (Math.random() < k.dodgeChance + 0.2) {
          k.state = "dodge";
          k.stateTimer = 14;
          k.dodgeCd = 30;
          k.invuln = 10;
          k.vx = -k.facing * (k.speed + 3);
        }
      }
    }

    // ----- DEFAULT BEHAVIOUR -----
    if (k.stateTimer <= 0) {
      // Magic cast (L7+): heavy ranged threat at any distance
      if (k.hasMagic && k.castCd <= 0 && distance > 140 && Math.random() < 0.35) {
        k.state = "cast";
        k.stateTimer = 36;
        k.castCd = 240;
      }
      // Bow shot (L4+): from far away, fires a 5-arrow poison volley
      else if (k.hasBow && distance > 240 && k.shootCd <= 0) {
        k.state = "shoot";
        k.stateTimer = 30;
        k.shootCd = 130;
      } else if (distance > 90) {
        k.state = "approach";
        k.stateTimer = 30;
      } else if (k.attackCd <= 0) {
        k.state = "attack";
        k.stateTimer = 18;
        k.attackCd = 35;
      } else {
        k.state = "retreat";
        k.stateTimer = 18;
      }
    }

    // ----- EXECUTE STATE -----
    if (k.state === "approach") {
      k.vx = k.facing * k.speed;
    } else if (k.state === "retreat") {
      k.vx = -k.facing * (k.speed * 0.7);
    } else if (k.state === "attack") {
      k.vx *= 0.6;
      // mid-frame sword chop
      if (k.stateTimer === 9 && distance < 120) {
        const dmg = Math.max(1, k.damage);
        if (q.invuln <= 0) {
          q.hp -= dmg;
          q.hitFlash = 8;
          q.invuln = 6;
          floatText(q.x + q.w / 2, q.y + 40, `-${Math.round(dmg)}`, "#ff7799");
          burst(q.x + q.w / 2, q.y + 60, "#ff7799", 8, 4);
          shake(3);
          sfx.queenHit();
        }
      }
    } else if (k.state === "shoot") {
      k.vx *= 0.3;
      // Release at frame 16: 5 poison arrows in a spread
      if (k.stateTimer === 16) {
        const ax = k.x + k.w / 2;
        const ay = k.y + 24;
        const tx = q.x + q.w / 2;
        const ty = q.y + q.h / 2;
        const baseAng = Math.atan2(ty - ay, tx - ax);
        const speed = 9;
        const directDmg = CFG.queen.maxHp * CFG.knight.poisonDirectPct;
        for (let i = 0; i < 5; i++) {
          // Spread the 5 arrows randomly around the aim line
          const jitter = rand(-0.45, 0.45);
          const ang = baseAng + jitter;
          arrowsRef.current.push({
            x: ax, y: ay,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed - 0.5,
            life: 90,
            damage: directDmg,
            poison: true,
          });
        }
        burst(ax, ay, "#7aff8a", 10, 4);
        sfx.bow();
      }
    } else if (k.state === "cast") {
      k.vx *= 0.2;
      // Charge windup glow first half, release at frame 14
      if (k.stateTimer > 18) {
        k.magicFlash = 20;
      }
      if (k.stateTimer === 14) {
        const ax = k.x + k.w / 2;
        const ay = k.y + 30;
        const tx = q.x + q.w / 2;
        const ty = q.y + q.h / 2;
        const ang = Math.atan2(ty - ay, tx - ax);
        const speed = 7;
        const dmg = CFG.queen.maxHp * CFG.knight.fireballDmgPct;
        fireballsRef.current.push({
          x: ax, y: ay,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          life: 120,
          damage: dmg,
          r: 14,
        });
        burst(ax, ay, "#5aaaff", 18, 5);
        burst(ax, ay, "#ffffff", 8, 3);
        sfx.fireball();
      }
    } else if (k.state === "dodge") {
      k.vx *= 0.95;
    } else {
      k.vx *= 0.7;
    }
  };

  // ---------- main loop ----------
  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext("2d");
    if (!ctx) return;

    let raf = 0;

    const step = () => {
      tickRef.current++;

      const state = stateRef.current;
      const q = queenRef.current;
      const k = knightRef.current;

      if (state === "playing") {
        // ----- INPUT -----
        const keys = keysRef.current;
        const left = keys["a"] || keys["arrowleft"];
        const right = keys["d"] || keys["arrowright"];
        const jump = keys["w"] || keys[" "] || keys["arrowup"];
        const fly = keys["shift"];
        const swing = keys["j"] || keys["1"];
        const thrust = keys["k"] || keys["2"];
        const slam = keys["l"] || keys["3"];

        // movement
        const speed = q.flying ? CFG.queen.flySpeed : CFG.queen.speed;
        if (q.dashing > 0) {
          q.dashing--;
          // damage on knight if dash crosses
          if (q.invuln <= 0) {
            const cx = q.x + q.w / 2 + q.facing * (q.w / 2 + 30);
            if (
              cx + 30 > k.x && cx - 30 < k.x + k.w &&
              q.y + q.h * 0.5 < k.y + k.h && q.y + q.h > k.y
            ) {
              if (k.invuln <= 0) {
                const baseDmg = CFG.queen.thrustDmg;
                const reduced = baseDmg * (1 - k.resist.thrust);
                const dealt = Math.max(2, reduced);
                k.hp -= dealt;
                k.hitFlash = 10;
                k.invuln = 12;
                learnedRef.current.hitsByAttack.thrust++;
                learnedRef.current.hitsLanded++;
                floatText(k.x + k.w / 2, k.y - 6, `-${Math.round(dealt)}`, "#b46bff");
                burst(k.x + k.w / 2, k.y + 10, "#b46bff", 14, 6);
                shake(6);
                sfx.knightHit();
                setUiLearned({ ...learnedRef.current });
              }
            }
          }
        } else {
          if (left) { q.vx = -speed; q.facing = -1; }
          else if (right) { q.vx = speed; q.facing = 1; }
          else q.vx *= 0.7;
        }

        if (q.flying) {
          q.flyTimer--;
          if (keys["w"] || keys["arrowup"]) q.vy = -speed * 1.2;
          else if (keys["s"] || keys["arrowdown"]) q.vy = speed * 1.2;
          else q.vy *= 0.85;
          if (q.flyTimer <= 0) {
            q.flying = false;
            q.flyTimer = 60; // small cooldown before flying again
          }
        } else {
          if (jump && q.onGround) { q.vy = -CFG.queen.jumpV; q.onGround = false; }
          if (fly && q.flyTimer <= 0) queenFly();
          q.vy += GRAVITY;
        }

        q.x += q.vx;
        q.y += q.vy;

        // ground collision (queen)
        if (q.y + q.h >= GROUND_Y) {
          q.y = GROUND_Y - q.h;
          q.vy = 0;
          q.onGround = true;
        }
        q.x = clamp(q.x, 0, W - q.w);

        // attacks (queen)
        if (swing) queenSwing();
        if (thrust) queenThrust();
        if (slam) queenSlam();

        // queen cooldowns
        if (q.swingCd > 0) q.swingCd--;
        if (q.thrustCd > 0) q.thrustCd--;
        if (q.slamCd > 0) q.slamCd--;
        if (q.invuln > 0) q.invuln--;
        if (q.hitFlash > 0) q.hitFlash--;
        if (q.swingAnim > 0) q.swingAnim--;
        if (q.slamAnim > 0) q.slamAnim--;
        if (q.deathFlash > 0) q.deathFlash--;
        if (respawnLockRef.current > 0) respawnLockRef.current--;
        if (!q.flying && q.flyTimer > 0 && q.flyTimer <= 60) q.flyTimer--;
        q.floatPhase += 0.05;
        // Walk animation cycles only when actually moving on ground
        if (q.onGround && Math.abs(q.vx) > 0.5) {
          q.walkPhase += Math.min(0.32, Math.abs(q.vx) * 0.08);
        } else {
          q.walkPhase *= 0.9;
        }

        // ----- KNIGHT AI -----
        knightThink();
        // physics for knight
        k.x += k.vx;
        k.y += k.vy;
        k.vy += GRAVITY;
        if (k.y + k.h >= GROUND_Y) {
          k.y = GROUND_Y - k.h;
          k.vy = 0;
          if (!k.onGround) {
            k.onGround = true;
            k.jumpsLeft = 1;
          }
        } else {
          k.onGround = false;
        }
        k.x = clamp(k.x, 0, W - k.w);

        // ----- SWORD ARCS hit check -----
        for (const arc of swordArcsRef.current) {
          arc.life--;
          arc.arc = (1 - arc.life / arc.maxLife) * Math.PI;
          if (!arc.hit && arc.life > 4) {
            const ax = arc.x;
            const ay = arc.y;
            if (
              k.x < ax + arc.reach && k.x + k.w > ax - arc.reach &&
              k.y < ay + 80 && k.y + k.h > ay - 80
            ) {
              if (k.invuln <= 0) {
                const baseDmg = arc.damage;
                const reduced = baseDmg * (1 - k.resist.swing);
                const dealt = Math.max(2, reduced);
                k.hp -= dealt;
                k.hitFlash = 10;
                k.invuln = 14;
                learnedRef.current.hitsByAttack.swing++;
                learnedRef.current.hitsLanded++;
                floatText(k.x + k.w / 2, k.y - 6, `-${Math.round(dealt)}`, "#d8aaff");
                burst(k.x + k.w / 2, k.y + 10, "#d8aaff", 12, 5);
                shake(4);
                arc.hit = true;
                sfx.knightHit();
                setUiLearned({ ...learnedRef.current });
              }
            }
          }
        }
        swordArcsRef.current = swordArcsRef.current.filter((a) => a.life > 0);

        // ----- SHOCKWAVES expand & hit -----
        for (const sw of shockwavesRef.current) {
          sw.r += 6;
          if (!sw.hit && sw.damage > 0) {
            const cx = k.x + k.w / 2;
            const cy = k.y + k.h * 0.7;
            const d = dist(cx, cy, sw.x, sw.y);
            const onGroundLevel = k.y + k.h > GROUND_Y - 10;
            if (Math.abs(d - sw.r) < 30 && onGroundLevel) {
              if (k.invuln <= 0) {
                const baseDmg = sw.damage;
                const reduced = baseDmg * (1 - k.resist.slam);
                const dealt = Math.max(3, reduced);
                k.hp -= dealt;
                k.hitFlash = 12;
                k.invuln = 18;
                learnedRef.current.hitsByAttack.slam++;
                learnedRef.current.hitsLanded++;
                floatText(k.x + k.w / 2, k.y - 6, `-${Math.round(dealt)}`, "#ffd066");
                burst(k.x + k.w / 2, k.y + 10, "#ffd066", 18, 7);
                shake(7);
                sw.hit = true;
                sfx.knightHit();
                setUiLearned({ ...learnedRef.current });
              }
            }
          }
        }
        shockwavesRef.current = shockwavesRef.current.filter((sw) => sw.r < sw.maxR);

        // ----- ARROWS (knight projectile) -----
        for (const a of arrowsRef.current) {
          a.x += a.vx; a.y += a.vy;
          a.vy += 0.05;
          a.life--;
          // Poison arrow trail (every couple frames)
          if (a.poison && tickRef.current % 2 === 0) {
            particlesRef.current.push({
              x: a.x, y: a.y,
              vx: rand(-0.4, 0.4), vy: rand(-0.4, 0.2),
              life: 22, maxLife: 22,
              color: "rgba(120, 230, 110, 0.85)",
              size: 2, gravity: 0.04,
            });
          }
          if (
            a.x > q.x && a.x < q.x + q.w &&
            a.y > q.y && a.y < q.y + q.h
          ) {
            if (q.invuln <= 0) {
              q.hp -= a.damage;
              q.hitFlash = 8;
              q.invuln = 6;
              const col = a.poison ? "#7aff8a" : "#ffcc66";
              floatText(q.x + q.w / 2, q.y + 40, `-${Math.round(a.damage)}`, col);
              burst(a.x, a.y, col, 10, 4);
              shake(2);
              sfx.queenHit();
              // Apply poison: 15% HP DoT after 3 seconds
              if (a.poison) {
                poisonRef.current.push({
                  remaining: 1,
                  tickAt: tickRef.current + CFG.knight.poisonDelay,
                  damage: CFG.queen.maxHp * CFG.knight.poisonDotPct,
                });
              }
            }
            a.life = 0;
          }
        }
        arrowsRef.current = arrowsRef.current.filter((a) => a.life > 0 && a.x > -20 && a.x < W + 20 && a.y < H);

        // ----- FIREBALLS (knight magic, L7+) -----
        for (const f of fireballsRef.current) {
          f.x += f.vx; f.y += f.vy;
          f.vy += 0.04;
          f.life--;
          // trail
          if (tickRef.current % 2 === 0) {
            particlesRef.current.push({
              x: f.x + rand(-3, 3), y: f.y + rand(-3, 3),
              vx: rand(-0.6, 0.6), vy: rand(-0.6, 0.6),
              life: 18, maxLife: 18,
              color: Math.random() < 0.5 ? "rgba(120, 180, 255, 0.9)" : "rgba(255, 220, 255, 0.8)",
              size: 3, gravity: -0.02,
            });
          }
          // hit on queen
          const cx = q.x + q.w / 2;
          const cy = q.y + q.h / 2;
          if (dist(f.x, f.y, cx, cy) < f.r + Math.min(q.w, q.h) / 2 - 10) {
            if (q.invuln <= 0) {
              q.hp -= f.damage;
              q.hitFlash = 14;
              q.invuln = 12;
              floatText(q.x + q.w / 2, q.y + 40, `-${Math.round(f.damage)}`, "#9ad0ff");
              burst(f.x, f.y, "#5aaaff", 30, 7);
              burst(f.x, f.y, "#ffffff", 14, 4);
              shake(8);
              sfx.queenHit();
            }
            f.life = 0;
          }
          // hit ground
          if (f.y > GROUND_Y - 5) {
            burst(f.x, GROUND_Y, "#5aaaff", 18, 5);
            shake(4);
            f.life = 0;
          }
        }
        fireballsRef.current = fireballsRef.current.filter((f) => f.life > 0 && f.x > -30 && f.x < W + 30);

        // ----- POISON DoT ticking on queen -----
        for (const p of poisonRef.current) {
          if (p.remaining > 0 && tickRef.current >= p.tickAt) {
            // burst tick
            q.hp -= p.damage;
            q.hitFlash = 12;
            floatText(q.x + q.w / 2, q.y + 30, `POISON -${Math.round(p.damage)}`, "#7aff8a");
            burst(q.x + q.w / 2, q.y + q.h / 2, "#7aff8a", 24, 6);
            shake(5);
            sfx.queenHit();
            p.remaining = 0;
          }
        }
        // Continuous green drip on queen while any poison is pending
        const hasPoison = poisonRef.current.some((p) => p.remaining > 0);
        if (hasPoison && tickRef.current % 4 === 0) {
          particlesRef.current.push({
            x: q.x + q.w / 2 + rand(-q.w / 3, q.w / 3),
            y: q.y + 60 + rand(0, q.h / 2),
            vx: rand(-0.2, 0.2), vy: rand(0.4, 1.2),
            life: 30, maxLife: 30,
            color: "rgba(120, 230, 110, 0.85)",
            size: 2, gravity: 0.05,
          });
        }
        poisonRef.current = poisonRef.current.filter((p) => p.remaining > 0);

        // ----- WIN / LOSE -----
        if (k.hp <= 0 && !knightDeadRef.current) {
          knightDeadRef.current = true;
          sfx.knightDeath();
          burst(k.x + k.w / 2, k.y + k.h / 2, "#ffd066", 40, 8);
          burst(k.x + k.w / 2, k.y + k.h / 2, "#ffffff", 20, 5);
          shake(14);

          if (levelRef.current >= 10) {
            // Final victory still gets its own screen
            stateRef.current = "victory";
            setUiState("victory");
          } else {
            // Show queen<->knight dialogue, then auto-start the next level
            const idx = Math.min(levelRef.current - 1, LEVEL_CLEAR_DIALOGUES.length - 1);
            const line = LEVEL_CLEAR_DIALOGUES[idx];
            dialogueRef.current = { queen: line.queen, knight: line.knight, life: 300, maxLife: 300 };
            sfx.blip();
            // Push the knight off-screen so the level looks "cleared" while dialogue plays
            advanceLevelAtRef.current = tickRef.current + 240; // ~4s @ 60fps
            // Clear in-flight projectiles
            arrowsRef.current = [];
            fireballsRef.current = [];
            poisonRef.current = [];
            shockwavesRef.current = [];
            swordArcsRef.current = [];
          }
        }

        // Auto-advance scheduler (after knight dies + dialogue)
        if (
          advanceLevelAtRef.current != null &&
          tickRef.current >= advanceLevelAtRef.current
        ) {
          advanceLevelAtRef.current = null;
          startLevel(levelRef.current + 1);
          // dialogue keeps playing during the new fight; that's fine
        }

        if (q.hp <= 0 && !queenDeadRef.current) {
          // ----- QUEEN DEATH → ENDING SEQUENCE -----
          queenDeadRef.current = true;
          q.hp = 0;
          q.vx = 0;
          q.vy = 0;
          q.flying = false;
          q.dashing = 0;
          q.swingAnim = 0;
          q.slamAnim = 0;
          q.deathFlash = 60;        // longer red veil for the death moment
          q.invuln = 9999;          // can't be hit again
          k.invuln = 9999;          // freeze knight from further attacks

          // Show the final words
          dialogueRef.current = {
            queen: ENDING_DIALOGUE.queen,
            knight: ENDING_DIALOGUE.knight,
            life: 360,
            maxLife: 360,
          };

          // Big death burst
          sfx.queenDeath();
          burst(q.x + q.w / 2, q.y + q.h / 2, "rgba(180, 110, 255, 0.9)", 50, 10);
          burst(q.x + q.w / 2, q.y + q.h / 2, "rgba(255, 80, 120, 0.9)", 40, 8);
          burst(q.x + q.w / 2, q.y + q.h / 2, "#ffffff", 24, 6);
          shake(28);

          // Clear in-flight projectiles so nothing keeps moving
          arrowsRef.current = [];
          fireballsRef.current = [];
          poisonRef.current = [];
          shockwavesRef.current = [];
          swordArcsRef.current = [];

          // Schedule the ending screen to appear after the death animation plays out
          queenDeathAtRef.current = tickRef.current + 240; // ~4s @ 60fps
        }

        // Ending screen scheduler (after queen death animation + dialogue)
        if (
          queenDeathAtRef.current != null &&
          tickRef.current >= queenDeathAtRef.current
        ) {
          queenDeathAtRef.current = null;
          stateRef.current = "defeat";
          setUiState("defeat");
        }

        // sync UI hp every few frames
        if (tickRef.current % 4 === 0) {
          setUiQueenHp(Math.max(0, Math.round(q.hp)));
          setUiKnightHp(Math.max(0, Math.round(k.hp)));
        }
      }

      // ----- dialogue tick (independent of state) -----
      if (dialogueRef.current) {
        dialogueRef.current.life--;
        if (dialogueRef.current.life <= 0) {
          dialogueRef.current = null;
          setDialogueTick((n) => n + 1);
        } else if (tickRef.current % 6 === 0) {
          // re-render overlay periodically for fade
          setDialogueTick((n) => n + 1);
        }
      }

      // ----- particles always update -----
      for (const p of particlesRef.current) {
        p.x += p.vx; p.y += p.vy; p.vy += p.gravity;
        p.life--;
      }
      particlesRef.current = particlesRef.current.filter((p) => p.life > 0);

      for (const t of textsRef.current) {
        t.y += t.vy; t.life--;
      }
      textsRef.current = textsRef.current.filter((t) => t.life > 0);

      // ----- RENDER -----
      const sx = (Math.random() - 0.5) * shakeRef.current;
      const sy = (Math.random() - 0.5) * shakeRef.current;
      shakeRef.current *= 0.85;

      ctx.save();
      ctx.translate(sx, sy);

      drawScene(ctx);

      if (stateRef.current === "playing" || stateRef.current === "levelClear" || stateRef.current === "defeat" || stateRef.current === "victory") {
        drawShockwaves(ctx);
        drawSwordArcs(ctx);
        drawArrows(ctx);
        drawFireballs(ctx);
        drawKnight(ctx, k);
        drawQueen(ctx, q);
        drawParticles(ctx);
        drawFloatingTexts(ctx);
      }

      ctx.restore();

      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- DRAWING ----------
  function drawScene(ctx: CanvasRenderingContext2D) {
    // ===== DARK CASTLE INTERIOR =====
    const t = tickRef.current;

    // Deep stone ambient backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#0a0612");
    grad.addColorStop(0.5, "#100a1d");
    grad.addColorStop(1, "#08040f");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Far back wall: stone block pattern
    const wallTop = 40;
    const wallBottom = GROUND_Y;
    ctx.fillStyle = "#1c1426";
    ctx.fillRect(0, wallTop, W, wallBottom - wallTop);
    // mortar / brick lines
    const brickH = 28;
    const brickW = 56;
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.lineWidth = 1;
    for (let row = 0; (wallTop + row * brickH) < wallBottom; row++) {
      const y = wallTop + row * brickH;
      const offset = row % 2 === 0 ? 0 : brickW / 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
      for (let bx = -offset; bx < W; bx += brickW) {
        ctx.beginPath();
        ctx.moveTo(bx, y);
        ctx.lineTo(bx, y + brickH);
        ctx.stroke();
      }
    }
    // subtle stone shading - patches of darker noise
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    for (let i = 0; i < 60; i++) {
      const sx = (i * 137) % W;
      const sy = wallTop + ((i * 71) % (wallBottom - wallTop));
      ctx.fillRect(sx, sy, 8, 8);
    }

    // Large arched window in the center back
    const archX = W / 2;
    const archY = 80;
    const archW = 180;
    const archH = 230;
    // window void
    const winGrad = ctx.createLinearGradient(0, archY, 0, archY + archH);
    winGrad.addColorStop(0, "#1a0838");
    winGrad.addColorStop(1, "#070314");
    ctx.fillStyle = winGrad;
    ctx.beginPath();
    ctx.moveTo(archX - archW / 2, archY + archH);
    ctx.lineTo(archX - archW / 2, archY + archH * 0.4);
    ctx.quadraticCurveTo(archX - archW / 2, archY, archX, archY);
    ctx.quadraticCurveTo(archX + archW / 2, archY, archX + archW / 2, archY + archH * 0.4);
    ctx.lineTo(archX + archW / 2, archY + archH);
    ctx.closePath();
    ctx.fill();
    // distant moon visible through window
    ctx.fillStyle = "rgba(220, 200, 255, 0.85)";
    ctx.beginPath();
    ctx.arc(archX + 30, archY + 90, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(20, 8, 40, 0.7)";
    ctx.beginPath();
    ctx.arc(archX + 50, archY + 80, 36, 0, Math.PI * 2);
    ctx.fill();
    // window cross bars (lead came)
    ctx.strokeStyle = "#3a2350";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(archX, archY + 10);
    ctx.lineTo(archX, archY + archH);
    ctx.moveTo(archX - archW / 2 + 8, archY + archH * 0.55);
    ctx.lineTo(archX + archW / 2 - 8, archY + archH * 0.55);
    ctx.stroke();
    // arch outline
    ctx.strokeStyle = "#2a1a3a";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(archX - archW / 2 - 4, archY + archH);
    ctx.lineTo(archX - archW / 2 - 4, archY + archH * 0.4);
    ctx.quadraticCurveTo(archX - archW / 2 - 4, archY - 4, archX, archY - 4);
    ctx.quadraticCurveTo(archX + archW / 2 + 4, archY - 4, archX + archW / 2 + 4, archY + archH * 0.4);
    ctx.lineTo(archX + archW / 2 + 4, archY + archH);
    ctx.stroke();

    // Stone columns flanking the scene
    const drawColumn = (cx: number) => {
      // shaft
      const cgrad = ctx.createLinearGradient(cx - 30, 0, cx + 30, 0);
      cgrad.addColorStop(0, "#241830");
      cgrad.addColorStop(0.5, "#3a2a4a");
      cgrad.addColorStop(1, "#241830");
      ctx.fillStyle = cgrad;
      ctx.fillRect(cx - 30, 30, 60, GROUND_Y - 30);
      // capital
      ctx.fillStyle = "#2a1c3a";
      ctx.fillRect(cx - 38, 30, 76, 18);
      ctx.fillStyle = "#1a1226";
      ctx.fillRect(cx - 42, 24, 84, 8);
      // base
      ctx.fillStyle = "#2a1c3a";
      ctx.fillRect(cx - 38, GROUND_Y - 24, 76, 24);
      // gold band
      ctx.fillStyle = "#c69736";
      ctx.fillRect(cx - 30, 60, 60, 3);
      ctx.fillRect(cx - 30, GROUND_Y - 30, 60, 2);
      // vertical fluting
      ctx.strokeStyle = "rgba(0,0,0,0.4)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const fx = cx - 22 + i * 14;
        ctx.beginPath();
        ctx.moveTo(fx, 65);
        ctx.lineTo(fx, GROUND_Y - 28);
        ctx.stroke();
      }
    };
    drawColumn(120);
    drawColumn(W - 120);

    // Hanging chains for chandeliers / banners
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const cx = (i + 1) * (W / 5);
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, 60 + (i % 2) * 20);
      ctx.stroke();
      // banner
      ctx.fillStyle = "#3a0c5a";
      ctx.fillRect(cx - 18, 60 + (i % 2) * 20, 36, 90);
      // banner trim
      ctx.fillStyle = "#c69736";
      ctx.fillRect(cx - 18, 60 + (i % 2) * 20, 36, 4);
      ctx.fillStyle = "#3a0c5a";
      ctx.beginPath();
      ctx.moveTo(cx - 18, 60 + (i % 2) * 20 + 90);
      ctx.lineTo(cx, 60 + (i % 2) * 20 + 110);
      ctx.lineTo(cx + 18, 60 + (i % 2) * 20 + 90);
      ctx.closePath();
      ctx.fill();
      // gold sigil
      ctx.fillStyle = "#f6c453";
      ctx.fillRect(cx - 4, 60 + (i % 2) * 20 + 30, 8, 4);
      ctx.fillRect(cx - 2, 60 + (i % 2) * 20 + 36, 4, 18);
    }

    // Wall torches (left and right, mirrored)
    const drawTorch = (tx: number, ty: number) => {
      // bracket
      ctx.fillStyle = "#1a0e22";
      ctx.fillRect(tx - 6, ty, 12, 18);
      ctx.fillRect(tx - 10, ty + 16, 20, 4);
      // flame flicker
      const flickerH = 32 + Math.sin(t * 0.4 + tx) * 6 + Math.random() * 4;
      const flickerW = 18 + Math.cos(t * 0.3 + tx) * 3;
      // outer glow
      const glow = ctx.createRadialGradient(tx, ty - 10, 4, tx, ty - 10, 80);
      glow.addColorStop(0, "rgba(255, 180, 80, 0.55)");
      glow.addColorStop(1, "rgba(255, 180, 80, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(tx, ty - 10, 80, 0, Math.PI * 2);
      ctx.fill();
      // flame body
      ctx.fillStyle = "#ff6a1a";
      ctx.beginPath();
      ctx.ellipse(tx, ty - flickerH / 2, flickerW / 2, flickerH / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffcc55";
      ctx.beginPath();
      ctx.ellipse(tx, ty - flickerH / 2 - 4, flickerW / 3, flickerH / 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(tx, ty - flickerH / 2 - 6, flickerW / 6, flickerH / 6, 0, 0, Math.PI * 2);
      ctx.fill();
      // ember particles drifting up
      if (Math.random() < 0.4) {
        particlesRef.current.push({
          x: tx + rand(-4, 4), y: ty - flickerH,
          vx: rand(-0.4, 0.4), vy: rand(-1.5, -0.5),
          life: 40, maxLife: 40,
          color: "rgba(255, 180, 80, 0.9)",
          size: 2, gravity: -0.02,
        });
      }
    };
    drawTorch(60, 180);
    drawTorch(W - 60, 180);
    drawTorch(220, 220);
    drawTorch(W - 220, 220);

    // Stone floor
    ctx.fillStyle = "#161020";
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
    // floor tiles
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.lineWidth = 1;
    for (let row = 0; row < 4; row++) {
      const y = GROUND_Y + row * 22;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    for (let col = 0; col < 22; col++) {
      const x = col * 48;
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    // gold trim line on floor edge
    ctx.fillStyle = "#c69736";
    ctx.fillRect(0, GROUND_Y - 1, W, 2);

    // floor runes (animated)
    for (let i = 0; i < 10; i++) {
      const x = (t * 0.5 + i * 100) % (W + 100) - 50;
      ctx.fillStyle = "rgba(180, 110, 255, 0.25)";
      ctx.fillRect(x, GROUND_Y + 16 + (i % 3) * 6, 22, 2);
    }
  }

  function drawQueen(ctx: CanvasRenderingContext2D, q: typeof queenRef.current) {
    const px = (n: number) => Math.round(n);
    const moving = q.onGround && Math.abs(q.vx) > 0.5;

    // -------- Per-pose deltas (computed BEFORE drawing) --------
    // Walking bob: vertical sine; horizontal sway adds weight.
    const walkBob = moving ? Math.sin(q.walkPhase) * 4 : 0;
    const walkSway = moving ? Math.cos(q.walkPhase) * 3 : 0;
    const walkTilt = moving ? Math.sin(q.walkPhase) * 0.04 : 0;

    // Swing pose: lean forward fast, recover. Use 0..1 progress.
    const swingProg = q.swingAnim > 0 ? 1 - q.swingAnim / 18 : 0;
    // bell curve peak around 0.35
    const swingBell = swingProg > 0 ? Math.sin(swingProg * Math.PI) : 0;
    const swingLean = swingBell * 0.35; // radians, leaned in facing direction
    const swingPushX = swingBell * 14;  // sprite shifts forward briefly

    // Slam pose: big windup squash then ground impact stretch.
    // slamAnim 28..0. windup 28..18, impact 18..0
    const slamWindup = q.slamAnim > 18 ? (q.slamAnim - 18) / 10 : 0; // 0..1
    const slamImpact = q.slamAnim > 0 && q.slamAnim <= 18 ? q.slamAnim / 18 : 0; // 1..0
    const slamLiftY = -slamWindup * 26;        // queen rises during windup
    const slamScaleY = 1 + slamWindup * 0.18 - slamImpact * 0.22; // tall, then squash
    const slamScaleX = 1 - slamWindup * 0.08 + slamImpact * 0.18;

    // Thrust: heavy forward lean while dashing
    const thrusting = q.dashing > 0;
    const thrustLean = thrusting ? 0.28 : 0;

    // Jump tilt: lean back going up, forward coming down
    const jumpTilt = !q.onGround && !q.flying ? clamp(q.vy * 0.02, -0.18, 0.22) : 0;

    // Float bob: ONLY when actually flying (Shift). Otherwise the queen is grounded.
    const floatBob = q.flying ? Math.sin(q.floatPhase) * 6 : 0;

    const ox = px(q.x) + walkSway;
    const oy = px(q.y) + floatBob + walkBob + slamLiftY;
    const w = q.w;
    const h = q.h;

    // ground shadow (shrinks as queen rises during slam windup, jump etc.)
    const heightAboveGround = (GROUND_Y - (oy + h));
    const shadowScale = clamp(1 - heightAboveGround / 240, 0.35, 1.1);
    ctx.fillStyle = `rgba(0,0,0,${0.55 * shadowScale})`;
    ctx.beginPath();
    ctx.ellipse(ox + w / 2, GROUND_Y + 4, w * 0.6 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // aura glow (intensifies during slam windup)
    const auraR = 110 + Math.sin(q.floatPhase * 2) * 10 + slamWindup * 30;
    const aura = ctx.createRadialGradient(ox + w / 2, oy + h / 2, 10, ox + w / 2, oy + h / 2, auraR);
    aura.addColorStop(0, `rgba(180, 110, 255, ${0.45 + slamWindup * 0.25})`);
    aura.addColorStop(1, "rgba(180, 110, 255, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(ox + w / 2, oy + h / 2, auraR, 0, Math.PI * 2);
    ctx.fill();

    // dash trail (purple ghost copies behind the sprite)
    if (q.dashing > 0 && queenImgReadyRef.current && queenImgRef.current) {
      const img = queenImgRef.current;
      ctx.save();
      for (let i = 4; i >= 1; i--) {
        ctx.globalAlpha = 0.18 * i;
        const tx = ox - q.facing * i * 22;
        ctx.translate(tx + w / 2, oy + h / 2);
        ctx.scale(q.facing, 1);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      ctx.restore();
    }

    // ---- main sprite (with pose transforms) ----
    if (queenImgReadyRef.current && queenImgRef.current) {
      const img = queenImgRef.current;
      ctx.save();
      // anchor for transforms: feet
      const cx = ox + w / 2 + q.facing * swingPushX;
      const feetY = oy + h;
      ctx.translate(cx, feetY);
      // facing flip first
      ctx.scale(q.facing, 1);
      // pose rotation (facing-relative tilt)
      const totalLean = swingLean + thrustLean + walkTilt + jumpTilt;
      ctx.rotate(totalLean);
      // squash & stretch
      ctx.scale(slamScaleX, slamScaleY);
      // draw with feet at origin
      ctx.drawImage(img, -w / 2, -h, w, h);
      // hit flash white tint via blend
      if (q.hitFlash > 0) {
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.fillRect(-w / 2, -h, w, h);
      }
      ctx.restore();
    } else {
      // fallback rectangle if sprite not loaded yet
      ctx.fillStyle = "#5b1ea1";
      ctx.fillRect(ox + 18, oy + 40, w - 36, h - 80);
    }

    // Slam windup: shockwave-incoming ring under the queen feet
    if (slamWindup > 0) {
      ctx.strokeStyle = `rgba(255, 200, 90, ${slamWindup * 0.9})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(ox + w / 2, GROUND_Y + 2, 60 + slamWindup * 30, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // glowing sword overlay during a swing — animates with the lean
    if (q.swingAnim > 0) {
      const swordSide = q.facing;
      const sx = ox + w / 2 + q.facing * swingPushX + swordSide * (w / 2 - 4);
      const sy = oy + h * 0.45;
      ctx.save();
      ctx.translate(sx, sy);
      // sword sweeps from up to forward during the swing
      const sweep = (1 - q.swingAnim / 18) * Math.PI; // 0 -> PI
      ctx.rotate(swordSide === 1 ? -Math.PI / 2 + sweep : Math.PI / 2 - sweep);
      ctx.shadowColor = "#b46bff";
      ctx.shadowBlur = 24;
      ctx.fillStyle = "rgba(220, 180, 255, 0.9)";
      ctx.fillRect(-4, -90, 8, 110);
      // crossguard
      ctx.fillStyle = "#f6c453";
      ctx.fillRect(-14, 18, 28, 6);
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    // Death flash veil over the queen's spawn point
    if (q.deathFlash > 0) {
      ctx.globalAlpha = q.deathFlash / 24;
      ctx.fillStyle = "rgba(255, 80, 120, 0.5)";
      ctx.fillRect(ox - 30, oy - 30, w + 60, h + 60);
      ctx.globalAlpha = 1;
    }

    // Respawn sparkle (brief invuln aura)
    if (q.invuln > 0 && respawnLockRef.current === 0 && q.deathFlash > 0) {
      // visible only right after respawn
    }
    if (q.invuln > 60) {
      const ringR = 70 + Math.sin(tickRef.current * 0.4) * 6;
      ctx.strokeStyle = "rgba(180, 110, 255, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox + w / 2, oy + h / 2, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawKnight(ctx: CanvasRenderingContext2D, k: Knight) {
    const ox = Math.round(k.x);
    const oy = Math.round(k.y);
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.beginPath();
    ctx.ellipse(ox + k.w / 2, GROUND_Y + 4, k.w * 0.6, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // L7+ magic charge halo (when casting or recently cast)
    if (k.hasMagic && (k.state === "cast" || k.magicFlash > 0)) {
      const r = 30 + Math.sin(tickRef.current * 0.4) * 4;
      const g = ctx.createRadialGradient(ox + k.w / 2, oy + k.h * 0.5, 4, ox + k.w / 2, oy + k.h * 0.5, r);
      g.addColorStop(0, "rgba(120, 200, 255, 0.7)");
      g.addColorStop(1, "rgba(120, 200, 255, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ox + k.w / 2, oy + k.h * 0.5, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // L4+ heavier-armor dark aura
    if (k.level >= 4) {
      ctx.fillStyle = "rgba(40, 20, 60, 0.25)";
      ctx.beginPath();
      ctx.ellipse(ox + k.w / 2, oy + k.h * 0.5, k.w * 0.7, k.h * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---- pick sprite by state ----
    let spriteKey: KnightSpriteKey = "idle";
    if (k.state === "approach" || k.state === "retreat") {
      // step animation: alternate walk/idle every 8 frames
      spriteKey = Math.floor(tickRef.current / 8) % 2 === 0 ? "walk" : "idle";
    } else if (k.state === "attack") {
      spriteKey = "attack";
    } else if (k.state === "shoot") {
      spriteKey = "bow";
    } else if (k.state === "dodge") {
      // tucked roll if airborne or has dodge invuln, else walk for sidestep
      spriteKey = !k.onGround || k.invuln > 0 ? "roll" : "walk";
    } else if (k.state === "cast") {
      spriteKey = "idle";
    } else if (!k.onGround) {
      // generic airborne: use jump or walk if jump sprite cluttered
      spriteKey = "walk";
    } else {
      spriteKey = "idle";
    }

    // ---- pose-driven transforms ----
    // Walking bob: vertical sine while approach/retreat
    const isWalking = (k.state === "approach" || k.state === "retreat");
    const knightWalkPhase = tickRef.current * 0.32;
    const walkBobK = isWalking && k.onGround ? Math.sin(knightWalkPhase) * 2 : 0;

    // Attack pose: anticipation (pull back), strike (forward lean + small hop)
    let attackLean = 0;
    let attackPushX = 0;
    let attackHop = 0;
    if (k.state === "attack") {
      // stateTimer goes 18..0; strike happens at frame 9
      const t = (18 - k.stateTimer) / 18; // 0..1
      // anticipation 0..0.4 (pulls back), strike 0.4..0.6 (forward), recovery 0.6..1
      if (t < 0.4) {
        attackLean = -t * 0.5;       // lean back
        attackPushX = -t * 8;
      } else if (t < 0.6) {
        const s = (t - 0.4) / 0.2;
        attackLean = -0.2 + s * 0.9; // snap forward (~0.7 rad)
        attackPushX = -3 + s * 18;
        attackHop = -Math.sin(s * Math.PI) * 6;
      } else {
        const s = (t - 0.6) / 0.4;
        attackLean = 0.7 * (1 - s);  // recover
        attackPushX = 15 * (1 - s);
      }
    }

    // Bow pose: pull bowstring, then release jolt
    let bowLean = 0;
    let bowPushX = 0;
    if (k.state === "shoot") {
      const t = (30 - k.stateTimer) / 30;
      if (t < 0.55) {
        bowLean = t * 0.25;
        bowPushX = -t * 6;
      } else {
        const s = (t - 0.55) / 0.45;
        bowLean = 0.13 - s * 0.13;
        bowPushX = -3 + s * 9;
      }
    }

    // Cast pose: reach forward, scaled-up arm look via a tiny bob + tilt
    let castLean = 0;
    let castBob = 0;
    if (k.state === "cast") {
      const wobble = Math.sin(tickRef.current * 0.6);
      castLean = 0.18 + wobble * 0.05;
      castBob = wobble * 2;
    }

    // Roll/dodge: spin in the direction of motion
    let rollSpin = 0;
    if (k.state === "dodge" && (!k.onGround || k.invuln > 0)) {
      const t = clamp(1 - k.stateTimer / 18, 0, 1);
      rollSpin = -k.facing * t * Math.PI * 2;
    }

    // Jump tilt
    const jumpTiltK = !k.onGround ? clamp(k.vy * 0.03, -0.25, 0.3) : 0;

    // Compose
    const totalLean = attackLean + bowLean + castLean + jumpTiltK + rollSpin;
    const offX = attackPushX + bowPushX;
    const offY = attackHop + walkBobK + castBob;

    // ---- main sprite ----
    const sprite = knightSpritesRef.current[spriteKey];
    if (sprite) {
      // Render the sprite preserving its natural aspect ratio,
      // anchored to the bottom-center of the hitbox at display height ~k.h+10
      const displayH = k.h + 10;
      const aspect = sprite.naturalWidth / sprite.naturalHeight;
      const displayW = displayH * aspect;
      const cx = ox + k.w / 2 + k.facing * offX;
      const bottom = oy + k.h + offY;
      ctx.save();
      // anchor at feet so leans pivot off the ground
      ctx.translate(cx, bottom);
      ctx.scale(k.facing, 1);
      ctx.rotate(totalLean);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite, -displayW / 2, -displayH, displayW, displayH);

      if (k.hitFlash > 0) {
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.fillRect(-displayW / 2, -displayH, displayW, displayH);
      } else if (k.level >= 4) {
        // L4+ heavier-armor dark/gold tint
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = "rgba(20, 10, 30, 0.22)";
        ctx.fillRect(-displayW / 2, -displayH, displayW, displayH);
        ctx.fillStyle = "rgba(246, 196, 83, 0.12)";
        ctx.fillRect(-displayW / 2, -displayH, displayW, displayH);
      }
      ctx.restore();

      // Strike impact "swoosh" line on the strike frame
      if (k.state === "attack" && k.stateTimer >= 7 && k.stateTimer <= 10) {
        const sx = ox + k.w / 2 + k.facing * (k.w / 2 + 18);
        const sy = oy + k.h * 0.45;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.strokeStyle = "rgba(220, 220, 255, 0.85)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 22, -0.6, 0.6);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // fallback rectangle while sprite loads
      ctx.fillStyle = k.hitFlash > 0 ? "#ffffff" : "#9aa0a8";
      ctx.fillRect(ox, oy + 16, k.w, k.h - 16);
    }

    // dodge afterimage flash
    if (k.invuln > 0 && k.state === "dodge") {
      ctx.fillStyle = "rgba(120, 200, 255, 0.35)";
      ctx.fillRect(ox - 4, oy - 4, k.w + 8, k.h + 8);
    }

    // L7+ casting orb in front of hands
    if (k.hasMagic && k.state === "cast" && k.stateTimer > 14) {
      const ox2 = ox + k.w / 2 + k.facing * (k.w / 2 + 4);
      const oy2 = oy + 32;
      ctx.shadowColor = "#5aaaff";
      ctx.shadowBlur = 16;
      ctx.fillStyle = "#aee0ff";
      ctx.beginPath();
      ctx.arc(ox2, oy2, 6 + Math.sin(tickRef.current * 0.6) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  function drawSwordArcs(ctx: CanvasRenderingContext2D) {
    for (const a of swordArcsRef.current) {
      const t = 1 - a.life / a.maxLife;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.dir === 1 ? -Math.PI / 2 : Math.PI / 2);
      ctx.strokeStyle = `rgba(180, 110, 255, ${1 - t})`;
      ctx.lineWidth = 14 * (1 - t * 0.6);
      ctx.shadowColor = "#b46bff";
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(0, 0, a.reach, -Math.PI / 2 + t * 0.2, Math.PI / 2 - t * 0.2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
    }
  }

  function drawShockwaves(ctx: CanvasRenderingContext2D) {
    for (const sw of shockwavesRef.current) {
      const t = sw.r / sw.maxR;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 6 * (1 - t);
      ctx.shadowColor = sw.color;
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y - 5, sw.r, Math.PI, 0);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  function drawArrows(ctx: CanvasRenderingContext2D) {
    for (const a of arrowsRef.current) {
      const ang = Math.atan2(a.vy, a.vx);
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(ang);
      if (a.poison) {
        // glowing green poison arrow
        ctx.shadowColor = "#7aff8a";
        ctx.shadowBlur = 10;
        ctx.fillStyle = "#7aff8a";
        ctx.fillRect(-12, -1, 22, 2);
        ctx.fillStyle = "#bfffc4";
        ctx.fillRect(8, -2, 5, 4);
        ctx.shadowBlur = 0;
        // green fletching
        ctx.fillStyle = "#3fa84a";
        ctx.fillRect(-12, -3, 4, 6);
      } else {
        ctx.fillStyle = "#ffea7a";
        ctx.fillRect(-10, -1, 20, 2);
        ctx.fillStyle = "#ffcc66";
        ctx.fillRect(8, -2, 4, 4);
      }
      ctx.restore();
    }
  }

  function drawFireballs(ctx: CanvasRenderingContext2D) {
    for (const f of fireballsRef.current) {
      // outer glow
      const g = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, f.r * 2.5);
      g.addColorStop(0, "rgba(170, 220, 255, 0.95)");
      g.addColorStop(0.5, "rgba(90, 170, 255, 0.55)");
      g.addColorStop(1, "rgba(90, 170, 255, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * 2.5, 0, Math.PI * 2);
      ctx.fill();
      // core
      ctx.shadowColor = "#5aaaff";
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#aee0ff";
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  function drawParticles(ctx: CanvasRenderingContext2D) {
    for (const p of particlesRef.current) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawFloatingTexts(ctx: CanvasRenderingContext2D) {
    ctx.font = "bold 16px 'Courier New', monospace";
    ctx.textAlign = "center";
    for (const t of textsRef.current) {
      ctx.globalAlpha = clamp(t.life / 60, 0, 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
  }

  // ---------- LEVEL CONTROL ----------
  const startGame = () => {
    unlockAudio();
    learnedRef.current = emptyAdapt();
    levelRef.current = 1;
    deathsRef.current = 0;
    dialogueRef.current = null;
    respawnLockRef.current = 0;
    advanceLevelAtRef.current = null;
    knightDeadRef.current = false;
    queenDeathAtRef.current = null;
    queenDeadRef.current = false;
    setUiLearned({ ...learnedRef.current });
    setUiLevel(1);
    startLevel(1);
  };

  const startLevel = (lvl: number) => {
    levelRef.current = lvl;
    setUiLevel(lvl);
    queenRef.current.hp = CFG.queen.maxHp;
    queenRef.current.x = 200;
    queenRef.current.y = GROUND_Y - CFG.queen.h;
    queenRef.current.vx = 0;
    queenRef.current.vy = 0;
    queenRef.current.swingCd = 0;
    queenRef.current.thrustCd = 0;
    queenRef.current.slamCd = 0;
    queenRef.current.flying = false;
    queenRef.current.flyTimer = 0;
    queenRef.current.dashing = 0;
    queenRef.current.swingAnim = 0;
    queenRef.current.slamAnim = 0;
    queenRef.current.deathFlash = 0;
    queenRef.current.invuln = 0;
    queenRef.current.walkPhase = 0;
    knightDeadRef.current = false;
    advanceLevelAtRef.current = null;
    queenDeathAtRef.current = null;
    queenDeadRef.current = false;

    knightRef.current = makeKnight(lvl, learnedRef.current);
    setUiKnightHp(knightRef.current.hp);
    setUiKnightMax(knightRef.current.maxHp);
    setUiQueenHp(queenRef.current.hp);

    particlesRef.current = [];
    textsRef.current = [];
    shockwavesRef.current = [];
    swordArcsRef.current = [];
    arrowsRef.current = [];
    fireballsRef.current = [];
    poisonRef.current = [];

    stateRef.current = "playing";
    setUiState("playing");
  };

  const restartFromMenu = () => {
    stateRef.current = "menu";
    setUiState("menu");
  };

  // sync state ref into useEffect access
  useEffect(() => {
    stateRef.current = uiState;
  }, [uiState]);

  // ---------- UI CHROME ----------
  const totalAttempts =
    uiLearned.attemptsByAttack.swing +
    uiLearned.attemptsByAttack.thrust +
    uiLearned.attemptsByAttack.slam || 1;
  const swingPct = Math.round((uiLearned.attemptsByAttack.swing / totalAttempts) * 100);
  const thrustPct = Math.round((uiLearned.attemptsByAttack.thrust / totalAttempts) * 100);
  const slamPct = Math.round((uiLearned.attemptsByAttack.slam / totalAttempts) * 100);

  return (
    <div style={{
      width: "100%", height: "100%", display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", padding: 16,
    }}>
      <div style={{
        width: W, maxWidth: "100%",
        display: "flex", flexDirection: "column", gap: 8,
      }}>
        {/* Top HUD */}
        <div style={{
          display: "flex", justifyContent: "space-between", alignItems: "center",
          color: "var(--text)",
        }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
            <div style={{ fontSize: 12, color: "var(--gold-glow)", letterSpacing: 2 }}>QUEEN OF ECHOES</div>
            <HpBar label="QUEEN" value={uiQueenHp} max={CFG.queen.maxHp} color="linear-gradient(90deg,#7a2bd0,#b46bff)" />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1, alignItems: "flex-end" }}>
            <div style={{ fontSize: 12, color: "var(--muted)", letterSpacing: 2 }}>ADAPTING KNIGHT</div>
            <HpBar label="KNIGHT" value={uiKnightHp} max={uiKnightMax || 1} color="linear-gradient(90deg,#3ddc84,#9affc1)" right />
          </div>
        </div>

        {/* Canvas */}
        <div style={{ position: "relative", width: W, maxWidth: "100%" }}>
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            style={{
              width: "100%", height: "auto", display: "block",
              imageRendering: "pixelated",
              border: "2px solid #3b0d6b",
              boxShadow: "0 0 40px rgba(180, 110, 255, 0.25)",
              background: "#0b0613",
            }}
          />

          {/* Dialogue overlay (queen <-> knight) */}
          {dialogueRef.current && (() => {
            const d = dialogueRef.current!;
            const fadeIn = clamp((d.maxLife - d.life) / 18, 0, 1);
            const fadeOut = clamp(d.life / 30, 0, 1);
            const alpha = Math.min(fadeIn, fadeOut);
            return (
              <div style={{
                position: "absolute",
                left: 16, right: 16, bottom: 16,
                display: "flex", flexDirection: "column", gap: 8,
                pointerEvents: "none",
                opacity: alpha,
                transition: "opacity 0.1s linear",
              }}>
                <div style={dialogueBoxQueen}>
                  <div style={dialogueLabelQueen}>QUEEN</div>
                  <div style={dialogueText}>{d.queen}</div>
                </div>
                <div style={dialogueBoxKnight}>
                  <div style={dialogueLabelKnight}>KNIGHT</div>
                  <div style={dialogueText}>{d.knight}</div>
                </div>
              </div>
            );
          })()}

          {uiState === "menu" && <MenuOverlay onStart={startGame} />}
          {uiState === "victory" && (
            <Overlay>
              <div style={{ textAlign: "center" }}>
                <div style={{ color: "var(--gold-glow)", fontSize: 36, letterSpacing: 6, marginBottom: 10 }}>
                  QUEEN OF ECHOES
                </div>
                <div style={{ color: "var(--text)", marginBottom: 18 }}>
                  All 10 knights have fallen. The castle is silent.
                </div>
                <LearnedSummary swingPct={swingPct} thrustPct={thrustPct} slamPct={slamPct} learned={uiLearned} />
                <button style={btnPrimary} onClick={startGame}>PLAY AGAIN</button>
              </div>
            </Overlay>
          )}
          {uiState === "defeat" && (
            <Overlay>
              <div style={{ textAlign: "center" }}>
                <div style={{ color: "#ff6688", fontSize: 34, letterSpacing: 6, marginBottom: 10 }}>
                  THE QUEEN HAS FALLEN
                </div>
                <div style={{ color: "var(--gold-glow)", marginBottom: 6, fontSize: 16, fontStyle: "italic" }}>
                  &ldquo;{ENDING_DIALOGUE.queen}&rdquo;
                </div>
                <div style={{ color: "var(--muted)", marginBottom: 18, fontSize: 14 }}>
                  Knight: &ldquo;{ENDING_DIALOGUE.knight}&rdquo;
                </div>
                <div style={{ color: "var(--text)", marginBottom: 18, fontSize: 13 }}>
                  She reached level {levelRef.current} of 10 before the echoes faded.
                </div>
                <LearnedSummary swingPct={swingPct} thrustPct={thrustPct} slamPct={slamPct} learned={uiLearned} />
                <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
                  <button style={btnPrimary} onClick={startGame}>PLAY AGAIN</button>
                  <button style={btnGhost} onClick={restartFromMenu}>MAIN MENU</button>
                </div>
              </div>
            </Overlay>
          )}
        </div>

        {/* Bottom controls + adapt panel */}
        <div style={{
          display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 4,
        }}>
          <div style={panel}>
            <div style={panelTitle}>YOUR MOVES</div>
            <div style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.7 }}>
              <div><b style={{ color: "var(--text)" }}>A / D</b> — Move left / right</div>
              <div><b style={{ color: "var(--text)" }}>W or Space</b> — Jump</div>
              <div><b style={{ color: "var(--text)" }}>Shift</b> — Hover (3 sec, then re-cooldown)</div>
              <div><b style={{ color: "var(--text)" }}>J</b> — Sword Swing (light)</div>
              <div><b style={{ color: "var(--text)" }}>K</b> — Dash Thrust (medium)</div>
              <div><b style={{ color: "var(--text)" }}>L</b> — Mace Slam (heavy AOE)</div>
            </div>
          </div>
          <div style={panel}>
            <div style={panelTitle}>WHAT THE KNIGHT IS LEARNING</div>
            <AdaptBar label="Sword Swing" pct={swingPct} color="#b46bff" />
            <AdaptBar label="Dash Thrust" pct={thrustPct} color="#7a2bd0" />
            <AdaptBar label="Mace Slam" pct={slamPct} color="#f6c453" />
            <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 6 }}>
              Higher % means the next knight will resist that attack more — and may dodge or block it sooner.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- small UI components ----------
function HpBar({ label, value, max, color, right }: { label: string; value: number; max: number; color: string; right?: boolean }) {
  const pct = clamp((value / max) * 100, 0, 100);
  return (
    <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 2, alignItems: right ? "flex-end" : "flex-start" }}>
      <div style={{ fontSize: 11, color: "var(--muted)", letterSpacing: 2 }}>{label} {Math.round(value)} / {max}</div>
      <div style={{
        width: "100%", height: 14, background: "#1a0a30", border: "1px solid #3b0d6b", overflow: "hidden",
        position: "relative",
      }}>
        <div style={{
          width: `${pct}%`, height: "100%", background: color, transition: "width 120ms linear",
          boxShadow: "0 0 10px rgba(180,110,255,0.4)",
          marginLeft: right ? "auto" : 0,
        }} />
      </div>
    </div>
  );
}

function AdaptBar({ label, pct, color }: { label: string; pct: number; color: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
      <div style={{ width: 110, fontSize: 12, color: "var(--text)" }}>{label}</div>
      <div style={{ flex: 1, height: 8, background: "#1a0a30", border: "1px solid #3b0d6b" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: color, transition: "width 200ms linear" }} />
      </div>
      <div style={{ width: 36, fontSize: 11, color: "var(--muted)", textAlign: "right" }}>{pct}%</div>
    </div>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      position: "absolute", inset: 0,
      background: "rgba(11,6,19,0.85)",
      display: "flex", alignItems: "center", justifyContent: "center",
      backdropFilter: "blur(2px)",
    }}>
      {children}
    </div>
  );
}

function MenuOverlay({ onStart }: { onStart: () => void }) {
  return (
    <Overlay>
      <div style={{ textAlign: "center", maxWidth: 560 }}>
        <div style={{ color: "var(--gold-glow)", fontSize: 42, letterSpacing: 8, fontWeight: "bold", textShadow: "0 0 20px rgba(180,110,255,0.6)" }}>
          QUEEN OF ECHOES
        </div>
        <div style={{ color: "var(--muted)", marginTop: 4, marginBottom: 22, fontSize: 13, letterSpacing: 2 }}>
          You are the queen. Ten knights will come for you.<br />
          Each one studies the last battle, learns your habits, and grows stronger.
        </div>
        <div style={{ color: "var(--text)", fontSize: 12, lineHeight: 1.7, marginBottom: 22, textAlign: "left" }}>
          <b style={{ color: "var(--gold-glow)" }}>OBJECTIVE:</b> Survive all 10 knights.<br />
          <b style={{ color: "var(--gold-glow)" }}>ADAPTIVE AI:</b> The more you lean on one attack, the more the next knight will resist and counter it. Mix your moves.<br />
          <b style={{ color: "var(--gold-glow)" }}>UPGRADES:</b> L1–3 sword only. L4 heavier armor + jump + 20% dodge + poison bow (5-arrow volley, 5% on hit, 15% poison burst after 3s). L7 forbidden magic — searing fireballs. L10 the knight's HP exceeds yours by half again.
        </div>
        <button style={btnPrimary} onClick={onStart}>BEGIN THE REIGN</button>
      </div>
    </Overlay>
  );
}

function LearnedSummary({ swingPct, thrustPct, slamPct, learned }: {
  swingPct: number; thrustPct: number; slamPct: number; learned: AdaptStats;
}) {
  return (
    <div style={{ marginBottom: 18, textAlign: "left", display: "inline-block" }}>
      <div style={{ fontSize: 11, color: "var(--muted)", letterSpacing: 2, marginBottom: 6 }}>
        WHAT THE NEXT KNIGHT NOW KNOWS
      </div>
      <AdaptBar label="Sword Swing" pct={swingPct} color="#b46bff" />
      <AdaptBar label="Dash Thrust" pct={thrustPct} color="#7a2bd0" />
      <AdaptBar label="Mace Slam" pct={slamPct} color="#f6c453" />
      <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
        Hits landed: <b style={{ color: "var(--gold-glow)" }}>{learned.hitsLanded}</b>
      </div>
    </div>
  );
}

const btnPrimary: React.CSSProperties = {
  background: "linear-gradient(180deg, #7a2bd0, #4a1380)",
  color: "#fff", padding: "12px 24px",
  border: "2px solid #f6c453", letterSpacing: 3,
  cursor: "pointer", fontSize: 14, fontWeight: "bold",
  boxShadow: "0 0 20px rgba(180,110,255,0.4)",
};

const btnGhost: React.CSSProperties = {
  background: "transparent",
  color: "var(--text)", padding: "12px 24px",
  border: "2px solid #3b0d6b", letterSpacing: 3,
  cursor: "pointer", fontSize: 14, fontWeight: "bold",
};

const panel: React.CSSProperties = {
  background: "rgba(20, 8, 40, 0.7)",
  border: "1px solid #3b0d6b",
  padding: 12,
};

const panelTitle: React.CSSProperties = {
  color: "var(--gold-glow)",
  fontSize: 11, letterSpacing: 3, marginBottom: 8,
};

const dialogueBoxQueen: React.CSSProperties = {
  background: "linear-gradient(180deg, rgba(40, 8, 60, 0.95), rgba(20, 4, 40, 0.95))",
  border: "2px solid #b46bff",
  borderLeft: "6px solid #b46bff",
  padding: "10px 16px",
  boxShadow: "0 0 20px rgba(180,110,255,0.4)",
  alignSelf: "flex-start",
  maxWidth: "70%",
};

const dialogueBoxKnight: React.CSSProperties = {
  background: "linear-gradient(180deg, rgba(8, 30, 60, 0.95), rgba(4, 16, 36, 0.95))",
  border: "2px solid #6cd0ff",
  borderRight: "6px solid #6cd0ff",
  padding: "10px 16px",
  boxShadow: "0 0 20px rgba(108,208,255,0.35)",
  alignSelf: "flex-end",
  maxWidth: "70%",
};

const dialogueLabelQueen: React.CSSProperties = {
  color: "#d8aaff",
  fontSize: 10,
  letterSpacing: 4,
  marginBottom: 4,
  fontWeight: "bold",
};

const dialogueLabelKnight: React.CSSProperties = {
  color: "#9adfff",
  fontSize: 10,
  letterSpacing: 4,
  marginBottom: 4,
  fontWeight: "bold",
  textAlign: "right",
};

const dialogueText: React.CSSProperties = {
  color: "#fff",
  fontSize: 16,
  fontFamily: "'Courier New', monospace",
  lineHeight: 1.3,
  textShadow: "0 1px 2px rgba(0,0,0,0.8)",
};
