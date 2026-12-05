import { Bindable, BindableNumber } from '../core/Bindable';
import type { RendererPreference } from '../app/App';
import { isModAcronym, sanitizeMods, sortedMods, type ModAcronym } from '../gameplay/mods';
import type { ProviderId } from '../online/providers';
import { DEFAULT_MECHANICS, DEFAULT_SCORING_MODE, type GameplayMechanics, type ScoringMode } from '../gameplay/scoring/mechanics';
import { SENSITIVITY_MAX, SENSITIVITY_MIN } from '../input/RelativePointer';
import { DEFAULT_WOSU_SKIN, sanitizeWosuSkin, type WosuSkinOptions } from '../skin/wosu/options';

export type SongSort = 'title' | 'artist' | 'creator' | 'difficulty' | 'length' | 'bpm' | 'dateAdded' | 'lastPlayed';
/** lazer's HUDVisibilityMode. */
export type HudVisibility = 'always' | 'hideDuringGameplay' | 'never';
/** lazer: one counter per action (keyboard + mouse combined); stable: K1 K2 M1 M2. */
export type KeyOverlayStyle = 'lazer' | 'stable';
/**
 * lazer's OsuConfineMouseMode. A browser can only confine through pointer
 * lock: the game then draws the cursor and steers its menus itself.
 */
export type ConfineMouseMode = 'never' | 'duringGameplay' | 'always';
/** lazer's BackgroundSource for the main menu (no storyboards in wosu!'s menus). */
export type MenuBackgroundSource = 'skin' | 'beatmap';

/** String settings restricted to a fixed set of values. */
const ENUM_VALUES: Record<string, readonly string[]> = {
    hudVisibility: ['always', 'hideDuringGameplay', 'never'],
    keyOverlayStyle: ['lazer', 'stable'],
    gameplayMechanics: ['lazer', 'stable'],
    scoringMode: ['standardised', 'classic'],
    confineMouse: ['never', 'duringGameplay', 'always'],
    menuBackgroundSource: ['skin', 'beatmap'],
};

const STORAGE_KEY = 'webosu.settings.v2';
const LEGACY_KEY = 'osugamesettings';

/**
 * Every user preference as a Bindable. UI controls bind to these and game
 * systems subscribe to them, so changes apply live without either side
 * knowing about the other. Values persist to localStorage (debounced).
 */
export class GameSettings {
    // Graphics
    readonly renderer = new Bindable<RendererPreference>('auto');
    readonly resolutionScale = new BindableNumber(1, 0.5, 1, 0.05);
    readonly uiScale = new BindableNumber(1, 0.8, 1.6, 0.05);
    /** 0 = VSync, > 0 a fixed fps, < 0 a mode (2× / 4× / 8× refresh, unlimited); see app/frameLimit. */
    readonly frameLimit = new Bindable<number>(0);
    /** Let the frame limiter go above the refresh rate in menus too (else only during gameplay). */
    readonly uncappedInMenus = new Bindable(false);
    /** Desynchronized (low latency) WebGL canvas; needs a restart. */
    readonly lowLatency = new Bindable(false);
    readonly showFps = new Bindable(false);
    readonly antialias = new Bindable(true);
    readonly parallax = new Bindable(true);

    // Gameplay
    readonly backgroundDim = new BindableNumber(0.7, 0, 1, 0.01);
    /** lazer's "Hold-to-confirm activation time" (ms): hold to pause / quick retry. */
    readonly holdToConfirmMs = new BindableNumber(200, 0, 1000, 50);
    readonly backgroundBlur = new BindableNumber(0, 0, 1, 0.01);
    readonly snakingIn = new Bindable(true);
    readonly snakingOut = new Bindable(true);
    readonly kiaiFlash = new Bindable(false);
    /** Hit circles and slider head / repeat / tail circles vanish the moment they're hit (neosu's instafade). */
    readonly instafadeCircles = new Bindable(false);
    /** Sliders vanish the moment they end, without fading out (neosu's instafade_sliders). */
    readonly instafadeSliders = new Bindable(false);
    /** osu!stable's combo bursts at combo milestones (skins with comboburst images / sounds). */
    readonly comboBursts = new Bindable(true);
    /** Note lock, slider, spinner and health rules: osu!lazer's (default) or osu!stable's. */
    readonly gameplayMechanics = new Bindable<GameplayMechanics>(DEFAULT_MECHANICS);
    /** Score number: lazer's 1M standardised or stable's ScoreV1 classic (default, wosu!'s existing scores). */
    readonly scoringMode = new Bindable<ScoringMode>(DEFAULT_SCORING_MODE);

    // HUD (lazer's HUD settings, plus per-element toggles)
    readonly hudVisibility = new Bindable<HudVisibility>('always');
    readonly hudScale = new BindableNumber(1, 0.5, 1.6, 0.05);
    readonly hudScore = new Bindable(true);
    readonly hudAccuracy = new Bindable(true);
    readonly hudCombo = new Bindable(true);
    readonly hudHealthBar = new Bindable(true);
    readonly hudHealthWhenCantFail = new Bindable(true);
    readonly hudBreakOverlay = new Bindable(true);
    readonly hitErrorMeter = new Bindable(true);
    readonly keyOverlay = new Bindable(true);
    readonly keyOverlayStyle = new Bindable<KeyOverlayStyle>('lazer');
    readonly progressBar = new Bindable(true);
    readonly progressGraph = new Bindable(false);
    /** lazer's OsuSetting.GameplayLeaderboard ("Always show gameplay leaderboard"; Tab in game). */
    readonly gameplayLeaderboard = new Bindable(true);
    readonly hitLighting = new Bindable(true);
    readonly hideNumbers = new Bindable(false);
    readonly hideGreat = new Bindable(false);
    readonly hideFollowPoints = new Bindable(false);
    readonly backgroundVideo = new Bindable(false);
    readonly storyboard = new Bindable(true);
    /** Use a beatmap's own skin elements and colours (lazer's "Beatmap skins"). */
    readonly beatmapSkin = new Bindable(true);
    /** Use a beatmap's own combo and slider colours (lazer's "Beatmap colours"). */
    readonly beatmapColours = new Bindable(true);
    /** osu!stable's ranking screen when the skin has a ranking-panel (else wosu!'s lazer-style results). */
    readonly skinResultsScreen = new Bindable(true);
    readonly fullscreenOnPlay = new Bindable(false);

    // Audio
    readonly masterVolume = new BindableNumber(0.6, 0, 1, 0.01);
    readonly musicVolume = new BindableNumber(1, 0, 1, 0.01);
    readonly effectsVolume = new BindableNumber(1, 0, 1, 0.01);
    readonly audioOffset = new BindableNumber(0, -300, 300, 1);
    /** The audio clock `audioOffset` was set against (audio/offsetMigration; 0 = before the 2026-11 sync fix). */
    readonly audioClockVersion = new Bindable<number>(0);
    readonly uiSounds = new Bindable(true);
    readonly menuMusic = new Bindable(true);
    readonly beatmapHitsounds = new Bindable(true);

    // Input
    readonly keyLeft = new Bindable('KeyZ');
    readonly keyRight = new Bindable('KeyX');
    /** lazer's OsuAction.Smoke: hold to draw cursor smoke. */
    readonly keySmoke = new Bindable('KeyC');
    readonly mouseButtons = new Bindable(true);
    readonly wheelVolumeInGameplay = new Bindable(true);
    /** lazer's "High precision mouse": pointer lock with raw (unaccelerated) movement, menus included. */
    readonly highPrecisionMouse = new Bindable(false);
    /** lazer's "Cursor sensitivity" (only applies with high precision mouse). */
    /** High precision mouse ignores OS mouse acceleration (osu!stable's "Raw input"). */
    readonly rawInput = new Bindable(true);
    readonly cursorSensitivity = new BindableNumber(1, SENSITIVITY_MIN, SENSITIVITY_MAX, 0.01);
    /** lazer's "Confine mouse cursor to window" (pointer lock while playing, or always). */
    readonly confineMouse = new Bindable<ConfineMouseMode>('never');
    /** Changed global action bindings only (`{ action: ["Ctrl+KeyO", …] }`; see input/bindings resolveBindings). */
    readonly keyBindings = new Bindable<Readonly<Record<string, readonly string[]>>>({});

    // Skin / cursor (defaults and ranges are lazer's)
    /** Selected imported skin's id ('' = wosu!'s default skin); lazer's OsuSetting.Skin. */
    readonly skin = new Bindable<string>('');
    readonly menuCursorSize = new BindableNumber(1, 0.5, 2, 0.01);
    /** Gameplay cursor size (lazer's GameplayCursorSize). */
    readonly cursorSize = new BindableNumber(1, 0.1, 2, 0.01);
    readonly autoCursorSize = new Bindable(false);
    readonly cursorTrail = new Bindable(true);
    /** lazer's ShowCursorRipples: a ripple under the cursor on every gameplay press. */
    readonly cursorRipples = new Bindable(false);
    readonly cursorExpand = new Bindable(true);
    readonly cursorRotation = new Bindable(true);
    readonly gameplayCursorDuringTouch = new Bindable(false);
    /**
     * "Use system cursor in menus": the OS draws the menu cursor (a
     * hardware cursor, no frame of lag) instead of the game. Old site key
     * `showhwmouse`. Gameplay always draws the skin's cursor.
     */
    readonly hardwareCursor = new Bindable(false);
    /** osu!stable-style: the selected skin's cursor, sounds, menu background, glow and mod icons in menus too. */
    readonly skinInMenus = new Bindable(true);
    /** lazer's MenuBackgroundSource (wosu! defaults to the playing beatmap's background). */
    readonly menuBackgroundSource = new Bindable<MenuBackgroundSource>('beatmap');
    /** How wosu!'s own (generated) skin looks: Settings → Skin → wosu! skin. */
    readonly wosuSkin = new Bindable<Readonly<WosuSkinOptions>>(DEFAULT_WOSU_SKIN);

    // Online
    readonly browseProvider = new Bindable<ProviderId>('sayobot');
    readonly downloadProvider = new Bindable<ProviderId>('mino');

    // Session state worth remembering
    readonly selectedMods = new Bindable<readonly ModAcronym[]>([]);
    /** Customised settings of the selected mods (sanitized by Game when applied). */
    readonly modSettings = new Bindable<Readonly<Record<string, unknown>>>({});
    readonly playerName = new Bindable('Guest');
    readonly songSort = new Bindable<SongSort>('title');
    readonly lastBeatmap = new Bindable<string>('');
    /** First-launch beatmaps were downloaded (lazer's bundled beatmaps). */
    readonly bundledBeatmapsFetched = new Bindable(false);
    /** Always-included first-launch maps already offered (set ids). */
    readonly bundledSeen = new Bindable<number[]>([]);

    private readonly registry = new Map<string, Bindable<unknown>>();
    private saveTimer: ReturnType<typeof setTimeout> | null = null;
    /** True when a renderer change needs a reload to apply. */
    readonly restartRequired = new Bindable(false);

    constructor() {
        for (const [key, value] of Object.entries(this)) {
            if (value instanceof Bindable && key !== 'restartRequired') {
                this.registry.set(key, value as Bindable<unknown>);
                value.changed.add(() => this.queueSave());
            }
        }
    }

    /** Load persisted values (or migrate the old site's settings once). */
    load(): void {
        const raw = storageGet(STORAGE_KEY);
        if (raw) {
            try {
                this.apply(JSON.parse(raw) as Record<string, unknown>);
                return;
            } catch (e) {
                console.warn('settings: corrupt saved settings, using defaults', e);
            }
        }
        const legacy = storageGet(LEGACY_KEY);
        if (legacy) {
            try {
                this.apply(migrateLegacySettings(JSON.parse(legacy) as Record<string, unknown>));
                this.saveNow();
            } catch (e) {
                console.warn('settings: legacy migration failed', e);
            }
        }
    }

    /** Apply a plain object of values; unknown keys and bad types are ignored. */
    apply(values: Record<string, unknown>): void {
        // "Show HUD" became lazer's HUD visibility mode.
        if (values.showHud === false && values.hudVisibility === undefined) values = { ...values, hudVisibility: 'never' };
        for (const [key, v] of Object.entries(values)) {
            const b = this.registry.get(key);
            if (!b || v === undefined || v === null) continue;
            const def = b.defaultValue;
            if (ENUM_VALUES[key] && !ENUM_VALUES[key].includes(v as string)) continue;
            if (key === 'wosuSkin') {
                b.value = sanitizeWosuSkin(v);
            } else if (key === 'selectedMods') {
                if (Array.isArray(v)) b.value = sortedMods(sanitizeMods(v.filter(isModAcronym)));
            } else if (typeof def === 'number') {
                const n = Number(v);
                if (Number.isFinite(n)) b.value = n;
            } else if (typeof v === typeof def) {
                b.value = v;
            }
        }
    }

    toJSON(): Record<string, unknown> {
        const out: Record<string, unknown> = {};
        for (const [k, b] of this.registry) out[k] = b.value;
        return out;
    }

    resetAll(): void {
        for (const [k, b] of this.registry) {
            if (k === 'selectedMods' || k === 'modSettings' || k === 'lastBeatmap' || k === 'playerName' || k === 'bundledBeatmapsFetched' || k === 'bundledSeen' || k === 'audioClockVersion') continue;
            b.setDefault();
        }
    }

    private queueSave(): void {
        if (this.saveTimer) return;
        this.saveTimer = setTimeout(() => this.saveNow(), 300);
    }

    saveNow(): void {
        if (this.saveTimer) clearTimeout(this.saveTimer);
        this.saveTimer = null;
        storageSet(STORAGE_KEY, JSON.stringify(this.toJSON()));
    }
}

/**
 * Map the old site's `osugamesettings` object onto the new schema. Old
 * values were percentages/keyCodes stored as strings or numbers.
 */
export function migrateLegacySettings(s: Record<string, unknown>): Record<string, unknown> {
    const num = (k: string): number | undefined => {
        const n = parseFloat(String(s[k]));
        return Number.isFinite(n) ? n : undefined;
    };
    const bool = (k: string): boolean | undefined => (typeof s[k] === 'boolean' ? (s[k] as boolean) : undefined);
    const out: Record<string, unknown> = {};
    const pct = (k: string, dst: string) => {
        const n = num(k);
        if (n !== undefined) out[dst] = Math.min(1, Math.max(0, n / 100));
    };
    pct('dim', 'backgroundDim');
    const blur = num('blur');
    if (blur !== undefined) out.backgroundBlur = Math.min(1, Math.max(0, blur / 8));
    const cs = num('cursorsize');
    if (cs !== undefined) out.cursorSize = cs;
    pct('mastervolume', 'masterVolume');
    pct('musicvolume', 'musicVolume');
    pct('effectvolume', 'effectsVolume');
    const off = num('audiooffset');
    if (off !== undefined) out.audioOffset = off;
    const map: [string, string][] = [
        ['showhwmouse', 'hardwareCursor'], ['snakein', 'snakingIn'], ['snakeout', 'snakingOut'],
        ['cursortrail', 'cursorTrail'], ['cursorpulse', 'cursorExpand'], ['autofullscreen', 'fullscreenOnPlay'],
        ['backgroundVideo', 'backgroundVideo'], ['hideNumbers', 'hideNumbers'], ['hideGreat', 'hideGreat'],
        ['hideFollowPoints', 'hideFollowPoints'], ['beatmapHitsound', 'beatmapHitsounds'],
    ];
    for (const [from, to] of map) {
        const b = bool(from);
        if (b !== undefined) out[to] = b;
    }
    if (bool('disableButton') !== undefined) out.mouseButtons = !s.disableButton;
    if (bool('disableWheel') !== undefined) out.wheelVolumeInGameplay = !s.disableWheel;
    const k1 = keyCodeToCode(num('K1keycode'));
    const k2 = keyCodeToCode(num('K2keycode'));
    if (k1) out.keyLeft = k1;
    if (k2) out.keyRight = k2;
    if (typeof s.apiBrowsing === 'string') out.browseProvider = s.apiBrowsing;
    if (typeof s.apiDownload === 'string') out.downloadProvider = s.apiDownload;
    const legacyMods: [string, ModAcronym][] = [
        ['easy', 'EZ'], ['halftime', 'HT'], ['daycore', 'DC'], ['hardrock', 'HR'], ['doubletime', 'DT'],
        ['nightcore', 'NC'], ['hidden', 'HD'], ['relax', 'RX'], ['autopilot', 'AP'], ['autoplay', 'AT'],
    ];
    out.selectedMods = sortedMods(sanitizeMods(legacyMods.filter(([k]) => s[k] === true).map(([, m]) => m)));
    return out;
}

/** Legacy keyCode → KeyboardEvent.code for the keys people bind. */
export function keyCodeToCode(keyCode: number | undefined): string | null {
    if (keyCode === undefined) return null;
    if (keyCode >= 65 && keyCode <= 90) return 'Key' + String.fromCharCode(keyCode);
    if (keyCode >= 48 && keyCode <= 57) return 'Digit' + String.fromCharCode(keyCode);
    if (keyCode >= 96 && keyCode <= 105) return 'Numpad' + (keyCode - 96);
    const special: Record<number, string> = {
        32: 'Space', 16: 'ShiftLeft', 17: 'ControlLeft', 18: 'AltLeft', 13: 'Enter', 9: 'Tab',
        186: 'Semicolon', 188: 'Comma', 190: 'Period', 191: 'Slash', 219: 'BracketLeft', 221: 'BracketRight',
        222: 'Quote', 220: 'Backslash', 192: 'Backquote', 189: 'Minus', 187: 'Equal',
        37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown',
    };
    return special[keyCode] ?? null;
}

function storageGet(key: string): string | null {
    try {
        return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
        return null;
    }
}

function storageSet(key: string, value: string): void {
    try {
        globalThis.localStorage?.setItem(key, value);
    } catch {
        /* private mode: settings live for this session only */
    }
}
