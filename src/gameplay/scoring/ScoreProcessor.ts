import { Signal } from '../../core/Signal';
import type { Grade } from '../../storage/ScoreStore';
import type { PlayableBeatmap } from '../../beatmap/types';
import type { ComboEndVariant } from './comboEnd';
import { DEFAULT_MECHANICS, DEFAULT_SCORING_MODE, type GameplayMechanics, type ScoringMode } from './mechanics';

/** Main judgements (circles, slider ends, spinners). */
export type HitResult = 'great' | 'ok' | 'meh' | 'miss';
/** Judged parts of a slider (lazer's nested objects). */
export type NestedKind = 'head' | 'tick' | 'repeat' | 'tail';

export const RESULT_VALUE: Record<HitResult, number> = { great: 300, ok: 100, meh: 50, miss: 0 };

export interface ScoreOptions {
    /** Stable "difficulty points" multiplier (see difficultyMultiplier). */
    difficultyMultiplier: number;
    /** Product of the selected mods' score multipliers. */
    modMultiplier: number;
    /** Whose judgement rules apply (default lazer, see GameplayMechanics). */
    mechanics?: GameplayMechanics;
    /** Which score number to show (default classic, see ScoringMode). */
    scoringMode?: ScoringMode;
    /** Standardised maxima (see computeStandardisedMaxima); required for its 1M score. */
    maxComboPortion?: number;
    maxAccuracyCount?: number;
}

/**
 * lazer's ScoreProcessor.GetBaseScoreForResult for what counts toward its
 * accuracy: circles, slider heads and spinners (300/100/50/0), slider
 * ticks and repeats (LargeTickHit, 30) and slider tails (SliderTailHit, 150).
 */
const LAZER_TICK_VALUE = 30;
const LAZER_TAIL_VALUE = 150;

/** lazer ScoreProcessor: standardised 1M split, combo uses sqrt (COMBO_EXPONENT). */
export const LAZER_MAX_SCORE = 1_000_000;
const LAZER_COMBO_EXPONENT = 0.5;
/** lazer spinner spins are bonus (SmallBonus 10, LargeBonus 50). */
const LAZER_SPIN_VALUE = 10;
const LAZER_SPIN_BONUS_VALUE = 50;

/**
 * Scoring (`scoringMode`, independent of `mechanics`):
 *  - standardised: osu!lazer standardised scoring, 1,000,000 + spinner
 *    bonus (500k accuracy × combo progress + 500k accuracy^5 × judgement
 *    progress + bonus, times the mods' multiplier). Combo progress weighs
 *    each judgement's max value by sqrt(combo after it), as lazer's
 *    ScoreProcessor.GetComboScoreChange does.
 *  - classic: osu!stable ScoreV1:
 *    - main judgements add value × (1 + max(combo−1, 0) × diff × mods / 25),
 *      using the combo *before* the hit;
 *    - slider head/repeat/tail add 30, ticks 10, each also +1 combo; a
 *      missed head/tick/repeat breaks combo, a missed tail does not;
 *    - spinner spins add 100, bonus spins 1100 (stable's +1000 bonus on top
 *      of the spin's 100, as lazer's OsuLegacyScoreSimulator reproduces).
 *
 * Counts (300/100/50/miss) hold one judgement per object. Which one, and
 * how accuracy and the rank follow, stays tied to the mechanics:
 *  - stable: a slider's judgement is its end result (by the parts hit),
 *    accuracy is the classic count formula and ranks are stable's
 *    count ratios (classic scoring only; standardised always uses the
 *    base-score ratio);
 *  - lazer (non-classic sliders): a slider's judgement is its head's
 *    timing judgement (so a missed head is a miss and a late one a 100 or
 *    50), applied through `applyMain` when the head is judged; accuracy is
 *    lazer's base score ratio, where ticks/repeats (30) and tails (150)
 *    count too, and ranks follow lazer's accuracy cutoffs (an S or SS with
 *    a miss drops to A).
 */
export class ScoreProcessor {
    score = 0;
    combo = 0;
    maxCombo = 0;
    count300 = 0;
    count100 = 0;
    count50 = 0;
    countMiss = 0;
    /** stable's combo-end judgements (see comboEnd): gekis, and katus (hit300k + hit100k). */
    countGeki = 0;
    countKatu = 0;
    sliderTicksHit = 0;
    sliderTicksTotal = 0;
    /** Slider tails (lazer's "slider end" statistic). */
    sliderEndsHit = 0;
    sliderEndsTotal = 0;
    readonly mechanics: GameplayMechanics;
    readonly scoringMode: ScoringMode;
    /** Base score earned / available so far (lazer accuracy). */
    private accuracyBase = 0;
    private accuracyMax = 0;
    /** Standardised: combo and judgement progress toward the map's maxima. */
    private currentComboPortion = 0;
    private currentBonus = 0;
    private currentAccuracyCount = 0;
    private maxComboPortion: number;
    private maxAccuracyCount: number;
    readonly changed = new Signal<[]>();
    /** Emitted when a combo ≥ 1 breaks, with the combo that was lost. */
    readonly comboBroken = new Signal<[previous: number]>();
    /** Emitted whenever the combo goes up, with the new combo (combo bursts). */
    readonly comboIncreased = new Signal<[combo: number]>();
    readonly judged = new Signal<[result: HitResult]>();

    constructor(private readonly opts: ScoreOptions) {
        this.mechanics = opts.mechanics ?? DEFAULT_MECHANICS;
        this.scoringMode = opts.scoringMode ?? DEFAULT_SCORING_MODE;
        this.maxComboPortion = opts.maxComboPortion ?? 0;
        this.maxAccuracyCount = opts.maxAccuracyCount ?? 0;
    }

    /** Maxima from the beatmap (see computeStandardisedMaxima); call before judging standardised. */
    setMaxima(maxComboPortion: number, maxAccuracyCount: number): void {
        this.maxComboPortion = maxComboPortion;
        this.maxAccuracyCount = maxAccuracyCount;
    }

    get judgedCount(): number {
        return this.count300 + this.count100 + this.count50 + this.countMiss;
    }

    get accuracy(): number {
        // Only stable + classic uses the count formula; standardised and all
        // lazer play use the base-score ratio (so score and accuracy agree).
        if (this.mechanics === 'stable' && this.scoringMode === 'classic') {
            const n = this.judgedCount;
            if (n === 0) return 1;
            return (300 * this.count300 + 100 * this.count100 + 50 * this.count50) / (300 * n);
        }
        return this.accuracyMax > 0 ? this.accuracyBase / this.accuracyMax : 1;
    }

    /**
     * An object's judgement: a circle, a spinner, and a slider's end
     * (stable) or head (lazer); `variant`: stable's geki / katu for a combo's last object.
     */
    applyMain(result: HitResult, affectsCombo: boolean, variant: ComboEndVariant | null = null): void {
        const value = RESULT_VALUE[result];
        const comboBefore = this.combo;
        this.accuracyBase += value;
        this.accuracyMax += RESULT_VALUE.great;
        switch (result) {
            case 'great': this.count300++; break;
            case 'ok': this.count100++; break;
            case 'meh': this.count50++; break;
            case 'miss': this.countMiss++; break;
        }
        if (variant === 'geki') this.countGeki++;
        else if (variant === 'katu') this.countKatu++;
        if (affectsCombo) {
            if (result === 'miss') this.breakCombo();
            else this.incrementCombo();
        }
        if (this.scoringMode === 'classic') {
            this.score += value + (value * Math.max(comboBefore - 1, 0) * this.opts.difficultyMultiplier * this.opts.modMultiplier) / 25;
        } else {
            this.currentAccuracyCount++;
            // lazer GetComboScoreChange: max value × combo^0.5 (miss: combo 0 → 0).
            this.currentComboPortion += RESULT_VALUE.great * Math.pow(this.combo, LAZER_COMBO_EXPONENT);
            this.updateStandardisedScore();
        }
        this.judged.emit(result);
        this.changed.emit();
    }

    /** Slider head (stable only; lazer's head goes through `applyMain`) / tick / repeat / tail. */
    applyNested(kind: NestedKind, hit: boolean): void {
        if (kind === 'tick') {
            this.sliderTicksTotal++;
            if (hit) this.sliderTicksHit++;
        } else if (kind === 'tail') {
            this.sliderEndsTotal++;
            if (hit) this.sliderEndsHit++;
        }
        if (kind !== 'head') {
            const value = kind === 'tail' ? LAZER_TAIL_VALUE : LAZER_TICK_VALUE;
            this.accuracyMax += value;
            if (hit) this.accuracyBase += value;
        }
        if (hit) this.incrementCombo();
        else if (kind !== 'tail') this.breakCombo();
        if (this.scoringMode === 'classic') {
            if (hit) this.score += kind === 'tick' ? 10 : 30;
            this.changed.emit();
            return;
        }
        if (kind === 'head') {
            // Stable head (lazer heads go through applyMain): combo only,
            // like a legacy increase — no accuracy, no combo portion.
            this.changed.emit();
            return;
        }
        const maxValue = kind === 'tail' ? LAZER_TAIL_VALUE : LAZER_TICK_VALUE;
        this.currentAccuracyCount++;
        if (kind === 'tail' && !hit) {
            // lazer SliderTailHit MinResult IgnoreMiss: no score, combo kept.
            this.updateStandardisedScore();
            this.changed.emit();
            return;
        }
        this.currentComboPortion += maxValue * Math.pow(this.combo, LAZER_COMBO_EXPONENT);
        this.updateStandardisedScore();
        this.changed.emit();
    }

    /** One scoring spinner rotation (bonus once the spinner is cleared). */
    applySpin(bonus: boolean): void {
        if (this.scoringMode === 'classic') {
            this.score += bonus ? 1100 : 100;
            this.changed.emit();
            return;
        }
        this.currentBonus += bonus ? LAZER_SPIN_BONUS_VALUE : LAZER_SPIN_VALUE;
        this.updateStandardisedScore();
        this.changed.emit();
    }

    /** Recompute the standardised 1M score from the current progress. */
    private updateStandardisedScore(): void {
        const acc = this.accuracyMax > 0 ? this.accuracyBase / this.accuracyMax : 1;
        const comboProgress = this.maxComboPortion > 0 ? this.currentComboPortion / this.maxComboPortion : 1;
        const accuracyProgress = this.maxAccuracyCount > 0 ? this.currentAccuracyCount / this.maxAccuracyCount : 1;
        const withoutMods = Math.round(
            500000 * acc * comboProgress + 500000 * Math.pow(acc, 5) * accuracyProgress + this.currentBonus,
        );
        this.score = Math.round(withoutMods * this.opts.modMultiplier);
    }

    private incrementCombo(): void {
        this.combo++;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        this.comboIncreased.emit(this.combo);
    }

    private breakCombo(): void {
        const prev = this.combo;
        this.combo = 0;
        if (prev > 0) this.comboBroken.emit(prev);
    }

    /** The mechanics' rank rules (silver ranks with HD/FL). */
    grade(silver: boolean, failed = false): Grade {
        if (failed) return 'F';
        if (this.mechanics === 'lazer') return lazerGrade(this.accuracy, this.countMiss, silver);
        const total = this.judgedCount;
        if (total === 0) return silver ? 'XH' : 'X';
        const r300 = this.count300 / total;
        const r50 = this.count50 / total;
        const noMiss = this.countMiss === 0;
        if (r300 === 1) return silver ? 'XH' : 'X';
        if (r300 > 0.9 && r50 < 0.01 && noMiss) return silver ? 'SH' : 'S';
        if ((r300 > 0.8 && noMiss) || r300 > 0.9) return 'A';
        if ((r300 > 0.7 && noMiss) || r300 > 0.8) return 'B';
        if (r300 > 0.6) return 'C';
        return 'D';
    }
}

/**
 * lazer's rank (ScoreProcessor.RankFromScore + OsuScoreProcessor): SS at
 * 100%, S from 95%, A from 90%, B from 80%, C from 70%, else D; an S or
 * SS with any miss is an A. HD/FL make S and SS silver (ModHidden.AdjustRank).
 */
export function lazerGrade(accuracy: number, misses: number, silver: boolean): Grade {
    let rank: Grade = accuracy >= 1 ? 'X' : accuracy >= 0.95 ? 'S' : accuracy >= 0.9 ? 'A' : accuracy >= 0.8 ? 'B' : accuracy >= 0.7 ? 'C' : 'D';
    if ((rank === 'X' || rank === 'S') && misses > 0) rank = 'A';
    if (silver && rank === 'X') return 'XH';
    if (silver && rank === 'S') return 'SH';
    return rank;
}

/**
 * Standardised maxima for a beatmap (full combo): the combo portion (max
 * value × combo^0.5 per judgement) and the accuracy judgement count.
 * Circles and spinner ends count 300; lazer slider heads count 300, ticks
 * and repeats 30, tails 150; stable slider heads count nothing (combo only)
 * and the slider end counts 300 without changing combo. Spinner spins are
 * bonus (no progress).
 */
export function computeStandardisedMaxima(
    beatmap: PlayableBeatmap,
    mechanics: GameplayMechanics,
): { maxComboPortion: number; maxAccuracyCount: number } {
    let combo = 0;
    let comboPortion = 0;
    let accCount = 0;
    for (const h of beatmap.hitObjects) {
        if (h.kind === 'circle') {
            combo++;
            accCount++;
            comboPortion += RESULT_VALUE.great * Math.pow(combo, LAZER_COMBO_EXPONENT);
        } else if (h.kind === 'slider') {
            if (mechanics === 'lazer') {
                combo++;
                accCount++;
                comboPortion += RESULT_VALUE.great * Math.pow(combo, LAZER_COMBO_EXPONENT);
                for (let i = 1; i < h.events.length; i++) {
                    const kind = h.events[i].kind;
                    const maxValue = kind === 'tail' ? LAZER_TAIL_VALUE : LAZER_TICK_VALUE;
                    combo++;
                    accCount++;
                    comboPortion += maxValue * Math.pow(combo, LAZER_COMBO_EXPONENT);
                }
            } else {
                // Stable head: combo only.
                combo++;
                for (let i = 1; i < h.events.length; i++) {
                    const kind = h.events[i].kind;
                    const maxValue = kind === 'tail' ? LAZER_TAIL_VALUE : LAZER_TICK_VALUE;
                    combo++;
                    accCount++;
                    comboPortion += maxValue * Math.pow(combo, LAZER_COMBO_EXPONENT);
                }
                // Stable slider end: accuracy + combo portion, combo kept.
                accCount++;
                comboPortion += RESULT_VALUE.great * Math.pow(combo, LAZER_COMBO_EXPONENT);
            }
        } else {
            combo++;
            accCount++;
            comboPortion += RESULT_VALUE.great * Math.pow(combo, LAZER_COMBO_EXPONENT);
        }
    }
    return { maxComboPortion: comboPortion, maxAccuracyCount: accCount };
}

/** lazer standardised maxima (see computeStandardisedMaxima with lazer mechanics). */
export function computeLazerMaxima(beatmap: PlayableBeatmap): { maxComboPortion: number; maxAccuracyCount: number } {
    return computeStandardisedMaxima(beatmap, 'lazer');
}

/**
 * Pure standardised score (see ScoreProcessor): 500k accuracy × combo
 * progress + 500k accuracy^5 × judgement progress + bonus, times the mods.
 */
export function lazerStandardisedScore(
    accuracy: number,
    comboProgress: number,
    accuracyProgress: number,
    bonus: number,
    modMultiplier: number,
): number {
    const withoutMods = Math.round(
        500000 * accuracy * comboProgress + 500000 * Math.pow(accuracy, 5) * accuracyProgress + bonus,
    );
    return Math.round(withoutMods * modMultiplier);
}

/**
 * Stable's "difficulty points" score multiplier:
 * round((HP + CS + OD + clamp(objects / drainSeconds × 8, 0, 16)) / 38 × 5),
 * computed from the beatmap's unmodified values.
 */
export function difficultyMultiplier(
    d: { hp: number; cs: number; od: number },
    objectCount: number,
    drainMs: number,
): number {
    const drainSeconds = Math.max(1, drainMs / 1000);
    const density = Math.min(16, Math.max(0, (objectCount / drainSeconds) * 8));
    return Math.round(((d.hp + d.cs + d.od + density) / 38) * 5);
}

/** Map a slider's fraction of hit parts to its final judgement (stable). */
export function sliderResult(hitParts: number, totalParts: number): HitResult {
    if (totalParts <= 0) return 'great';
    if (hitParts >= totalParts) return 'great';
    if (hitParts * 2 >= totalParts) return 'ok';
    if (hitParts > 0) return 'meh';
    return 'miss';
}

/** Spinner judgement from progress (rotations / required), lazer's DrawableSpinner thresholds. */
export function spinnerResult(progress: number): HitResult {
    if (progress >= 1) return 'great';
    if (progress > 0.9) return 'ok';
    if (progress > 0.75) return 'meh';
    return 'miss';
}

/** Judgement for a click at `error` ms from the object's time. */
export function resultForError(error: number, w300: number, w100: number, w50: number): HitResult | null {
    const e = Math.abs(error);
    if (e <= w300) return 'great';
    if (e <= w100) return 'ok';
    if (e <= w50) return 'meh';
    return null;
}
